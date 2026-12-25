// /api/admin/editorial/topics — ideas for new blogs and the private drafts written from
// them. Choosing a topic allows Claude to write a draft, nothing more: the draft has to be
// read and approved like any other, and the publishing lock applies.
const mongoose = require("mongoose");
const Blog = require("../../models/Blog");
const EditorialJob = require("../../models/EditorialJob");
const TopicIdea = require("../../models/TopicIdea");
const topics = require("../../services/topicWork");
const scheduler = require("../../services/editorialScheduler");
const { httpUrl } = require("../../services/draftIntake");
const { BRIEF, PRESETS } = require("../../utils/editorialRules");
const { SAME } = require("../../utils/topicMatch");
const { shared } = require("./contentRevisionController");

const { wrap, fail } = shared;
const oid = (v) => new mongoose.Types.ObjectId(v);
const isId = (v) => typeof v === "string" && /^[0-9a-f]{24}$/i.test(v);
const line = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const block = (v, max) => String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);

// Checks what the owner typed. Returns only known fields.
function readBrief(raw = {}, old = {}) {
  const b = { ...old, ...raw };
  const pick = (k) => (Object.hasOwn(BRIEF[k], b[k]) ? b[k] : Object.keys(BRIEF[k])[0]);
  const sources = (Array.isArray(b.sources) ? b.sources : []).map((u) => line(u, 500)).filter(Boolean).slice(0, 10).map((u) => httpUrl(u) || fail(400, "invalid_request", `This is not a web address: ${u.slice(0, 80)}`));
  const media = (Array.isArray(b.media) ? b.media : []).slice(0, 8).map((m) => {
    const url = httpUrl(m?.url);
    if (!url.startsWith("https://")) fail(400, "invalid_request", "Every picture needs an address that begins with https://");
    const alt = line(m.alt, 300);
    if (alt.length < 5) fail(400, "invalid_request", "Say in a few words what each picture shows.");
    return { url, alt, credit: line(m.credit, 120), licence: line(m.licence, 120) };
  });
  if (media.length && b.mediaApproved !== true) fail(400, "rights_required", "Confirm that you may publish these pictures.");
  return {
    subject: line(b.subject, 300), audience: line(b.audience, 200), location: line(b.location, 120), language: pick("language"), format: pick("format"), visual: pick("visual"), timeRange: pick("timeRange"),
    preset: Object.hasOwn(PRESETS, b.preset) ? b.preset : "", notes: block(b.notes, 8000), sources, media, mediaApproved: Boolean(media.length && b.mediaApproved === true),
  };
}
const load = async (id) => (isId(id) && (await TopicIdea.findById(id).lean())) || fail(404, "not_found", "Topic not found.");
const open = (t) => (["QUEUED", "WORKING"].includes(t.state) ? fail(409, "in_queue", "Claude is working on this. Wait or cancel first.") : t);
const overlapOf = async (title, id) => topics.closest(title, await topics.ownTitles(id)).map(({ title: name, where, slug, score }) => ({ title: name, where, slug, score }));

const GROUPS = { new: ["SUGGESTED"], shortlist: ["SHORTLISTED", "NEEDS_INFO", "FAILED"], working: ["QUEUED", "WORKING"], drafted: ["DRAFTED"], closed: ["DISMISSED", "MERGED"] };
exports.list = wrap("topics", async (req, res) => {
  const group = Object.hasOwn(GROUPS, req.query.group) ? req.query.group : "shortlist";
  const limit = 20;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const filter = { kind: "IDEA", state: { $in: GROUPS[group] } };
  const [ideas, counts, searches] = await Promise.all([
    TopicIdea.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Promise.all(Object.values(GROUPS).map((states) => TopicIdea.countDocuments({ kind: "IDEA", state: { $in: states } }))),
    TopicIdea.find({ kind: "SEARCH" }).sort({ createdAt: -1 }).limit(5).select("title state note brief createdAt").lean(),
  ]);
  const drafts = await Blog.find({ _id: { $in: ideas.map((i) => i.blog).filter(Boolean) } }).select("status").lean();
  const statusOf = new Map(drafts.map((d) => [String(d._id), d.status]));
  const jobs = await EditorialJob.find({ blog: { $in: [...ideas, ...searches].map((i) => i._id) }, active: true }).select("blog stage batch state").lean();
  const jobOf = new Map(jobs.map((j) => [String(j.blog), { _id: j._id, state: j.state, stage: j.stage ?? "", batch: j.batch ?? null }]));
  const view = (t) => ({ ...t, job: jobOf.get(String(t._id)) ?? null, blogStatus: t.blog ? statusOf.get(String(t.blog)) ?? null : null });
  const names = Object.keys(GROUPS);
  const total = counts[names.indexOf(group)];
  res.json({ group, counts: Object.fromEntries(names.map((k, i) => [k, counts[i]])), ideas: ideas.map(view), searches: searches.map(view), total, page, pages: Math.max(1, Math.ceil(total / limit)), choices: BRIEF });
});

