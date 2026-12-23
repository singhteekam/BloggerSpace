// The article table behind /admin/content-quality. Blog facts and editorial opinions
// live in two collections, and most filters mix both, so the small metadata rows are
// joined here in memory. Article bodies are never loaded. At a few thousand articles
// this is a few hundred kilobytes; revisit if the site grows past about 20,000.
const Blog = require("../models/Blog");
const User = require("../models/User");
const ContentReview = require("../models/ContentReview");
const BlogRevision = require("../models/BlogRevision");
const { PUBLIC_STATUSES } = require("./publicBlog");
const { summariseScore } = require("./contentScore");

const GROUPS = { PUBLISHED: "PUBLISHED", ADMIN_PUBLISHED: "PUBLISHED", ARCHIVED: "ARCHIVED", DRAFT: "DRAFT", ADMIN_DRAFT: "DRAFT", DISCARD_QUEUE: "DISCARDED", ADMIN_DISCARDED: "DISCARDED" };
const statusGroup = (status) => GROUPS[status] ?? "IN_REVIEW";
const isPublic = (row) => PUBLIC_STATUSES.includes(row.status);

const DEFAULT_ACTION = {
  KEEP: "Leave public",
  IMPROVE: "Prepare an improved draft",
  MERGE: "Merge into the stronger article, then archive",
  HOLD: "Archive",
  REVIEW: "Read it and decide",
};

async function loadRows() {
  const [blogs, reviews, drafts] = await Promise.all([
    // An author's own unsubmitted drafts are private: they are counted, never listed.
    Blog.find({ status: { $ne: "DRAFT" } })
      .select("blogId slug title category tags authorDetails status createdAt lastUpdatedAt blogViews contentOrigin editorialApproval archive")
      .lean(),
    ContentReview.find({}).lean(), // the signature is excluded by the schema
    BlogRevision.find({ state: { $in: ["DRAFT", "APPROVED"] } }).select("blog version state").lean(),
  ]);
  const users = await User.find({ _id: { $in: [...new Set(blogs.map((b) => b.authorDetails).filter(Boolean).map(String))] } })
    .select("fullName userName status").lean();
  const byId = (list, key) => new Map(list.map((x) => [String(x[key]), x]));
  const reviewOf = byId(reviews, "blog");
  const draftOf = byId(drafts, "blog");
  const userOf = byId(users, "_id");
  const statusOf = new Map(blogs.map((b) => [b.slug, b.status]));

  return blogs.map((b) => {
    const r = reviewOf.get(String(b._id));
    const u = userOf.get(String(b.authorDetails));
    const s = r?.signals;
    const score = summariseScore(r?.scores, s?.measured);
    const issues = [...(s?.issues ?? [])];
    // Our own articles this one links to that visitors can no longer open.
    const dead = (s?.links ?? []).filter((slug) => statusOf.has(slug) && !PUBLIC_STATUSES.includes(statusOf.get(slug)));
    if (dead.length) issues.push({ code: "BROKEN_LINKS", severity: "medium", count: dead.length, detail: `Links to articles that are not public: ${dead.slice(0, 3).join(", ")}` });
    const classification = r?.classification ?? "REVIEW";
    const similar = s?.similar ?? [];
    return {
      _id: String(b._id), blogId: b.blogId, slug: b.slug, title: b.title, category: b.category ?? "", tags: b.tags ?? [],
      author: u ? (u.status === "DELETED" ? "Deleted account" : u.fullName || u.userName) : "BloggerSpace",
      authorUserName: u && u.status !== "DELETED" ? u.userName : "",
      status: b.status, statusGroup: statusGroup(b.status),
      createdAt: b.createdAt, lastUpdatedAt: b.lastUpdatedAt, views: b.blogViews ?? 0,
      contentOrigin: b.contentOrigin ?? null, archive: b.archive ?? null,
      classification, classificationSource: r?.classificationSource ?? null, classificationReason: r?.classificationReason ?? "",
      recommendedAction: r?.recommendedAction || DEFAULT_ACTION[classification], mergeInto: r?.mergeInto ?? "",
      score: score.total, scorePoints: score.points, scoreAssessed: score.assessed,
      words: s?.words ?? null, codeBlocks: s?.codeBlocks ?? null, issues, links: s?.links ?? [],
      similar, duplicate: similar.some((x) => x.kind === "TEXT"),
      analyzedAt: s?.analyzedAt ?? null, reviewedAt: r?.reviewedAt ?? null, improvedAt: r?.improvedAt ?? null,
      editorial: r?.editorial?.status ?? "NOT_STARTED", editorialNote: r?.editorial?.note ?? "", editorialAt: r?.editorial?.at ?? null,
      authorId: u && u.status !== "DELETED" ? String(u._id) : "",
      approved: Boolean(r?.approval && r.approval.contentHash === s?.contentHash),
      draft: draftOf.has(String(b._id)) ? draftOf.get(String(b._id)).state : null,
    };
  });
}

