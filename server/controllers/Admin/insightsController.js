// /api/admin/editorial/{overview,authors,site-health} — figures counted from the
// database or measured on the live site when asked. Nothing is estimated here.
const mongoose = require("mongoose");
const Blog = require("../../models/Blog");
const User = require("../../models/User");
const BlogRevision = require("../../models/BlogRevision");
const EditorialJob = require("../../models/EditorialJob");
const EditorialEvent = require("../../models/EditorialEvent");
const EditorialRun = require("../../models/EditorialRun");
const { loadRows, loadLightRows, isPublic } = require("../../utils/contentRows");
const { unpack } = require("../../utils/contentHtml");
const { PUBLIC_STATUSES } = require("../../utils/publicBlog");
const queue = require("../../services/editorialQueue");
const { isWork } = require("../../services/editorialScheduler");

const wrap = (name, fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    console.error(`insights ${name} failed:`, error);
    res.status(500).json({ error: "insights_failed", message: "These figures could not be loaded." });
  }
};
const sum = (list, get) => list.reduce((n, x) => n + get(x), 0);

// Likes and comments per article, counted by the database so that no body is loaded.
async function engagement(match = {}) {
  const size = (f) => ({ $size: { $ifNull: [f, []] } });
  const list = await Blog.aggregate([{ $match: match }, { $project: { likes: size("$blogLikes"), comments: size("$comments") } }]);
  return new Map(list.map((x) => [String(x._id), x]));
}

exports.overview = wrap("overview", async (_req, res) => {
  const [rows, likes, authors, members, s, events, approved] = await Promise.all([
    loadRows(), engagement(), Blog.distinct("authorDetails", { status: { $ne: "DRAFT" } }), User.countDocuments({ status: { $ne: "DELETED" } }), queue.settings(),
    EditorialEvent.find({}).sort({ at: -1 }).limit(12).lean(), BlogRevision.countDocuments({ state: "APPROVED" }),
  ]);
  const live = rows.filter(isPublic);
  const days = Array.from({ length: 14 }, (_, i) => queue.localTime(Date.now() - (13 - i) * 86400000).day);
  const done = await EditorialJob.find({ ...isWork, state: "DONE", day: { $in: days } }).select("day").lean();
  const at = (list, key) => sum(list, (r) => likes.get(r._id)?.[key] ?? 0);
  res.json({
    articles: { total: rows.length, public: live.length, publicWithIssues: live.filter((r) => r.issues?.length).length, archived: rows.filter((r) => r.statusGroup === "ARCHIVED").length },
    editorial: {
      drafts: rows.filter((r) => r.draft === "DRAFT").length, approved,
      pendingReview: rows.filter((r) => r.draft === "DRAFT" && !r.readAt).length, // the same figure as in the studio
      duplicates: rows.filter((r) => r.statusGroup === "ARCHIVED" && r.duplicate).length,
      mergeOpportunities: rows.filter((r) => ["MERGE_SUGGESTED", "DUPLICATE"].includes(r.editorial) || r.classification === "MERGE").length,
    },
    people: { authors: authors.filter(Boolean).length, members },
    engagement: { views: sum(live, (r) => r.views), likes: at(live, "likes"), comments: at(live, "comments"), allViews: sum(rows, (r) => r.views) },
    top: [...live].sort((a, b) => b.views - a.views).slice(0, 5).map((r) => ({ _id: r._id, slug: r.slug, title: r.title, views: r.views })),
    improvedPerDay: days.map((day) => ({ day, count: done.filter((j) => j.day === day).length })),
    events,
  });
});

// What the studio itself adds to the Google Cloud bill. Calls and sizes are counted; the
// time per call is an assumption, so the result is an estimate and is shown as one.
const PRICE = { cpu: 0.000024, memory: 0.0000025, requests: 0.4 / 1e6, egress: 0.12 }; // USD per vCPU-s, GiB-s, request, GB
const SECONDS = { call: 1, check: 2 };
function usageOf(runs, jobs, days) {
  const counted = runs.filter((r) => r.calls > 0); // counting began with this release
  const calls = sum(counted, (r) => r.calls);
  const out = sum(counted, (r) => r.bytesOut ?? 0);
  const checks = days * 144;
  const seconds = calls * SECONDS.call + checks * SECONDS.check;
  const usd = seconds * PRICE.cpu + (calls * SECONDS.call * 0.5 + checks * SECONDS.check * 0.25) * PRICE.memory + (calls + checks) * PRICE.requests + (out / 1e9) * PRICE.egress;
  return {
    days, runs: runs.length, countedRuns: counted.length, calls, bytesOut: out, bytesIn: sum(counted, (r) => r.bytesIn ?? 0), checks,
    retriedBlogs: jobs.filter((j) => j.attempts > 1).length, retriedRuns: runs.filter((r) => r.retryOf).length,
    seconds, firebaseUsd: Math.round(usd * 100) / 100,
    assumptions: `Each worker call is taken as ${SECONDS.call} second and each ten-minute check as ${SECONDS.check} seconds of one processor, at the public Google Cloud price and before any free allowance. Pages you open here are not included.`,
    unknown: ["How much of your Claude plan was used. Claude does not report it.", "The cost of the MongoDB database. It is billed by MongoDB, not by Firebase."],
  };
}

