// /api/admin/editorial/publish — publishing several drafts that a person has approved.
// Only an admin's explicit confirmation starts it: nothing in the queue, no schedule and
// no AdSense event calls this file. Each batch is recorded and can be undone.
const mongoose = require("mongoose");
const Blog = require("../../models/Blog");
const User = require("../../models/User");
const ContentReview = require("../../models/ContentReview");
const BlogRevision = require("../../models/BlogRevision");
const ContentBulkAction = require("../../models/ContentBulkAction");
const { unpack, hashHtml } = require("../../utils/contentHtml");
const { analyseArticle } = require("../../utils/contentAnalysis");
const { loadRows, isPublic } = require("../../utils/contentRows");
const { ARCHIVED, applyApprovedContent, archiveBlog, isPublicStatus, istNow, sendLifecycleError } = require("../../utils/blogLifecycle");
const { checkBlogDuplicate } = require("../../utils/checkBlogDuplicate");
const { PUBLIC_STATUSES } = require("../../utils/publicBlog");
const { revalidate } = require("../../utils/revalidate");
const { shared } = require("./contentRevisionController");

const MAX_BATCH = 50; // articles in one confirmation
const STEP = 5; // articles per request
const PREVIEW_MINUTES = 60;

const wrap = (name, fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    if (sendLifecycleError(error, res)) return;
    console.error(`publish ${name} failed:`, error);
    res.status(500).json({ error: "publish_failed", message: "Something went wrong. Reload to see what was published." });
  }
};
const bad = (res, message, code = "invalid_request", status = 400) => res.status(status).json({ error: code, message });
const isId = (v) => typeof v === "string" && /^[0-9a-f]{24}$/i.test(v);
const oid = (v) => new mongoose.Types.ObjectId(v);

