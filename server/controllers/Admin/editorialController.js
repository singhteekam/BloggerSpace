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
const publishing = require("../../services/publishing");
const BlogRevision = require("../../models/BlogRevision");
const { PRESETS, BILLED_SEPARATELY, ACTIONS, CHOICES, FLAGS, cleanOptions, EDITORIAL_STATUSES, RUN_ERRORS, errorOf } = require("../../utils/editorialRules");

const wrap = (name, fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    console.error(`editorial ${name} failed:`, error);
    res.status(500).json({ error: "editorial_failed", message: "Something went wrong. No blog was changed." });
  }
};
const bad = (res, message, code = "invalid_request", status = 400) => res.status(status).json({ error: code, message });
const isId = (v) => typeof v === "string" && /^[0-9a-f]{24}$/i.test(v);
const int = (v, low, high) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= low && n <= high ? n : null; };
const presetName = (v) => (Object.hasOwn(PRESETS, v) ? v : null);
const toId = (id) => new mongoose.Types.ObjectId(id);

const names = Object.fromEntries(Object.entries(ACTIONS).map(([k, [label]]) => [k, label]));

// A run with a plain explanation. A started run is not a result, so `contact` says
// whether the worker has really reported back.
function present(run) {
  const { ticketHash, startedBy, __v, active, only, ...r } = run;
  const code = errorOf(run);
  const e = RUN_ERRORS[code];
  return {
    ...r, active: Boolean(active), chosen: only?.length ?? 0, errorCode: code, error: e?.message ?? run.error ?? "", action: e?.action ?? "",
    contact: run.firstContactAt ? "MADE" : active ? "WAITING" : "NEVER", retryable: !active && run.state === "FAILED",
  };
}

// ── What changes from minute to minute ───────────────────────────────────────
// A handful of indexed reads, so that the page can ask often.
exports.live = wrap("live", async (_req, res) => {
  // A dead run is closed as soon as somebody looks, not at the next scheduler tick.
  const open = await EditorialRun.findOne({ active: true }).lean();
  if (open && queue.overdue(open)) await queue.recover();
  const s = await queue.settings();
  const [states, run, lastRun, contacted, waitingBy, doneToday] = await Promise.all([
    Promise.all(["QUEUED", "IN_PROGRESS", "FAILED"].map((state) => EditorialJob.countDocuments({ state }))),
    EditorialRun.findOne({ active: true }).lean(),
    EditorialRun.findOne({ state: { $in: ["FINISHED", "FAILED"] } }).sort({ startedAt: -1 }).lean(),
    EditorialRun.findOne({ lastContactAt: { $gt: new Date(0) } }).sort({ startedAt: -1 }).lean(),
    EditorialJob.find({ state: "QUEUED" }).select("preset").lean(),
    EditorialJob.countDocuments({ day: queue.localTime(s.timezone).day, state: "DONE" }),
  ]);
  const current = run ? await EditorialJob.findOne({ run: run._id, state: "IN_PROGRESS" }).lean() : null;
  const waiting = s.waitUntil && new Date(s.waitUntil) > new Date();
  const p = publishing.config(s);
  res.json({
    now: new Date(), state: s.state, stateNote: s.stateNote, pauseAfterRun: Boolean(s.pauseAfterRun),
    status: run ? "WORKING" : s.state !== "RUNNING" ? s.state : waiting ? "WAITING" : "IDLE",
    waitUntil: waiting ? s.waitUntil : null, insideHours: queue.insideHours(s), nextStartAt: run ? null : queue.nextStart(s), campaignStartedAt: s.campaignStartedAt ?? null,
    run: run && present(run), lastRun: lastRun && present(lastRun),
    current: current && { _id: current._id, blog: current.blog, title: current.title, action: names[current.action], stage: current.stage, startedAt: current.startedAt, attempts: current.attempts },
    queue: { queued: states[0], running: states[1], failed: states[2], byPreset: waitingBy.reduce((m, j) => ({ ...m, [j.preset]: (m[j.preset] ?? 0) + 1 }), {}) },
    doneToday, lastContactAt: contacted?.lastContactAt ?? null, schedulerAt: s.lastTickAt ?? null,
    publishing: { locked: p.locked, automation: p.automation },
  });
});

