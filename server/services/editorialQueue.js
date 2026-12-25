// The private editorial queue: jobs, cloud runs and what the worker may do with them. It
// survives crashes: every step is one atomic database update, and anything a lost worker
// held goes back into the queue. It can only ever lead to drafts. Which jobs run when is
// decided in editorialScheduler.js.
const mongoose = require("mongoose");
const Blog = require("../models/Blog");
const BlogRevision = require("../models/BlogRevision");
const ContentReview = require("../models/ContentReview");
const EditorialSettings = require("../models/EditorialSettings");
const EditorialJob = require("../models/EditorialJob");
const EditorialRun = require("../models/EditorialRun");
const EditorialBatch = require("../models/EditorialBatch");
const TopicIdea = require("../models/TopicIdea");
const EditorialEvent = require("../models/EditorialEvent");
const { PRESETS, BILLED_SEPARATELY, ACTIONS, cleanOptions, RUN_ERRORS, errorForStatus } = require("../utils/editorialRules");
const secrets = require("../utils/editorialSecrets");
const { fireTask } = require("./claudeTask");
const { loadLightRows } = require("../utils/contentRows");
const { ARCHIVED, isPublicStatus, istNow } = require("../utils/blogLifecycle");

const { MINUTE, dayOf } = require("../utils/indianTime");
const LEASE = 45 * MINUTE; // longest silence on one article
const START_WAIT = 10 * MINUTE; // longest wait for a started task to report. Normal is about one minute.
const RUN_TICKET = 6 * 60 * MINUTE;
const MAX_ATTEMPTS = 3;
const MAX_REFUSALS = 8; // refused starts in a row before a person has to look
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
  return { ...base, id: name, model, effort: t?.effort || base.effort, label: t?.label || base.label, billed, connected: Boolean(t?.token), available: Boolean(t?.token) && !billed && secrets.ready(), addedAt: t?.addedAt ?? null, lastOkAt: t?.lastOkAt ?? null, lastContactAt: t?.lastContactAt ?? null, lastError: t?.lastError ?? "" };
}

// The day a job counts for. An unfinished job keeps its place and counts when it is done.
const localTime = (at = Date.now()) => ({ day: dayOf(at) });

// ── What still needs work ────────────────────────────────────────────────────
// The campaign only ever takes archived articles that nobody has started on. Published
// articles can be queued by hand; the result is a private draft all the same.
async function campaignRows() {
  const [rows, activeIds] = await Promise.all([loadLightRows(), EditorialJob.distinct("blog", { active: true })]);
  const active = new Set(activeIds.map(String));
  const archived = rows.filter((r) => r.statusGroup === "ARCHIVED");
  return { rows, archived, eligible: archived.filter((r) => r.editorial === "NOT_STARTED" && !r.excluded && !r.draft && !active.has(r._id)) };
}
const overlaps = (r) => r.duplicate || r.classification === "MERGE";
// The owner's priority comes first, then likely duplicates (cheap to settle, and a rewrite
// of one would be wasted), then the chosen order. Blogs judged too weak come last. Blogs
// on the same topic stay together, so that overlaps are noticed.
function inOrder(list, order, { duplicatesFirst = true } = {}) {
  const by = { VIEWS: (r) => r.views, NEWEST: (r) => +new Date(r.createdAt ?? 0), IMPROVE_FIRST: (r) => (r.classification === "IMPROVE" ? 1e9 : 0) + r.views }[order] ?? ((r) => r.views);
  const tier = (r) => (r.priority ?? 0) * 10 + (duplicatesFirst && overlaps(r) ? 2 : r.classification === "HOLD" && !r.reassess ? 0 : 1);
  const sorted = [...list].sort((a, b) => tier(b) - tier(a) || by(b) - by(a) || (a.slug < b.slug ? -1 : 1));
  const bySlug = new Map(sorted.map((r) => [r.slug, r]));
  const out = new Set();
  for (const r of sorted) {
    out.add(r);
    for (const x of r.similar ?? []) { const peer = bySlug.get(x.slug); if (peer && tier(peer) === tier(r)) out.add(peer); }
  }
  return [...out];
}
const setStatus = (blogId, status, extra = {}) =>
  ContentReview.findOneAndUpdate({ blog: blogId }, { $set: { editorial: { status, at: istNow(), ...extra } } }, { upsert: true });

