// Decides which jobs run when. Three things can put work here: a batch the owner confirmed,
// a time slot of the campaign, and a batch of new blogs. The one scheduled function calls
// tick() every ten minutes; it starts at most one cloud run and never waits for it. Claude
// calls back by itself, and the next tick starts the next group. So a batch goes on with
// every phone and laptop off, and no function is kept alive or started by another one.
const mongoose = require("mongoose");
const ContentReview = require("../models/ContentReview");
const EditorialBatch = require("../models/EditorialBatch");
const EditorialJob = require("../models/EditorialJob");
const EditorialRun = require("../models/EditorialRun");
const queue = require("./editorialQueue");
const plan = require("../utils/campaignPlan");
const { MINUTE, dayOf, timeOf } = require("../utils/indianTime");
const { cleanOptions } = require("../utils/editorialRules");

const TICK = 10 * MINUTE;
const MAX_BATCH = 50;
const oid = (v) => new mongoose.Types.ObjectId(v);
const by = (adminId) => (adminId ? { createdBy: oid(adminId) } : {});
const isWork = { kind: { $nin: ["SEARCH", "NEW"] } }; // jobs from before the field existed count too
const plural = (n) => `${n} ${n === 1 ? "blog" : "blogs"}`;

// ── Batches ──────────────────────────────────────────────────────────────────
const openBatches = () => EditorialBatch.find({ open: true }).sort({ createdAt: 1 }).lean();

// Waiting blogs that belong to no open batch: put into the queue earlier and not started.
async function waitingJobs() {
  const open = await EditorialBatch.distinct("_id", { open: true });
  return EditorialJob.find({ state: "QUEUED", ...isWork, batch: { $nin: open } }).sort({ priority: -1, createdAt: 1 }).lean();
}

// How much of a cloud run one blog takes. Long blogs and blogs with many code samples get a
// run with fewer others, so that no run gets close to its time limit.
function weigh(job, signals) {
  if (job.kind === "SEARCH") return 5;
  if (job.kind === "NEW") return 2;
  if (job.action === "MERGE_CHECK") return 1;
  const { words = 0, codeBlocks = 0 } = signals ?? {};
  return words > 6000 || codeBlocks > 30 ? 5 : words > 2500 || codeBlocks > 12 ? 2 : 1;
}
async function weights(jobs) {
  const reviews = await ContentReview.find({ blog: { $in: jobs.map((j) => j.blog) } }).select("blog signals.words signals.codeBlocks").lean();
  const of = new Map(reviews.map((r) => [String(r.blog), { words: r.signals?.words ?? r.signals?.["words"], codeBlocks: r.signals?.codeBlocks }]));
  return new Map(jobs.map((j) => [String(j.blog), weigh(j, of.get(String(j.blog)))]));
}
// Cuts a list into cloud runs: one preset each, at most `size` blogs, at most five points.
function groupsOf(jobs, weightOf, size = 5) {
  const groups = [];
  for (const job of jobs) {
    const w = weightOf.get(String(job.blog)) ?? 1;
    const g = groups.find((x) => x.preset === job.preset && !x.full && x.jobs.length < size && x.weight + w <= 5);
    if (g) { g.jobs.push(job); g.weight += w; } else {
      for (const x of groups) if (x.preset === job.preset) x.full = true; // keeps the order of the list
      groups.push({ preset: job.preset, jobs: [job], weight: w });
    }
  }
  return groups;
}

async function progressOf(batches) {
  const jobs = await EditorialJob.find({ batch: { $in: batches.map((b) => b._id) } }).select("batch state revision preset").lean();
  return batches.map((b) => {
    const own = jobs.filter((j) => String(j.batch) === String(b._id));
    const n = (...states) => own.filter((j) => states.includes(j.state)).length;
    const { items, options, open, __v, createdBy, ...rest } = b;
    return { ...rest, waiting: n("QUEUED") + (b.state === "PREPARING" ? b.total - own.length : 0), working: n("IN_PROGRESS"), done: n("DONE"), failed: n("FAILED"), cancelled: n("CANCELLED"), drafts: own.filter((j) => j.revision).length };
  });
}

