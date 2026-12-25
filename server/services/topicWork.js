// The two kinds of work for blogs that do not exist yet: looking for topics and writing the
// first private draft. They share the queue, the batches, the tickets and the checks of the
// improvement work. A draft is saved with status ADMIN_DRAFT, which no public page shows.
const Blog = require("../models/Blog");
const BlogRevision = require("../models/BlogRevision");
const ContentReview = require("../models/ContentReview");
const EditorialBatch = require("../models/EditorialBatch");
const EditorialJob = require("../models/EditorialJob");
const TopicIdea = require("../models/TopicIdea");
const queue = require("./editorialQueue");
const scheduler = require("./editorialScheduler");
const { readDraft, text, list, httpUrl } = require("./draftIntake");
const { BRIEF, OPEN_CATEGORIES, UNIQUENESS } = require("../utils/editorialRules");
const { nearest, closeness, SAME } = require("../utils/topicMatch");
const { pack, unpack, hashHtml } = require("../utils/contentHtml");
const { istNow } = require("../utils/blogLifecycle");
const { configOf } = require("../utils/campaignPlan");
const { dayOf, atTime } = require("../utils/indianTime");
const { PUBLIC_STATUSES } = require("../utils/publicBlog");

// ── What we have on a topic already ──────────────────────────────────────────
const WHERE = (status) => (PUBLIC_STATUSES.includes(status) ? "published" : status === "ARCHIVED" ? "archived" : "draft");
async function ownTitles(exceptIdea) {
  const [blogs, drafts, ideas] = await Promise.all([
    Blog.find({ status: { $ne: "DRAFT" } }).select("slug title status").lean(), // members' own unfinished drafts are private
    BlogRevision.find({ state: { $in: ["DRAFT", "APPROVED"] } }).select("title").lean(),
    TopicIdea.find({ kind: "IDEA", state: { $nin: ["DISMISSED", "MERGED", "DRAFTED"] } }).select("title state").lean(),
  ]);
  return [
    ...blogs.map((b) => ({ title: b.title, slug: b.slug, where: WHERE(b.status) })),
    ...drafts.map((d) => ({ title: d.title, slug: "", where: "draft" })),
    ...ideas.filter((i) => String(i._id) !== String(exceptIdea)).map((i) => ({ title: i.title, slug: "", where: "idea", id: String(i._id) })),
  ];
}
// The same title can come back as an article and as its draft; it is shown once.
const closest = (title, own, keep = 3) => { const seen = new Set(); return nearest(title, own, { keep: keep + 5 }).filter((x) => !seen.has(x.title) && seen.add(x.title)).slice(0, keep); };

// ── Queueing ─────────────────────────────────────────────────────────────────
async function startTopics(ideas, { kind, preset, adminId }) {
  const s = await queue.settings();
  const use = preset ?? s.preset;
  const info = queue.presetInfo(s, use);
  if (!info.available) return { ok: false, message: `${info.label} is not connected yet. Connect its cloud task first.` };
  if (ideas.length > scheduler.MAX_BATCH) return { ok: false, message: `Up to ${scheduler.MAX_BATCH} at a time.` };
  const today = await EditorialJob.countDocuments({ kind: { $in: ["SEARCH", "NEW"] }, createdAt: { $gte: atTime(dayOf(Date.now()), "00:00") }, state: { $ne: "CANCELLED" } });
  const { cap } = configOf(s);
  if (today + ideas.length > cap) return { ok: false, message: `The daily limit of ${cap} is reached for new blogs. Go on tomorrow, or raise the limit in Settings.` };
  const batch = await EditorialBatch.create({ kind: "TOPICS", state: "ACTIVE", open: true, items: [], options: {}, total: ideas.length, groupSize: 5, runs: 0, note: "", createdAt: new Date(), ...(adminId ? { createdBy: adminId } : {}) });
  let n = 0;
  for (const i of ideas) {
    try {
      await EditorialJob.create({
        kind, blog: i._id, batch: batch._id, slug: "", title: i.title, action: kind === "SEARCH" ? "FIND_TOPICS" : "NEW_BLOG", paragraph: "", preset: use, options: { visual: i.brief?.visual ?? "AUTO" },
        source: "MANUAL", priority: 10, state: "QUEUED", active: true, previousStatus: i.state === "NEEDS_INFO" ? "SHORTLISTED" : i.state, queuedVersion: 0, attempts: 0, rejected: 0, notBefore: new Date(0), createdAt: new Date(),
        ...(adminId ? { requestedBy: adminId } : {}),
      });
      await TopicIdea.findByIdAndUpdate(i._id, { $set: { state: "QUEUED", previous: i.state, note: "", updatedAt: new Date() } });
      n += 1;
    } catch (e) { if (e?.code !== 11000) throw e; }
  }
  await EditorialBatch.findByIdAndUpdate(batch._id, { $set: { total: n } });
  if (!n) { await scheduler.sweep([{ ...batch, _id: batch._id, state: "ACTIVE", total: 0 }]); return { ok: false, message: "Claude is working on this already." }; }
  await queue.log(kind === "SEARCH" ? "A search for topics was ordered." : `${n} new ${n === 1 ? "blog was" : "blogs were"} ordered as private ${n === 1 ? "draft" : "drafts"}.`);
  const run = await scheduler.kick(await EditorialBatch.findById(batch._id).lean(), adminId);
  return { ok: true, run };
}

