// /api/admin/editorial — the owner's controls for the private editorial queue.
// Behind adminMiddleware. Nothing here publishes; see publishBatchController for that.
const mongoose = require("mongoose");
const Blog = require("../../models/Blog");
const EditorialJob = require("../../models/EditorialJob");
const EditorialRun = require("../../models/EditorialRun");
const EditorialEvent = require("../../models/EditorialEvent");
const EditorialBatch = require("../../models/EditorialBatch");
const queue = require("../../services/editorialQueue");
const scheduler = require("../../services/editorialScheduler");
const plan = require("../../utils/campaignPlan");
const { atTime, dayOf, DAY, TIME, DAY_MS } = require("../../utils/indianTime");
const secrets = require("../../utils/editorialSecrets");
const { parseTrigger } = require("../../services/claudeTask");
const publishing = require("../../services/publishing");
const BlogRevision = require("../../models/BlogRevision");
const { PRESETS, BILLED_SEPARATELY, ACTIONS, BRIEF, CHOICES, FLAGS, cleanOptions, EDITORIAL_STATUSES, RUN_ERRORS, errorOf } = require("../../utils/editorialRules");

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
  const old = await EditorialRun.findOne({ active: true }).lean();
  if (old && queue.overdue(old)) await queue.recover();
  const s = await queue.settings();
  const [states, run, lastRun, contacted, waitingBy, doneToday, open] = await Promise.all([
    Promise.all(["QUEUED", "IN_PROGRESS", "FAILED"].map((state) => EditorialJob.countDocuments({ state }))),
    EditorialRun.findOne({ active: true }).lean(),
    EditorialRun.findOne({ state: { $in: ["FINISHED", "FAILED"] } }).sort({ startedAt: -1 }).lean(),
    EditorialRun.findOne({ lastContactAt: { $gt: new Date(0) } }).sort({ startedAt: -1 }).lean(),
    EditorialJob.find({ state: "QUEUED" }).select("preset").lean(),
    EditorialJob.countDocuments({ day: queue.localTime().day, state: "DONE", ...scheduler.isWork }),
    scheduler.openBatches(),
  ]);
  const current = run ? await EditorialJob.findOne({ run: run._id, state: "IN_PROGRESS" }).lean() : null;
  const waiting = s.waitUntil && new Date(s.waitUntil) > new Date();
  const p = publishing.config(s);
  res.json({
    now: new Date(), state: s.state, stateNote: s.stateNote, pauseAfterRun: Boolean(s.pauseAfterRun),
    status: run ? "WORKING" : s.state !== "RUNNING" ? s.state : waiting ? "WAITING" : "IDLE",
    waitUntil: waiting ? s.waitUntil : null, campaignStartedAt: s.campaignStartedAt ?? null,
    // The configured slot, the next check and the next real start are three different times.
    next: await scheduler.outlook(s, run, open), batches: await scheduler.progressOf(open),
    run: run && present(run), lastRun: lastRun && present(lastRun),
    canResume: Boolean(s.campaignStartedAt) && s.state === "PAUSED" && dayOf(Date.now()) <= plan.windowOf(plan.configOf(s), s.campaignStartedAt).last,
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
  const today = queue.localTime();
  const since = new Date(Date.now() - 7 * 86400000);
  const [recent, goodRun, limits, fromClaude] = await Promise.all([
    EditorialJob.find({ state: "DONE", ...scheduler.isWork }).sort({ finishedAt: -1 }).limit(300).select("startedAt finishedAt preset day").lean(),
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
  const c = plan.configOf(s);
  const [numbers, waitingJobs] = await Promise.all([scheduler.campaignNumbers({ archived }), scheduler.waitingJobs()]);
  const running = Boolean(s.campaignStartedAt) && s.state !== "COMPLETED";
  const { first, last } = plan.windowOf(c, running ? s.campaignStartedAt : Date.now());
  const target = running ? scheduler.targetToday(c, s.campaignStartedAt, numbers) : plan.dayTarget(c, numbers.left, plan.eligibleDays(c, first, last).length);
  const daysLeft = plan.eligibleDays(c, running && first > today.day ? first : today.day, last).length;
  const remaining = numbers.left;
  const average = recent.length >= 3 ? minutes(recent) : null; // one or two blogs say too little
  // Ceiling set by the time between two checks and the measured time per blog. The plan limit
  // is not published, so it can only be noticed, never predicted.
  const ceiling = average ? Math.floor((24 * 60) / (s.batchSize * average + 5)) * s.batchSize : null;
  const bottleneck = !average ? "Not known yet. It is measured once three blogs are finished. The limit of your Claude plan is not published."
    : limits > 0 ? "Your Claude plan limit. It stopped work in the last seven days."
      : daysLeft * c.cap < remaining ? "The daily limit in Settings. It is too low for the days that are left."
        : review.toRead > 40 ? "Reading. More drafts are waiting than were read." : "Nothing measured holds the campaign back at the moment.";
  const estimated = rate ? new Date(Date.now() + Math.ceil(remaining / rate) * DAY_MS) : null;

  res.json({
    settings: {
      state: s.state, stateNote: s.stateNote, preset: s.preset, options: cleanOptions(s.options), batchSize: Math.min(5, s.batchSize),
      order: s.order, campaignDays: c.days, slots: c.slots, weekdays: c.weekdays, dailyCap: c.cap, savedPresets: s.savedPresets ?? [], duplicatesFirst: s.duplicatesFirst !== false,
    },
    publishing: publishing.config(s),
    presets: Object.keys(PRESETS).map((p) => ({ ...queue.presetInfo(s, p), averageMinutes: minutes(recent.filter((j) => j.preset === p)) })),
    ready: secrets.ready(),
    progress, review, publicBlogs: publicNow.size,
    campaign: {
      startedAt: running ? s.campaignStartedAt : null, day: running && first <= today.day ? Math.round((new Date(today.day) - new Date(first)) / DAY_MS) + 1 : 0, daysLeft,
      dailyTarget: target, remaining, endsAt: running ? atTime(last, "23:59") : null, doneToday: numbers.doneToday, inBatches: numbers.promised, ceiling, bottleneck, estimatedAt: estimated,
      percent: progress.total ? Math.round(((progress.total - progress.remaining) / progress.total) * 1000) / 10 : 0,
      ratePerDay: rate, projectedDays: rate ? Math.ceil(remaining / rate) : null,
    },
    averageMinutes: average,
    lastSuccessAt: recent[0]?.finishedAt ?? null, lastGoodRunAt: goodRun?.finishedAt ?? null,
    eligible: eligible.length, waiting: waitingJobs.length, reassess: archived.filter((r) => r.reassess).length,
    choices: { actions: names, ...CHOICES, brief: BRIEF, flags: Object.fromEntries(Object.entries(FLAGS).map(([k, [l]]) => [k, l])) },
  });
});

// ── Settings ─────────────────────────────────────────────────────────────────
// The campaign's calendar. Returns the clean values, or a sentence that says what is wrong.
function campaignFields(b) {
  const f = {};
  for (const [k, low, high, name] of [["campaignDays", 1, 365, "Campaign length"], ["dailyCap", 1, 200, "The daily limit"]]) if (b[k] !== undefined) {
    f[k] = int(b[k], low, high);
    if (f[k] === null) return { error: `${name} must be between ${low} and ${high}.` };
  }
  if (b.slots !== undefined) {
    if (!Array.isArray(b.slots) || !b.slots.length || b.slots.length > 12 || !b.slots.every((t) => TIME.test(t))) return { error: "Give 1 to 12 times such as 06:00." };
    f.slots = [...new Set(b.slots)].sort();
  }
  if (b.weekdays !== undefined) {
    if (!Array.isArray(b.weekdays) || !b.weekdays.length || !b.weekdays.every((d) => int(d, 0, 6) !== null)) return { error: "Choose at least one weekday." };
    f.weekdays = [...new Set(b.weekdays.map(Number))].sort();
  }
  return { fields: f };
}
exports.saveSettings = wrap("saveSettings", async (req, res) => {
  const b = req.body ?? {};
  const c = campaignFields(b);
  if (c.error) return bad(res, c.error);
  const $set = { ...c.fields };
  if (b.batchSize !== undefined) { $set.batchSize = int(b.batchSize, 1, 5); if ($set.batchSize === null) return bad(res, "A cloud run takes 1 to 5 blogs."); }
  if (b.preset !== undefined) { if (!presetName(b.preset)) return bad(res, "Unknown preset."); $set.preset = b.preset; }
  if (b.options !== undefined) $set.options = cleanOptions(b.options);
  for (const k of ["duplicatesFirst"]) if (typeof b[k] === "boolean") $set[k] = b[k];
  if (b.order !== undefined) { if (!["VIEWS", "NEWEST", "IMPROVE_FIRST"].includes(b.order)) return bad(res, "Unknown order."); $set.order = b.order; }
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
  // The clock starts now, or on a chosen day. `at` NOW gives one portion right away, SLOT
  // waits for the next time slot. Resuming keeps the clock and the days that are left.
  async start(s, body = {}) {
    const today = dayOf(Date.now());
    if (body.startDate && (!DAY.test(body.startDate) || body.startDate < today)) return { status: 400, message: "Choose today or a later day." };
    const c = campaignFields(body);
    if (c.error) return { status: 400, message: c.error };
    const info = queue.presetInfo(s, s.preset);
    if (!info.available) return { status: 409, message: `${info.label} is not connected yet. Connect its cloud task first.` };
    // A few blogs first: the campaign needs one finished run that really improved something.
    if (!(await EditorialRun.findOne({ state: "FINISHED", preset: s.preset, done: { $gt: 0 } }).select("_id").lean())) return { status: 409, message: `Run a few blogs with ${info.label} first and read the result. The campaign can start after that.` };
    const old = s.campaignStartedAt && s.state !== "COMPLETED" && dayOf(Date.now()) <= plan.windowOf(plan.configOf(s), s.campaignStartedAt).last;
    const fresh = body.restart === true || !old || (body.at === "NOW" && new Date(s.campaignStartedAt) > Date.now()); // set for a later day, wanted now
    const later = fresh && body.startDate > today;
    const now = body.at !== "SLOT" && !later;
    const begins = plan.beginning(plan.configOf({ ...s, ...c.fields }), { startDate: body.startDate, startNow: now });
    await queue.patch({
      state: "RUNNING", stateNote: "", waitUntil: null, failedStarts: 0, pauseAfterRun: false, startNow: now && (fresh || body.at === "NOW"), ...c.fields,
      ...(fresh ? { campaignStartedAt: begins, campaignFinishedAt: null } : {}),
    });
    return { message: !fresh ? "Campaign resumed. The blogs that are left are spread over the days that remain." : dayOf(begins) > today ? `The campaign is set. It begins on ${dayOf(begins)}.` : now ? "Campaign started. The first portion begins with the next check, within ten minutes." : "Campaign started. The first portion begins at the next time slot." };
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
    if (run) await queue.holdBatch(run, "You stopped it after the blog that was in progress.");
    return run ? { message: "The run stops after the current blog. The rest waits until you press Resume." } : { status: 409, message: "Nothing is running." };
  },
  async retryFailed() {
    const failed = await EditorialJob.find({ state: "FAILED" }).lean();
    let n = 0;
    for (const j of failed) if ((await scheduler.requeue(j)) === true) n += 1;
    return { message: `${n} ${n === 1 ? "blog is" : "blogs are"} back in the queue.` };
  },
  async cancelPending() {
    const jobs = await EditorialJob.find({ state: "QUEUED" }).lean();
    const n = await scheduler.cancelJobs(jobs);
    await scheduler.sweep(await scheduler.openBatches());
    return { message: `${n} waiting jobs cancelled.` };
  },
};
// Never begins a new campaign: that has its own dialog with a calendar to look at first.
CONTROLS.resume = async (s, body) => {
  const over = !s.campaignStartedAt || s.state === "COMPLETED" || dayOf(Date.now()) > plan.windowOf(plan.configOf(s), s.campaignStartedAt).last;
  return over ? { status: 409, message: "There is no campaign to go on with. Start a new one." } : CONTROLS.start(s, { at: body.at ?? "SLOT" });
};

exports.control = wrap("control", async (req, res) => {
  const action = Object.hasOwn(CONTROLS, req.params.action) ? CONTROLS[req.params.action] : null;
  if (!action) return bad(res, "Unknown action.", "not_found", 404);
  const { status = 200, message } = await action(await queue.settings(), req.body ?? {});
  if (status === 200) await queue.log(message);
  res.status(status).json(status === 200 ? { message } : { error: "not_possible", message });
});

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
  if (b.startNow === true && r.added) {
    const mine = (await EditorialJob.find({ blog: { $in: ids.map(toId) }, state: "QUEUED" }).select("_id").lean()).map((j) => String(j._id));
    run = await scheduler.createBatch({ scope: "SELECTED", jobIds: mine, adminId: req.query.userId, options: b.options });
  }
  const started = run ? ` ${run.message}` : "";
  res.json({ message: `${r.added} added to the queue${r.skipped.length ? `, ${r.skipped.length} skipped` : ""}.${started}`, ...r, run });
});

// ── Batches ──────────────────────────────────────────────────────────────────
// One tap: a stored batch of up to 50 blogs. The preview says exactly what would run and
// what is left out, and stores nothing.
const SCOPES = ["SELECTED", "WAITING", "BLOGS", "NEXT"];
function batchInput(b) {
  if (!SCOPES.includes(b.scope)) return { error: "Say which blogs should run." };
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter(isId).slice(0, 500);
  if (["SELECTED", "BLOGS"].includes(b.scope) && !ids.length) return { error: "Select at least one blog." };
  const count = b.count === undefined ? undefined : int(b.count, 1, scheduler.MAX_BATCH);
  if (count === null) return { error: `Choose between 1 and ${scheduler.MAX_BATCH} blogs.` };
  if (b.preset !== undefined && !presetName(b.preset)) return { error: "Unknown preset." };
  if (b.action !== undefined && !Object.hasOwn(ACTIONS, b.action)) return { error: "Unknown action." };
  if (b.action === "PARAGRAPH" && String(b.paragraph ?? "").trim().length < 20) return { error: "Select or paste the passage first (at least 20 characters)." };
  return { input: { scope: b.scope, count, preset: b.preset, action: b.action, ...(b.scope === "SELECTED" ? { jobIds: ids } : { ids }) } };
}
exports.previewBatch = wrap("previewBatch", async (req, res) => {
  const { error, input } = batchInput(req.body ?? {});
  if (error) return bad(res, error);
  res.json(await scheduler.previewBatch(input));
});
exports.createBatch = wrap("createBatch", async (req, res) => {
  const b = req.body ?? {};
  const { error, input } = batchInput(b);
  if (error) return bad(res, error);
  // The number the owner saw. If the queue changed meanwhile, nothing starts.
  const { count } = await scheduler.previewBatch(input);
  if (Number(b.confirm) !== count) return bad(res, "The list changed since the preview. Look at it again.", "confirmation_mismatch", 409);
  const r = await scheduler.createBatch({ ...input, options: b.options, paragraph: b.paragraph, adminId: req.query.userId });
  if (!r.ok) return bad(res, r.message, r.code, 409);
  res.json(r);
});
exports.batches = wrap("batches", async (_req, res) => {
  res.json({ batches: await scheduler.progressOf(await EditorialBatch.find({ total: { $gt: 0 } }).sort({ createdAt: -1 }).limit(20).lean()) });
});
exports.batchDetail = wrap("batchDetail", async (req, res) => {
  const batch = isId(req.params.id) ? await EditorialBatch.findById(req.params.id).lean() : null;
  if (!batch) return bad(res, "Batch not found.", "not_found", 404);
  const [[progress], jobs] = await Promise.all([scheduler.progressOf([batch]), EditorialJob.find({ batch: batch._id }).sort({ priority: -1, createdAt: 1 }).select("blog kind title state outcome error attempts stage startedAt finishedAt revision").lean()]);
  res.json({ ...progress, jobs });
});
exports.batchAction = wrap("batchAction", async (req, res) => {
  const batch = isId(req.params.id) ? await EditorialBatch.findById(req.params.id).lean() : null;
  if (!batch) return bad(res, "Batch not found.", "not_found", 404);
  const act = Object.hasOwn(scheduler.BATCH_ACTIONS, req.params.action) ? scheduler.BATCH_ACTIONS[req.params.action] : null;
  if (!act) return bad(res, "Unknown action.", "not_found", 404);
  const { status = 200, message } = await act(batch, req.query.userId);
  if (status === 200) await queue.log(message);
  res.status(status).json(status === 200 ? { message } : { error: "not_possible", message });
});

// The calendar as it would run with these values. Stores nothing and starts nothing.
exports.previewCampaign = wrap("previewCampaign", async (req, res) => {
  const b = req.body ?? {};
  const c = campaignFields(b);
  if (c.error) return bad(res, c.error);
  const today = dayOf(Date.now());
  if (b.startDate && (!DAY.test(b.startDate) || b.startDate < today)) return bad(res, "Choose today or a later day.");
  res.json(await scheduler.previewCampaign({ ...c.fields, ...(b.startDate ? { startDate: b.startDate } : {}), startNow: b.at === "NOW" }));
});

// Goes on with the paused or running batch, or makes one of the blogs that wait.
exports.runNow = wrap("runNow", async (req, res) => {
  const b = req.body ?? {};
  if (b.preset !== undefined && !presetName(b.preset)) return bad(res, "Unknown preset.");
  const chosen = Array.isArray(b.ids) ? b.ids.filter(isId).slice(0, scheduler.MAX_BATCH) : null;
  const r = await runWaiting({ preset: b.preset, count: int(b.count, 1, scheduler.MAX_BATCH) ?? undefined, ids: chosen, adminId: req.query.userId });
  if (r.status) return bad(res, r.message, r.code, r.status);
  res.json(r);
});
async function runWaiting({ preset, count, ids, adminId }) {
  await queue.recover();
  if (await EditorialRun.findOne({ active: true }).select("_id").lean()) return { message: "A run is already in progress.", code: "already_running", status: 409 };
  const answer = (run) => (run.ok ? { ...run, message: `Claude accepted the start for ${scheduler.plural(run.blogs)}. The first contact usually takes about a minute.` } : { message: run.message ?? "Nothing is waiting.", code: run.code ?? "nothing_to_do", status: 409 });
  if (!ids) {
    const s = await queue.settings();
    const open = (await scheduler.sweep(await scheduler.openBatches())).find((x) => x.kind !== "CAMPAIGN" || s.state === "RUNNING");
    if (open) return answer(await scheduler.kick(open, adminId));
  }
  const r = await scheduler.createBatch({ scope: ids ? "SELECTED" : "WAITING", jobIds: ids, count, preset, adminId });
  return r.ok ? answer(r.run) : { message: r.message, code: r.code, status: 409 };
}

exports.retryRun = wrap("retryRun", async (req, res) => {
  const old = isId(req.params.id) ? await EditorialRun.findById(req.params.id).lean() : null;
  if (!old) return bad(res, "Run not found.", "not_found", 404);
  await queue.recover();
  if (old.trigger === "TEST") {
    const t = await queue.startRun({ preset: old.preset, trigger: "TEST", jobLimit: 0, retryOf: old._id, adminId: req.query.userId });
    return t.ok ? res.json({ message: "Connection test started.", ...t }) : bad(res, t.message, t.code, 409);
  }
  const batch = old.batch ? await EditorialBatch.findOne({ _id: old.batch, open: true }).lean() : null;
  let r;
  if (batch) {
    const run = await scheduler.kick(batch, req.query.userId);
    r = run.ok ? { ...run, message: `Claude accepted the start for ${scheduler.plural(run.blogs)}.` } : { status: 409, code: run.code ?? "nothing_to_do", message: run.message ?? "Nothing is waiting." };
  } else {
    const still = old.only?.length ? (await EditorialJob.find({ _id: { $in: old.only }, state: "QUEUED" }).select("_id").lean()).map((j) => String(j._id)) : [];
    r = await runWaiting({ ...(still.length ? { ids: still } : { count: old.jobLimit }), adminId: req.query.userId });
  }
  if (r.status) return bad(res, r.message, r.code, r.status);
  if (r.runId) await EditorialRun.findByIdAndUpdate(r.runId, { $set: { retryOf: old._id } });
  res.json(r);
});

// Several chosen jobs at once.
exports.bulkJobs = wrap("bulkJobs", async (req, res) => {
  const b = req.body ?? {};
  const ids = (Array.isArray(b.ids) ? b.ids : []).filter(isId).slice(0, 500);
  if (!ids.length) return bad(res, "Select at least one blog.");
  const jobs = await EditorialJob.find({ _id: { $in: ids.map(toId) } }).lean();
  let n = 0;
  if (b.action === "cancel") n = await scheduler.cancelJobs(jobs);
  else if (b.action === "retry") { for (const j of jobs) if (j.state === "FAILED" && (await scheduler.requeue(j)) === true) n += 1; }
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
  // New blogs and topic searches have a list of their own under New Blog.
  filter.kind = req.query.kind === "topics" ? { $in: ["SEARCH", "NEW"] } : { $nin: ["SEARCH", "NEW"] };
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
  if (action === "cancel") return (await scheduler.cancelJob(job)) ? res.json({ message: "Cancelled." }) : bad(res, "Only a waiting job can be cancelled.", "not_possible", 409);
  if (action === "retry") {
    const r = job.state === "FAILED" ? await scheduler.requeue(job) : false;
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
