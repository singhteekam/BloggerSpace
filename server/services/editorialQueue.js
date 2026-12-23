// The private editorial queue. It decides which article is worked on, by which cloud
// task and when, and it survives crashes: every step is one atomic database update, and
// anything a lost worker held goes back into the queue. It can only ever lead to drafts.
const mongoose = require("mongoose");
const Blog = require("../models/Blog");
const BlogRevision = require("../models/BlogRevision");
const ContentReview = require("../models/ContentReview");
const EditorialSettings = require("../models/EditorialSettings");
const EditorialJob = require("../models/EditorialJob");
const EditorialRun = require("../models/EditorialRun");
const EditorialEvent = require("../models/EditorialEvent");
const { PRESETS, BILLED_SEPARATELY, ACTIONS, cleanOptions } = require("../utils/editorialRules");
const secrets = require("../utils/editorialSecrets");
const { fireTask } = require("./claudeTask");
const { loadRows } = require("../utils/contentRows");
const { ARCHIVED, isPublicStatus, istNow } = require("../utils/blogLifecycle");

const MINUTE = 60000;
const LEASE = 45 * MINUTE; // longest silence on one article
const START_WAIT = 15 * MINUTE; // longest wait for a started task to report
const RUN_TICKET = 6 * 60 * MINUTE;
const MAX_ATTEMPTS = 3;
const later = (ms, from = Date.now()) => new Date(from + ms);

const log = (text, extra = {}) => EditorialEvent.create({ at: new Date(), level: "info", text: String(text).slice(0, 400), ...extra }).catch(() => {});

async function settings() {
  const found = await EditorialSettings.findOne({ key: "main" }).lean();
  if (found) return found;
  // Two first requests at once: the unique key keeps one document.
  await EditorialSettings.create(new EditorialSettings({ key: "main" }).toObject()).catch((e) => { if (e?.code !== 11000) throw e; });
  return EditorialSettings.findOne({ key: "main" }).lean();
}
const patch = ($set) => EditorialSettings.findOneAndUpdate({ key: "main" }, { $set }, { new: true }).lean();

// Mongoose returns a Map field as a plain object with lean().
const triggerOf = (s, preset) => (s.triggers instanceof Map ? s.triggers.get(preset) : s.triggers?.[preset]) ?? null;
function presetInfo(s, name) {
  const t = triggerOf(s, name);
  const base = PRESETS[name];
  const model = t?.aiModel || base.model;
  const billed = BILLED_SEPARATELY.test(model);
  return { ...base, id: name, model, effort: t?.effort || base.effort, label: t?.label || base.label, billed, connected: Boolean(t?.token), available: Boolean(t?.token) && !billed && secrets.ready(), addedAt: t?.addedAt ?? null, lastOkAt: t?.lastOkAt ?? null, lastError: t?.lastError ?? "" };
}

// ── Time ─────────────────────────────────────────────────────────────────────
function localTime(timezone, at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), weekend: ["Sat", "Sun"].includes(p.weekday) };
}
function insideHours(s, at = new Date()) {
  const t = localTime(s.timezone, at);
  if (!s.weekends && t.weekend) return false;
  const { from, to } = s.hours ?? { from: 0, to: 24 };
  if (from === to || (from === 0 && to === 24)) return true;
  return from < to ? t.hour >= from && t.hour < to : t.hour >= from || t.hour < to;
}
function campaignDay(s, at = Date.now()) {
  if (!s.campaignStartedAt) return { day: 0, left: s.campaignDays };
  const passed = Math.floor((at - new Date(s.campaignStartedAt)) / 86400000);
  return { day: passed + 1, left: Math.max(1, s.campaignDays - passed) };
}

// ── What still needs work ────────────────────────────────────────────────────
// The campaign only ever takes archived articles that nobody has started on. Published
// articles can be queued by hand; the result is a private draft all the same.
async function campaignRows() {
  const [rows, activeIds] = await Promise.all([loadRows(), EditorialJob.distinct("blog", { active: true })]);
  const active = new Set(activeIds.map(String));
  const archived = rows.filter((r) => r.statusGroup === "ARCHIVED");
  return { rows, archived, eligible: archived.filter((r) => r.editorial === "NOT_STARTED" && !r.draft && !active.has(r._id)) };
}
function inOrder(list, order) {
  const by = { VIEWS: (r) => r.views, NEWEST: (r) => +new Date(r.createdAt ?? 0), IMPROVE_FIRST: (r) => (r.classification === "IMPROVE" ? 1e9 : 0) + r.views }[order] ?? ((r) => r.views);
  return [...list].sort((a, b) => by(b) - by(a) || (a.slug < b.slug ? -1 : 1));
}
function dailyTarget(s, remaining) {
  return s.autoTarget ? Math.ceil(remaining / campaignDay(s).left) : s.dailyTarget;
}