// ── Everything the studio shows at once ──────────────────────────────────────
exports.state = wrap("state", async (_req, res) => {
  const s = await queue.settings();
  const { rows, archived, eligible } = await queue.campaignRows();
  const today = queue.localTime(s.timezone);
  const since = new Date(Date.now() - 7 * 86400000);
  const [recent, goodRun, limits, fromClaude] = await Promise.all([
    EditorialJob.find({ state: "DONE" }).sort({ finishedAt: -1 }).limit(300).select("startedAt finishedAt preset day").lean(),
    EditorialRun.findOne({ state: "FINISHED", done: { $gt: 0 } }).sort({ startedAt: -1 }).lean(),
    EditorialRun.countDocuments({ startedAt: { $gte: since }, errorCode: { $in: ["LIMIT", "LOST_CONTACT"] } }),
    BlogRevision.find({ state: "PUBLISHED", source: "AI_WORKER" }).select("blog").lean(),
  ]);
  const publicNow = new Set(rows.filter((r) => r.statusGroup === "PUBLISHED").map((r) => r._id));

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
    queued: status(["QUEUED"]), processing: status(["IN_PROGRESS"]), pending: status(["NOT_STARTED"]), excluded: archived.filter((r) => r.excluded).length,
    readyForReview: status(["READY_FOR_REVIEW"]), improvedOpen: status(["AI_IMPROVED"]),
  };
  // Drafts are counted once each, whatever their status, so the stages never overlap.
  const drafts = rows.filter((r) => r.draft);
  const review = {
    toRead: drafts.filter((r) => r.draft === "DRAFT" && !r.readAt).length, read: drafts.filter((r) => r.draft === "DRAFT" && r.readAt).length,
    approved: drafts.filter((r) => r.draft === "APPROVED" && !r.scheduledAt).length, scheduled: drafts.filter((r) => r.draft === "APPROVED" && r.scheduledAt).length,
    published: new Set(fromClaude.map((r) => String(r.blog)).filter((id) => publicNow.has(id))).size,
  };
  progress.assessed = progress.total - progress.remaining - progress.failed;

  // Average over real work only. No estimate is shown before there is something to measure.
  const minutes = (list) => { const m = list.filter((j) => j.startedAt && j.finishedAt).map((j) => (new Date(j.finishedAt) - new Date(j.startedAt)) / 60000); return m.length ? m.reduce((a, b) => a + b, 0) / m.length : null; };
  const perDay = recent.reduce((m, j) => m.set(j.day, (m.get(j.day) ?? 0) + 1), new Map());
  const fullDays = [...perDay].filter(([d]) => d !== today.day).slice(0, 5).map(([, n]) => n);
  const rate = fullDays.length ? fullDays.reduce((a, b) => a + b, 0) / fullDays.length : null;
  const c = queue.campaignDay(s);
  const remaining = progress.remaining - archived.filter((r) => r.excluded && r.editorial === "NOT_STARTED").length;
  const target = queue.dailyTarget(s, remaining);
  const average = recent.length >= 3 ? minutes(recent) : null; // one or two blogs say too little
  // Ceiling set by working hours and pauses between runs. The plan limit is not published,
  // so it can only be noticed, never predicted.
  const { from, to } = s.hours ?? { from: 0, to: 24 };
  const open = ((to - from + 24) % 24 || 24) * 60 * (s.weekends ? 1 : 5 / 7);
  const ceiling = average ? Math.floor((open / (s.batchSize * average + 10)) * s.batchSize) : null;
  const bottleneck = !average ? "Not known yet. It is measured once three blogs are finished. The limit of your Claude plan is not published."
    : ceiling < target ? "Working hours and batch size. Allow more hours or larger batches."
      : limits > 0 ? "Your Claude plan limit. It stopped work in the last seven days."
        : review.toRead > 40 ? "Reading. More drafts are waiting than were read." : "Nothing measured holds the campaign back at the moment.";
  const estimated = rate ? new Date(Date.now() + Math.ceil(remaining / rate) * 86400000) : null;

  res.json({
    settings: {
      state: s.state, stateNote: s.stateNote, preset: s.preset, options: cleanOptions(s.options), batchSize: s.batchSize, autoTarget: s.autoTarget, dailyTarget: s.dailyTarget,
      order: s.order, timezone: s.timezone, hours: s.hours, weekends: s.weekends, campaignDays: s.campaignDays, savedPresets: s.savedPresets ?? [], duplicatesFirst: s.duplicatesFirst !== false,
    },
    publishing: publishing.config(s),
    presets: Object.keys(PRESETS).map((p) => ({ ...queue.presetInfo(s, p), averageMinutes: minutes(recent.filter((j) => j.preset === p)) })),
    ready: secrets.ready(),
    progress, review, publicBlogs: publicNow.size,
    campaign: {
      startedAt: s.campaignStartedAt ?? null, day: c.day, daysLeft: s.campaignStartedAt ? c.left : s.campaignDays, dailyTarget: target, remaining,
      endsAt: s.campaignStartedAt ? new Date(+new Date(s.campaignStartedAt) + s.campaignDays * 86400000) : null,
      doneToday: perDay.get(today.day) ?? 0, ceiling, bottleneck, estimatedAt: estimated,
      percent: progress.total ? Math.round(((progress.total - progress.remaining) / progress.total) * 1000) / 10 : 0,
      ratePerDay: rate, projectedDays: rate ? Math.ceil(remaining / rate) : null,
    },
    averageMinutes: average,
    lastSuccessAt: recent[0]?.finishedAt ?? null, lastGoodRunAt: goodRun?.finishedAt ?? null,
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
  for (const k of ["autoTarget", "weekends", "duplicatesFirst"]) if (typeof b[k] === "boolean") $set[k] = b[k];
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
// Looks at everything that can be checked without using the Claude plan. With `start` it
// also starts the cloud task once without giving it a blog: the only way to find out
// whether Claude really reaches this site.
exports.checkConnection = wrap("checkConnection", async (req, res) => {
  const preset = presetName(req.params.preset);
  if (!preset) return bad(res, "Unknown preset.", "not_found", 404);
  const s = await queue.settings();
  const info = queue.presetInfo(s, preset);
  if (req.body?.start === true) {
    await queue.recover();
    const r = await queue.startRun({ preset, trigger: "TEST", jobLimit: 0, adminId: req.query.userId });
    if (!r.ok) return bad(res, r.message, r.code, 409);
    return res.json({ message: "Test started. The result appears here in about a minute. No blog is touched.", ...r });
  }
  const checks = [
    { label: "Key saved", ok: info.connected, detail: info.connected ? "Stored encrypted on the server." : "Connect this preset first." },
    { label: "Uses your Claude plan", ok: !info.billed, detail: info.billed ? "This model is billed separately, so it is blocked." : "Started through your own cloud task, not through the paid API." },
  ];
  const host = String(req.get("host") ?? "");
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(run\.app|cloudfunctions\.net)$/i.test(host)) {
    const status = await fetch(`https://${host}/api/editorial-worker/next`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(10000) }).then((r) => r.status, () => 0);
    checks.push({ label: "Worker address answers", ok: status === 401, detail: status === 401 ? `${host} answers and refuses callers without a ticket, as it should.` : `${host} did not answer as expected.` });
  }
  checks.push({ label: "Claude accepts the start", ok: info.lastOkAt ? !info.lastError || Boolean(info.lastContactAt) : null, detail: info.lastOkAt ? `Last accepted ${new Date(info.lastOkAt).toISOString()}.` : "Not tried yet." });
  checks.push({ label: "Claude reaches this site", ok: info.lastContactAt ? true : info.lastOkAt ? false : null, detail: info.lastContactAt ? `Last contact ${new Date(info.lastContactAt).toISOString()}.` : info.lastOkAt ? `It started but never called. Allow ${host || "the backend address"} in the network settings of the cloud environment.` : "Not tried yet." });
  res.json({ preset, checks });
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
  async start(s, body = {}) {
    // The clock starts now, or on a chosen day (Indian or whatever zone the campaign uses).
    const day = /^\d{4}-\d{2}-\d{2}$/.test(body.startDate ?? "") ? body.startDate : null;
    const today = queue.localTime(s.timezone).day;
    if (body.startDate && (!day || day < today)) return { status: 400, message: "Choose today or a later day." };
    const info = queue.presetInfo(s, s.preset);
    if (!info.available) return { status: 409, message: `${info.label} is not connected yet. Connect its cloud task first.` };
    const fresh = !s.campaignStartedAt || s.state === "COMPLETED";
    const begins = day && day > today ? publishing.atTime(day, "00:00") : new Date();
    await queue.patch({ state: "RUNNING", stateNote: "", waitUntil: null, failedStarts: 0, pauseAfterRun: false, ...(fresh ? { campaignStartedAt: begins, campaignFinishedAt: null } : {}) });
    return { message: !fresh ? "Automation resumed." : begins > new Date() ? `Automation is on. The campaign begins on ${day}.` : "Automation started. The first run begins within ten minutes." };
  },
  async pause() {
    await queue.patch({ state: "PAUSED", stateNote: "", pauseAfterRun: false });
    return { message: "Paused. The blog in progress is finished first." };
  },
  async pauseAfterBatch(s) {
    if (s.state !== "RUNNING") return { status: 409, message: "Automation is off already." };
    if (!(await EditorialRun.findOne({ active: true }).select("_id").lean())) return CONTROLS.pause();
    await queue.patch({ pauseAfterRun: true });
    return { message: "Automation stops when this batch is finished." };
  },
  // For a run that hangs. A normal stop is stopRun, which lets the current blog finish.
  async endRun() {
    const code = await queue.endRun();
    return code ? { message: `Run closed. ${RUN_ERRORS[code].action}` } : { status: 409, message: "Nothing is running." };
  },
  async recover() {
    const code = await queue.recover();
    return { message: code ? `A lost run was closed. ${RUN_ERRORS[code].message}` : "Checked. Nothing had to be recovered." };
  },
  async stopRun() {
    const run = await EditorialRun.findOneAndUpdate({ active: true }, { $set: { stopRequested: true } }, { new: true }).lean();
    return run ? { message: "The run stops after the current blog." } : { status: 409, message: "Nothing is running." };
  },
  async retryFailed() {
    const failed = await EditorialJob.find({ state: "FAILED" }).lean();
    let n = 0;
    for (const j of failed) if ((await retry(j)) === true) n += 1;
    return { message: `${n} ${n === 1 ? "blog is" : "blogs are"} back in the queue.` };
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
  const { status = 200, message } = await action(await queue.settings(), req.body ?? {});
  if (status === 200) await queue.log(message);
  res.status(status).json(status === 200 ? { message } : { error: "not_possible", message });
});

async function cancel(job) {
  const done = await EditorialJob.findOneAndUpdate({ _id: job._id, state: "QUEUED" }, { $set: { state: "CANCELLED", finishedAt: new Date() }, $unset: { active: 1 } }, { new: true }).lean();
  if (done) await queue.setStatus(job.blog, job.previousStatus && !["QUEUED", "IN_PROGRESS"].includes(job.previousStatus) ? job.previousStatus : "NOT_STARTED");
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
    if (n === null) return bad(res, "Choose between 1 and 100 blogs.");
    ids = queue.inOrder(eligible, s.order, s).slice(0, n).map((r) => r._id);
  }
  if (!ids.length) return bad(res, "There is no blog to add.", "nothing_to_do", 409);
  const r = await queue.enqueue({ ids, action, preset, options: b.options ?? s.options, paragraph: b.paragraph, source: "MANUAL", priority: int(b.priority, 0, 100) ?? 10, adminId: req.query.userId });
  if (r.added) await queue.log(`${r.added} ${r.added === 1 ? "blog" : "blogs"} added to the queue: ${names[action].toLowerCase()}.`);
  let run = null;
  if (b.startNow === true && r.added) run = await queue.startRun({ preset, trigger: "MANUAL", jobLimit: Math.min(10, r.added), adminId: req.query.userId });
  const started = run?.ok ? " Claude is starting now." : run ? ` Not started yet: ${run.message}` : "";
  res.json({ message: `${r.added} added to the queue${r.skipped.length ? `, ${r.skipped.length} skipped` : ""}.${started}`, ...r, run });
});

