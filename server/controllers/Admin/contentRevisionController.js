// /api/admin/content — one article: compare, draft, approve, publish, roll back,
// export for outside editing and import again. Importing can only ever create drafts.
const mongoose = require("mongoose");
const Blog = require("../../models/Blog");
const User = require("../../models/User");
const Admin = require("../../models/Admin");
const ContentReview = require("../../models/ContentReview");
const BlogRevision = require("../../models/BlogRevision");
const { MAX_HTML_BYTES, pack, unpack, hashHtml, sanitizeArticle, parseFrontMatter, markdownToHtml } = require("../../utils/contentHtml");
const { analyseArticle } = require("../../utils/contentAnalysis");
const { summariseScore } = require("../../utils/contentScore");
const { loadRows, isPublic } = require("../../utils/contentRows");
const { saveSignals } = require("./contentQualityController");
const { checkBlogDuplicate } = require("../../utils/checkBlogDuplicate");
const { ARCHIVED, isPublicStatus, applyApprovedContent, BlogLifecycleError, sendLifecycleError, istNow } = require("../../utils/blogLifecycle");
const { revalidate } = require("../../utils/revalidate");
const { assertPublishingOpen } = require("../../utils/publishingLock");
const PublishingSlot = require("../../models/PublishingSlot");

const fail = (status, code, message) => { throw new BlogLifecycleError(status, code, message); };
const wrap = (name, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (sendLifecycleError(error, res)) return;
    if (error?.code === 11000) {
      return res.status(409).json({ error: "newer_revision", message: "Someone else saved a version at the same moment. Reload and try again." });
    }
    console.error(`content ${name} failed:`, error);
    res.status(500).json({ error: "content_failed", message: "Something went wrong. The live blog was not changed." });
  }
};
const text = (v, max) => String(v ?? "").trim().slice(0, max);
const oid = (v) => new mongoose.Types.ObjectId(v);
const isId = (v) => typeof v === "string" && mongoose.Types.ObjectId.isValid(v);

// What an editor confirms before approving. All are required.
const CHECKLIST = {
  accuracy: "Facts and version numbers were checked",
  code: "Code was run, or is marked as not tested",
  links: "Links open the right pages",
  authorship: "First-person statements are true, and the author agrees with the changes",
};

async function loadBlog(id) {
  if (!isId(id)) fail(404, "blog_not_found", "Blog not found.");
  const blog = await Blog.findById(id).select("blogId slug title category tags content status authorDetails createdAt lastUpdatedAt blogViews contentOrigin editorialApproval archive archiveHistory").lean();
  // An author's own unsubmitted draft is private.
  if (!blog || blog.status === "DRAFT") fail(404, "blog_not_found", "Blog not found.");
  return blog;
}
const loadRevisions = (blogId) => BlogRevision.find({ blog: blogId }).sort({ version: -1 }).lean();

async function loadRevision(id) {
  const rev = isId(id) ? await BlogRevision.findById(id).lean() : null;
  if (!rev) fail(404, "revision_not_found", "Version not found.");
  const [blog, all] = await Promise.all([loadBlog(String(rev.blog)), loadRevisions(rev.blog)]);
  return { rev, blog, all };
}

// Keeps a copy of the live text before anything can replace it: the original on first
// contact, and later any edit that was made on another screen.
async function snapshotLive(blog, all, adminId) {
  const liveHash = hashHtml(unpack(blog.content));
  if (all.some((r) => r.contentHash === liveHash && ["SNAPSHOT", "PUBLISHED"].includes(r.state))) return { liveHash, all };
  const doc = {
    blog: blog._id, version: (all[0]?.version ?? 0) + 1, state: "SNAPSHOT", source: all.length ? "EXTERNAL_EDIT" : "ORIGINAL",
    title: blog.title, category: blog.category, tags: blog.tags ?? [], content: blog.content, contentHash: liveHash, baseHash: liveHash,
    aiAssisted: Boolean(blog.contentOrigin), note: "", createdBy: oid(adminId), createdAt: istNow(),
  };
  await BlogRevision.create(doc);
  return { liveHash, all: [doc, ...all] };
}

