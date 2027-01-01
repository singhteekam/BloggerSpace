// /api/admin/editorial/planner — the calendar of approved drafts, the publishing lock and
// the switch of publishing automation. A plan is a proposal until the owner confirms it,
// and a confirmed plan still publishes nothing while the lock is on.
const mongoose = require("mongoose");
const { randomBytes } = require("crypto");
const Blog = require("../../models/Blog");
const BlogRevision = require("../../models/BlogRevision");
const EditorialSettings = require("../../models/EditorialSettings");
const PublishingSlot = require("../../models/PublishingSlot");
const publishing = require("../../services/publishing");
const queue = require("../../services/editorialQueue");
const { loadRows, isPublic } = require("../../utils/contentRows");
const { inspect } = require("./publishBatchController");
const { shared } = require("./contentRevisionController");

const { wrap, fail } = shared;
const oid = (v) => new mongoose.Types.ObjectId(v);
const isId = (v) => typeof v === "string" && /^[0-9a-f]{24}$/i.test(v);
const { DAY, TIME } = require("../../utils/indianTime");
const int = (v, low, high) => { const n = Number(v); return Number.isInteger(n) && n >= low && n <= high ? n : null; };
const save = async (fields) => { await queue.settings(); return EditorialSettings.findOneAndUpdate({ key: "main" }, { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`publishing.${k}`, v])) }, { new: true }).lean(); };

async function approvedBlogs() {
  const [revisions, rows] = await Promise.all([BlogRevision.find({ state: "APPROVED" }).select("blog version title category approval").lean(), loadRows()]);
  const rowOf = new Map(rows.map((r) => [r._id, r]));
  return {
    rows,
    list: revisions.flatMap((v) => {
      const r = rowOf.get(String(v.blog));
      return r ? [{ blog: r._id, revision: String(v._id), version: v.version, title: v.title, slug: r.slug, category: v.category || r.category, author: r.author, statusGroup: r.statusGroup, views: r.views, approvedAt: v.approval?.at ?? null, scheduledAt: r.scheduledAt, similar: r.similar.map((x) => x.slug), redirectTo: r.archive?.redirectTo ?? "" }] : [];
    }).sort((a, b) => new Date(a.approvedAt ?? 0) - new Date(b.approvedAt ?? 0)),
  };
}
const slimFor = (c) => (s) => ({ _id: s._id, blog: s.blog, plan: s.plan, at: s.at, state: s.state, title: s.title, slug: s.slug, category: s.category, author: s.author, error: s.error, batch: s.batch ?? null, finishedAt: s.finishedAt ?? null, missed: s.state === "SCHEDULED" && new Date(s.at) <= Date.now() && new Date(s.at) <= publishing.missedBefore(c) });

exports.view = wrap("planner", async (_req, res) => {
  const [{ rows, list }, open, history, s] = await Promise.all([
    approvedBlogs(), PublishingSlot.find({ active: true }).sort({ at: 1 }).lean(), PublishingSlot.find({ state: { $in: ["PUBLISHED", "FAILED", "CANCELLED"] } }).sort({ finishedAt: -1 }).limit(60).lean(), queue.settings(),
  ]);
  const { reason, changedBy, ...settings } = publishing.config(s);
  const slim = slimFor(settings);
  res.json({ settings, today: publishing.dayOf(Date.now()), publicBlogs: rows.filter(isPublic).length, slots: open.map(slim), unscheduled: list.filter((x) => !x.scheduledAt), history: history.map(slim) });
});

exports.saveSettings = wrap("plannerSettings", async (req, res) => {
  const b = req.body ?? {};
  const f = {};
  for (const [k, low, high] of [["perDay", 1, 24], ["maxPerDay", 1, 24], ["minGap", 0, 720]]) if (b[k] !== undefined) { f[k] = int(b[k], low, high); if (f[k] === null) fail(400, "invalid_request", `Choose a number between ${low} and ${high}.`); }
  if (b.times !== undefined) { if (!Array.isArray(b.times) || !b.times.length || b.times.length > 24 || !b.times.every((t) => TIME.test(t))) fail(400, "invalid_request", "Give at least one time such as 09:00."); f.times = [...new Set(b.times)].sort(); }
  if (b.weekdays !== undefined) { if (!Array.isArray(b.weekdays) || !b.weekdays.length || !b.weekdays.every((d) => int(d, 0, 6) !== null)) fail(400, "invalid_request", "Choose at least one weekday."); f.weekdays = [...new Set(b.weekdays)].sort(); }
  for (const k of ["spreadCategories", "spreadAuthors"]) if (typeof b[k] === "boolean") f[k] = b[k];
  // The lock and the automation switch have their own, confirmed requests.
  await save(f);
  res.json({ message: "Saved." });
});