exports.runNow = wrap("runNow", async (req, res) => {
  await queue.recover();
  const s = await queue.settings();
  const b = req.body ?? {};
  if (b.preset !== undefined && !presetName(b.preset)) return bad(res, "Unknown preset.");
  const chosen = Array.isArray(b.ids) ? b.ids.filter(isId).slice(0, 10) : null;
  const r = await runWaiting(s, { preset: b.preset, count: int(b.count, 1, 10), ids: chosen, adminId: req.query.userId });
  if (r.status) return bad(res, r.message, r.code, r.status);
  res.json(r);
});

// Starts blogs that already wait. It adds none, and it works with automation off. Without
// a wish it takes the default preset, or the one that most blogs wait for.
async function runWaiting(s, { preset, count, ids, retryOf, adminId }) {
  const no = (message, code = "nothing_to_do", status = 409) => ({ message, code, status });
  const list = await EditorialJob.find(ids ? { state: "QUEUED", _id: { $in: ids.map(toId) } } : { state: "QUEUED" }).select("preset priority createdAt").sort({ priority: -1, createdAt: 1 }).lean();
  if (!list.length) return no(ids ? "None of the selected blogs is waiting any more." : "No blog is waiting. Add blogs first.");
  const count_ = list.reduce((m, j) => m.set(j.preset, (m.get(j.preset) ?? 0) + 1), new Map());
  if (ids && preset) await EditorialJob.updateMany({ _id: { $in: list.map((j) => j._id) }, state: "QUEUED" }, { $set: { preset } });
  else if (ids && count_.size > 1) return no("The selected blogs wait for different presets. Choose one preset for this run.", "mixed_presets");
  const use = preset ?? (!ids && count_.has(s.preset) ? s.preset : [...count_].sort((a, b) => b[1] - a[1])[0][0]);
  const mine = ids ? list : list.filter((j) => j.preset === use);
  if (!mine.length) return no("Nothing is waiting for this preset.");
  const take = mine.slice(0, Math.min(ids ? ids.length : count ?? s.batchSize, 10));
  // Pressed by hand, so a pause between two tries does not apply.
  await EditorialJob.updateMany({ _id: { $in: take.map((j) => j._id) }, state: "QUEUED" }, { $set: { notBefore: new Date(0) } });
  const r = await queue.startRun({ preset: use, trigger: "MANUAL", jobLimit: take.length, only: take.map((j) => j._id), retryOf, adminId });
  if (!r.ok) return no(r.message, r.code);
  return { ...r, message: `Claude accepted the start for ${take.length} ${take.length === 1 ? "blog" : "blogs"}. The first contact usually takes about a minute.`, blogs: take.length };
}