const retireDrafts = (blogId, exceptVersion) =>
  BlogRevision.updateMany({ blog: blogId, state: { $in: ["DRAFT", "APPROVED"] }, version: { $ne: exceptVersion } }, { $set: { state: "SUPERSEDED" } });

// A plan entry belongs to one exact approved version.
const dropPlan = (blogId, why) => PublishingSlot.updateMany({ blog: blogId, state: "SCHEDULED" }, { $set: { state: "CANCELLED", error: why, finishedAt: new Date() }, $unset: { active: 1 } });

const revisionMeta = (r, liveHash, names) => ({
  _id: r._id, version: r.version, state: r.state, source: r.source, title: r.title, note: r.note, aiAssisted: r.aiAssisted,
  createdAt: r.createdAt, createdBy: r.source === "AI_WORKER" ? "Claude (editorial queue)" : names.get(String(r.createdBy)) ?? "Admin", ai: r.ai ?? null, readAt: r.read?.at ?? null, publishedAt: r.publishedAt ?? null,
  approval: r.approval ? { ...r.approval, by: names.get(String(r.approval.by)) ?? "Admin" } : null,
  isLive: r.contentHash === liveHash, stale: ["DRAFT", "APPROVED"].includes(r.state) && r.baseHash !== liveHash,
});

// The editorial status is a note for editors and never changes who can see an article.
const setEditorial = (blogId, fields) =>
  ContentReview.findOneAndUpdate({ blog: blogId }, { $set: { editorial: { at: istNow(), ...fields } } }, { upsert: true });

// ── Read ─────────────────────────────────────────────────────────────────────
exports.detail = wrap("detail", async (req, res) => {
  const blog = await loadBlog(req.params.id);
  const [all, review, author, admins, twin] = await Promise.all([
    loadRevisions(blog._id),
    ContentReview.findOne({ blog: blog._id }).lean(),
    blog.authorDetails ? User.findById(blog.authorDetails).select("fullName userName status").lean() : null,
    Admin.find({}).select("fullName").lean(),
    Blog.findOne({ slug: blog.slug, _id: { $ne: blog._id } }).select("title").lean(),
  ]);
  const names = new Map(admins.map((a) => [String(a._id), a.fullName]));
  const html = unpack(blog.content);
  const liveHash = hashHtml(html);
  const signals = analyseArticle({ html, title: blog.title, category: blog.category });
  const similar = review?.signals?.similar ?? [];
  const pending = all.find((r) => ["DRAFT", "APPROVED"].includes(r.state));
  // Links to our own articles that a visitor cannot open.
  const linked = signals.links.length ? await Blog.find({ slug: { $in: signals.links } }).select("slug status").lean() : [];
  res.json({
    article: {
      _id: blog._id, blogId: blog.blogId, slug: blog.slug, title: blog.title, category: blog.category ?? "", tags: blog.tags ?? [],
      status: blog.status, createdAt: blog.createdAt, lastUpdatedAt: blog.lastUpdatedAt, views: blog.blogViews ?? 0,
      author: author && author.status !== "DELETED" ? { fullName: author.fullName, userName: author.userName } : null,
      contentOrigin: blog.contentOrigin ?? null, archive: blog.archive ?? null, archiveHistory: blog.archiveHistory ?? [],
      html, contentHash: liveHash, sharesAddressWith: twin?.title ?? null,
      previewHtml: sanitizeArticle(html).html, // members' HTML must not run inside the admin's session
    },
    review: {
      classification: review?.classification ?? "REVIEW", source: review?.classificationSource ?? null, reason: review?.classificationReason ?? "",
      recommendedAction: review?.recommendedAction ?? "", mergeInto: review?.mergeInto ?? "", notes: [...(review?.notes ?? [])].reverse(),
      reviewedAt: review?.reviewedAt ?? null, score: summariseScore(review?.scores, signals.measured),
      editorial: review?.editorial ?? { status: "NOT_STARTED" },
      approval: review?.approval ? { ...review.approval, by: names.get(String(review.approval.by)) ?? "Admin", current: review.approval.contentHash === liveHash } : null,
    },
    signals: { words: signals.words, codeBlocks: signals.codeBlocks, issues: signals.issues, similar, unavailableLinks: linked.filter((b) => !isPublic(b)).map((b) => b.slug) },
    draft: pending ? { ...revisionMeta(pending, liveHash, names), html: unpack(pending.content), category: pending.category, tags: pending.tags } : null,
    revisions: all.map((r) => revisionMeta(r, liveHash, names)),
    latestVersion: all[0]?.version ?? 0,
    checklist: CHECKLIST,
  });
});

