// /api/admin/content — overview, table, labels, analysis and bulk archive.
// Every route is behind adminMiddleware (mounted in routes/Admin/adminRoute.js), which
// sets req.query.userId from the verified token.
const mongoose = require("mongoose");
const Blog = require("../../models/Blog");
const User = require("../../models/User");
const Admin = require("../../models/Admin");
const ContentReview = require("../../models/ContentReview");
const ContentBulkAction = require("../../models/ContentBulkAction");
const { CLASSIFICATIONS } = ContentReview;
const { DIMENSIONS, cleanScores } = require("../../utils/contentScore");
const { unpack } = require("../../utils/contentHtml");
const { analyseArticle, findSimilar, suggestClassification } = require("../../utils/contentAnalysis");
const { loadRows, filterRows, sortRows, isPublic } = require("../../utils/contentRows");
const { assertPublishingOpen } = require("../../utils/publishingLock");
const { archiveBlog, restoreBlog, sendLifecycleError, istNow } = require("../../utils/blogLifecycle");
const { revalidate } = require("../../utils/revalidate");

const wrap = (name, fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (sendLifecycleError(error, res)) return;
    console.error(`content ${name} failed:`, error);
    res.status(500).json({ error: "content_failed", message: "Something went wrong. Nothing else was changed." });
  }
};
const bad = (res, message, code = "invalid_request", status = 400) => res.status(status).json({ error: code, message });
const isId = (v) => typeof v === "string" && mongoose.Types.ObjectId.isValid(v);
const text = (v, max) => String(v ?? "").trim().slice(0, max);

// ── Overview ─────────────────────────────────────────────────────────────────
exports.summary = wrap("summary", async (_req, res) => {
  const [rows, privateDrafts] = await Promise.all([loadRows(), Blog.countDocuments({ status: "DRAFT" })]);
  const count = (fn) => rows.filter(fn).length;
  const live = rows.filter(isPublic);
  const tally = (list, key) => Object.entries(list.reduce((m, r) => ({ ...m, [r[key]]: (m[r[key]] ?? 0) + 1 }), {}))
    .map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count);
  const issueCounts = {};
  for (const r of live) for (const i of r.issues) issueCounts[i.code] = (issueCounts[i.code] ?? 0) + 1;
  res.json({
    cards: {
      total: rows.length + privateDrafts,
      published: live.length,
      archived: count((r) => r.statusGroup === "ARCHIVED"),
      drafts: count((r) => r.statusGroup === "DRAFT") + privateDrafts,
      keep: count((r) => r.classification === "KEEP"),
      improve: count((r) => r.classification === "IMPROVE"),
      duplicates: count((r) => r.duplicate || r.classification === "MERGE"),
      pendingReview: count((r) => r.classification === "REVIEW"),
      approved: count((r) => r.approved),
      improved: count((r) => Boolean(r.improvedAt)),
      openIssues: live.reduce((n, r) => n + r.issues.length, 0),
    },
    classifications: Object.fromEntries(CLASSIFICATIONS.map((c) => [c, { total: count((r) => r.classification === c), published: live.filter((r) => r.classification === c).length }])),
    issues: Object.entries(issueCounts).map(([code, articles]) => ({ code, articles })).sort((a, b) => b.articles - a.articles),
    categories: tally(rows, "category"),
    authors: tally(rows, "author"),
    tags: [...rows.flatMap((r) => r.tags).reduce((m, t) => m.set(String(t).toLowerCase(), (m.get(String(t).toLowerCase()) ?? 0) + 1), new Map())].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 80),
    unanalysed: count((r) => !r.analyzedAt),
    unlabelled: count((r) => !r.classificationSource),
    privateDrafts,
    dimensions: DIMENSIONS,
  });
});

exports.articles = wrap("articles", async (req, res) => {
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
  const rows = sortRows(filterRows(await loadRows(), req.query), req.query.sort, req.query.dir);
  const pages = Math.max(1, Math.ceil(rows.length / limit));
  const page = Math.min(pages, Math.max(1, parseInt(req.query.page, 10) || 1));
  // Links and archive details are only needed on the page of one blog.
  res.json({ articles: rows.slice((page - 1) * limit, page * limit).map(({ links, archive, ...r }) => r), total: rows.length, page, pages });
});

// "Select all matching results": ids only, for the filters on screen.
exports.matchingIds = wrap("matchingIds", async (req, res) => {
  const rows = filterRows(await loadRows(), req.query);
  res.json({ ids: rows.map((r) => r._id), published: rows.filter(isPublic).length, archived: rows.filter((r) => r.statusGroup === "ARCHIVED").length });
});

