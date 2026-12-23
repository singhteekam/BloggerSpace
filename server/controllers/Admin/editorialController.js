// /api/admin/editorial — the owner's controls for the private editorial queue.
// Behind adminMiddleware. Nothing here publishes; see publishBatchController for that.
const mongoose = require("mongoose");
const Blog = require("../../models/Blog");
const EditorialJob = require("../../models/EditorialJob");
const EditorialRun = require("../../models/EditorialRun");
const EditorialEvent = require("../../models/EditorialEvent");
const queue = require("../../services/editorialQueue");
const secrets = require("../../utils/editorialSecrets");
const { parseTrigger } = require("../../services/claudeTask");
const { PRESETS, BILLED_SEPARATELY, ACTIONS, CHOICES, FLAGS, cleanOptions, EDITORIAL_STATUSES } = require("../../utils/editorialRules");

const wrap = (name, fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    console.error(`editorial ${name} failed:`, error);
    res.status(500).json({ error: "editorial_failed", message: "Something went wrong. No article was changed." });
  }
};
const bad = (res, message, code = "invalid_request", status = 400) => res.status(status).json({ error: code, message });
const isId = (v) => typeof v === "string" && /^[0-9a-f]{24}$/i.test(v);
const int = (v, low, high) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= low && n <= high ? n : null; };
const presetName = (v) => (Object.hasOwn(PRESETS, v) ? v : null);
const toId = (id) => new mongoose.Types.ObjectId(id);

const names = Object.fromEntries(Object.entries(ACTIONS).map(([k, [label]]) => [k, label]));