const setStatus = (blogId, status, extra = {}) =>
  ContentReview.findOneAndUpdate({ blog: blogId }, { $set: { editorial: { status, at: istNow(), ...extra } } }, { upsert: true });

// Adds jobs. An article that already has one is skipped, never queued twice.
async function enqueue({ ids, action = "IMPROVE", preset, options, source = "MANUAL", priority = 10, paragraph = "", adminId = null }) {
  const [blogs, versions] = await Promise.all([
    Blog.find({ _id: { $in: ids } }).select("slug title status").lean(),
    BlogRevision.find({ blog: { $in: ids } }).select("blog version state").lean(),
  ]);
  const result = { added: 0, skipped: [] };
  for (const b of blogs) {
    const skip = (why) => result.skipped.push({ slug: b.slug, why });
    if (b.status !== ARCHIVED && !isPublicStatus(b.status) && b.status !== "ADMIN_DRAFT") { skip("Not an archived or published article"); continue; }
    const own = versions.filter((v) => String(v.blog) === String(b._id));
    if (own.some((v) => v.state === "APPROVED")) { skip("An approved draft is waiting"); continue; }
    try {
      await EditorialJob.create({
        blog: b._id, slug: b.slug, title: b.title, action: ACTIONS[action] ? action : "IMPROVE", paragraph: String(paragraph).slice(0, 4000), preset,
        options: cleanOptions(options), source, priority, state: "QUEUED", active: true, queuedVersion: Math.max(0, ...own.map((v) => v.version)), attempts: 0, rejected: 0, notBefore: new Date(0), createdAt: new Date(),
        ...(adminId ? { requestedBy: new mongoose.Types.ObjectId(adminId) } : {}),
      });
      result.added += 1;
      await setStatus(b._id, "QUEUED");
    } catch (e) {
      if (e?.code !== 11000) throw e;
      skip("Already in the queue");
    }
  }
  return result;
}

// ── Recovery ─────────────────────────────────────────────────────────────────
// Gives a job back to the queue, or ends it after the third attempt.
async function releaseJob(job, why, { countAttempt = true } = {}) {
  const attempts = job.attempts;
  const final = countAttempt && attempts >= MAX_ATTEMPTS;
  const update = final
    ? { $set: { state: "FAILED", error: why, finishedAt: new Date() }, $unset: { active: 1, leaseUntil: 1 } }
    : { $set: { state: "QUEUED", error: why, stage: "", notBefore: later(countAttempt ? attempts * attempts * 10 * MINUTE : 0), attempts: countAttempt ? attempts : Math.max(0, attempts - 1) }, $unset: { leaseUntil: 1, run: 1 } };
  const changed = await EditorialJob.findOneAndUpdate({ _id: job._id, state: "IN_PROGRESS", run: job.run }, update, { new: true }).lean();
  if (!changed) return null;
  await setStatus(job.blog, final ? "FAILED" : "QUEUED", final ? { note: why } : {});
  await log(final ? `Gave up on "${job.title}": ${why}` : `"${job.title}" went back into the queue: ${why}`, { level: final ? "error" : "warning", blog: job.blog });
  return changed;
}

async function closeRun(run, { state, error = "", summary }) {
  const closed = await EditorialRun.findOneAndUpdate(
    { _id: run._id, active: true },
    { $set: { state, error, finishedAt: new Date(), expiresAt: new Date(), ...(summary ? { summary } : {}) }, $unset: { active: 1 } }, { new: true },
  ).lean();
  if (!closed) return null;
  // Whatever it still held goes back at once and does not count as a failed attempt.
  for (const job of await EditorialJob.find({ run: run._id, state: "IN_PROGRESS" }).lean()) await releaseJob(job, error || "The run ended before this article was finished.", { countAttempt: state === "FAILED" });
  return closed;
}

// A start that led nowhere is almost always the plan's usage limit. Waits longer each time.
async function backOff(s, message, retryAfter = 0) {
  const failedStarts = (s.failedStarts ?? 0) + 1;
  const wait = Math.max(retryAfter * 1000, Math.min(300, 30 * 2 ** (failedStarts - 1)) * MINUTE);
  await patch({ failedStarts, waitUntil: later(wait) });
  await log(`${message} The next try is in ${Math.round(wait / MINUTE)} minutes.`, { level: "warning" });
}