const csvCell = (v) => {
  let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // a spreadsheet must not run a title as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
// GET: the blogs of a filter. POST: exactly the ids in the body.
exports.inventory = wrap("inventory", async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? new Set(req.body.ids.map(String)) : null;
  const all = await loadRows();
  const rows = sortRows(ids ? all.filter((r) => ids.has(r._id)) : filterRows(all, req.query), req.query.sort, req.query.dir).map((r) => ({
    blogId: r.blogId, slug: r.slug, title: r.title, category: r.category, author: r.author, status: r.status,
    published: r.createdAt, views: r.views, words: r.words, classification: r.classification,
    basis: r.classificationSource, reason: r.classificationReason, action: r.recommendedAction, mergeInto: r.mergeInto,
    score: r.score, scoreAssessed: r.scoreAssessed, issues: r.issues.map((i) => i.code).join(" "),
    similarTo: r.similar.map((s) => s.slug).join(" "), aiOrigin: r.contentOrigin ?? "not recorded", reviewedAt: r.reviewedAt,
  }));
  if (req.query.format !== "csv") return res.json({ exportedAt: new Date().toISOString(), articles: rows });
  const keys = ["blogId", "slug", "title", "category", "author", "status", "published", "views", "words", "classification", "basis", "reason", "action", "mergeInto", "score", "scoreAssessed", "issues", "similarTo", "aiOrigin", "reviewedAt"];
  res.type("text/csv").send("\uFEFF" + [keys.join(","), ...rows.map((r) => keys.map((k) => csvCell(r[k])).join(","))].join("\r\n"));
});

// ── Labels, scores, notes, approval ──────────────────────────────────────────
exports.updateReview = wrap("updateReview", async (req, res) => {
  const { id } = req.params;
  const { classification, reason, mergeInto, scores, note, recommendedAction, approve } = req.body ?? {};
  if (!isId(id)) return bad(res, "Unknown blog.", "blog_not_found", 404);
  const blog = await Blog.findById(id).select("slug status content").lean();
  if (!blog || blog.status === "DRAFT") return bad(res, "Unknown blog.", "blog_not_found", 404);

  const at = istNow();
  const by = new mongoose.Types.ObjectId(req.query.userId);
  const $set = { reviewedAt: at, reviewedBy: by };
  const update = { $set };
  if (classification !== undefined) {
    if (!CLASSIFICATIONS.includes(classification)) return bad(res, "Unknown classification.");
    Object.assign($set, { classification, classificationSource: "ADMIN", recommendedAction: "" });
    if (reason !== undefined) $set.classificationReason = text(reason, 500);
  }
  if (recommendedAction !== undefined) $set.recommendedAction = text(recommendedAction, 300);
  if (mergeInto !== undefined) {
    const slug = text(mergeInto, 300);
    if (slug && (slug === blog.slug || !(await Blog.findOne({ slug }).select("_id").lean()))) return bad(res, "The merge target must be the slug of another blog.");
    $set.mergeInto = slug;
  }
  if (scores !== undefined) {
    try {
      for (const [k, v] of Object.entries(cleanScores(scores))) $set[`scores.${k}`] = v;
    } catch (e) { return bad(res, e.message); }
  }
  if (approve === true) {
    const why = text(note, 1000);
    if (why.length < 10) return bad(res, "Write what you checked (at least 10 characters).", "approval_note_required");
    // The stored measurement and the approval must describe the same text.
    const signals = analyseArticle({ html: unpack(blog.content) });
    $set.approval = { by, at, note: why, contentHash: signals.contentHash };
    $set["signals.contentHash"] = signals.contentHash;
  }
  const line = text(note, 2000);
  if (line) {
    const admin = await Admin.findById(req.query.userId).select("fullName").lean();
    update.$push = { notes: { text: line, by, byName: admin?.fullName ?? "Admin", at } };
  }
  await ContentReview.findOneAndUpdate({ blog: blog._id }, update, { upsert: true, new: true });
  res.json({ message: "Saved." });
});