exports.retryRun = wrap("retryRun", async (req, res) => {
  const old = isId(req.params.id) ? await EditorialRun.findById(req.params.id).lean() : null;
  if (!old) return bad(res, "Run not found.", "not_found", 404);
  await queue.recover();
  const s = await queue.settings();
  if (old.trigger === "TEST") {
    const t = await queue.startRun({ preset: old.preset, trigger: "TEST", jobLimit: 0, retryOf: old._id, adminId: req.query.userId });
    return t.ok ? res.json({ message: "Connection test started.", ...t }) : bad(res, t.message, t.code, 409);
  }
  const still = old.only?.length ? (await EditorialJob.find({ _id: { $in: old.only }, state: "QUEUED" }).select("_id").lean()).map((j) => String(j._id)) : [];
  const r = await runWaiting(s, { ...(still.length ? { ids: still } : { preset: (await EditorialJob.countDocuments({ state: "QUEUED", preset: old.preset })) ? old.preset : undefined, count: old.jobLimit }), retryOf: old._id, adminId: req.query.userId });
  if (r.status) return bad(res, r.message, r.code, r.status);
  res.json(r);
});

// Several chosen jobs at once.
exports.bulkJobs = wrap("bulkJobs", async (req, res) => {
  const b = req.body ?? {};
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter(isId).slice(0, 500);
  if (!ids.length) return bad(res, "Select at least one blog.");
  const jobs = await EditorialJob.find({ _id: { $in: ids.map(toId) } }).lean();
  let n = 0;
  if (b.action === "cancel") { for (const j of jobs) if (await cancel(j)) n += 1; }
  else if (b.action === "retry") { for (const j of jobs) if ((await retry(j)) === true) n += 1; }
  else if (b.action === "priority" || b.action === "preset") {
    const value = b.action === "priority" ? int(b.value, 0, 100) : presetName(b.value);
    if (value === null) return bad(res, "Unknown value.");
    const open = jobs.filter((j) => j.state === "QUEUED").map((j) => j._id);
    await EditorialJob.updateMany({ _id: { $in: open }, state: "QUEUED" }, { $set: { [b.action]: value } });
    n = open.length;
  } else return bad(res, "Unknown action.");
  const done = { cancel: "cancelled", retry: "back in the queue", priority: "changed", preset: "changed" }[b.action];
  if (n && b.action === "cancel") await queue.log(`${n} waiting ${n === 1 ? "job" : "jobs"} cancelled.`);
  res.json({ message: `${n} ${done}${n < ids.length ? `, ${ids.length - n} not possible` : ""}.`, changed: n });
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
    return r === true ? res.json({ message: "Back in the queue." }) : bad(res, r === "exists" ? "This blog is already in the queue." : "Only a failed job can be retried.", "not_possible", 409);
  }
  const priority = int(req.body?.priority, 0, 100);
  if (priority === null) return bad(res, "Priority must be between 0 and 100.");
  await EditorialJob.findByIdAndUpdate(job._id, { $set: { priority } });
  res.json({ message: "Priority changed." });
});