// ── What the worker is given ─────────────────────────────────────────────────
const briefFor = (t) => {
  const b = t.brief ?? {};
  return {
    subject: b.subject || t.title, audience: b.audience || "anyone interested in the subject", language: BRIEF.language[b.language] ?? "English", location: b.location || "", format: BRIEF.format[b.format] ?? BRIEF.format.AUTO,
    visual: BRIEF.visual[b.visual] ?? BRIEF.visual.AUTO, timeRange: BRIEF.timeRange[b.timeRange] ?? BRIEF.timeRange.ANY, ownerSources: b.sources ?? [],
  };
};
const SEARCH_TASK = "Find 5 to 10 topics for new blogs that fit `brief`. Follow the section \"Finding topics\". Do not write an article.";
const NEW_TASK = "Write the first draft of a new blog from `idea`. Follow the section \"Writing a new blog\". It is saved privately and read by the owner.";

async function payload(job) {
  const t = await TopicIdea.findById(job.blog).lean();
  if (!t) return null;
  const own = await ownTitles(t._id);
  const brief = briefFor(t);
  const pub = own.filter((x) => x.where === "published");
  const base = { id: String(job._id), kind: job.kind, action: job.action, settings: { language: brief.language, visual: brief.visual }, brief, categories: OPEN_CATEGORIES };
  if (job.kind === "SEARCH") {
    // Every title we own would be a long list, so only the public ones and the closest others.
    const close = nearest(brief.subject, own.filter((x) => x.where !== "published"), { keep: 60, from: 0.2 });
    return { ...base, task: SEARCH_TASK, ownerNotes: t.brief?.notes ?? "", existing: [...pub, ...close, ...own.filter((x) => x.where === "idea")].slice(0, 200).map((x) => ({ title: x.title, where: x.where })) };
  }
  return {
    ...base, task: NEW_TASK,
    idea: { title: t.title, pitch: t.pitch, question: t.question, contribution: t.contribution, evidenceNeeded: t.evidence ?? [], illustration: t.illustration, pages: t.pages ?? [], webCheck: t.webCheck },
    ownerNotes: t.brief?.notes ?? "", ownerAnswers: t.answers ?? "", approvedImages: t.brief?.mediaApproved ? (t.brief.media ?? []).map((m) => ({ url: m.url, alt: m.alt, credit: m.credit, licence: m.licence })) : [],
    similarArticles: closest(t.title, own, 8).map((x) => ({ slug: x.slug, title: x.title, where: x.where })),
    publicArticles: pub.slice(0, 80).map((x) => ({ slug: x.slug, title: x.title })),
  };
}