// Queues what a saved batch still lacks. Safe to repeat: an article has one open job at most.
async function fill(batch) {
  const have = new Set((await EditorialJob.find({ batch: batch._id }).select("blog").lean()).map((j) => String(j.blog)));
  const missing = batch.items.filter((i) => !have.has(String(i.blog)));
  const kinds = new Map();
  for (const i of missing) { const k = `${i.action}|${i.preset}`; kinds.set(k, [...(kinds.get(k) ?? []), i.blog]); }
  const skipped = [];
  for (const [k, ids] of kinds) {
    const [action, preset] = k.split("|");
    skipped.push(...(await queue.enqueue({ ids, action, preset, options: batch.options, source: batch.kind === "CAMPAIGN" ? "CAMPAIGN" : "MANUAL", priority: batch.kind === "CAMPAIGN" ? 0 : 10, adminId: batch.createdBy, batch: batch._id })).skipped);
  }
  const total = await EditorialJob.countDocuments({ batch: batch._id });
  await EditorialBatch.findOneAndUpdate({ _id: batch._id, state: "PREPARING" }, { $set: { state: "ACTIVE", total } });
  return { total, skipped };
}

// Batches with nothing left to do are closed. Failed blogs stay in them and can be retried.
async function sweep(batches) {
  const left = [];
  for (const b of batches) {
    if (b.state === "PREPARING") {
      if (Date.now() - new Date(b.createdAt) < 2 * MINUTE) { left.push(b); continue; }
      await fill(b);
      b.state = "ACTIVE";
    }
    if (await EditorialJob.countDocuments({ batch: b._id, state: { $in: ["QUEUED", "IN_PROGRESS"] } })) { left.push(b); continue; }
    const [p] = await progressOf([b]);
    await EditorialBatch.findOneAndUpdate({ _id: b._id, open: true }, { $set: { state: p.done || p.failed ? "DONE" : "CANCELLED", note: "", finishedAt: new Date() }, $unset: { open: 1 } });
    if (b.total) await queue.log(`Batch finished: ${p.done} of ${b.total} done, ${p.drafts} drafts${p.failed ? `, ${p.failed} failed` : ""}.`);
  }
  return left;
}

// Starts the next cloud run of a batch, or says why not.
async function startGroup(batch, { adminId, now = Date.now(), force = false } = {}) {
  const waiting = await EditorialJob.find({ batch: batch._id, state: "QUEUED" }).sort({ priority: -1, createdAt: 1 }).lean();
  // Started by hand: a pause between two tries does not apply.
  const ready = force ? waiting : waiting.filter((j) => new Date(j.notBefore) <= new Date(now));
  if (!ready.length) return { idle: waiting.length ? "waiting for retries" : "nothing left in this batch" };
  const s = await queue.settings();
  const ahead = ready.slice(0, 30);
  const [group] = groupsOf(ahead, await weights(ahead), Math.min(5, batch.groupSize ?? 5, s.batchSize ?? 5));
  const only = group.jobs.map((j) => j._id);
  if (force) await EditorialJob.updateMany({ _id: { $in: only }, state: "QUEUED" }, { $set: { notBefore: new Date(0) } });
  const r = await queue.startRun({ preset: group.preset, trigger: batch.kind === "CAMPAIGN" ? "SCHEDULE" : "MANUAL", jobLimit: only.length, only, batch: batch._id, adminId });
  if (r.ok) await EditorialBatch.findByIdAndUpdate(batch._id, { $set: { note: "", ...(batch.startedAt ? {} : { startedAt: new Date() }) }, $inc: { runs: 1 } });
  return { ...r, blogs: only.length };
}