exports.candidates = wrap("candidates", async (_req, res) => {
  const [revisions, rows, history] = await Promise.all([
    BlogRevision.find({ state: "APPROVED" }).select("blog version title approval").lean(), loadRows(),
    ContentBulkAction.find({ action: "PUBLISH", state: { $ne: "PREVIEW" } }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);
  const rowOf = new Map(rows.map((r) => [r._id, r]));
  res.json({
    maxBatch: MAX_BATCH,
    candidates: revisions.flatMap((v) => {
      const r = rowOf.get(String(v.blog));
      return r ? [{ blog: r._id, version: v.version, title: v.title, slug: r.slug, author: r.author, statusGroup: r.statusGroup, approvedAt: v.approval?.at ?? null, note: v.approval?.note ?? "" }] : [];
    }).sort((a, b) => new Date(a.approvedAt ?? 0) - new Date(b.approvedAt ?? 0)),
    history: history.map((h) => ({ _id: h._id, state: h.state, reason: h.reason, createdAt: h.createdAt, total: h.items.length, done: h.items.filter((i) => i.state === "DONE").length, undone: h.items.filter((i) => i.state === "UNDONE").length, failed: h.items.filter((i) => i.state === "FAILED").map((i) => ({ slug: i.slug, error: i.error })) })),
  });
});

// Everything that would make publishing this one wrong. `errors` keep it out of the batch.
async function inspect(blog, revision, { rows, chosenSlugs }) {
  const errors = []; const warnings = [];
  const live = unpack(blog.content);
  const html = unpack(revision.content);
  if (!revision.approval?.by || !revision.approval?.at) errors.push("It has no recorded approval by a person.");
  if (revision.baseHash !== hashHtml(live)) errors.push("The stored article changed after this draft was written.");
  if (rows.some((r) => r.slug === blog.slug && r._id !== String(blog._id) && isPublic(r))) errors.push("Another public article already uses this address.");
  const dup = await checkBlogDuplicate(Blog, { title: revision.title, excludeId: blog._id, original: blog });
  if (dup) errors.push(dup);
  if (blog.status !== ARCHIVED && blog.status !== "ADMIN_DRAFT" && !isPublicStatus(blog.status)) errors.push("It is still in the review queue.");
  if (blog.authorDetails) {
    const author = await User.findById(blog.authorDetails).select("status").lean();
    if (author && author.status !== "ACTIVE") errors.push("The author's account is not active, so their agreement cannot be confirmed.");
  }
  const s = analyseArticle({ html, title: revision.title, category: revision.category });
  const open = new Set([...rows.filter(isPublic).map((r) => r.slug), ...chosenSlugs]);
  const dead = s.links.filter((l) => l !== blog.slug && !open.has(l) && /-/.test(l));
  if (dead.length) warnings.push(`Links to articles that are not public: ${dead.slice(0, 4).join(", ")}`);
  const me = rows.find((r) => r._id === String(blog._id));
  const twins = (me?.similar ?? []).filter((x) => open.has(x.slug));
  if (twins.length) warnings.push(`Similar public article: ${twins.slice(0, 3).map((x) => x.title).join(", ")}`);
  for (const c of revision.ai?.concerns ?? []) warnings.push(`Open question from the draft: ${c}`);
  if (blog.archive?.redirectTo) warnings.push(`The redirect to ${blog.archive.redirectTo} ends, and the article answers at its own address again.`);
  return { errors, warnings, words: s.words };
}

exports.preview = wrap("preview", async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).filter(isId))];
  const reason = String(req.body?.reason ?? "").trim().slice(0, 500);
  if (!ids.length || ids.length > MAX_BATCH) return bad(res, `Select between 1 and ${MAX_BATCH} approved drafts.`);
  if (reason.length < 3) return bad(res, "Give a short reason.", "reason_required");
  const [rows, blogs, revisions] = await Promise.all([
    loadRows(), Blog.find({ _id: { $in: ids } }).select("slug title category tags content status authorDetails archive contentOrigin").lean(), BlogRevision.find({ blog: { $in: ids }, state: "APPROVED" }).lean(),
  ]);
  const chosenSlugs = blogs.map((b) => b.slug);
  const items = [];
  for (const b of blogs) {
    const rev = revisions.find((r) => String(r.blog) === String(b._id));
    const row = rows.find((r) => r._id === String(b._id));
    const base = { blog: String(b._id), slug: b.slug, url: `/blogs/${b.slug}`, oldTitle: b.title, title: rev?.title ?? b.title, author: row?.author ?? "", from: row?.statusGroup ?? "" };
    items.push(rev ? { ...base, version: rev.version, revision: String(rev._id), ...(await inspect(b, rev, { rows, chosenSlugs })) } : { ...base, errors: ["Only a draft that a person has approved can be published."], warnings: [], words: 0 });
  }
  if (new Set(chosenSlugs).size !== chosenSlugs.length) for (const i of items) if (chosenSlugs.filter((s) => s === i.slug).length > 1) i.errors.push("Another selected article has the same address.");
  const good = items.filter((i) => !i.errors.length);
  let batchId = null;
  if (good.length) {
    const doc = await ContentBulkAction.create({
      action: "PUBLISH", state: "PREVIEW", reason, createdBy: oid(req.query.userId), createdAt: istNow(),
      items: good.map((i) => {
        const b = blogs.find((x) => String(x._id) === i.blog);
        return { blog: b._id, slug: b.slug, redirectTo: b.archive?.redirectTo ?? "", revision: oid(i.revision), previousHash: hashHtml(unpack(b.content)), previousStatus: b.status, state: "PENDING", error: "" };
      }),
    });
    batchId = String(doc._id);
  }
  const before = rows.filter(isPublic).length;
  res.json({ batchId, items, ready: good.length, blocked: items.length - good.length, authors: [...new Set(good.map((i) => i.author))], publicBefore: before, publicAfter: before + good.filter((i) => i.from !== "PUBLISHED").length });
});

const refresh = (slugs) => revalidate({ slugs, paths: ["/", "/blogs", "/adminblogs", "/sitemap.xml"], tags: ["blog-lists"] });
const load = async (id) => (isId(id) ? ContentBulkAction.findOne({ _id: id, action: "PUBLISH" }).lean() : null);
const tally = (doc) => ({ total: doc.items.length, left: doc.items.filter((i) => i.state === "PENDING").length, done: doc.items.filter((i) => i.state === "DONE").length, failed: doc.items.filter((i) => i.state === "FAILED").map((i) => ({ slug: i.slug, error: i.error })) });