// ── What it hands back ───────────────────────────────────────────────────────
// Each returns { errors } to be corrected, or { status, note, outcome, revision }.
async function acceptTopics(job, b) {
  const search = await TopicIdea.findById(job.blog).lean();
  if (!search) return { gone: true };
  // Sent twice, for example after a lost connection: the first answer stays.
  const before = await TopicIdea.countDocuments({ from: search._id });
  if (before) return { status: "DONE", outcome: "TOPICS", note: `${before} ideas` };
  const errors = [];
  const topics = list(b.topics, 12).map((t) => ({
    title: text(t?.title, 200), pitch: text(t?.pitch, 600), question: text(t?.question, 300), contribution: text(t?.contribution, 500), illustration: text(t?.illustration, 300),
    evidence: list(t?.evidenceNeeded, 8).map((x) => text(x, 250)).filter(Boolean), ask: list(t?.askOwner, 6).map((x) => text(x, 250)).filter(Boolean), overlap: [],
    pages: list(t?.pagesRead, 8).map((p) => ({ title: text(p?.title, 200), url: httpUrl(p?.url) })).filter((p) => p.url),
    nearest: list(t?.nearest, 4).map((n) => ({ title: text(n?.title, 200), where: text(n?.where, 120), slug: "", difference: text(n?.difference, 300) })).filter((n) => n.title),
  }));
  if (topics.length < 5 || topics.length > 10) errors.push("Send 5 to 10 topics.");
  topics.forEach((t, i) => {
    for (const [k, name] of [["title", "title"], ["pitch", "pitch"], ["question", "question"], ["contribution", "contribution"], ["illustration", "illustration"]]) if (!t[k]) errors.push(`Topic ${i + 1}: ${name} is missing.`);
    if (UNIQUENESS.test(`${t.title} ${t.pitch} ${t.contribution} ${t.nearest.map((n) => n.difference).join(" ")}`)) errors.push(`Topic ${i + 1}: do not say that nobody has written about it. Say what the nearest pages leave open.`);
    const twin = topics.findIndex((o, j) => j < i && (o.title.toLowerCase() === t.title.toLowerCase() || closeness(o.title, t.title) >= SAME));
    if (twin >= 0) errors.push(`Topics ${twin + 1} and ${i + 1} answer the same question.`);
  });
  if (errors.length) return { errors: errors.slice(0, 10) };
  const own = await ownTitles();
  const browsed = b.webCheck === "DONE";
  for (const t of topics) {
    // "Checked" needs pages that were really opened for this very idea.
    const done = browsed && t.pages.length > 0;
    await TopicIdea.create({
      ...t, kind: "IDEA", origin: "DISCOVERED", state: "SUGGESTED", from: search._id, brief: { ...search.brief, subject: "", notes: search.brief?.notes ?? "" }, webCheck: done ? "DONE" : "PENDING", ...(done ? { searchedAt: new Date() } : {}),
      overlap: closest(t.title, own).map(({ title, where, slug, score }) => ({ title, where, slug, score })), answers: "", note: "", ...(search.createdBy ? { createdBy: search.createdBy } : {}), createdAt: new Date(),
    });
  }
  return { status: "DONE", outcome: "TOPICS", note: text(b.summary, 500) || `${topics.length} ideas` };
}

async function freeSlug(title, id) {
  // A title in Devanagari has no Latin letters; the owner can still see the full title.
  const base = title.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+/, "").slice(0, 80).replace(/-+$/, "") || `blog-${String(id).slice(-6)}`;
  for (let i = 1; i < 20; i += 1) { const slug = i === 1 ? base : `${base}-${i}`; if (!(await Blog.findOne({ slug }).select("_id").lean())) return slug; }
  return `${base}-${String(id).slice(-6)}`;
}