async function recover() {
  const now = Date.now();
  const run = await EditorialRun.findOne({ active: true }).lean();
  if (run) {
    if (!run.firstContactAt && now - new Date(run.startedAt) > START_WAIT) {
      await closeRun(run, { state: "FAILED", error: "The cloud task never reported back. The Claude limit may be reached, or its environment does not allow the site's address." });
      await backOff(await settings(), "The cloud task was started but never reported back.");
    } else if (run.firstContactAt && now - new Date(run.lastContactAt) > LEASE) {
      await closeRun(run, { state: "FAILED", error: "The cloud task stopped answering. The Claude limit may have been reached in the middle of a run." });
      await backOff(await settings(), "The cloud task stopped in the middle of a run.");
    }
  }
  for (const job of await EditorialJob.find({ state: "IN_PROGRESS", leaseUntil: { $lt: new Date() } }).lean()) await releaseJob(job, "No answer for 45 minutes.");
}

// ── Starting a cloud task ────────────────────────────────────────────────────
async function startRun({ preset, trigger, jobLimit, adminId = null }) {
  const s = await settings();
  const info = presetInfo(s, preset);
  if (!info.available) return { ok: false, code: "preset_unavailable", message: info.billed ? "This model is billed separately, so it is blocked." : `${info.label} is not connected yet. Connect its cloud task first.` };
  const ticket = secrets.newTicket();
  let run;
  try {
    run = await EditorialRun.create({
      preset, trigger, jobLimit, state: "STARTING", active: true, ticketHash: secrets.hashTicket(ticket), expiresAt: later(RUN_TICKET), startedAt: new Date(),
      stopRequested: false, claimed: 0, done: 0, failed: 0, sessionUrl: "", error: "", ...(adminId ? { startedBy: new mongoose.Types.ObjectId(adminId) } : {}),
    });
  } catch (e) {
    if (e?.code === 11000) return { ok: false, code: "already_running", message: "A run is already in progress." };
    throw e;
  }
  const r = await fireTask({ routineId: triggerOf(s, preset).routineId, token: secrets.open(triggerOf(s, preset).token), text: `ticket: ${ticket}\narticles: ${jobLimit}` });
  if (r.ok) {
    await EditorialRun.findByIdAndUpdate(run._id, { $set: { sessionUrl: r.sessionUrl } });
    await patch({ [`triggers.${preset}.lastOkAt`]: new Date(), [`triggers.${preset}.lastError`]: "" });
    await log(`Started ${info.label} (${info.model}, ${info.effort} effort) for up to ${jobLimit} articles.`);
    return { ok: true, runId: String(run._id), sessionUrl: r.sessionUrl };
  }
  if (r.unsure) return { ok: true, runId: String(run._id), sessionUrl: "", message: r.message };
  await closeRun(run, { state: "FAILED", error: r.message });
  await patch({ [`triggers.${preset}.lastError`]: r.message });
  if (r.status === 429 || r.status >= 500) await backOff(s, r.message, r.retryAfter);
  else {
    await patch({ state: s.state === "RUNNING" ? "PAUSED" : s.state, stateNote: r.message });
    await log(r.message, { level: "error" });
  }
  return { ok: false, code: "start_refused", message: r.message };
}

const doneOn = (day) => EditorialJob.countDocuments({ day, state: "DONE" });

// Called every few minutes by the scheduler. Costs nothing on Claude while there is
// nothing to do, because no cloud task is started.
async function tick() {
  await recover();
  const s = await settings();
  await patch({ lastTickAt: new Date() });
  if (s.state !== "RUNNING") return { idle: s.state.toLowerCase() };
  if (await EditorialRun.findOne({ active: true }).select("_id").lean()) return { idle: "run in progress" };
  if (s.waitUntil && new Date(s.waitUntil) > new Date()) return { idle: "waiting after a refused start" };
  if (!insideHours(s)) return { idle: "outside working hours" };

  const { eligible } = await campaignRows();
  const waiting = await EditorialJob.find({ state: "QUEUED" }).select("preset notBefore source").lean();
  if (!eligible.length && !waiting.length) {
    await patch({ state: "COMPLETED", campaignFinishedAt: new Date(), stateNote: "Every archived article has been worked on." });
    await log("The campaign is complete: no archived article is left to work on.");
    return { idle: "completed" };
  }
  const target = dailyTarget(s, eligible.length + waiting.filter((j) => j.source === "CAMPAIGN").length);
  const left = target - (await doneOn(localTime(s.timezone).day));
  if (left <= 0) return { idle: "daily target reached" };

  const batch = Math.min(s.batchSize, left);
  const ready = waiting.filter((j) => new Date(j.notBefore) <= new Date());
  // Work chosen by hand may ask for another preset; it goes first.
  const preset = ready.find((j) => j.source === "MANUAL")?.preset ?? s.preset;
  const mine = ready.filter((j) => j.preset === preset).length;
  if (preset === s.preset && mine < batch && eligible.length) {
    await enqueue({ ids: inOrder(eligible, s.order).slice(0, batch - mine).map((r) => r._id), preset, options: s.options, source: "CAMPAIGN", priority: 0 });
  } else if (!mine) return { idle: "waiting for retries" };
  return startRun({ preset, trigger: "SCHEDULE", jobLimit: batch });
}