// Works out what a tap would do, without storing anything.
//   SELECTED  chosen waiting jobs (jobIds)      WAITING  the first waiting jobs, adds none
//   BLOGS     chosen blogs of the library (ids) NEXT     blogs nobody has started on
async function choose({ scope, count, jobIds, ids, action = "IMPROVE", preset }) {
  const s = await queue.settings();
  const want = Math.min(MAX_BATCH, Math.max(1, count ?? MAX_BATCH));
  const excluded = [];
  let jobs = [];
  if (scope === "WAITING" || scope === "SELECTED") {
    const waiting = await waitingJobs();
    const wanted = new Set(jobIds ?? []);
    jobs = scope === "WAITING" ? waiting.slice(0, want) : waiting.filter((j) => wanted.has(String(j._id))).slice(0, MAX_BATCH);
    if (scope === "SELECTED" && jobs.length < wanted.size) excluded.push({ why: "Not waiting any more, or part of another batch", count: wanted.size - jobs.length });
    if (scope === "WAITING" && waiting.length > jobs.length) excluded.push({ why: "Stays in the queue for later", count: waiting.length - jobs.length });
    jobs = jobs.map((j) => ({ ...j, preset: preset ?? j.preset }));
  } else {
    const { rows, archived, eligible } = await queue.campaignRows();
    let picked;
    if (scope === "NEXT") {
      picked = queue.inOrder(eligible, s.order, s).slice(0, want);
      const n = (is) => archived.filter(is).length;
      for (const [why, k] of [["In the queue already or being worked on", n((r) => ["QUEUED", "IN_PROGRESS"].includes(r.editorial))], ["Left out by you", n((r) => r.excluded && r.editorial === "NOT_STARTED")], ["Assessed already", n((r) => !["NOT_STARTED", "QUEUED", "IN_PROGRESS", "FAILED"].includes(r.editorial))], ["Failed earlier. Retry them in the Work Queue", n((r) => r.editorial === "FAILED")]]) if (k) excluded.push({ why, count: k });
    } else {
      const wanted = new Set(ids ?? []);
      const active = new Set((await EditorialJob.distinct("blog", { active: true })).map(String));
      const chosen = rows.filter((r) => wanted.has(r._id));
      const why = (r) => (active.has(r._id) ? "In the queue already or being worked on" : r.draft === "APPROVED" ? "An approved draft is waiting" : !["ARCHIVED", "PUBLISHED"].includes(r.statusGroup) && r.status !== "ADMIN_DRAFT" ? "Not an archived or published blog" : "");
      const reasons = chosen.reduce((m, r) => { const w = why(r); return w ? m.set(w, (m.get(w) ?? 0) + 1) : m; }, new Map());
      for (const [w, k] of reasons) excluded.push({ why: w, count: k });
      picked = chosen.filter((r) => !why(r));
      if (picked.length > MAX_BATCH) excluded.push({ why: `More than ${MAX_BATCH} in one batch`, count: picked.length - MAX_BATCH });
      picked = picked.slice(0, MAX_BATCH);
    }
    const act = (r) => (scope === "NEXT" && s.duplicatesFirst !== false && queue.overlaps(r) ? "MERGE_CHECK" : action);
    jobs = picked.map((r) => ({ blog: r._id, title: r.title, action: act(r), preset: preset ?? (r.preset && queue.presetInfo(s, r.preset).available ? r.preset : s.preset) }));
  }
  const groups = groupsOf(jobs, await weights(jobs), Math.min(5, s.batchSize ?? 5));
  return { s, jobs, groups, excluded };
}

// Average working time per blog over real work, or null while there is too little of it.
async function measured(preset) {
  const done = await EditorialJob.find({ state: "DONE", ...isWork, ...(preset ? { preset } : {}) }).sort({ finishedAt: -1 }).limit(100).select("startedAt finishedAt").lean();
  const m = done.filter((j) => j.startedAt && j.finishedAt).map((j) => (new Date(j.finishedAt) - new Date(j.startedAt)) / MINUTE);
  return m.length >= 3 ? m.reduce((a, b) => a + b, 0) / m.length : null;
}

async function previewBatch(input) {
  const { s, jobs, groups, excluded } = await choose(input);
  const presets = [...new Set(jobs.map((j) => j.preset))].map((p) => { const i = queue.presetInfo(s, p); return { id: p, label: i.label, model: i.model, effort: i.effort, available: i.available, count: jobs.filter((j) => j.preset === p).length }; });
  const each = await measured(presets.length === 1 ? presets[0].id : null) ?? await measured();
  return {
    count: jobs.length, runs: groups.length, presets, excluded, sample: jobs.slice(0, 50).map((j) => j.title),
    // Working time, plus about half a tick of waiting between two runs.
    minutes: each === null || !jobs.length ? null : Math.round(jobs.length * each + (groups.length - 1) * (TICK / MINUTE / 2)), measured: each !== null,
    onlyCompared: jobs.filter((j) => j.action === "MERGE_CHECK").length,
  };
}