async function acceptBlog(job, b, { lastTry }) {
  const t = await TopicIdea.findById(job.blog).lean();
  if (!t) return { gone: true };
  // The draft has the id of its job, so the same answer can never make a second one.
  const existing = await Blog.findById(job._id).select("_id").lean();
  const note = text(b.summary, 1000);
  if (!existing) {
    if (note.length < 20) return { errors: ["summary must say in one to three sentences what was written and from what."] };
    if (b.outcome === "NEEDS_FACTS") {
      const ask = list(b.authorQuestions, 10).map((q) => text(q, 300)).filter(Boolean);
      if (!ask.length) return { errors: ["authorQuestions must list the facts that only the owner can give."] };
      await TopicIdea.findByIdAndUpdate(t._id, { $set: { ask } });
      return { status: "NEEDS_INFO", outcome: "NEEDS_FACTS", note };
    }
    if (b.outcome === "DUPLICATE" || b.outcome === "UNSUITABLE") return { status: "SHORTLISTED", outcome: b.outcome, note };
    if (!["IMPROVED", "PARTIAL", "TECHNICAL_REVIEW", "AUTHOR_CONFIRMATION"].includes(b.outcome)) return { errors: ["outcome must be IMPROVED, PARTIAL, TECHNICAL_REVIEW, AUTHOR_CONFIRMATION, NEEDS_FACTS, DUPLICATE or UNSUITABLE."] };
  }
  const media = t.brief?.mediaApproved ? t.brief.media ?? [] : [];
  const notes = [t.brief?.notes, t.answers].filter(Boolean).join("\n");
  const d = await readDraft(b, { original: notes, images: media.map((m) => m.url), options: job.options, action: "NEW_BLOG", lastTry });
  if (!existing) {
    const errors = [...d.errors];
    for (const m of media) if (m.credit && d.html?.includes(m.url.replace(/&/g, "&amp;")) && !d.html.includes(m.credit)) errors.push(`Name the credit "${m.credit}" under its picture.`);
    if (!OPEN_CATEGORIES.includes(b.category)) errors.push("category must be one of `categories`.");
    if (errors.length) return { errors };
    const admin = job.requestedBy ?? t.createdBy;
    const doc = new Blog({
      _id: job._id, slug: await freeSlug(d.title, job._id), title: d.title, category: b.category, tags: [...new Set(list(b.tags, 8).map((x) => text(x, 60)).filter(Boolean))],
      content: pack(d.html), status: "ADMIN_DRAFT", authorDetails: admin, lastUpdatedAt: istNow(), contentOrigin: "AI_ASSISTED",
    });
    await doc.save();
  }
  const blog = await Blog.findById(job._id).select("title category tags content").lean();
  let rev = await BlogRevision.findOne({ blog: blog._id, version: 1 }).select("_id").lean();
  const info = queue.presetInfo(await queue.settings(), job.preset);
  const hash = hashHtml(unpack(blog.content));
  rev ??= await BlogRevision.create({
    blog: blog._id, version: 1, state: "DRAFT", source: "AI_WORKER", title: blog.title, category: blog.category, tags: blog.tags, content: blog.content, contentHash: hash, baseHash: hash,
    aiAssisted: true, note, createdBy: job.requestedBy, createdAt: istNow(),
    ai: { job: job._id, action: job.action, preset: job.preset, aiModel: info.model, effort: info.effort, outcome: b.outcome, ...(d.ai ?? {}), usedNotes: Boolean(notes) },
  });
  const status = d.highStakes ? "TECHNICAL_REVIEW" : { PARTIAL: "NEEDS_ATTENTION", TECHNICAL_REVIEW: "TECHNICAL_REVIEW", AUTHOR_CONFIRMATION: "AUTHOR_APPROVAL_REQUIRED" }[b.outcome] ?? (d.settled ? "READY_FOR_REVIEW" : "AI_IMPROVED");
  await ContentReview.findOneAndUpdate({ blog: blog._id }, { $set: { editorial: { status, at: istNow(), note, job: job._id } } }, { upsert: true });
  await TopicIdea.findByIdAndUpdate(t._id, { $set: { blog: blog._id, ask: [] } });
  return { status: "DRAFTED", outcome: b.outcome, note, revision: rev._id };
}
const accept = (job, b, o) => (job.kind === "SEARCH" ? acceptTopics(job, b) : acceptBlog(job, b, o));

module.exports = { startTopics, payload, accept, ownTitles, closest };