// ── Everything the studio shows at once ──────────────────────────────────────
exports.state = wrap("state", async (_req, res) => {
  const s = await queue.settings();
  const { archived, eligible } = await queue.campaignRows();
  const today = queue.localTime(s.timezone);
  const [states, run, lastDone, recent, runs] = await Promise.all([
    Promise.all(["QUEUED", "IN_PROGRESS", "FAILED"].map((state) => EditorialJob.countDocuments({ state }))),
    EditorialRun.findOne({ active: true }).lean(),
    EditorialJob.findOne({ state: "DONE" }).sort({ finishedAt: -1 }).lean(),
    EditorialJob.find({ state: "DONE" }).sort({ finishedAt: -1 }).limit(300).select("startedAt finishedAt preset day").lean(),
    EditorialRun.find({ state: { $in: ["FINISHED", "FAILED"] } }).sort({ startedAt: -1 }).limit(20).lean(),
  ]);
  const current = run ? await EditorialJob.findOne({ run: run._id, state: "IN_PROGRESS" }).lean() : null;

  const status = (list) => archived.filter((r) => list.includes(r.editorial)).length;
  const progress = {
    total: archived.length,
    remaining: archived.filter((r) => ["NOT_STARTED", "QUEUED", "IN_PROGRESS"].includes(r.editorial)).length,
    improved: status(["AI_IMPROVED", "READY_FOR_REVIEW", "APPROVED"]),
    partlyImproved: status(["NEEDS_ATTENTION"]),
    duplicates: status(["DUPLICATE"]),
    mergeCandidates: status(["MERGE_SUGGESTED"]),
    needsAuthor: status(["AUTHOR_APPROVAL_REQUIRED"]),
    technicalReview: status(["TECHNICAL_REVIEW"]),
    unsuitable: status(["KEEP_ARCHIVED"]),
    failed: status(["FAILED"]),
    approved: status(["APPROVED"]),
  };
  progress.assessed = progress.total - progress.remaining - progress.failed;

  // Average over real work only. No estimate is shown before there is something to measure.
  const minutes = (list) => { const m = list.filter((j) => j.startedAt && j.finishedAt).map((j) => (new Date(j.finishedAt) - new Date(j.startedAt)) / 60000); return m.length ? m.reduce((a, b) => a + b, 0) / m.length : null; };
  const perDay = recent.reduce((m, j) => m.set(j.day, (m.get(j.day) ?? 0) + 1), new Map());
  const fullDays = [...perDay].filter(([d]) => d !== today.day).slice(0, 5).map(([, n]) => n);
  const rate = fullDays.length ? fullDays.reduce((a, b) => a + b, 0) / fullDays.length : null;
  const c = queue.campaignDay(s);
  const target = queue.dailyTarget(s, progress.remaining);
  const waiting = s.waitUntil && new Date(s.waitUntil) > new Date();
  const lastRun = runs[0];

  res.json({
    settings: {
      state: s.state, stateNote: s.stateNote, preset: s.preset, options: cleanOptions(s.options), batchSize: s.batchSize, autoTarget: s.autoTarget, dailyTarget: s.dailyTarget,
      order: s.order, timezone: s.timezone, hours: s.hours, weekends: s.weekends, campaignDays: s.campaignDays, savedPresets: s.savedPresets ?? [],
    },
    presets: Object.keys(PRESETS).map((p) => ({ ...queue.presetInfo(s, p), averageMinutes: minutes(recent.filter((j) => j.preset === p)) })),
    ready: secrets.ready(),
    status: run ? "WORKING" : s.state !== "RUNNING" ? s.state : waiting ? "WAITING" : "IDLE",
    waitUntil: waiting ? s.waitUntil : null,
    insideHours: queue.insideHours(s),
    worker: {
      health: run ? (run.firstContactAt ? "ONLINE" : "STARTING") : !lastRun ? "NEVER_RUN" : lastRun.state === "FAILED" ? "LAST_RUN_FAILED" : "READY",
      lastContactAt: run?.lastContactAt ?? lastRun?.lastContactAt ?? null, schedulerAt: s.lastTickAt ?? null, lastError: lastRun?.state === "FAILED" ? lastRun.error : "",
    },
    run: run && { _id: run._id, preset: run.preset, trigger: run.trigger, startedAt: run.startedAt, jobLimit: run.jobLimit, claimed: run.claimed, done: run.done, failed: run.failed, sessionUrl: run.sessionUrl, stopRequested: run.stopRequested },
    current: current && { _id: current._id, blog: current.blog, title: current.title, action: names[current.action], stage: current.stage, startedAt: current.startedAt },
    queue: { queued: states[0], running: states[1], failed: states[2] },
    progress,
    campaign: {
      startedAt: s.campaignStartedAt ?? null, day: c.day, daysLeft: s.campaignStartedAt ? c.left : s.campaignDays, dailyTarget: target,
      doneToday: await EditorialJob.countDocuments({ day: today.day, state: "DONE" }),
      percent: progress.total ? Math.round(((progress.total - progress.remaining) / progress.total) * 1000) / 10 : 0,
      ratePerDay: rate, projectedDays: rate ? Math.ceil(progress.remaining / rate) : null,
    },
    averageMinutes: minutes(recent),
    lastSuccessAt: lastDone?.finishedAt ?? null,
    eligible: eligible.length,
    choices: { actions: names, ...CHOICES, flags: Object.fromEntries(Object.entries(FLAGS).map(([k, [l]]) => [k, l])) },
  });
});

// ── Settings ─────────────────────────────────────────────────────────────────
exports.saveSettings = wrap("saveSettings", async (req, res) => {
  const b = req.body ?? {};
  const $set = {};
  const number = (key, low, high) => {
    if (b[key] === undefined) return true;
    const n = int(b[key], low, high);
    if (n === null) return false;
    $set[key] = n;
    return true;
  };
  if (!number("batchSize", 1, 10)) return bad(res, "Batch size must be between 1 and 10.");
  if (!number("dailyTarget", 1, 300)) return bad(res, "The daily target must be between 1 and 300.");
  if (!number("campaignDays", 1, 365)) return bad(res, "Campaign length must be between 1 and 365 days.");
  if (b.preset !== undefined) { if (!presetName(b.preset)) return bad(res, "Unknown preset."); $set.preset = b.preset; }
  if (b.options !== undefined) $set.options = cleanOptions(b.options);
  for (const k of ["autoTarget", "weekends"]) if (typeof b[k] === "boolean") $set[k] = b[k];
  if (b.order !== undefined) { if (!["VIEWS", "NEWEST", "IMPROVE_FIRST"].includes(b.order)) return bad(res, "Unknown order."); $set.order = b.order; }
  if (b.timezone !== undefined) {
    try { new Intl.DateTimeFormat("en", { timeZone: String(b.timezone) }); } catch { return bad(res, "Unknown time zone."); }
    $set.timezone = String(b.timezone);
  }
  if (b.hours !== undefined) {
    const from = int(b.hours?.from, 0, 23); const to = int(b.hours?.to, 0, 24);
    if (from === null || to === null) return bad(res, "Working hours must be whole hours.");
    $set.hours = { from, to };
  }
  await queue.settings();
  await queue.patch($set);
  res.json({ message: "Saved." });
});