// ── The worker's side ────────────────────────────────────────────────────────
const findRun = (ticket) => (typeof ticket === "string" && ticket.length >= 40 && ticket.length <= 60
  ? EditorialRun.findOne({ ticketHash: secrets.hashTicket(ticket), active: true, expiresAt: { $gt: new Date() } }).lean() : null);

async function touch(run) {
  const now = new Date();
  if (!run.firstContactAt) await patch({ failedStarts: 0, waitUntil: null });
  return EditorialRun.findByIdAndUpdate(run._id, { $set: { lastContactAt: now, state: "RUNNING", ...(run.firstContactAt ? {} : { firstContactAt: now }) } });
}

// Hands out the next job, or null when the run has to end.
async function claim(run) {
  if (run.stopRequested) return null;
  if (run.trigger === "SCHEDULE" && (await settings()).state !== "RUNNING") return null;
  // One article at a time: asking again returns the one it already has.
  const held = await EditorialJob.findOne({ run: run._id, state: "IN_PROGRESS" }).lean();
  if (held) return held;
  if (run.claimed >= run.jobLimit) return null;
  // `claimed` must still be what this request read, so of two requests at the same moment
  // only one takes an article. The other waits for it and returns the same one.
  const slot = await EditorialRun.findOneAndUpdate({ _id: run._id, active: true, claimed: run.claimed }, { $inc: { claimed: 1 } }, { new: true }).lean();
  if (!slot) {
    for (let i = 0; i < 10; i += 1) {
      await new Promise((r) => { setTimeout(r, 100); });
      const other = await EditorialJob.findOne({ run: run._id, state: "IN_PROGRESS" }).lean();
      if (other) return other;
    }
    return null;
  }
  const now = new Date();
  const job = await EditorialJob.findOneAndUpdate(
    { state: "QUEUED", preset: run.preset, notBefore: { $lte: now } },
    { $set: { state: "IN_PROGRESS", run: run._id, startedAt: now, leaseUntil: later(LEASE), stage: "Reading", error: "" }, $inc: { attempts: 1 } },
    { new: true, sort: { priority: -1, createdAt: 1 } },
  ).lean();
  if (!job) {
    await EditorialRun.findByIdAndUpdate(run._id, { $inc: { claimed: -1 } });
    return null;
  }
  await setStatus(job.blog, "IN_PROGRESS");
  return job;
}

async function finishJob(run, job, { outcome, revision, status, note, mergeWith }) {
  const s = await settings();
  const closed = await EditorialJob.findOneAndUpdate(
    { _id: job._id, run: run._id, state: "IN_PROGRESS" },
    { $set: { state: "DONE", outcome, ...(revision ? { revision } : {}), stage: "", error: "", finishedAt: new Date(), day: localTime(s.timezone).day }, $unset: { active: 1, leaseUntil: 1 } }, { new: true },
  ).lean();
  if (!closed) return null;
  await setStatus(job.blog, status, { note, job: job._id, ...(mergeWith ? { mergeWith } : {}) });
  await EditorialRun.findByIdAndUpdate(run._id, { $inc: { done: 1 } });
  await log(`Finished "${job.title}": ${status.toLowerCase().replaceAll("_", " ")}.`, { blog: job.blog });
  return closed;
}

module.exports = { settings, patch, presetInfo, localTime, insideHours, campaignDay, campaignRows, inOrder, dailyTarget, enqueue, recover, closeRun, releaseJob, startRun, tick, findRun, touch, claim, finishJob, setStatus, log, later, LEASE, MAX_ATTEMPTS };