// An idea of the owner's own. `NOTES` starts from what they lived through or wrote down.
exports.create = wrap("createTopic", async (req, res) => {
  const b = req.body ?? {};
  const title = line(b.title, 200);
  if (title.length < 5) fail(400, "invalid_request", "Write the topic in a few words.");
  const brief = readBrief(b.brief);
  const origin = b.origin === "NOTES" ? "NOTES" : "OWN";
  if (origin === "NOTES" && brief.notes.length < 40) fail(400, "invalid_request", "Write a few sentences about what happened or what you know.");
  const overlap = await overlapOf(title);
  // Nobody has looked at the web for it yet, and the page says so.
  const doc = await TopicIdea.create({ kind: "IDEA", origin, state: "SHORTLISTED", title, pitch: line(b.pitch, 600), question: line(b.question, 300), brief, webCheck: "PENDING", pages: [], nearest: [], overlap, evidence: [], ask: [], answers: "", note: "", contribution: "", illustration: "", createdBy: oid(req.query.userId), createdAt: new Date() });
  res.json({ message: "Topic saved. Nothing is written yet.", _id: doc._id, overlap });
});

exports.search = wrap("searchTopics", async (req, res) => {
  const b = req.body ?? {};
  const brief = readBrief(b.brief);
  if (brief.subject.length < 3) fail(400, "invalid_request", "Say what the ideas should be about, for example a subject or a place.");
  if (await EditorialJob.findOne({ kind: "SEARCH", active: true }).select("_id").lean()) fail(409, "in_queue", "A search is waiting or running already.");
  const t = await TopicIdea.create({ kind: "SEARCH", origin: "DISCOVERED", state: "SUGGESTED", title: `Ideas: ${brief.subject}`.slice(0, 200), brief, pages: [], nearest: [], overlap: [], evidence: [], ask: [], answers: "", note: "", createdBy: oid(req.query.userId), createdAt: new Date() });
  const r = await topics.startTopics([t], { kind: "SEARCH", preset: brief.preset || undefined, adminId: req.query.userId });
  if (!r.ok) { await TopicIdea.findByIdAndUpdate(t._id, { $set: { state: "FAILED", note: r.message } }); fail(409, "not_possible", r.message); }
  res.json({ message: r.run?.ok ? "Claude accepted the start. The ideas appear here, usually after some minutes." : "The search waits in the queue and starts by itself.", _id: t._id });
});

exports.update = wrap("updateTopic", async (req, res) => {
  const t = open(await load(req.params.id));
  const b = req.body ?? {};
  const $set = { updatedAt: new Date() };
  if (b.title !== undefined) { $set.title = line(b.title, 200); if ($set.title.length < 5) fail(400, "invalid_request", "Write the topic in a few words."); $set.overlap = await overlapOf($set.title, t._id); }
  if (b.pitch !== undefined) $set.pitch = line(b.pitch, 600);
  if (b.brief !== undefined) $set.brief = readBrief(b.brief, t.brief);
  if (b.answers !== undefined) $set.answers = block(b.answers, 6000);
  await TopicIdea.findByIdAndUpdate(t._id, { $set });
  res.json({ message: "Saved.", ...($set.overlap ? { overlap: $set.overlap } : {}) });
});