const paged = (req, limit) => { const page = Math.max(1, parseInt(req.query.page, 10) || 1); return { page, limit, skip: (page - 1) * limit }; };
exports.runs = wrap("runs", async (req, res) => {
  const { page, limit, skip } = paged(req, 15);
  const filter = {};
  if (["FINISHED", "FAILED"].includes(req.query.state)) filter.state = req.query.state;
  if (presetName(req.query.preset)) filter.preset = req.query.preset;
  if (["MANUAL", "SCHEDULE", "TEST"].includes(req.query.trigger)) filter.trigger = req.query.trigger;
  const [list, total] = await Promise.all([EditorialRun.find(filter).sort({ startedAt: -1 }).skip(skip).limit(limit).lean(), EditorialRun.countDocuments(filter)]);
  res.json({ runs: list.map(present), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});
exports.runDetail = wrap("runDetail", async (req, res) => {
  const run = isId(req.params.id) ? await EditorialRun.findById(req.params.id).lean() : null;
  if (!run) return bad(res, "Run not found.", "not_found", 404);
  const jobs = await EditorialJob.find(run.only?.length ? { $or: [{ run: run._id }, { _id: { $in: run.only } }] } : { run: run._id }).select("blog title state outcome error attempts startedAt finishedAt run").lean();
  res.json({ ...present(run), jobs });
});
exports.events = wrap("events", async (req, res) => {
  const { page, limit, skip } = paged(req, 30);
  const filter = ["info", "warning", "error"].includes(req.query.level) ? { level: req.query.level } : {};
  const [events, total] = await Promise.all([EditorialEvent.find(filter).sort({ at: -1 }).skip(skip).limit(limit).lean(), EditorialEvent.countDocuments(filter)]);
  res.json({ events, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// A person decides where an article stands, for example "keep archived".
exports.setArticleStatus = wrap("setArticleStatus", async (req, res) => {
  const { status, note } = req.body ?? {};
  // Queue states and APPROVED are set by the queue and by approving a draft.
  const allowed = EDITORIAL_STATUSES.filter((x) => !["QUEUED", "IN_PROGRESS", "APPROVED", "FAILED"].includes(x));
  if (!isId(req.params.id) || !(await Blog.findById(req.params.id).select("_id").lean())) return bad(res, "Blog not found.", "not_found", 404);
  if (!allowed.includes(status)) return bad(res, "Unknown editorial status.");
  if (await EditorialJob.findOne({ blog: toId(req.params.id), active: true }).select("_id").lean()) return bad(res, "This blog is in the queue. Cancel the job first.", "in_queue", 409);
  await queue.setStatus(toId(req.params.id), status, { note: String(note ?? "").trim().slice(0, 1000), by: toId(req.query.userId) });
  res.json({ message: "Editorial status saved. Visitors see no change." });
});