// Two old articles can share one address, and then visitors only ever reach one of them.
// This gives one of the two its own address. Nothing else about the article changes, and
// no redirect is needed, because the shared address keeps answering with the other one.
exports.separateAddress = wrap("separateAddress", async (req, res) => {
  const { id } = req.params;
  const blog = isId(id) ? await Blog.findById(id).select("slug status").lean() : null;
  if (!blog || !isPublic(blog)) return bad(res, "Unknown blog.", "blog_not_found", 404);
  const slug = text(req.body?.slug, 200);
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return bad(res, "Use small letters, numbers and single hyphens.");
  if (!(await Blog.findOne({ slug: blog.slug, _id: { $ne: blog._id } }).select("_id").lean())) return bad(res, "No other blog uses this address, so it stays as it is.", "address_not_shared", 409);
  if (await Blog.findOne({ slug }).select("_id").lean()) return bad(res, "Another blog already uses this address.", "address_taken", 409);
  const saved = await Blog.findOneAndUpdate({ _id: blog._id, slug: blog.slug }, { $set: { slug } }, { new: true }).select("_id").lean();
  if (!saved) return bad(res, "The blog was just changed by someone else. Reload and try again.", "status_changed", 409);
  revalidate({ slugs: [blog.slug, slug], paths: ["/", "/blogs", "/sitemap.xml"], tags: ["blog-lists"] });
  res.json({ message: "The blog has its own address now." });
});

// ── Analysis ─────────────────────────────────────────────────────────────────
// Runs in small batches so one request never holds every article in memory. The page
// calls it until `next` is null, then asks for the comparison between articles.
exports.analyse = wrap("analyse", async (req, res) => {
  const limit = Math.min(150, Math.max(1, Number(req.body?.limit) || 100));
  const after = isId(req.body?.after) ? { _id: { $gt: new mongoose.Types.ObjectId(req.body.after) } } : {};
  const blogs = await Blog.find({ status: { $ne: "DRAFT" }, ...after })
    .select("slug title category content reviewedBy").sort({ _id: 1 }).limit(limit).lean();
  await saveSignals(blogs);
  res.json({ analysed: blogs.length, next: blogs.length === limit ? String(blogs.at(-1)._id) : null });
});

const autoPublished = (blog) => (blog.reviewedBy ?? []).some((r) => /^auto-ok$/i.test(String(r?.Remarks ?? "").trim()));

async function saveSignals(blogs) {
  if (!blogs.length) return;
  await ContentReview.bulkWrite(blogs.map((b) => {
    const s = analyseArticle({ html: unpack(b.content), title: b.title, category: b.category, autoPublished: autoPublished(b) });
    const { similar, ...rest } = s; // the comparison step owns `similar`
    return { updateOne: { filter: { blog: b._id }, update: { $set: Object.fromEntries(Object.entries(rest).map(([k, v]) => [`signals.${k}`, v])) }, upsert: true } };
  }));
}
exports.saveSignals = saveSignals;

exports.compareAll = wrap("compareAll", async (_req, res) => {
  const [blogs, reviews] = await Promise.all([
    Blog.find({ status: { $ne: "DRAFT" } }).select("slug title").lean(),
    ContentReview.find({}).select("+signals.signature").lean(), // naming `signals` too is a path collision in MongoDB
  ]);
  const of = new Map(reviews.map((r) => [String(r.blog), r]));
  const similar = findSimilar(blogs.map((b) => ({ slug: b.slug, title: b.title, signature: of.get(String(b._id))?.signals?.signature })));
  const ops = blogs.map((b) => {
    const r = of.get(String(b._id));
    const matches = similar.get(b.slug) ?? [];
    const $set = { "signals.similar": matches };
    // A label that came from an import, an assistant or a person is never replaced.
    if (!r?.classificationSource || r.classificationSource === "RULE" && !r.classificationReason) {
      const s = suggestClassification({ ...(r?.signals ?? {}), similar: matches });
      Object.assign($set, { classification: s.classification, classificationReason: s.reason, classificationSource: "RULE" });
    }
    return { updateOne: { filter: { blog: b._id }, update: { $set }, upsert: true } };
  });
  if (ops.length) await ContentReview.bulkWrite(ops);
  res.json({ message: "Comparison finished.", articles: blogs.length });
});