async function createBatch({ adminId, options, paragraph, start = true, ...input }) {
  const { s, jobs, excluded } = await choose(input);
  if (!jobs.length) return { ok: false, code: "nothing_to_do", message: input.scope === "WAITING" ? "No blog is waiting. Add blogs first." : input.scope === "SELECTED" ? "None of the selected blogs is waiting any more." : "There is no blog to work on." };
  const off = [...new Set(jobs.map((j) => j.preset))].map((p) => queue.presetInfo(s, p)).find((p) => !p.available);
  if (off) return { ok: false, code: "preset_unavailable", message: off.billed ? "This model is billed separately, so it is blocked." : `${off.label} is not connected yet. Connect its cloud task first.` };
  const existing = Boolean(jobs[0]._id);
  const batch = await EditorialBatch.create({
    kind: "MANUAL", state: "PREPARING", open: true, items: existing ? [] : jobs.map((j) => ({ blog: oid(j.blog), action: j.action, preset: j.preset })), options: cleanOptions(options ?? s.options),
    total: jobs.length, groupSize: 5, runs: 0, note: "", createdAt: new Date(), ...by(adminId),
  });
  let total = 0;
  if (existing) {
    // Only jobs that still wait and belong to nobody else join; the count says how many did.
    for (const j of jobs) if (await EditorialJob.findOneAndUpdate({ _id: j._id, state: "QUEUED" }, { $set: { batch: batch._id, preset: j.preset } }, { new: true }).lean()) total += 1;
    await EditorialBatch.findByIdAndUpdate(batch._id, { $set: { state: "ACTIVE", total } });
  } else {
    ({ total } = await fill(batch));
    if (paragraph) await EditorialJob.updateMany({ batch: batch._id }, { $set: { paragraph: String(paragraph).slice(0, 4000) } });
  }
  await queue.log(`A batch of ${plural(total)} was confirmed.`);
  const run = start && total ? await kick(await EditorialBatch.findById(batch._id).lean(), adminId) : null;
  return { ok: true, batch: String(batch._id), total, excluded, run, message: `${plural(total)} confirmed. ${afterStart(run)}` };
}
const afterStart = (run) => (run?.ok ? `Claude accepted the start of the next ${plural(run.blogs)}. The rest follows by itself, also with your phone off.`
  : run?.code === "already_running" ? "Another run is in progress. This batch starts after it."
    : run?.code === "start_refused" ? `Not started yet: ${run.message}` : "It starts with the next check, within ten minutes.");

// Start by hand: at once, whatever pause the scheduler keeps.
async function kick(batch, adminId) {
  await queue.recover();
  if (batch.state === "PAUSED") await EditorialBatch.findOneAndUpdate({ _id: batch._id, state: "PAUSED" }, { $set: { state: "ACTIVE", note: "" } });
  return startGroup(batch, { adminId, force: true });
}

const BATCH_ACTIONS = {
  async pause(b) {
    const r = await EditorialBatch.findOneAndUpdate({ _id: b._id, state: "ACTIVE" }, { $set: { state: "PAUSED", note: "Paused by you." } }, { new: true }).lean();
    return r ? { message: "Paused. The blog in progress is finished first." } : { status: 409, message: "This batch is not running." };
  },
  async resume(b, adminId) {
    if (!b.open) return { status: 409, message: "This batch is finished." };
    const run = await kick(b, adminId);
    return { message: `Resumed. ${afterStart(run)}` };
  },
  async cancel(b) {
    const n = await cancelJobs(await EditorialJob.find({ batch: b._id, state: "QUEUED" }).lean());
    await sweep((await openBatches()).filter((x) => String(x._id) === String(b._id)));
    return { message: `${n} waiting ${n === 1 ? "blog" : "blogs"} cancelled. Finished drafts are kept.` };
  },
  // Failed and cancelled blogs of this batch, none that is done.
  async retry(b, adminId) {
    const jobs = await EditorialJob.find({ batch: b._id, state: { $in: ["FAILED", "CANCELLED"] } }).lean();
    let n = 0;
    for (const j of jobs) if ((await requeue(j, { batch: b._id })) === true) n += 1;
    if (!n && !(await EditorialJob.countDocuments({ batch: b._id, state: "QUEUED" }))) return { status: 409, message: "Every blog of this batch is finished." };
    await EditorialBatch.findByIdAndUpdate(b._id, { $set: { state: "ACTIVE", open: true, note: "" }, $unset: { finishedAt: 1 } });
    const run = await kick({ ...b, state: "ACTIVE" }, adminId);
    return { message: `${n} ${n === 1 ? "blog is" : "blogs are"} back in the batch. ${afterStart(run)}` };
  },
};