exports.revision = wrap("revision", async (req, res) => {
  const { rev } = await loadRevision(req.params.rid);
  res.json({ _id: rev._id, version: rev.version, state: rev.state, source: rev.source, title: rev.title, category: rev.category, tags: rev.tags, html: sanitizeArticle(unpack(rev.content)).html });
});

// ── Drafts ───────────────────────────────────────────────────────────────────
// Problems that stop a draft from being saved. `warnings` are shown, not enforced.
function checkDraft(html, { removed = [], before } = {}) {
  const errors = [];
  const warnings = [];
  if (Buffer.byteLength(html, "utf8") > MAX_HTML_BYTES) errors.push("The blog is larger than 600 KB.");
  const s = analyseArticle({ html });
  const has = (c) => s.issues.find((i) => i.code === c);
  if (has("EMPTY")) errors.push("The blog is empty or almost empty.");
  if (has("PLACEHOLDER")) errors.push(`Unfinished text: ${has("PLACEHOLDER").detail}`);
  if (has("CHAT_LEFTOVER")) errors.push(`Text from an AI chat was left in: "${has("CHAT_LEFTOVER").detail}"`);
  if (has("RAW_MARKDOWN")?.severity === "high") errors.push("Markdown code fences are visible in the text.");
  const lost = removed.filter((r) => !["html", "head", "body", "meta", "title", "style"].includes(r.tag));
  if (lost.length) warnings.push(`Not allowed and removed: ${lost.map((r) => `<${r.tag}>${r.count > 1 ? ` ×${r.count}` : ""}`).join(", ")}. If this was sample code, escape it.`);
  for (const c of ["REPEATED_TEXT", "CODE_SYNTAX", "OUTDATED", "BAD_LINK", "UNSOURCED_NUMBER", "PERSONAL_CLAIM", "GENERIC_INTRO", "GENERIC_ENDING"]) if (has(c)) warnings.push(has(c).detail);
  if (before) {
    if (s.codeBlocks < before.codeBlocks) warnings.push(`${before.codeBlocks - s.codeBlocks} fewer code samples than the current version`);
    if (before.words > 200 && s.words < before.words * 0.5) warnings.push(`Much shorter: ${s.words} words, was ${before.words}`);
  }
  return { errors, warnings, words: s.words, codeBlocks: s.codeBlocks, links: s.links };
}

const cleanTags = (tags, fallback) => (Array.isArray(tags) ? [...new Set(tags.map((t) => text(t, 60)).filter(Boolean))].slice(0, 15) : fallback ?? []);

async function addDraft({ blog, all, adminId, title, category, tags, html, note, aiAssisted, source, ai }) {
  const snap = await snapshotLive(blog, all, adminId);
  const version = snap.all[0].version + 1;
  const doc = await BlogRevision.create({
    blog: blog._id, version, state: "DRAFT", source, title, category, tags,
    content: pack(html), contentHash: hashHtml(html), baseHash: snap.liveHash,
    aiAssisted: Boolean(aiAssisted), note: text(note, 1000), createdBy: oid(adminId), createdAt: istNow(), ...(ai ? { ai } : {}),
  });
  await retireDrafts(blog._id, version);
  await dropPlan(blog._id, "A newer draft was saved.");
  return { version, _id: doc?._id };
}