const list = (v) => (Array.isArray(v) ? v : String(v ?? "").split(",")).map((x) => String(x).trim()).filter(Boolean);

function filterRows(rows, f = {}) {
  const q = String(f.search ?? "").trim().toLowerCase();
  const has = (key, value) => { const wanted = list(f[key]); return !wanted.length || wanted.includes(value); };
  const from = (key) => (f[key] === undefined || f[key] === "" || Number.isNaN(Number(f[key])) ? null : Number(f[key]));
  const inRange = (value, low, high) => (low === null || value >= low) && (high === null || value <= high);
  const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
  const [wordsMin, wordsMax, viewsMin, viewsMax, since, until] = [from("wordsMin"), from("wordsMax"), from("viewsMin"), from("viewsMax"), day(f.since), day(f.until)];
  return rows.filter((r) =>
    has("editorial", r.editorial) &&
    inRange(r.words ?? 0, wordsMin, wordsMax) && inRange(r.views, viewsMin, viewsMax) &&
    (!since && !until || inRange(new Date(r.createdAt ?? 0).toISOString().slice(0, 10), since, until)) &&
    (!q || r.title.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q) || String(r.blogId) === q) &&
    has("status", r.statusGroup) && has("classification", r.classification) &&
    // Category names may hold commas, so this one is a single exact value.
    (!f.category || r.category === f.category) && (!f.author || r.author === f.author) &&
    (!f.issue || r.issues.some((i) => i.code === f.issue)) &&
    (!f.flag ||
      (f.flag === "duplicate" && r.duplicate) || (f.flag === "similar" && r.similar.length > 0) ||
      (f.flag === "issues" && r.issues.length > 0) || (f.flag === "approved" && r.approved) ||
      (f.flag === "improved" && Boolean(r.improvedAt)) || (f.flag === "draft" && Boolean(r.draft)) ||
      (f.flag === "ai" && Boolean(r.contentOrigin)) || (f.flag === "unread" && r.classificationSource !== "ADMIN") ||
      (f.flag === "unanalysed" && !r.analyzedAt)));
}

const SORTS = {
  title: (r) => r.title.toLowerCase(), category: (r) => r.category.toLowerCase(), author: (r) => r.author.toLowerCase(),
  created: (r) => +new Date(r.createdAt ?? 0), updated: (r) => +new Date(r.lastUpdatedAt ?? 0), views: (r) => r.views,
  words: (r) => r.words ?? -1, issues: (r) => r.issues.length, reviewed: (r) => +new Date(r.reviewedAt ?? 0),
  // Fully judged articles first, then by how much is known.
  score: (r) => (r.score ?? -1) * 1000 + r.scoreAssessed,
};
function sortRows(rows, sort = "views", dir = "desc") {
  const get = SORTS[sort] ?? SORTS.views;
  const d = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => { const x = get(a); const y = get(b); return (x > y ? 1 : x < y ? -1 : a.slug < b.slug ? -1 : 1) * (x === y ? 1 : d); });
}

module.exports = { loadRows, filterRows, sortRows, isPublic, statusGroup };