exports.setLock = wrap("publishingLock", async (req, res) => {
  const lock = req.body?.locked;
  if (typeof lock !== "boolean") fail(400, "invalid_request", "Say whether publishing should be locked.");
  if (!lock && req.body.confirm !== "UNLOCK") fail(400, "confirmation_mismatch", "Type UNLOCK to confirm.");
  // Locking also switches the automation off, so unlocking later never resumes it unseen.
  await save({ locked: lock, ...(lock ? { automation: false } : {}), changedAt: new Date(), changedBy: oid(req.query.userId) });
  require("../../services/rewards").refreshWebsite(); // the creator texts say whether blogs are being published
  await queue.log(lock ? "Publishing was locked." : "Publishing was unlocked by an admin.", { level: "warning" });
  res.json({ message: lock ? "Publishing is locked. Nothing new can become public." : "Publishing is unlocked. Nothing was published by this." });
});
exports.setAutomation = wrap("publishingAutomation", async (req, res) => {
  const on = req.body?.on;
  if (typeof on !== "boolean") fail(400, "invalid_request", "Say whether it should be on.");
  if (on) await require("../../utils/publishingLock").assertPublishingOpen();
  await save({ automation: on, changedAt: new Date(), changedBy: oid(req.query.userId) });
  await queue.log(on ? "Publishing automation was switched on. Confirmed plan entries are published when they are due." : "Publishing automation was switched off.", { level: "warning" });
  res.json({ message: on ? "Publishing automation is on." : "Publishing automation is off. Planned entries stay planned." });
});

const cleanConfig = (b, c) => {
  const pick = (k, low, high) => (b[k] === undefined ? c[k] : int(b[k], low, high) ?? fail(400, "invalid_request", "Check the numbers of the plan."));
  const times = b.times === undefined ? c.times : Array.isArray(b.times) && b.times.length && b.times.length <= 24 && b.times.every((t) => TIME.test(t)) ? b.times : fail(400, "invalid_request", "Give at least one time such as 09:00.");
  const weekdays = b.weekdays === undefined ? c.weekdays : Array.isArray(b.weekdays) && b.weekdays.length ? b.weekdays.map(Number) : fail(400, "invalid_request", "Choose at least one weekday.");
  return { perDay: pick("perDay", 1, 24), maxPerDay: pick("maxPerDay", 1, 24), minGap: pick("minGap", 0, 720), times, weekdays, spreadCategories: b.spreadCategories ?? c.spreadCategories, spreadAuthors: b.spreadAuthors ?? c.spreadAuthors };
};

// Returns a suggestion and stores nothing.
exports.propose = wrap("propose", async (req, res) => {
  const b = req.body ?? {};
  const today = publishing.dayOf(Date.now());
  const startDate = DAY.test(b.startDate ?? "") ? b.startDate : today;
  if (startDate < today) fail(400, "invalid_request", "The plan cannot begin in the past.");
  const [{ list }, taken, s] = await Promise.all([approvedBlogs(), PublishingSlot.find({ active: true }).select("at").lean(), queue.settings()]);
  const ids = new Set((Array.isArray(b.ids) ? b.ids : []).filter(isId));
  const free = list.filter((x) => !x.scheduledAt && (!ids.size || ids.has(x.blog)));
  const count = int(b.count, 1, 500) ?? free.length;
  const wanted = free.slice(0, count);
  const config = cleanConfig(b, publishing.config(s));
  const { items, unplaced } = publishing.propose(wanted, { ...config, startDate, taken });
  const days = new Set(items.map((i) => publishing.dayOf(i.at)));
  res.json({ items: items.map(({ similar, ...i }) => i), unplaced, available: free.length, days: days.size, from: items[0]?.at ?? null, to: items.at(-1)?.at ?? null, config });
});