exports.saveDraft = wrap("saveDraft", async (req, res) => {
  const { html, note, baseHash, latestVersion } = req.body ?? {};
  const blog = await loadBlog(req.params.id);
  const all = await loadRevisions(blog._id);
  if (Number(latestVersion ?? -1) !== (all[0]?.version ?? 0)) fail(409, "newer_revision", "A newer version was saved after you opened this blog. Reload before saving, so it is not overwritten.");
  if (baseHash !== hashHtml(unpack(blog.content))) fail(409, "live_article_changed", "The live blog changed after you opened it. Reload and compare first.");
  const title = text(req.body.title, 300) || blog.title;
  const dup = await checkBlogDuplicate(Blog, { title, excludeId: blog._id, original: blog });
  if (dup) fail(409, "duplicate_title", dup);
  const { html: clean, removed } = sanitizeArticle(html);
  const check = checkDraft(clean, { removed });
  if (check.errors.length) fail(400, "draft_invalid", check.errors.join(" "));
  const previous = all.find((r) => ["DRAFT", "APPROVED"].includes(r.state));
  const saved = await addDraft({
    blog, all, adminId: req.query.userId, title, category: text(req.body.category, 80) || blog.category, tags: cleanTags(req.body.tags, blog.tags),
    // Once AI use is recorded on a line of drafts it stays recorded.
    html: clean, note, aiAssisted: req.body.aiAssisted === true || previous?.aiAssisted, source: "EDITOR",
  });
  // A person has now worked on it, so whatever the queue reported is settled.
  await setEditorial(blog._id, { status: "READY_FOR_REVIEW", note: "Edited by hand", by: oid(req.query.userId) });
  res.json({ message: `Draft saved as version ${saved.version}.`, version: saved.version, warnings: check.warnings });
});

// One rule for approving a single draft and for approving several that were read before.
async function approveRevision({ rev, blog, all, checklist, note: rawNote, adminId }) {
  if (rev.state !== "DRAFT") fail(409, "not_a_draft", "Only the current draft can be approved.");
  if (rev.version !== all[0].version) fail(409, "newer_revision", "There is a newer version. Reload and approve that one.");
  if (rev.baseHash !== hashHtml(unpack(blog.content))) fail(409, "live_article_changed", "The live blog changed after this draft was written. Save the draft again after comparing.");
  const ticked = Array.isArray(checklist) ? checklist : [];
  const missing = Object.keys(CHECKLIST).filter((k) => !ticked.includes(k));
  if (missing.length) fail(400, "checklist_incomplete", `Still to confirm: ${missing.map((k) => CHECKLIST[k]).join("; ")}.`);
  const note = text(rawNote, 1000);
  if (note.length < 10) fail(400, "approval_note_required", "Write what you checked (at least 10 characters).");
  await BlogRevision.findByIdAndUpdate(rev._id, { $set: { state: "APPROVED", approval: { by: oid(adminId), at: istNow(), note, checklist: Object.keys(CHECKLIST), contentHash: hashHtml(unpack(rev.content)), visuals: (rev.ai?.visuals ?? []).filter((v) => v.shown).map((v) => v.id) } } });
  await setEditorial(blog._id, { status: "APPROVED", note, by: oid(adminId) });
}
exports.approve = wrap("approve", async (req, res) => {
  const { rev, blog, all } = await loadRevision(req.params.rid);
  await approveRevision({ rev, blog, all, checklist: req.body?.checklist, note: req.body?.note, adminId: req.query.userId });
  res.json({ message: `Version ${rev.version} approved. It is not public until you publish it.` });
});

// Puts a stored version live, then refreshes the measurements and the public pages.
async function goLive({ blog, rev, adminId, note, restore }) {
  const dup = await checkBlogDuplicate(Blog, { title: rev.title, excludeId: blog._id, original: blog });
  if (dup) fail(409, "duplicate_title", dup);
  const updated = await applyApprovedContent(Blog, blog._id, {
    adminId, note, expectedContent: blog.content, restore, aiAssisted: rev.aiAssisted,
    fields: { title: rev.title, category: rev.category, tags: rev.tags, content: rev.content },
  });
  const at = istNow();
  await saveSignals([{ ...blog, title: rev.title, category: rev.category, content: rev.content }]);
  if (isPublicStatus(updated.status)) {
    const author = blog.authorDetails ? await User.findById(blog.authorDetails).select("userName").lean() : null;
    revalidate({ slug: blog.slug, username: author?.userName, paths: ["/", "/blogs", "/adminblogs", "/sitemap.xml"], tags: ["blog-lists"] });
  }
  return { updated, at };
}