exports.savePreset = wrap("savePreset", async (req, res) => {
  const name = String(req.body?.name ?? "").trim().slice(0, 40);
  if (!name || !presetName(req.body?.preset)) return bad(res, "Give the preset a name and choose a model.");
  const s = await queue.settings();
  const others = (s.savedPresets ?? []).filter((p) => p.name.toLowerCase() !== name.toLowerCase());
  if (others.length >= 20) return bad(res, "Up to 20 presets can be saved.");
  await queue.patch({ savedPresets: [...others, { id: secrets.newTicket().slice(0, 10), name, preset: req.body.preset, options: cleanOptions(req.body.options) }] });
  res.json({ message: `Preset "${name}" saved.` });
});
exports.deletePreset = wrap("deletePreset", async (req, res) => {
  const s = await queue.settings();
  await queue.patch({ savedPresets: (s.savedPresets ?? []).filter((p) => p.id !== req.params.id) });
  res.json({ message: "Preset removed." });
});

// ── Connection to the cloud tasks ────────────────────────────────────────────
exports.connect = wrap("connect", async (req, res) => {
  const preset = presetName(req.params.preset);
  if (!preset) return bad(res, "Unknown preset.", "not_found", 404);
  if (!secrets.ready()) return bad(res, "The server has no EDITORIAL_TOKEN_KEY yet, so a token cannot be stored safely.", "key_missing", 409);
  const parsed = parseTrigger(req.body ?? {});
  if (parsed.error) return bad(res, parsed.error);
  const custom = {};
  if (preset === "CUSTOM") {
    Object.assign(custom, { label: String(req.body.label ?? "Custom").trim().slice(0, 40) || "Custom", aiModel: String(req.body.model ?? "").trim().slice(0, 40), effort: String(req.body.effort ?? "").trim().slice(0, 20) });
    if (!custom.aiModel) return bad(res, "Write which model the cloud task uses.");
    if (BILLED_SEPARATELY.test(custom.aiModel)) return bad(res, "This model can be billed to usage credits, so it is blocked.", "billed_separately", 409);
  }
  await queue.settings();
  await queue.patch({ [`triggers.${preset}`]: { routineId: parsed.routineId, token: secrets.seal(parsed.token), addedAt: new Date(), lastError: "", ...custom } });
  await queue.log(`${PRESETS[preset].label} was connected to its cloud task.`);
  res.json({ message: `${custom.label ?? PRESETS[preset].label} is connected.` });
});
exports.disconnect = wrap("disconnect", async (req, res) => {
  const preset = presetName(req.params.preset);
  if (!preset) return bad(res, "Unknown preset.", "not_found", 404);
  await queue.settings();
  await queue.patch({ [`triggers.${preset}`]: null });
  await queue.log(`${PRESETS[preset].label} was disconnected.`);
  res.json({ message: "Disconnected. Delete the token on claude.ai as well." });
});