// ── Single jobs ──────────────────────────────────────────────────────────────
async function cancelJob(job) {
  const done = await EditorialJob.findOneAndUpdate({ _id: job._id, state: "QUEUED" }, { $set: { state: "CANCELLED", finishedAt: new Date() }, $unset: { active: 1 } }, { new: true }).lean();
  if (!done) return false;
  const back = job.previousStatus && !["QUEUED", "IN_PROGRESS", "WORKING"].includes(job.previousStatus) ? job.previousStatus : queue.isTopicJob(job) ? "SHORTLISTED" : "NOT_STARTED";
  await queue.setJobStatus(job, back);
  return true;
}
async function cancelJobs(jobs) { let n = 0; for (const j of jobs) if (await cancelJob(j)) n += 1; return n; }
async function requeue(job, { batch } = {}) {
  try {
    const done = await EditorialJob.findOneAndUpdate(
      { _id: job._id, state: { $in: ["FAILED", "CANCELLED"] } },
      { $set: { state: "QUEUED", active: true, attempts: 0, rejected: 0, error: "", notBefore: new Date(0), ...(batch ? { batch } : {}) }, $unset: { finishedAt: 1, run: 1, ...(batch ? {} : { batch: 1 }) } }, { new: true },
    ).lean();
    if (done) await queue.setJobStatus(job, "QUEUED");
    return Boolean(done);
  } catch (e) {
    if (e?.code === 11000) return "exists";
    throw e;
  }
}

// ── The campaign ─────────────────────────────────────────────────────────────
const settled = (r) => !["NOT_STARTED", "QUEUED", "IN_PROGRESS", "FAILED"].includes(r.editorial);

// What counts for the campaign: archived blogs, each once, whoever started the work.
async function campaignNumbers({ archived }) {
  const own = new Set(archived.map((r) => r._id));
  const today = dayOf(Date.now());
  const [done, open] = await Promise.all([
    EditorialJob.find({ state: "DONE", day: today, ...isWork }).select("blog previousStatus").lean(),
    EditorialJob.find({ active: true, batch: { $exists: true }, ...isWork }).select("blog").lean(),
  ]);
  const doneToday = new Set(done.filter((j) => own.has(String(j.blog)) && ["NOT_STARTED", "FAILED", undefined].includes(j.previousStatus)).map((j) => String(j.blog)));
  return {
    // Not assessed yet and not left out. Failed ones wait for a person and are shown apart.
    left: archived.filter((r) => ["NOT_STARTED", "QUEUED", "IN_PROGRESS"].includes(r.editorial) && !r.excluded && (!r.draft || r.editorial !== "NOT_STARTED")).length,
    doneToday: doneToday.size,
    promised: open.filter((j) => own.has(String(j.blog)) && !doneToday.has(String(j.blog))).length,
  };
}

function targetToday(c, startedAt, numbers, now = Date.now()) {
  const { last } = plan.windowOf(c, startedAt);
  const days = plan.eligibleDays(c, dayOf(now), last);
  return days[0] === dayOf(now) ? plan.dayTarget(c, numbers.left + numbers.doneToday, days.length) : 0;
}

// The slot that is due now, if nobody has used it yet.
async function dueSlot(s, now) {
  const c = plan.configOf(s);
  const slot = plan.currentSlot(c, { now, startedAt: s.campaignStartedAt });
  const extra = s.startNow ? { id: `${dayOf(now)}-start-${+new Date(now)}`, day: dayOf(now), index: 0, at: new Date(now), extra: true } : null;
  for (const x of [extra, slot]) if (x && (x.extra || !(await EditorialBatch.findOne({ slotId: x.id }).select("_id").lean()))) return x;
  return null;
}