exports.publish = wrap("publish", async (req, res) => {
  await assertPublishingOpen();
  const { rev, blog } = await loadRevision(req.params.rid);
  if (rev.state !== "APPROVED") fail(409, "approval_required", "Approve this draft before publishing it.");
  const { approvalProblem, addressTaken } = require("../../services/publishing"); // here, because that file needs this one
  if (approvalProblem(rev)) fail(409, "approval_changed", approvalProblem(rev));
  if (await addressTaken(blog)) fail(409, "address_taken", "Another public blog uses this address.");
  if (rev.baseHash !== hashHtml(unpack(blog.content))) fail(409, "live_article_changed", "The live blog changed after this draft was written. Save the draft again after comparing.");
  if (blog.status === ARCHIVED && req.body?.restore !== true) fail(409, "archived", "This blog is archived. Confirm that it should be restored with the new text.");
  const { updated, at } = await goLive({ blog, rev, adminId: req.query.userId, note: rev.approval.note, restore: true });
  await BlogRevision.findByIdAndUpdate(rev._id, { $set: { state: "PUBLISHED", publishedAt: at } });
  await ContentReview.findOneAndUpdate(
    { blog: blog._id },
    { $set: { improvedAt: at, reviewedAt: at, reviewedBy: oid(req.query.userId), approval: { by: rev.approval.by, at: rev.approval.at, note: rev.approval.note, contentHash: rev.contentHash } } },
    { upsert: true },
  );
  await dropPlan(blog._id, "Published by hand.");
  res.json({ message: `Version ${rev.version} is live.`, status: updated.status, slug: updated.slug });
});

// Copies an earlier live version forward as a new version, so history stays complete.
exports.rollback = wrap("rollback", async (req, res) => {
  const { rev, blog, all } = await loadRevision(req.params.rid);
  if (!["SNAPSHOT", "PUBLISHED"].includes(rev.state)) fail(409, "never_live", "Only a version that has been live can be restored. Open a draft to edit it instead.");
  if (!isPublicStatus(blog.status) && blog.status !== ARCHIVED) fail(409, "not_published", "This blog has not been published yet.");
  const note = text(req.body?.note, 1000);
  if (note.length < 10) fail(400, "approval_note_required", "Say why you are going back (at least 10 characters).");
  const snap = await snapshotLive(blog, all, req.query.userId);
  if (rev.contentHash === snap.liveHash) fail(409, "already_live", "This version is already live.");
  const { updated, at } = await goLive({ blog, rev, adminId: req.query.userId, note, restore: false });
  const version = snap.all[0].version + 1;
  await BlogRevision.create({
    blog: blog._id, version, state: "PUBLISHED", source: "ROLLBACK", title: rev.title, category: rev.category, tags: rev.tags,
    content: rev.content, contentHash: rev.contentHash, baseHash: snap.liveHash, aiAssisted: rev.aiAssisted,
    note: `Back to version ${rev.version}. ${note}`, createdBy: oid(req.query.userId), createdAt: at, publishedAt: at,
    approval: { by: oid(req.query.userId), at, note, checklist: [] },
  });
  await retireDrafts(blog._id, version);
  res.json({ message: `Version ${rev.version} is live again.`, status: updated.status });
});

exports.discardDraft = wrap("discardDraft", async (req, res) => {
  const { rev } = await loadRevision(req.params.rid);
  if (!["DRAFT", "APPROVED"].includes(rev.state)) fail(409, "not_a_draft", "Only a draft can be set aside.");
  await BlogRevision.findByIdAndUpdate(rev._id, { $set: { state: "SUPERSEDED" } });
  await dropPlan(rev.blog, "The draft was rejected.");
  const why = text(req.body?.note, 1000);
  if (["AI_WORKER"].includes(rev.source) || rev.state === "APPROVED") await setEditorial(rev.blog, { status: "NEEDS_ATTENTION", note: why ? `Draft rejected: ${why}` : "Draft rejected", by: oid(req.query.userId) });
  res.json({ message: "Draft set aside. It stays in the history." });
});