// Loads labels prepared outside the site (the segregation report). A label set by a
// person is kept unless `overwrite` is true. Changes no article and no status.
exports.importLabels = wrap("importLabels", async (req, res) => {
  const { labels, dryRun = true, overwrite = false } = req.body ?? {};
  if (!Array.isArray(labels) || !labels.length || labels.length > 5000) return bad(res, "Send between 1 and 5,000 labels.");
  const [blogs, reviews] = await Promise.all([Blog.find({ status: { $ne: "DRAFT" } }).select("slug blogId").lean(), ContentReview.find({}).select("blog classificationSource").lean()]);
  const bySlug = new Map(blogs.map((b) => [b.slug, b]));
  const byId = new Map(blogs.map((b) => [String(b._id), b]));
  const sourceOf = new Map(reviews.map((r) => [String(r.blog), r.classificationSource]));
  const ops = [];
  const skipped = [];
  const counts = {};
  for (const l of labels) {
    // An id is exact even when two articles share one address.
    const blog = l?.id ? byId.get(l.id) : bySlug.get(l?.slug);
    const skip = (why) => skipped.push({ slug: text(l?.slug, 200), why });
    if (blog && l.id && l.slug !== blog.slug) { skip("The id and the slug belong to different blogs"); continue; }
    if (!blog) { skip("No blog with this slug"); continue; }
    if (!CLASSIFICATIONS.includes(l.classification)) { skip("Unknown classification"); continue; }
    if (sourceOf.get(String(blog._id)) === "ADMIN" && !overwrite) { skip("Already decided by a person"); continue; }
    let scores;
    try { scores = cleanScores(l.scores ?? {}); } catch (e) { skip(e.message); continue; }
    if (l.mergeInto && !bySlug.has(l.mergeInto)) { skip("Merge target does not exist"); continue; }
    counts[l.classification] = (counts[l.classification] ?? 0) + 1;
    ops.push({
      updateOne: {
        filter: { blog: blog._id },
        update: {
          $set: {
            classification: l.classification,
            // A file can say who read the text, but it can never claim an admin did.
            classificationSource: l.source === "ASSISTANT" ? "ASSISTANT" : "RULE",
            classificationReason: text(l.reason, 500), recommendedAction: text(l.action, 300), mergeInto: text(l.mergeInto, 300),
            ...Object.fromEntries(Object.entries(scores).map(([k, v]) => [`scores.${k}`, v])),
          },
        },
        upsert: true,
      },
    });
  }
  if (!dryRun && ops.length) await ContentReview.bulkWrite(ops);
  res.json({ dryRun: Boolean(dryRun), accepted: ops.length, counts, skipped: skipped.slice(0, 200), skippedTotal: skipped.length });
});

// ── Bulk archive and restore ─────────────────────────────────────────────────
const PREVIEW_MINUTES = 60;
const BATCH = 50;
const PER_PAGE = 6; // articles on each /blogs page
const pagesFor = (n) => Math.ceil(n / PER_PAGE);

function buildReport(rows, chosen, action) {
  const ids = new Set(chosen.map((r) => r._id));
  const isArchive = action === "ARCHIVE";
  const before = rows.filter(isPublic);
  const after = isArchive ? before.filter((r) => !ids.has(r._id)) : [...before, ...chosen];
  const count = (list, key) => list.reduce((m, r) => m.set(r[key], (m.get(r[key]) ?? 0) + 1), new Map());
  const table = (key) => {
    const a = count(before, key);
    const b = count(after, key);
    return [...new Set([...a.keys(), ...b.keys()])].map((name) => ({ name, before: a.get(name) ?? 0, after: b.get(name) ?? 0 }))
      .filter((x) => x.before !== x.after).sort((x, y) => x.after - y.after || y.before - x.before);
  };
  const slugs = new Set(chosen.map((r) => r.slug));
  const publicAfter = new Set(after.map((r) => r.slug));
  const linkSources = isArchive
    ? after.map((r) => ({ slug: r.slug, title: r.title, links: r.links.filter((l) => slugs.has(l)), total: r.links.length })).filter((r) => r.links.length)
    : [];
  const slim = (r) => ({ _id: r._id, slug: r.slug, title: r.title, classification: r.classification, views: r.views });
  const needsReview = chosen.filter((r) => (isArchive ? r.classification === "KEEP" || (r.classification === "REVIEW" && r.classificationSource !== "ADMIN") || r.draft || r.approved : ["HOLD", "MERGE"].includes(r.classification)));
  const authors = table("author");
  return {
    selected: chosen.length,
    publicBefore: before.length,
    publicAfter: after.length,
    needsReview: { total: needsReview.length, sample: needsReview.sort((a, b) => b.views - a.views).slice(0, 25).map(slim) },
    brokenLinks: { articles: linkSources.length, links: linkSources.reduce((n, r) => n + r.links.length, 0), sample: linkSources.sort((a, b) => b.links.length - a.links.length).slice(0, 25).map((r) => ({ slug: r.slug, title: r.title, broken: r.links.length, total: r.total })) },
    unanalysedRemaining: after.filter((r) => !r.analyzedAt).length,
    categories: table("category"),
    emptyCategories: table("category").filter((c) => c.after === 0).map((c) => c.name),
    authors,
    emptyProfiles: authors.filter((a) => a.after === 0).map((a) => a.name),
    navigation: [
      { page: "/blogs", before: `${pagesFor(before.length)} pages`, after: `${pagesFor(after.length)} pages` },
      { page: "/adminblogs", before: `${before.filter((r) => r.status === "ADMIN_PUBLISHED").length} articles`, after: `${after.filter((r) => (r.archive?.archivedFrom ?? r.status) === "ADMIN_PUBLISHED").length} articles` },
    ],
    sitemap: { before: before.length, after: after.length },
    redirects: isArchive
      ? chosen.filter((r) => r.mergeInto && publicAfter.has(r.mergeInto)).map((r) => ({ from: r.slug, to: r.mergeInto }))
      : [],
    views: { selected: chosen.reduce((n, r) => n + r.views, 0), total: before.reduce((n, r) => n + r.views, 0) },
  };
}
exports.buildReport = buildReport;