exports.apply = wrap("apply", async (req, res) => {
  const doc = await load(req.params.id);
  if (!doc) return bad(res, "Preview not found. Preview again.", "preview_missing", 404);
  if (Number(req.body?.confirm) !== doc.items.length) return bad(res, `Type ${doc.items.length} to confirm.`, "confirmation_mismatch");
  if (doc.state === "PREVIEW" && istNow() - new Date(doc.createdAt) > PREVIEW_MINUTES * 60000) return bad(res, "This preview is more than an hour old. Preview again.", "preview_expired", 409);
  const batch = doc.items.filter((i) => i.state === "PENDING").slice(0, STEP);
  for (const item of batch) {
    try {
      const [blog, rev] = await Promise.all([
        Blog.findById(item.blog).select("blogId slug title category tags content status authorDetails contentOrigin archive reviewedBy").lean(), BlogRevision.findById(item.revision).lean(),
      ]);
      // Checked again now: the preview may be minutes old.
      if (rev?.state !== "APPROVED") throw new Error("The draft is not approved any more.");
      if (!blog || rev.baseHash !== hashHtml(unpack(blog.content))) throw new Error("The article changed after the preview.");
      const { at } = await shared.goLive({ blog, rev, adminId: req.query.userId, note: rev.approval.note, restore: true });
      await BlogRevision.findByIdAndUpdate(rev._id, { $set: { state: "PUBLISHED", publishedAt: at } });
      await ContentReview.findOneAndUpdate({ blog: blog._id }, { $set: { improvedAt: at, reviewedAt: at, reviewedBy: oid(req.query.userId), approval: { by: rev.approval.by, at: rev.approval.at, note: rev.approval.note, contentHash: rev.contentHash } } }, { upsert: true });
      item.state = "DONE";
    } catch (error) {
      item.state = "FAILED";
      item.error = String(error.message).slice(0, 300);
    }
  }
  const t = tally(doc);
  await ContentBulkAction.findByIdAndUpdate(doc._id, { $set: { items: doc.items, state: t.left ? "RUNNING" : "DONE", ...(t.left ? {} : { finishedAt: istNow() }) } });
  if (batch.length) refresh(batch.map((i) => i.slug));
  res.json(t);
});

// Puts the earlier text back and archives the article again where it was archived before.
exports.undo = wrap("undo", async (req, res) => {
  const doc = await load(req.params.id);
  if (!doc) return bad(res, "Batch not found.", "not_found", 404);
  const batch = doc.items.filter((i) => i.state === "DONE").slice(0, STEP);
  const problems = [];
  for (const item of batch) {
    try {
      const [blog, rev, all] = await Promise.all([Blog.findById(item.blog).select("slug content status contentOrigin").lean(), BlogRevision.findById(item.revision).lean(), shared.loadRevisions(item.blog)]);
      if (!blog || hashHtml(unpack(blog.content)) !== rev.contentHash) throw new Error("The article was edited after it was published. Undo it on its own page.");
      const before = all.find((r) => r.contentHash === item.previousHash);
      // Out of public view first. The old redirect returns only if its target is still public.
      if (!isPublicStatus(item.previousStatus) && isPublicStatus(blog.status)) {
        const target = item.redirectTo ? await Blog.findOne({ slug: item.redirectTo, status: { $in: PUBLIC_STATUSES } }).select("_id").lean() : null;
        await archiveBlog(Blog, String(item.blog), { adminId: req.query.userId, reason: "Undo of a bulk publication", redirectTo: target ? item.redirectTo : "" });
      }
      if (before && before.contentHash !== rev.contentHash) {
        await applyApprovedContent(Blog, blog._id, { adminId: req.query.userId, note: "Undo of a bulk publication", expectedContent: blog.content, fields: { title: before.title, category: before.category, tags: before.tags, content: before.content } });
      }
      await BlogRevision.findByIdAndUpdate(rev._id, { $set: { state: "APPROVED" }, $unset: { publishedAt: 1 } });
      item.state = "UNDONE";
    } catch (error) {
      item.state = "FAILED";
      item.error = String(error.message).slice(0, 300);
      problems.push({ slug: item.slug, error: item.error });
    }
  }
  await ContentBulkAction.findByIdAndUpdate(doc._id, { $set: { items: doc.items } });
  if (batch.length) refresh(batch.map((i) => i.slug));
  res.json({ left: doc.items.filter((i) => i.state === "DONE").length, undone: doc.items.filter((i) => i.state === "UNDONE").length, failed: problems });
});