// ── Export for outside editing ───────────────────────────────────────────────
const MAX_EXPORT = 50;
exports.exportArticles = wrap("export", async (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).filter(isId);
  if (!ids.length || ids.length > MAX_EXPORT) fail(400, "invalid_selection", `Select between 1 and ${MAX_EXPORT} blogs.`);
  const [blogs, reviews, revisions] = await Promise.all([
    Blog.find({ _id: { $in: ids }, status: { $ne: "DRAFT" } }).select("blogId slug title category tags content").lean(),
    ContentReview.find({ blog: { $in: ids } }).lean(),
    BlogRevision.find({ blog: { $in: ids } }).select("blog version").lean(),
  ]);
  const reviewOf = new Map(reviews.map((r) => [String(r.blog), r]));
  res.json({
    format: "bloggerspace-articles",
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    howTo: "Edit title, tags and html (or replace html with markdown). Keep slug, baseHash and baseVersion. Set aiAssisted to true if an AI tool helped. Use only facts, results and experiences you were given; write [VERIFY: question] where something must be checked. A file that still contains [VERIFY is not accepted.",
    articles: blogs.map((b) => {
      const html = unpack(b.content);
      const r = reviewOf.get(String(b._id));
      const s = analyseArticle({ html, title: b.title, category: b.category });
      return {
        slug: b.slug, blogId: b.blogId, title: b.title, category: b.category, tags: b.tags ?? [],
        baseHash: hashHtml(html), baseVersion: Math.max(0, ...revisions.filter((x) => String(x.blog) === String(b._id)).map((x) => x.version)),
        classification: r?.classification ?? "REVIEW", reason: r?.classificationReason ?? "",
        knownIssues: s.issues.map((i) => `${i.code}: ${i.detail}`), editorNotes: (r?.notes ?? []).map((n) => n.text),
        aiAssisted: false, changeSummary: "", html,
      };
    }),
  });
});

// ── Import ───────────────────────────────────────────────────────────────────
// Accepts the exported JSON (html or markdown per article) and Markdown files with
// front matter. `dryRun` returns the same report without saving. A file never replaces
// a version it has not seen, and never publishes.
const MAX_IMPORT = 60;
exports.importArticles = wrap("import", async (req, res) => {
  const { articles = [], files = [], dryRun = true } = req.body ?? {};
  if (!Array.isArray(articles) || !Array.isArray(files)) fail(400, "invalid_file", "This is not a blog file.");
  const input = [
    ...articles.map((a) => ({ ...a })),
    ...files.map((f) => { const { meta, body } = parseFrontMatter(f?.text); return { ...meta, markdown: body, file: text(f?.name, 200) }; }),
  ];
  if (!input.length || input.length > MAX_IMPORT) fail(400, "invalid_file", `Import between 1 and ${MAX_IMPORT} blogs at a time.`);

  const rows = await loadRows();
  const openSlugs = new Set(rows.filter(isPublic).map((r) => r.slug));
  const seen = new Set();
  const results = [];
  for (const item of input) results.push(await importOne(item, { seen, openSlugs, dryRun, adminId: req.query.userId }));
  res.json({
    dryRun: Boolean(dryRun), results,
    ready: results.filter((r) => !r.errors.length).length, rejected: results.filter((r) => r.errors.length).length,
    saved: results.filter((r) => r.saved).length,
  });
});