// An archive plan is an exact list made outside the site: { archive: [{ id, slug,
// redirectTo }], keep: [{ id, slug }] }. It is accepted only while it describes the site
// completely: every public article stands in exactly one list, every kept one is labelled
// Keep and has no draft waiting. `newSlug` allows for an article that gets its own address first. So a missing label or a new article stops the plan
// instead of being archived by accident. Redirects come from the plan alone.
function readPlan(rows, plan) {
  const live = new Map(rows.filter(isPublic).map((r) => [r._id, r]));
  const problems = [];
  const seen = new Set();
  const take = (items, check) => (Array.isArray(items) ? items : []).flatMap((x) => {
    const row = live.get(String(x?.id));
    const name = text(x?.slug, 120) || text(x?.id, 40);
    if (!row || ![x.slug, x.newSlug].includes(row.slug)) problems.push(`${name}: not a public blog with this id and address`);
    else if (seen.has(row._id)) problems.push(`${name}: listed twice`);
    else {
      seen.add(row._id);
      const problem = check(row, x);
      if (problem) problems.push(`${name}: ${problem}`);
      return [row];
    }
    return [];
  });
  const keep = take(plan.keep, (r) => (r.classification !== "KEEP" ? "stays public but is not labelled Keep" : r.draft ? "its improved draft is not published yet" : ""));
  const kept = new Set(keep.map((r) => r.slug));
  const archive = take(plan.archive, (r, x) => {
    r.mergeInto = text(x.redirectTo, 300);
    return r.classification === "KEEP" ? "labelled Keep" : r.mergeInto && !kept.has(r.mergeInto) ? "redirects to a blog that does not stay public" : "";
  });
  for (const r of live.values()) if (!seen.has(r._id)) problems.push(`${r.slug}: public, but missing from the plan`);
  return { archive, problems };
}

exports.bulkPreview = wrap("bulkPreview", async (req, res) => {
  const { action, ids, undoOf, reason, plan } = req.body ?? {};
  if (!["ARCHIVE", "RESTORE"].includes(action)) return bad(res, "Choose archive or restore.");
  const why = text(reason, 500);
  if (why.length < 3) return bad(res, "Give a short reason.", "reason_required");
  if (plan && (action !== "ARCHIVE" || undoOf)) return bad(res, "A plan can only archive.");
  const rows = await loadRows();
  let wanted = Array.isArray(ids) ? ids.filter(isId) : [];
  if (plan) {
    const { archive, problems } = readPlan(rows, plan);
    if (problems.length) return bad(res, `The plan does not match the site (${problems.length}). ${problems.slice(0, 5).join(". ")}.`, "plan_mismatch", 409);
    wanted = archive.map((r) => r._id);
  }
  if (undoOf) {
    const earlier = isId(undoOf) ? await ContentBulkAction.findById(undoOf).lean() : null;
    if (!earlier || earlier.action === action || earlier.action === "PUBLISH") return bad(res, "That bulk action cannot be undone this way.");
    wanted = earlier.items.filter((i) => i.state === "DONE").map((i) => String(i.blog));
  }
  if (!wanted.length || wanted.length > 5000) return bad(res, "Select at least one blog.");

  const set = new Set(wanted);
  const selected = rows.filter((r) => set.has(r._id));
  const eligible = selected.filter((r) => (action === "ARCHIVE" ? isPublic(r) : r.statusGroup === "ARCHIVED"));
  if (!eligible.length) return bad(res, action === "ARCHIVE" ? "None of these blogs is public." : "None of these blogs is archived.", "nothing_to_do", 409);
  const report = buildReport(rows, eligible, action);
  const redirects = new Map(report.redirects.map((r) => [r.from, r.to]));
  const doc = await ContentBulkAction.create({
    action, reason: why, state: "PREVIEW", createdBy: new mongoose.Types.ObjectId(req.query.userId), createdAt: istNow(),
    items: eligible.map((r) => ({ blog: new mongoose.Types.ObjectId(r._id), slug: r.slug, redirectTo: redirects.get(r.slug) ?? "", state: "PENDING", error: "" })),
  });
  res.json({ bulkId: String(doc._id), action, reason: why, skipped: selected.length - eligible.length, report });
});