const ACTIONS = {
  shortlist: { from: ["SUGGESTED", "DISMISSED"], set: { state: "SHORTLISTED" }, message: "On your shortlist." },
  dismiss: { from: ["SUGGESTED", "SHORTLISTED", "NEEDS_INFO", "FAILED"], set: { state: "DISMISSED" }, message: "Put aside. You find it under Closed." },
  async merge(t, b) {
    const target = open(await load(b.into));
    if (String(target._id) === String(t._id) || target.kind !== "IDEA" || ["DISMISSED", "MERGED", "DRAFTED"].includes(target.state)) fail(400, "invalid_request", "Choose another open topic.");
    // What was found for one idea helps the other; nothing is lost.
    const both = (k, key, max) => [...new Map([...(target[k] ?? []), ...(t[k] ?? [])].map((x) => [key(x), x])).values()].slice(0, max);
    const notes = [target.brief?.notes, t.brief?.notes].filter(Boolean);
    await TopicIdea.findByIdAndUpdate(target._id, { $set: {
      pages: both("pages", (p) => p.url, 12), nearest: both("nearest", (x) => x.title, 8), evidence: both("evidence", String, 12), ask: both("ask", String, 10),
      pitch: [target.pitch, `Also covers: ${t.title}. ${t.question}`].filter(Boolean).join(" ").trim().slice(0, 900), "brief.notes": [...new Set(notes)].join("\n\n").slice(0, 8000), updatedAt: new Date(),
    } });
    await TopicIdea.findByIdAndUpdate(t._id, { $set: { state: "MERGED", mergedInto: target._id, updatedAt: new Date() } });
    return `Merged into "${target.title}".`;
  },
};
exports.act = wrap("topicAction", async (req, res) => {
  const t = open(await load(req.params.id));
  const act = Object.hasOwn(ACTIONS, req.params.action) ? ACTIONS[req.params.action] : fail(404, "not_found", "Unknown action.");
  if (t.kind !== "IDEA" || (act.from ?? ["SUGGESTED", "SHORTLISTED", "NEEDS_INFO", "FAILED"]).includes(t.state) === false) fail(409, "not_possible", "This is not possible any more. Reload the page.");
  if (typeof act === "function") return res.json({ message: await act(t, req.body ?? {}) });
  await TopicIdea.findByIdAndUpdate(t._id, { $set: { ...act.set, updatedAt: new Date() } });
  res.json({ message: act.message });
});

// The owner chose these topics. Each one becomes a private draft, never a public page.
exports.draft = wrap("draftTopics", async (req, res) => {
  const b = req.body ?? {};
  const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).filter(isId))];
  if (!ids.length) fail(400, "invalid_request", "Choose at least one topic.");
  if (Number(b.confirm) !== ids.length) fail(400, "confirmation_mismatch", `Confirm ${ids.length}.`);
  if (b.preset && !Object.hasOwn(PRESETS, b.preset)) fail(400, "invalid_request", "Unknown preset.");
  const ideas = await TopicIdea.find({ _id: { $in: ids.map(oid) } }).lean();
  for (const t of ideas) {
    if (t.kind !== "IDEA" || !["SHORTLISTED", "NEEDS_INFO", "FAILED"].includes(t.state)) fail(409, "not_possible", `"${t.title}" is not on your shortlist.`);
    if (t.state === "NEEDS_INFO" && (t.answers ?? "").trim().length < 10) fail(409, "facts_missing", `Answer the questions on "${t.title}" first.`);
    const twin = (await overlapOf(t.title, t._id)).find((x) => x.score >= SAME && x.where !== "idea");
    if (twin && b.sameAnyway !== true) fail(409, "overlap", `"${t.title}" is very close to "${twin.title}" (${twin.where}). Improve that one, or confirm that you want a second blog.`);
  }
  if (ideas.length !== ids.length) fail(409, "not_found", "One of these topics does not exist any more.");
  const r = await topics.startTopics(ideas, { kind: "NEW", preset: b.preset || (ideas.length === 1 ? ideas[0].brief?.preset : "") || undefined, adminId: req.query.userId });
  if (!r.ok) fail(409, "not_possible", r.message);
  res.json({ message: `${scheduler.plural(ideas.length)} ordered as private ${ideas.length === 1 ? "draft" : "drafts"}. ${r.run?.ok ? "Claude accepted the start." : "The work starts with the next check."}` });
});