// ── Controls ─────────────────────────────────────────────────────────────────
const CONTROLS = {
  async start(s) {
    const info = queue.presetInfo(s, s.preset);
    if (!info.available) return { status: 409, message: `${info.label} is not connected yet. Connect its cloud task first.` };
    const fresh = !s.campaignStartedAt || s.state === "COMPLETED";
    await queue.patch({ state: "RUNNING", stateNote: "", waitUntil: null, failedStarts: 0, ...(fresh ? { campaignStartedAt: new Date(), campaignFinishedAt: null } : {}) });
    return { message: fresh ? "Automation started. The first run begins within a few minutes." : "Automation resumed." };
  },
  async pause() {
    await queue.patch({ state: "PAUSED", stateNote: "" });
    return { message: "Paused. The article in progress is finished first." };
  },
  async stopRun() {
    const run = await EditorialRun.findOneAndUpdate({ active: true }, { $set: { stopRequested: true } }, { new: true }).lean();
    return run ? { message: "The run stops after the current article." } : { status: 409, message: "Nothing is running." };
  },
  async retryFailed() {
    const failed = await EditorialJob.find({ state: "FAILED" }).lean();
    let n = 0;
    for (const j of failed) if ((await retry(j)) === true) n += 1;
    return { message: `${n} articles are back in the queue.` };
  },
  async cancelPending() {
    const jobs = await EditorialJob.find({ state: "QUEUED" }).lean();
    let n = 0;
    for (const j of jobs) if (await cancel(j)) n += 1;
    return { message: `${n} waiting jobs cancelled.` };
  },
};
CONTROLS.resume = CONTROLS.start;

exports.control = wrap("control", async (req, res) => {
  const action = Object.hasOwn(CONTROLS, req.params.action) ? CONTROLS[req.params.action] : null;
  if (!action) return bad(res, "Unknown action.", "not_found", 404);
  const { status = 200, message } = await action(await queue.settings());
  if (status === 200) await queue.log(message);
  res.status(status).json(status === 200 ? { message } : { error: "not_possible", message });
});

async function cancel(job) {
  const done = await EditorialJob.findOneAndUpdate({ _id: job._id, state: "QUEUED" }, { $set: { state: "CANCELLED", finishedAt: new Date() }, $unset: { active: 1 } }, { new: true }).lean();
  if (done) await queue.setStatus(job.blog, "NOT_STARTED");
  return Boolean(done);
}
async function retry(job) {
  try {
    const done = await EditorialJob.findOneAndUpdate({ _id: job._id, state: "FAILED" }, { $set: { state: "QUEUED", active: true, attempts: 0, rejected: 0, error: "", notBefore: new Date(0) }, $unset: { finishedAt: 1, run: 1 } }, { new: true }).lean();
    if (done) await queue.setStatus(job.blog, "QUEUED");
    return Boolean(done);
  } catch (e) {
    if (e?.code === 11000) return "exists";
    throw e;
  }
}

// ── Queue ────────────────────────────────────────────────────────────────────
// ids: chosen articles. next: the next N of the campaign order. all: every eligible one.
exports.addJobs = wrap("addJobs", async (req, res) => {
  const b = req.body ?? {};
  const s = await queue.settings();
  const preset = b.preset === undefined ? s.preset : presetName(b.preset);
  if (!preset) return bad(res, "Unknown preset.");
  const action = b.action ?? "IMPROVE";
  if (!Object.hasOwn(ACTIONS, action)) return bad(res, "Unknown action.");
  if (action === "PARAGRAPH" && String(b.paragraph ?? "").trim().length < 20) return bad(res, "Select or paste the passage first (at least 20 characters).");
  let ids = (Array.isArray(b.ids) ? b.ids : []).filter(isId).slice(0, 2000);
  if (b.next !== undefined || b.all === true) {
    const { eligible } = await queue.campaignRows();
    const n = b.all === true ? eligible.length : int(b.next, 1, 100);
    if (n === null) return bad(res, "Choose between 1 and 100 articles.");
    ids = queue.inOrder(eligible, s.order).slice(0, n).map((r) => r._id);
  }
  if (!ids.length) return bad(res, "There is no article to add.", "nothing_to_do", 409);
  const r = await queue.enqueue({ ids, action, preset, options: b.options ?? s.options, paragraph: b.paragraph, source: "MANUAL", priority: int(b.priority, 0, 100) ?? 10, adminId: req.query.userId });
  if (r.added) await queue.log(`${r.added} ${r.added === 1 ? "article" : "articles"} added to the queue: ${names[action].toLowerCase()}.`);
  let run = null;
  if (b.startNow === true && r.added) run = await queue.startRun({ preset, trigger: "MANUAL", jobLimit: Math.min(10, r.added), adminId: req.query.userId });
  const started = run?.ok ? " Claude is starting now." : run ? ` Not started yet: ${run.message}` : "";
  res.json({ message: `${r.added} added to the queue${r.skipped.length ? `, ${r.skipped.length} skipped` : ""}.${started}`, ...r, run });
});