async function openSlot(s, slot, now) {
  const c = plan.configOf(s);
  const data = await queue.campaignRows();
  const numbers = await campaignNumbers(data);
  const target = targetToday(c, s.campaignStartedAt, numbers, now);
  const waiting = await waitingJobs();
  const mine = new Set(data.archived.map((r) => r._id));
  const queued = waiting.filter((j) => mine.has(String(j.blog)));
  if (!data.eligible.length && !queued.length) {
    if (numbers.promised) return { idle: "the last blogs are being worked on" };
    await queue.patch({ state: "COMPLETED", startNow: false, campaignFinishedAt: new Date(), stateNote: "Every archived blog has been worked on." });
    await queue.log("The campaign is complete: no archived blog is left to work on.");
    return { idle: "completed" };
  }
  const share = plan.shares(target, c.slots.length)[slot.index];
  const count = Math.max(0, Math.min(slot.extra ? Math.max(...plan.shares(target, c.slots.length)) : share, target - numbers.doneToday - numbers.promised));
  // Blogs that already wait come first, so work ordered by hand is part of the day's number.
  const old = queued.slice(0, count);
  const wish = (r) => (r.preset && queue.presetInfo(s, r.preset).available ? r.preset : s.preset);
  const fresh = queue.inOrder(data.eligible, s.order, s).slice(0, count - old.length);
  const items = fresh.map((r) => ({ blog: oid(r._id), action: s.duplicatesFirst !== false && queue.overlaps(r) ? "MERGE_CHECK" : "IMPROVE", preset: wish(r) }));
  let batch;
  try {
    // A slot with nothing to do is recorded as well, so it is worked out only once.
    batch = await EditorialBatch.create({ kind: "CAMPAIGN", slotId: slot.id, day: slot.day, state: count ? "PREPARING" : "DONE", ...(count ? { open: true } : { finishedAt: new Date(), note: "The day's number was reached." }), items, options: cleanOptions(s.options), total: count, groupSize: 5, runs: 0, createdAt: new Date() });
  } catch (e) {
    if (e?.code === 11000) return { idle: "this slot is taken" };
    throw e;
  }
  const kept = Object.entries(s.dayTargets ?? {}).sort(([a], [b]) => (a < b ? 1 : -1)).filter(([d]) => d !== slot.day).slice(0, 119);
  await queue.patch({ startNow: false, dayTargets: Object.fromEntries([...kept, [slot.day, target]]) });
  if (!count) return { idle: "daily target reached" };
  for (const j of old) await EditorialJob.findOneAndUpdate({ _id: j._id, state: "QUEUED" }, { $set: { batch: batch._id } });
  await fill(batch);
  await queue.log(`Campaign slot ${slot.extra ? "started by hand" : timeOf(slot.at)}: ${plural(count)} of today's ${target}.`);
  return { batch: await EditorialBatch.findById(batch._id).lean() };
}

async function campaignStep(s, open, now) {
  if (s.state !== "RUNNING") return { idle: s.state.toLowerCase() };
  if (new Date(s.campaignStartedAt ?? 0) > new Date(now)) return { idle: "campaign has not begun" };
  // One slot at a time: an unfinished one goes on, over midnight too, before the next opens.
  const running = open.find((b) => b.kind === "CAMPAIGN" && b.state === "ACTIVE");
  if (running) return startGroup(running, { now });
  const c = plan.configOf(s);
  if (dayOf(now) > plan.windowOf(c, s.campaignStartedAt).last) {
    const { left } = await campaignNumbers(await queue.campaignRows());
    const note = left ? `The ${c.days} days are over and ${plural(left)} ${left === 1 ? "is" : "are"} left. Start again with more days to go on.` : "Every archived blog has been worked on.";
    await queue.patch({ state: left ? "PAUSED" : "COMPLETED", campaignFinishedAt: new Date(), stateNote: note });
    await queue.log(note);
    return { idle: "campaign period is over" };
  }
  const slot = await dueSlot(s, now);
  if (!slot) return { idle: "next slot has not come" };
  const r = await openSlot(s, slot, now);
  return r.batch ? startGroup(r.batch, { now }) : r;
}

// Called every ten minutes. Costs nothing on Claude while there is nothing to do.
async function tick(now = Date.now()) {
  await queue.recover();
  const s = await queue.settings();
  await queue.patch({ lastTickAt: new Date(now) });
  const open = await sweep(await openBatches());
  if (await EditorialRun.findOne({ active: true }).select("_id").lean()) return { idle: "run in progress" };
  if (s.waitUntil && new Date(s.waitUntil) > new Date(now)) return { idle: "waiting after a refused start" };
  // What the owner confirmed by hand goes first, oldest first.
  for (const b of open) {
    if (b.kind === "CAMPAIGN" || b.state !== "ACTIVE") continue;
    const r = await startGroup(b, { now });
    if (!r.idle) return r;
  }
  return campaignStep(s, open, now);
}