// Stores exactly the list the owner has seen and perhaps changed.
exports.confirm = wrap("confirmPlan", async (req, res) => {
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 500);
  if (!items.length) fail(400, "invalid_request", "The plan is empty.");
  if (Number(req.body.confirm) !== items.length) fail(400, "confirmation_mismatch", `Confirm all ${items.length} entries.`);
  const { list, rows } = await approvedBlogs();
  const byBlog = new Map(list.map((x) => [x.blog, x]));
  const now = Date.now();
  const plan = randomBytes(5).toString("hex");
  const chosenSlugs = items.map((i) => byBlog.get(i.blog)?.slug).filter(Boolean);
  const problems = [];
  const docs = [];
  for (const i of items) {
    const x = byBlog.get(i.blog);
    const at = new Date(i.at);
    if (!x) { problems.push("One of these blogs has no approved draft any more."); continue; }
    if (Number.isNaN(+at) || at < now) { problems.push(`${x.title}: the time has passed.`); continue; }
    const [blog, rev] = await Promise.all([Blog.findById(x.blog).select("slug title category tags content status authorDetails archive contentOrigin").lean(), BlogRevision.findById(x.revision).lean()]);
    const { errors } = await inspect(blog, rev, { rows, chosenSlugs });
    if (errors.length) problems.push(`${x.title}: ${errors[0]}`);
    else docs.push({ blog: blog._id, revision: rev._id, plan, at, state: "SCHEDULED", active: true, title: x.title, slug: x.slug, category: x.category, author: x.author, redirectTo: blog.archive?.redirectTo ?? "", error: "", createdBy: oid(req.query.userId), createdAt: new Date() });
  }
  if (problems.length) fail(409, "plan_mismatch", `Nothing was planned. ${problems.slice(0, 4).join(" ")}`);
  let n = 0;
  for (const d of docs) try { await PublishingSlot.create(d); n += 1; } catch (e) { if (e?.code !== 11000) throw e; } // planned meanwhile in another tab
  const { locked, automation } = publishing.config(await queue.settings());
  await queue.log(`${n} blogs were planned for publication.`);
  res.json({ message: `${n} planned.${locked ? " Publishing is locked, so nothing goes out until you unlock it." : automation ? "" : " Publishing automation is off, so nothing goes out by itself."}`, planned: n, plan });
});

const chosen = (b) => {
  const ids = (Array.isArray(b?.ids) ? b.ids : []).filter(isId).slice(0, 500);
  if (ids.length) return { _id: { $in: ids.map(oid) } };
  return typeof b?.plan === "string" && /^[0-9a-f]{10}$/.test(b.plan) ? { plan: b.plan } : fail(400, "invalid_request", "Choose at least one entry.");
};
// at: a new time for one entry. days: moves all chosen entries by whole days.
exports.move = wrap("movePlan", async (req, res) => {
  const b = req.body ?? {};
  const slots = await PublishingSlot.find({ ...chosen(b), state: "SCHEDULED" }).lean();
  if (!slots.length) fail(409, "nothing_to_do", "These entries are not planned any more.");
  const days = int(b.days, -365, 365);
  const to = (s) => (b.at && slots.length === 1 ? new Date(b.at) : days ? new Date(+new Date(s.at) + days * 86400000) : new Date(NaN));
  if (slots.some((s) => !(to(s) > Date.now()))) fail(400, "invalid_request", "Choose a time in the future.");
  for (const s of slots) await PublishingSlot.findOneAndUpdate({ _id: s._id, state: "SCHEDULED" }, { $set: { at: to(s) } });
  res.json({ message: `${slots.length} moved.` });
});
exports.cancel = wrap("cancelPlan", async (req, res) => {
  const filter = chosen(req.body);
  const n = await PublishingSlot.countDocuments({ ...filter, state: "SCHEDULED" });
  if (!n) fail(409, "nothing_to_do", "These entries are not planned any more.");
  await publishing.cancelSlots(filter, "Taken out of the plan.");
  res.json({ message: `${n} taken out of the plan. The approved drafts stay approved.` });
});