exports.runNow = wrap("runNow", async (req, res) => {
  const s = await queue.settings();
  const preset = req.body?.preset === undefined ? s.preset : presetName(req.body.preset);
  if (!preset) return bad(res, "Unknown preset.");
  await queue.recover();
  const waiting = await EditorialJob.countDocuments({ state: "QUEUED", preset });
  if (!waiting) return bad(res, "Nothing is waiting for this preset. Add articles first.", "nothing_to_do", 409);
  const r = await queue.startRun({ preset, trigger: "MANUAL", jobLimit: Math.min(waiting, int(req.body?.count, 1, 10) ?? s.batchSize), adminId: req.query.userId });
  if (!r.ok) return bad(res, r.message, r.code, 409);
  res.json({ message: "Claude is starting. The first progress appears in about a minute.", ...r });
});

exports.jobs = wrap("jobs", async (req, res) => {
  const filter = {};
  if (EditorialJob.STATES.includes(req.query.state)) filter.state = req.query.state;
  if (isId(req.query.blog)) filter.blog = toId(req.query.blog);
  const limit = 25;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const [jobs, total] = await Promise.all([
    EditorialJob.find(filter).sort(["QUEUED"].includes(filter.state) ? { priority: -1, createdAt: 1 } : { createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    EditorialJob.countDocuments(filter),
  ]);
  res.json({ jobs: jobs.map((j) => ({ ...j, actionLabel: names[j.action] ?? j.action })), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

exports.updateJob = wrap("updateJob", async (req, res) => {
  const job = isId(req.params.id) ? await EditorialJob.findById(req.params.id).lean() : null;
  if (!job) return bad(res, "Job not found.", "not_found", 404);
  const { action } = req.body ?? {};
  if (action === "cancel") return (await cancel(job)) ? res.json({ message: "Cancelled." }) : bad(res, "Only a waiting job can be cancelled.", "not_possible", 409);
  if (action === "retry") {
    const r = await retry(job);
    return r === true ? res.json({ message: "Back in the queue." }) : bad(res, r === "exists" ? "This article is already in the queue." : "Only a failed job can be retried.", "not_possible", 409);
  }
  const priority = int(req.body?.priority, 0, 100);
  if (priority === null) return bad(res, "Priority must be between 0 and 100.");
  await EditorialJob.findByIdAndUpdate(job._id, { $set: { priority } });
  res.json({ message: "Priority changed." });
});

exports.runs = wrap("runs", async (_req, res) => res.json(await EditorialRun.find({}).sort({ startedAt: -1 }).limit(40).lean()));
exports.events = wrap("events", async (_req, res) => res.json(await EditorialEvent.find({}).sort({ at: -1 }).limit(100).lean()));

// A person decides where an article stands, for example "keep archived".
exports.setArticleStatus = wrap("setArticleStatus", async (req, res) => {
  const { status, note } = req.body ?? {};
  // Queue states and APPROVED are set by the queue and by approving a draft.
  const allowed = EDITORIAL_STATUSES.filter((x) => !["QUEUED", "IN_PROGRESS", "APPROVED", "FAILED"].includes(x));
  if (!isId(req.params.id) || !(await Blog.findById(req.params.id).select("_id").lean())) return bad(res, "Article not found.", "not_found", 404);
  if (!allowed.includes(status)) return bad(res, "Unknown editorial status.");
  if (await EditorialJob.findOne({ blog: toId(req.params.id), active: true }).select("_id").lean()) return bad(res, "This article is in the queue. Cancel the job first.", "in_queue", 409);
  await queue.setStatus(toId(req.params.id), status, { note: String(note ?? "").trim().slice(0, 1000), by: toId(req.query.userId) });
  res.json({ message: "Editorial status saved. Visitors see no change." });
});