// ── What happens next, for the dashboard ─────────────────────────────────────
// The configured times and the next real start are two different things: a slot is only
// noticed by a check, and a check starts nothing while something else is in the way.
async function outlook(s, run, open, now = Date.now()) {
  const last = +new Date(s.lastTickAt ?? 0);
  const check = now - last < 2.5 * TICK ? Math.max(last + TICK, now) : null; // unknown when the scheduler has been silent
  const base = { nextCheckAt: check && new Date(check), slotAt: null };
  const at = (t) => (check === null ? null : new Date(t <= check ? check : check + Math.ceil((t - check) / TICK) * TICK));
  const wait = +new Date(s.waitUntil ?? 0) > now ? +new Date(s.waitUntil) : 0;
  const manual = open.find((b) => b.kind !== "CAMPAIGN" && b.state === "ACTIVE");
  const on = s.state === "RUNNING";
  if (on && s.campaignStartedAt) base.slotAt = plan.nextSlot(plan.configOf(s), { now, startedAt: s.campaignStartedAt });
  if (run) return { ...base, startsAt: null, reason: manual || on ? "The next group starts with the first check after this run ends." : "Nothing follows after this run." };
  if (wait && (manual || on)) return { ...base, startsAt: at(wait), reason: "Claude refused the last start, usually because the plan limit is reached. It is tried again after this pause." };
  if (manual) return { ...base, startsAt: at(now), reason: "The next group of your batch starts with the next check." };
  if (!on) return { ...base, startsAt: null, reason: open.some((b) => b.state === "PAUSED") ? "Your batch is paused. Nothing starts by itself." : s.state === "COMPLETED" ? "The campaign is finished." : "Automation is off. Nothing starts by itself." };
  if (open.some((b) => b.kind === "CAMPAIGN")) return { ...base, startsAt: at(now), reason: "The campaign goes on with the next check." };
  if (+new Date(s.campaignStartedAt) <= now && (await dueSlot(s, now))) return { ...base, startsAt: at(now), reason: "A time slot is due. It starts with the next check." };
  return base.slotAt ? { ...base, startsAt: at(+base.slotAt), reason: "Waiting for the next time slot." } : { ...base, startsAt: null, reason: "No time slot is left in the campaign." };
}

// The campaign as it would run, for the preview before Start and for the settings.
async function previewCampaign(input, { now = Date.now(), data } = {}) {
  const s = await queue.settings();
  const c = plan.configOf({ ...s, ...input });
  const startNow = input.startNow === true;
  const startedAt = !input.startDate && s.state === "RUNNING" && s.campaignStartedAt ? s.campaignStartedAt : plan.beginning(c, { startDate: input.startDate, now, startNow });
  const n = await campaignNumbers(data ?? await queue.campaignRows());
  const cal = plan.calendar(c, { left: n.left - n.promised, startedAt, now, startNow });
  const each = await measured(input.preset ?? s.preset) ?? await measured();
  const warnings = [];
  if (cal.unplaced) warnings.push(`${plural(cal.unplaced)} would be left at the end: ${c.cap} a day is too few for these days. Allow more a day, more weekdays or a longer campaign.`);
  if (each !== null) {
    const most = Math.max(0, ...cal.days.flatMap((d) => d.slots.map((x) => x.count)));
    const needs = most * each + (Math.ceil(most / 5) - 1) * (TICK / MINUTE / 2);
    const minutes = c.slots.map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
    const gap = Math.min(...minutes.map((m, i) => (i + 1 < minutes.length ? minutes[i + 1] : minutes[0] + 1440) - m));
    if (needs > gap) warnings.push(`One slot takes about ${Math.round(needs / 6) / 10} hours at the measured speed, longer than the ${Math.round(gap / 6) / 10} hours to the next one. Use more slots or fewer blogs a day.`);
  }
  return { config: c, left: n.left, inBatches: n.promised, ...cal, warnings, minutesPerBlog: each };
}

module.exports = {
  tick, outlook, choose, previewBatch, createBatch, kick, startGroup, openBatches, progressOf, waitingJobs, sweep, BATCH_ACTIONS, cancelJob, cancelJobs, requeue,
  campaignNumbers, targetToday, previewCampaign, measured, settled, groupsOf, weigh, MAX_BATCH, TICK, isWork, plural,
};