// Jobs for new blogs have no article yet. Their `blog` holds the id of the topic, which also
// keeps the rule "one open job per subject", and their progress is noted on the topic.
const isTopicJob = (job) => job.kind === "SEARCH" || job.kind === "NEW";
const TOPIC_STATE = { QUEUED: "QUEUED", IN_PROGRESS: "WORKING", FAILED: "FAILED" };
const setJobStatus = (job, status, extra = {}) => (isTopicJob(job)
  ? TopicIdea.findByIdAndUpdate(job.blog, { $set: { state: TOPIC_STATE[status] ?? status, updatedAt: new Date(), ...(extra.note ? { note: extra.note } : {}) } })
  : setStatus(job.blog, status, extra));

// Adds jobs. An article that already has one is skipped, never queued twice.
async function enqueue({ ids, action = "IMPROVE", preset, options, source = "MANUAL", priority = 10, paragraph = "", adminId = null, batch = null }) {
  const [blogs, versions, reviews] = await Promise.all([
    Blog.find({ _id: { $in: ids } }).select("slug title status lastUpdatedAt").lean(),
    BlogRevision.find({ blog: { $in: ids } }).select("blog version state").lean(),
    ContentReview.find({ blog: { $in: ids } }).select("blog editorial").lean(),
  ]);
  const statusOf = new Map(reviews.map((r) => [String(r.blog), r.editorial?.status]));
  const result = { added: 0, skipped: [] };
  for (const b of blogs) {
    const skip = (why) => result.skipped.push({ slug: b.slug, why });
    if (b.status !== ARCHIVED && !isPublicStatus(b.status) && b.status !== "ADMIN_DRAFT") { skip("Not an archived or published blog"); continue; }
    const own = versions.filter((v) => String(v.blog) === String(b._id));
    if (own.some((v) => v.state === "APPROVED")) { skip("An approved draft is waiting"); continue; }
    const newest = Math.max(0, ...own.map((v) => v.version));
    try {
      await EditorialJob.create({
        kind: "IMPROVE", blog: b._id, slug: b.slug, title: b.title, action: ACTIONS[action] ? action : "IMPROVE", paragraph: String(paragraph).slice(0, 4000), preset,
        options: cleanOptions(options), source, priority, state: "QUEUED", active: true, previousStatus: statusOf.get(String(b._id)) ?? "NOT_STARTED", queuedVersion: newest, attempts: 0,
        // Names the exact text this work was ordered for.
        sourceKey: `${b._id}:${action}:v${newest}:${b.lastUpdatedAt ? +new Date(b.lastUpdatedAt) : 0}`, rejected: 0, notBefore: new Date(0), createdAt: new Date(),
        ...(batch ? { batch } : {}), ...(adminId ? { requestedBy: new mongoose.Types.ObjectId(adminId) } : {}),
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
    : { $set: { state: "QUEUED", error: why, stage: "", notBefore: later(countAttempt ? attempts * attempts * 10 * MINUTE : 0), attempts: countAttempt ? attempts : Math.max(0, attempts - 1) }, $unset: { leaseUntil: 1 } };
  const changed = await EditorialJob.findOneAndUpdate({ _id: job._id, state: "IN_PROGRESS", run: job.run }, update, { new: true }).lean();
  if (!changed) return null;
  await setJobStatus(job, final ? "FAILED" : "QUEUED", final ? { note: why } : {});
  await log(final ? `Gave up on "${job.title}": ${why}` : `"${job.title}" went back into the queue: ${why}`, { level: final ? "error" : "warning", blog: job.blog });
  return changed;
}

async function closeRun(run, { state, code = "", summary }) {
  const error = code ? RUN_ERRORS[code].message : "";
  const closed = await EditorialRun.findOneAndUpdate(
    { _id: run._id, active: true },
    { $set: { state, error, errorCode: code, finishedAt: new Date(), expiresAt: new Date(), ...(summary ? { summary } : {}) }, $unset: { active: 1 } }, { new: true },
  ).lean();
  if (!closed) return null;
  // Whatever it still held goes back at once and does not count as a failed attempt.
  for (const job of await EditorialJob.find({ run: run._id, state: "IN_PROGRESS" }).lean()) await releaseJob(job, error || "The run ended before this blog was finished.", { countAttempt: state === "FAILED" && code !== "ENDED" });
  // A run that was too much for its time is followed by smaller ones.
  if (run.batch && ["LOST_CONTACT", "EXPIRED"].includes(code)) {
    const batch = await EditorialBatch.findById(run.batch).select("groupSize").lean();
    if (batch) await EditorialBatch.findByIdAndUpdate(run.batch, { $set: { groupSize: Math.max(1, Math.floor((batch.groupSize ?? 5) / 2)) } });
  }
  if (run.trigger === "SCHEDULE" && (await settings()).pauseAfterRun) await patch({ state: "PAUSED", pauseAfterRun: false, stateNote: "Stopped after the batch, as you asked." });
  return closed;
}

// A start that led nowhere is almost always the plan's usage limit. Waits longer each time.
async function backOff(s, message, retryAfter = 0) {
  const failedStarts = (s.failedStarts ?? 0) + 1;
  if (failedStarts >= MAX_REFUSALS) return holdAll(s, `${message} That happened ${failedStarts} times in a row, so nothing is tried any more. Press Resume when your plan has room again.`);
  const wait = Math.max(retryAfter * 1000, Math.min(300, 30 * 2 ** (failedStarts - 1)) * MINUTE);
  await patch({ failedStarts, waitUntil: later(wait) });
  await log(`${message} The next try is in ${Math.round(wait / MINUTE)} minutes.`, { level: "warning" });
}

// Stops the campaign and every batch until a person presses Resume. Nothing is lost.
async function holdAll(s, note) {
  await patch({ state: s.state === "RUNNING" ? "PAUSED" : s.state, stateNote: note, waitUntil: null, failedStarts: 0 });
  await EditorialBatch.updateMany({ state: "ACTIVE", kind: { $ne: "CAMPAIGN" } }, { $set: { state: "PAUSED", note } });
  await log(note, { level: "error" });
}
// A problem only a person can solve, so that repeating the start would waste the plan.
const needsOwner = (s, code) => holdAll(s, `${RUN_ERRORS[code].message} ${RUN_ERRORS[code].action}`);

// Why a run is dead, or null while it may still be alive.
function overdue(run, now = Date.now()) {
  if (!run.firstContactAt) return now - new Date(run.startedAt) > START_WAIT ? "NO_CONTACT" : null;
  if (now - new Date(run.lastContactAt) > LEASE) return "LOST_CONTACT";
  return new Date(run.expiresAt) < now ? "EXPIRED" : null;
}

async function recover() {
  const run = await EditorialRun.findOne({ active: true }).lean();
  const code = run && overdue(run);
  if (code && (await closeRun(run, { state: "FAILED", code }))) {
    const s = await settings();
    // A task that has reached the site before is set up correctly, so silence then points
    // to the limit and may pass. One that never did needs its settings corrected.
    const proven = presetInfo(s, run.preset).lastContactAt;
    if (code === "NO_CONTACT" && (!proven || (s.failedStarts ?? 0) >= 2)) await needsOwner(s, code);
    else await backOff(s, RUN_ERRORS[code].message);
  }
  for (const job of await EditorialJob.find({ state: "IN_PROGRESS", leaseUntil: { $lt: new Date() } }).lean()) await releaseJob(job, "No answer for 45 minutes.");
  return code || null;
}

// Someone stopped a run by hand, so the scheduler must not start the next one by itself.
async function holdBatch(run, note) {
  if (!run.batch) return;
  const paused = await EditorialBatch.findOneAndUpdate({ _id: run.batch, state: "ACTIVE", kind: { $ne: "CAMPAIGN" } }, { $set: { state: "PAUSED", note } }, { new: true }).lean();
  if (!paused && run.trigger === "SCHEDULE") await patch({ state: "PAUSED", stateNote: note });
}

// Ends a run by hand. Its ticket stops working at once, so even a late worker can neither
// take a blog nor save one twice.
async function endRun() {
  const run = await EditorialRun.findOne({ active: true }).lean();
  const code = run && (overdue(run) ?? (run.firstContactAt || Date.now() - new Date(run.startedAt) < 3 * MINUTE ? "ENDED" : "NO_CONTACT"));
  if (!run || !(await closeRun(run, { state: "FAILED", code }))) return null;
  await holdBatch(run, "You ended the run.");
  await log(`Run ended by hand. ${RUN_ERRORS[code].message}`, { level: "warning" });
  return code;
}

// ── Starting a cloud task ────────────────────────────────────────────────────
// only: the ids of the jobs of this run. A worker never gets any other.
async function startRun({ preset, trigger, jobLimit, only, batch, retryOf, adminId = null }) {
  const s = await settings();
  const info = presetInfo(s, preset);
  if (!info.available) return { ok: false, code: "preset_unavailable", message: info.billed ? "This model is billed separately, so it is blocked." : `${info.label} is not connected yet. Connect its cloud task first.` };
  const ticket = secrets.newTicket();
  let run;
  try {
    run = await EditorialRun.create({
      preset, trigger, jobLimit, state: "STARTING", active: true, ticketHash: secrets.hashTicket(ticket), expiresAt: later(RUN_TICKET), startedAt: new Date(),
      stopRequested: false, claimed: 0, done: 0, failed: 0, skipped: 0, drafts: 0, sessionUrl: "", error: "", errorCode: "", dispatch: "SENT", calls: 0, bytesOut: 0, bytesIn: 0, only: only ?? [], ...(batch ? { batch } : {}), ...(retryOf ? { retryOf } : {}), ...(adminId ? { startedBy: new mongoose.Types.ObjectId(adminId) } : {}),
    });
  } catch (e) {
    if (e?.code === 11000) return { ok: false, code: "already_running", message: "A run is already in progress." };
    throw e;
  }
  const r = await fireTask({ routineId: triggerOf(s, preset).routineId, token: secrets.open(triggerOf(s, preset).token), text: `ticket: ${ticket}\narticles: ${jobLimit}` });
  if (r.ok) {
    await EditorialRun.findByIdAndUpdate(run._id, { $set: { sessionUrl: r.sessionUrl, dispatch: "ACCEPTED" } });
    await patch({ [`triggers.${preset}.lastOkAt`]: new Date(), [`triggers.${preset}.lastError`]: "" });
    await log(trigger === "TEST" ? `Started ${info.label} for a connection test. It is given no blog.` : `Claude accepted the start of ${info.label} (${info.model}, ${info.effort} effort) for up to ${jobLimit} ${jobLimit === 1 ? "blog" : "blogs"}. Nothing is improved until it reports back.`);
    return { ok: true, runId: String(run._id), sessionUrl: r.sessionUrl };
  }
  // Nobody knows whether this start arrived. The run stays open until Claude calls or ten
  // minutes have passed, and nothing else is started before that.
  if (r.unsure) await EditorialRun.findByIdAndUpdate(run._id, { $set: { dispatch: "UNSURE" } });
  if (r.unsure) return { ok: true, runId: String(run._id), sessionUrl: "", message: r.message };
  const code = errorForStatus(r.status);
  const { message, action, config } = RUN_ERRORS[code];
  await EditorialRun.findByIdAndUpdate(run._id, { $set: { dispatch: "REFUSED" } });
  await closeRun(run, { state: "FAILED", code });
  await patch({ [`triggers.${preset}.lastError`]: `${message} ${action}` });
  if (config) await needsOwner(s, code);
  else await backOff(s, message, r.retryAfter);
  return { ok: false, code: "start_refused", error: code, message: `${message} ${action}` };
}

// ── The worker's side ────────────────────────────────────────────────────────
const findRun = (ticket) => (typeof ticket === "string" && ticket.length >= 40 && ticket.length <= 60
  ? EditorialRun.findOne({ ticketHash: secrets.hashTicket(ticket), active: true, expiresAt: { $gt: new Date() } }).lean() : null);

async function touch(run) {
  const now = new Date();
  if (!run.firstContactAt) {
    await patch({ failedStarts: 0, waitUntil: null, [`triggers.${run.preset}.lastContactAt`]: now, [`triggers.${run.preset}.lastError`]: "" });
    await log("Claude reached the site.");
  }
  return EditorialRun.findByIdAndUpdate(run._id, { $set: { lastContactAt: now, state: "RUNNING", ...(run.firstContactAt ? {} : { firstContactAt: now }) }, $inc: { calls: 1 } });
}

// Hands out the next job, or null when the run has to end.
async function claim(run) {
  if (run.stopRequested || run.trigger === "TEST") return null;
  // Pausing the campaign or the batch reaches a run that is already going: it finishes the
  // blog it holds and gets no other.
  if (run.trigger === "SCHEDULE" && (await settings()).state !== "RUNNING") return null;
  if (run.batch && (await EditorialBatch.findById(run.batch).select("state").lean())?.state !== "ACTIVE") return null;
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
    { state: "QUEUED", preset: run.preset, notBefore: { $lte: now }, _id: { $in: run.only ?? [] } },
    { $set: { state: "IN_PROGRESS", run: run._id, startedAt: now, leaseUntil: later(LEASE), stage: "Reading", error: "" }, $inc: { attempts: 1 } },
    { new: true, sort: { priority: -1, createdAt: 1 } },
  ).lean();
  if (!job) {
    await EditorialRun.findByIdAndUpdate(run._id, { $inc: { claimed: -1 } });
    return null;
  }
  await setJobStatus(job, "IN_PROGRESS");
  return job;
}

async function finishJob(run, job, { outcome, revision, status, note, mergeWith }) {
  const closed = await EditorialJob.findOneAndUpdate(
    { _id: job._id, run: run._id, state: "IN_PROGRESS" },
    { $set: { state: "DONE", outcome, ...(revision ? { revision } : {}), stage: "", error: "", finishedAt: new Date(), day: dayOf(Date.now()) }, $unset: { active: 1, leaseUntil: 1 } }, { new: true },
  ).lean();
  if (!closed) return null;
  if (isTopicJob(job)) await setJobStatus(job, status, { note });
  else await setStatus(job.blog, status, { note, job: job._id, ...(mergeWith ? { mergeWith } : {}) });
  await EditorialRun.findByIdAndUpdate(run._id, { $inc: { done: 1, ...(revision ? { drafts: 1 } : {}) } });
  const WORDS = { AI_IMPROVED: "improved, with open points", NEEDS_ATTENTION: "partially improved", AUTHOR_APPROVAL_REQUIRED: "needs author confirmation", MERGE_SUGGESTED: "merge candidate", KEEP_ARCHIVED: "not suitable", DONE: "ideas saved", DRAFTED: "private draft saved", NEEDS_INFO: "needs facts from you", SHORTLISTED: "no draft written" };
  await log(`Finished "${job.title}": ${WORDS[status] ?? status.toLowerCase().replaceAll("_", " ")}.`, { blog: job.blog });
  return closed;
}

module.exports = { settings, patch, presetInfo, localTime, overdue, endRun, holdBatch, overlaps, START_WAIT, campaignRows, inOrder, enqueue, recover, closeRun, releaseJob, startRun, findRun, touch, claim, finishJob, setStatus, setJobStatus, isTopicJob, log, later, LEASE, MAX_ATTEMPTS };