// Applies the next batch of a previewed action. The caller repeats until done; if the
// browser closes half-way, calling it again continues where it stopped.
exports.bulkApply = wrap("bulkApply", async (req, res) => {
  const { id } = req.params;
  const doc = isId(id) ? await ContentBulkAction.findById(id).lean() : null;
  if (!doc || doc.action === "PUBLISH") return bad(res, "Preview not found. Preview the change again.", "preview_missing", 404);
  if (Number(req.body?.confirm) !== doc.items.length) return bad(res, `Type ${doc.items.length} to confirm.`, "confirmation_mismatch");
  if (doc.state === "PREVIEW" && istNow() - new Date(doc.createdAt) > PREVIEW_MINUTES * 60000) {
    return bad(res, "This preview is more than an hour old. Preview the change again.", "preview_expired", 409);
  }
  if (doc.action === "RESTORE") await assertPublishingOpen();
  const batch = doc.items.filter((i) => i.state === "PENDING").slice(0, BATCH);
  const adminId = req.query.userId;
  const authors = new Set();
  for (const item of batch) {
    try {
      const blog = doc.action === "ARCHIVE"
        ? await archiveBlog(Blog, String(item.blog), { adminId, reason: doc.reason, redirectTo: item.redirectTo })
        : await restoreBlog(Blog, String(item.blog), { adminId, reason: doc.reason });
      item.state = "DONE";
      if (blog.authorDetails) authors.add(String(blog.authorDetails));
    } catch (error) {
      // One article that cannot change must not stop the rest; it is reported instead.
      item.state = "FAILED";
      item.error = error.name === "BlogLifecycleError" ? error.message : "Unexpected error";
    }
  }
  const left = doc.items.filter((i) => i.state === "PENDING").length;
  await ContentBulkAction.findByIdAndUpdate(doc._id, { $set: { items: doc.items, state: left ? "RUNNING" : "DONE", ...(left ? {} : { finishedAt: istNow() }) } });

  const done = batch.filter((i) => i.state === "DONE").map((i) => i.slug);
  if (done.length) {
    const [users, linking] = await Promise.all([
      User.find({ _id: { $in: [...authors] } }).select("userName").lean(),
      // Cached article pages that link to a changed article must drop or regain the link.
      ContentReview.find({ "signals.links": { $in: done } }).select("blog").lean()
        .then((r) => Blog.find({ _id: { $in: r.map((x) => x.blog) } }).select("slug").lean()),
    ]);
    revalidate({
      slugs: [...new Set([...done, ...linking.map((b) => b.slug)])],
      paths: ["/", "/blogs", "/adminblogs", "/sitemap.xml", ...users.filter((u) => u.userName).map((u) => `/user/${u.userName}`)],
      tags: ["blog-lists"],
    });
  }
  res.json({
    total: doc.items.length, left,
    done: doc.items.filter((i) => i.state === "DONE").length,
    failed: doc.items.filter((i) => i.state === "FAILED").map((i) => ({ slug: i.slug, error: i.error })),
  });
});

exports.bulkHistory = wrap("bulkHistory", async (_req, res) => {
  const list = await ContentBulkAction.find({ action: { $in: ["ARCHIVE", "RESTORE"] }, state: { $ne: "PREVIEW" } }).sort({ createdAt: -1 }).limit(20).lean();
  res.json(list.map((d) => ({
    _id: d._id, action: d.action, state: d.state, reason: d.reason, createdAt: d.createdAt, total: d.items.length,
    done: d.items.filter((i) => i.state === "DONE").length, failed: d.items.filter((i) => i.state === "FAILED").length,
  })));
});