// ── Editorial analytics ──────────────────────────────────────────────────────
exports.analytics = wrap("analytics", async (req, res) => {
  const span = [7, 14, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 14;
  const s = await queue.settings();
  const days = Array.from({ length: span }, (_, i) => queue.localTime(Date.now() - (span - 1 - i) * 86400000).day);
  const since = new Date(Date.now() - (span + 1) * 86400000);
  const [jobs, runs, versions, rows] = await Promise.all([
    EditorialJob.find({ ...isWork, state: "DONE", day: { $in: days } }).select("day outcome preset startedAt finishedAt attempts").lean(),
    EditorialRun.find({ startedAt: { $gte: since }, trigger: { $in: ["MANUAL", "SCHEDULE"] } }).select("startedAt firstContactAt finishedAt state done drafts errorCode calls bytesOut bytesIn retryOf").lean(),
    BlogRevision.find({ $or: [{ "approval.at": { $gte: since } }, { publishedAt: { $gte: since } }] }).select("approval publishedAt").lean(),
    loadLightRows(),
  ]);
  const ist = (d) => (d ? new Date(d).toISOString().slice(0, 10) : ""); // revision dates are stored in IST
  const tally = (list, key) => Object.entries(list.reduce((m, x) => ({ ...m, [key(x)]: (m[key(x)] ?? 0) + 1 }), {})).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  const minutes = (list) => { const m = list.filter((j) => j.startedAt && j.finishedAt).map((j) => (new Date(j.finishedAt) - new Date(j.startedAt)) / 60000); return m.length ? sum(m, (x) => x) / m.length : null; };
  const archived = rows.filter((r) => r.statusGroup === "ARCHIVED");
  const settled = (r) => !["NOT_STARTED", "QUEUED", "IN_PROGRESS", "FAILED"].includes(r.editorial);
  const categories = [...new Set(archived.map((r) => r.category))].map((name) => { const l = archived.filter((r) => r.category === name); return { name: name || "No category", total: l.length, assessed: l.filter(settled).length }; }).sort((a, b) => b.total - a.total).slice(0, 15);
  res.json({
    days: days.map((day) => ({ day, done: jobs.filter((j) => j.day === day).length, target: s.dayTargets?.[day] ?? null, approved: versions.filter((v) => ist(v.approval?.at) === day).length, published: versions.filter((v) => ist(v.publishedAt) === day).length })),
    outcomes: tally(jobs, (j) => j.outcome ?? "OTHER"),
    presets: [...new Set(jobs.map((j) => j.preset))].map((preset) => { const l = jobs.filter((j) => j.preset === preset); return { preset, count: l.length, minutes: minutes(l) }; }),
    runs: { total: runs.length, finished: runs.filter((r) => r.state === "FINISHED").length, failed: runs.filter((r) => r.state === "FAILED").length, drafts: sum(runs, (r) => r.drafts ?? 0), minutes: sum(runs.filter((r) => r.finishedAt && r.firstContactAt), (r) => (new Date(r.finishedAt) - new Date(r.firstContactAt)) / 60000), reasons: tally(runs.filter((r) => r.errorCode), (r) => r.errorCode) },
    usage: usageOf(runs, jobs, span),
    categories,
  });
});

// ── Authors ──────────────────────────────────────────────────────────────────
// Public profile facts and counts only: no e-mail, no login data.
const authorKey = (r) => r.authorId || (r.author === "Deleted account" ? "deleted" : "site");
const summarise = (list, likes) => ({
  articles: list.length, public: list.filter(isPublic).length, archived: list.filter((r) => r.statusGroup === "ARCHIVED").length,
  drafts: list.filter((r) => r.draft).length, awaitingAuthor: list.filter((r) => r.editorial === "AUTHOR_APPROVAL_REQUIRED").length,
  views: sum(list, (r) => r.views), likes: sum(list, (r) => likes.get(r._id)?.likes ?? 0), comments: sum(list, (r) => likes.get(r._id)?.comments ?? 0),
  first: list.reduce((m, r) => (!m || r.createdAt < m ? r.createdAt : m), null), latest: list.reduce((m, r) => (!m || r.createdAt > m ? r.createdAt : m), null),
});

exports.authors = wrap("authors", async (_req, res) => {
  const [rows, likes] = await Promise.all([loadRows(), engagement()]);
  const groups = new Map();
  for (const r of rows) { const k = authorKey(r); groups.set(k, [...(groups.get(k) ?? []), r]); }
  res.json([...groups].map(([id, list]) => ({ id, name: list[0].author, userName: list[0].authorUserName, ...summarise(list, likes) })).sort((a, b) => b.public - a.public || b.articles - a.articles));
});

exports.author = wrap("author", async (req, res) => {
  const [rows, likes] = await Promise.all([loadRows(), engagement()]);
  const list = rows.filter((r) => authorKey(r) === req.params.id);
  if (!list.length) return res.status(404).json({ error: "not_found", message: "This author has no articles." });
  const user = mongoose.Types.ObjectId.isValid(req.params.id) ? await User.findById(req.params.id).select("fullName userName bio createdAt role status").lean() : null;
  const history = await BlogRevision.find({ blog: { $in: list.map((r) => new mongoose.Types.ObjectId(r._id)) } }).sort({ createdAt: -1 }).limit(30).select("blog version state source title createdAt").lean();
  const slim = (r) => ({ _id: r._id, slug: r.slug, title: r.title, statusGroup: r.statusGroup, editorial: r.editorial, draft: r.draft, views: r.views, createdAt: r.createdAt });
  const months = {};
  for (const r of list) { const m = new Date(r.createdAt).toISOString().slice(0, 7); months[m] = (months[m] ?? 0) + 1; }
  res.json({
    id: req.params.id, name: list[0].author, userName: list[0].authorUserName, bio: user?.bio ?? "", joined: user?.createdAt ?? null, role: user?.role ?? "",
    ...summarise(list, likes),
    months: Object.entries(months).sort(([a], [b]) => (a < b ? -1 : 1)).map(([month, count]) => ({ month, count })),
    pending: list.filter((r) => r.editorial === "AUTHOR_APPROVAL_REQUIRED").map((r) => ({ ...slim(r), note: r.editorialNote })),
    articlesList: [...list].sort((a, b) => Number(isPublic(b)) - Number(isPublic(a)) || b.views - a.views).slice(0, 100).map(slim),
    history,
  });
});

// ── Site health ──────────────────────────────────────────────────────────────
exports.siteHealth = wrap("siteHealth", async (_req, res) => {
  const rows = await loadRows();
  const live = rows.filter(isPublic);
  const bodies = await Blog.find({ status: { $in: PUBLIC_STATUSES } }).select("slug title content").lean();
  const slim = (r, detail) => ({ _id: String(r._id), slug: r.slug, title: r.title, ...(detail ? { detail } : {}) });
  const linkedTo = new Set(live.flatMap((r) => r.links.filter((l) => l !== r.slug)));
  const count = (list, get) => list.reduce((m, r) => m.set(get(r), (m.get(get(r)) ?? 0) + 1), new Map());
  const slugs = count(rows, (r) => r.slug);
  const allCategories = count(rows, (r) => r.category);
  const openCategories = count(live, (r) => r.category);
  const openSlugs = new Set(live.map((r) => r.slug));
  const redirects = rows.filter((r) => r.archive?.redirectTo).map((r) => ({ from: r.slug, to: r.archive.redirectTo, ok: openSlugs.has(r.archive.redirectTo) }));
  const images = bodies.map((b) => {
    const tags = unpack(b.content).match(/<img\b[^>]*>/gi) ?? [];
    return { b, total: tags.length, missing: tags.filter((t) => !/\balt\s*=\s*(["'])\s*[^"'\s][\s\S]*?\1/i.test(t)).length };
  });
  res.json({
    publicArticles: live.length,
    checks: [
      { key: "links", label: "Links to articles that are not public", items: live.flatMap((r) => r.issues.filter((i) => i.code === "BROKEN_LINKS").map((i) => slim(r, i.detail))) },
      { key: "slugs", label: "Two articles on one address", items: rows.filter((r) => slugs.get(r.slug) > 1).map((r) => slim(r, r.statusGroup === "PUBLISHED" ? "Public" : "Not public")) },
      { key: "metadata", label: "Missing category or tags", items: live.filter((r) => !r.category || !r.tags.length).map((r) => slim(r, !r.category ? "No category" : "No tags")) },
      { key: "titles", label: "Titles longer than 70 characters", items: live.filter((r) => r.title.length > 70).map((r) => slim(r, `${r.title.length} characters. Search results may cut it.`)) },
      { key: "orphans", label: "No other public article links here", items: live.filter((r) => !linkedTo.has(r.slug)).map((r) => slim(r)) },
      { key: "images", label: "Images without a description", items: images.filter((i) => i.missing).map((i) => slim(i.b, `${i.missing} of ${i.total} images`)) },
      { key: "quality", label: "Quality observations on public articles", items: live.filter((r) => r.issues.some((i) => i.severity !== "low" && i.code !== "BROKEN_LINKS")).map((r) => slim(r, r.issues.filter((i) => i.severity !== "low" && i.code !== "BROKEN_LINKS").map((i) => i.detail || i.code).join("; ").slice(0, 300))) },
      { key: "redirects", label: "Redirects to an article that is not public", items: redirects.filter((r) => !r.ok).map((r) => ({ _id: r.from, slug: r.from, title: r.from, detail: `Leads to ${r.to}` })) },
    ],
    redirects: { total: redirects.length, working: redirects.filter((r) => r.ok).length, list: redirects },
    emptyCategories: [...allCategories.keys()].filter((c) => c && !openCategories.get(c)).sort(),
    categories: [...openCategories].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count),
    unanalysed: live.filter((r) => !r.analyzedAt).length,
  });
});

// Reads the public site like a visitor. Only our own address is ever fetched.
exports.liveChecks = wrap("liveChecks", async (_req, res) => {
  const site = String(process.env.FRONTEND_URL ?? "").replace(/\/$/, "");
  if (!/^https?:\/\//.test(site)) return res.status(409).json({ error: "not_configured", message: "The site address is not configured on the server." });
  const live = await Blog.find({ status: { $in: PUBLIC_STATUSES } }).select("slug").lean();
  const get = async (path) => {
    try {
      const r = await fetch(site + path, { redirect: "manual", signal: AbortSignal.timeout(15000), headers: { "User-Agent": "BloggerSpace-site-health" } });
      return { status: r.status, body: await r.text() };
    } catch { return { status: 0, body: "" }; }
  };
  const [sitemap, ads, robots, home, missing] = await Promise.all([get("/sitemap.xml"), get("/ads.txt"), get("/robots.txt"), get("/"), get("/blogs/site-health-check-no-such-article")]);
  const listed = new Set([...sitemap.body.matchAll(/\/blogs\/([^<\s?]+)<\/loc>/g)].map((m) => decodeURIComponent(m[1])));
  const slugs = live.map((b) => b.slug);
  const pages = [];
  const todo = [...slugs];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let slug = todo.shift(); slug; slug = todo.shift()) {
      const r = await get(`/blogs/${encodeURIComponent(slug)}`);
      const canonical = r.body.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/)?.[1] ?? "";
      const description = /<meta[^>]+name="description"[^>]+content="[^"]{20,}"/.test(r.body);
      pages.push({ slug, status: r.status, canonical: canonical.endsWith(`/blogs/${slug}`) || canonical.endsWith(`/blogs/${encodeURIComponent(slug)}`), description, noindex: /<meta[^>]+name="robots"[^>]+noindex/.test(r.body) });
    }
  }));
  const check = (label, ok, detail) => ({ label, ok, detail });
  const wrong = (list) => list.slice(0, 5).map((p) => p.slug).join(", ");
  const down = pages.filter((p) => p.status !== 200); const canon = pages.filter((p) => p.status === 200 && !p.canonical);
  const nodesc = pages.filter((p) => p.status === 200 && !p.description); const hidden = pages.filter((p) => p.noindex);
  const extra = [...listed].filter((s) => !slugs.includes(s)); const absent = slugs.filter((s) => !listed.has(s));
  res.json({
    checkedAt: new Date(), site,
    checks: [
      check("Homepage answers", home.status === 200, `Status ${home.status}`),
      check("Every public article opens", !down.length, down.length ? wrong(down) : `${pages.length} articles`),
      check("Canonical address is the article itself", !canon.length, canon.length ? wrong(canon) : `${pages.length - down.length} articles`),
      check("Search description present", !nodesc.length, nodesc.length ? wrong(nodesc) : "All articles"),
      check("No public article is hidden from search", !hidden.length, hidden.length ? wrong(hidden) : "All articles"),
      check("Sitemap lists exactly the public articles", sitemap.status === 200 && !extra.length && !absent.length, `${listed.size} listed, ${slugs.length} public${absent.length ? `, missing: ${absent.slice(0, 5).join(", ")}` : ""}`),
      check("ads.txt available", ads.status === 200 && /google\.com,\s*pub-\d+/.test(ads.body), `Status ${ads.status}`),
      check("robots.txt available", robots.status === 200 && /sitemap:/i.test(robots.body), `Status ${robots.status}`),
      check("An unknown article is a real 404", missing.status === 404, `Status ${missing.status}`),
    ],
  });
});
exports.engagement = engagement;