async function importOne(item, { seen, openSlugs, dryRun, adminId }) {
  const slug = text(item?.slug, 250);
  const result = { slug, title: text(item?.title, 300), file: item?.file ?? "", isNew: item?.new === true, errors: [], warnings: [], words: 0, codeBlocks: 0, saved: false };
  const stop = (m) => { result.errors.push(m); return result; };
  if (!slug) return stop("The slug is missing.");
  if (seen.has(slug)) return stop("This slug appears twice in the import.");
  seen.add(slug);

  let raw = "";
  if (typeof item.markdown === "string" && item.markdown.trim()) raw = await markdownToHtml(item.markdown);
  else if (typeof item.html === "string") raw = item.html;
  if (!raw.trim()) return stop("There is no html or markdown.");
  if (Buffer.byteLength(raw, "utf8") > MAX_HTML_BYTES) return stop("The blog is larger than 600 KB.");
  const { html, removed } = sanitizeArticle(raw);

  const blog = await Blog.findOne({ slug }).select("blogId slug title category tags content status authorDetails contentOrigin").lean();
  let author = null;
  if (item.new === true) {
    if (blog) return stop("A blog with this slug already exists. Remove `new` to import it as a draft of that blog.");
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) result.errors.push("Use only lower-case letters, numbers and single hyphens in the slug.");
    if (!result.title) result.errors.push("A new blog needs a title.");
    if (!text(item.category, 80)) result.errors.push("A new blog needs a category.");
    const byline = text(item.author, 60);
    if (byline) {
      author = await User.findOne({ userName: byline }).select("userName status").lean();
      if (author?.status !== "ACTIVE") result.errors.push(`There is no active account with the username ${byline}.`);
      else result.warnings.push(`Will be published with @${author.userName} as the author.`);
    } else result.warnings.push("No author line: it will be published under the name of the site.");
    const dup = result.title ? await checkBlogDuplicate(Blog, { title: result.title }) : null;
    if (dup) result.errors.push(dup);
  } else {
    if (!blog || blog.status === "DRAFT") return stop("No blog with this slug. For a new blog add `new: true`.");
    result.title ||= blog.title;
    const dup = await checkBlogDuplicate(Blog, { title: result.title, excludeId: blog._id, original: blog });
    if (dup) result.errors.push(dup);
  }

  const current = blog ? unpack(blog.content) : "";
  const all = blog ? await loadRevisions(blog._id) : [];
  if (blog) {
    if (!item.baseHash) result.errors.push("baseHash is missing. Export the blog again.");
    else if (item.baseHash !== hashHtml(current)) result.errors.push("The live blog changed after this file was exported. Export it again.");
    // Version 1 is only the stored copy of the original, so it does not count as newer.
    const newer = all.find((r) => r.version > Number(item.baseVersion ?? 0) && r.state !== "SNAPSHOT");
    if (newer) result.errors.push(`Version ${newer.version} was saved after this file was exported. Export it again so that work is not lost.`);
    if (hashHtml(html) === hashHtml(current)) result.errors.push("Nothing changed.");
    if (blog.authorDetails) result.warnings.push("Written by a member. Agree substantial changes with the author before approving.");
  }
  const check = checkDraft(html, { removed, before: blog ? analyseArticle({ html: current }) : undefined });
  result.errors.push(...check.errors);
  result.warnings.push(...check.warnings);
  Object.assign(result, { words: check.words, codeBlocks: check.codeBlocks });
  const dead = check.links.filter((s) => s !== slug && !openSlugs.has(s) && /-/.test(s));
  if (dead.length) result.warnings.push(`Links to blogs that are not public: ${dead.slice(0, 5).join(", ")}`);
  if (item.aiAssisted !== true) result.warnings.push("Not marked as AI-assisted. Set aiAssisted: true if an AI tool helped.");
  if (result.errors.length || dryRun) return result;

  const common = { adminId, title: result.title, html, note: item.changeSummary, aiAssisted: item.aiAssisted === true, source: "IMPORT" };
  if (blog) {
    const saved = await addDraft({ ...common, blog, all, category: text(item.category, 80) || blog.category, tags: cleanTags(item.tags, blog.tags) });
    result.version = saved.version;
    result.blogRef = String(blog._id);
  } else {
    const doc = new Blog({
      slug, title: result.title, category: text(item.category, 80), tags: cleanTags(item.tags), content: pack(html), status: "ADMIN_DRAFT",
      authorDetails: author?._id ?? adminId, lastUpdatedAt: istNow(), ...(common.aiAssisted ? { contentOrigin: "AI_ASSISTED" } : {}),
    });
    await doc.save();
    await BlogRevision.create({
      blog: doc._id, version: 1, state: "DRAFT", source: "IMPORT", title: doc.title, category: doc.category, tags: doc.tags, content: doc.content,
      contentHash: hashHtml(html), baseHash: hashHtml(html), aiAssisted: common.aiAssisted, note: text(item.changeSummary, 1000), createdBy: oid(adminId), createdAt: istNow(),
    });
    result.version = 1;
    result.blogRef = String(doc._id);
  }
  result.saved = true;
  return result;
}

// Shared with the editorial queue and with bulk publishing.
exports.shared = { wrap, fail, CHECKLIST, loadRevision, approveRevision, dropPlan, loadRevisions, snapshotLive, checkDraft, addDraft, cleanTags, goLive, setEditorial };
