// /api/admin/editorial/{review,articles/bulk,revisions} — reading drafts and changing
// several blogs at once. Nothing here makes anything public.
const mongoose = require("mongoose");
const Blog = require("../../models/Blog");
const ContentReview = require("../../models/ContentReview");
const BlogRevision = require("../../models/BlogRevision");
const EditorialJob = require("../../models/EditorialJob");
const queue = require("../../services/editorialQueue");
const { PRESETS } = require("../../utils/editorialRules");
const { loadLightRows } = require("../../utils/contentRows");
const { istNow } = require("../../utils/blogLifecycle");
const { shared } = require("./contentRevisionController");

const { wrap, fail } = shared;
const oid = (v) => new mongoose.Types.ObjectId(v);
const isId = (v) => typeof v === "string" && /^[0-9a-f]{24}$/i.test(v);
const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// ── Review Center ────────────────────────────────────────────────────────────
const GROUPS = {
  ready: (r) => r.draft === "DRAFT" && ["READY_FOR_REVIEW", "AI_IMPROVED"].includes(r.editorial),
  partial: (r) => r.draft === "DRAFT" && r.editorial === "NEEDS_ATTENTION",
  technical: (r) => r.draft === "DRAFT" && r.editorial === "TECHNICAL_REVIEW",
  author: (r) => r.editorial === "AUTHOR_APPROVAL_REQUIRED",
  overlap: (r) => ["MERGE_SUGGESTED", "DUPLICATE"].includes(r.editorial) && r.statusGroup === "ARCHIVED",
  approved: (r) => r.draft === "APPROVED",
};
// Open points of the waiting drafts. Only short fields, never a text.
async function openPoints() {
  const list = await BlogRevision.find({ state: { $in: ["DRAFT", "APPROVED"] } }).select("blog source ai.concerns ai.authorQuestions ai.checks ai.claims ai.sources ai.visuals ai.action").lean();
  return new Map(list.map((d) => {
    const ai = d.ai ?? {};
    const unproven = (ai.claims ?? []).filter((c) => c.status !== "SUPPORTED").length + (ai.checks ?? []).filter((c) => c.method === "NOT_RUN").length;
    return [String(d.blog), { questions: (ai.concerns ?? []).length + (ai.authorQuestions ?? []).length, evidence: unproven, highStakes: (ai.claims ?? []).some((c) => c.status === "HIGH_STAKES"), sources: (ai.sources ?? []).length, visuals: (ai.visuals ?? []).filter((v) => v.shown).length, isNew: ai.action === "NEW_BLOG" }];
  }));
}
const NONE = { questions: 0, evidence: 0, highStakes: false, sources: 0, visuals: 0, isNew: false };
const NEEDS = { questions: (r) => r.questions > 0, evidence: (r) => r.evidence > 0, clear: (r) => !r.questions && !r.evidence, priority: (r) => r.priority > 0, new: (r) => r.isNew };
exports.reviewList = wrap("reviewList", async (req, res) => {
  const [light, points] = await Promise.all([loadLightRows(), openPoints()]);
  const rows = light.map((r) => ({ ...r, ...(r.draft ? points.get(r._id) ?? NONE : NONE) }));
  const group = Object.hasOwn(GROUPS, req.query.group) ? req.query.group : "ready";
  const q = text(req.query.search, 100).toLowerCase();
  const inGroup = rows.filter(GROUPS[group]);
  const need = Object.hasOwn(NEEDS, req.query.need) ? NEEDS[req.query.need] : () => true;
  const category = text(req.query.category, 80);
  const list = inGroup.filter((r) => need(r) && (!category || (r.category || "No category") === category) && (!q || r.title.toLowerCase().includes(q) || r.slug.includes(q)))
    // Unread first. Among those: open questions, then priority, then the longest wait.
    .sort((a, b) => (req.query.sort === "topic" ? (a.category || "~").localeCompare(b.category || "~") : 0)
      || Number(Boolean(a.readAt)) - Number(Boolean(b.readAt)) || Number(b.questions > 0) - Number(a.questions > 0) || b.priority - a.priority || new Date(a.editorialAt ?? 0) - new Date(b.editorialAt ?? 0));
  const limit = 20;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  res.json({
    group, counts: Object.fromEntries(Object.entries(GROUPS).map(([k, is]) => [k, rows.filter(is).length])),
    needs: Object.fromEntries(Object.entries(NEEDS).map(([k, is]) => [k, inGroup.filter(is).length])),
    categories: [...inGroup.reduce((m, r) => m.set(r.category || "No category", (m.get(r.category || "No category") ?? 0) + 1), new Map())].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    ids: list.map((r) => r._id), total: list.length, page, pages: Math.max(1, Math.ceil(list.length / limit)),
    rows: list.slice((page - 1) * limit, page * limit).map((r) => ({ _id: r._id, slug: r.slug, title: r.title, category: r.category, statusGroup: r.statusGroup, editorial: r.editorial, note: r.editorialNote, at: r.editorialAt, draft: r.draft, readAt: r.readAt, scheduledAt: r.scheduledAt, views: r.views, priority: r.priority, questions: r.questions, evidence: r.evidence, highStakes: r.highStakes, sources: r.sources, visuals: r.visuals, isNew: r.isNew })),
  });
});

// The admin says "I read this version". It is only ever set by this explicit request.
exports.markRead = wrap("markRead", async (req, res) => {
  const { rev } = await shared.loadRevision(req.params.rid);
  if (rev.state !== "DRAFT") fail(409, "not_a_draft", "Only a waiting draft can be marked as read.");
  const read = req.body?.read !== false;
  await BlogRevision.findByIdAndUpdate(rev._id, read ? { $set: { read: { by: oid(req.query.userId), at: istNow() } } } : { $unset: { read: 1 } });
  res.json({ message: read ? "Marked as read." : "Marked as unread." });
});

const DECISIONS = { TECHNICAL: "TECHNICAL_REVIEW", AUTHOR: "AUTHOR_APPROVAL_REQUIRED", DUPLICATE: "DUPLICATE", MERGE: "MERGE_SUGGESTED", PARTIAL: "NEEDS_ATTENTION", READY: "READY_FOR_REVIEW", UNSUITABLE: "KEEP_ARCHIVED", PENDING: "NOT_STARTED" };
exports.decide = wrap("decide", async (req, res) => {
  const { decision, note } = req.body ?? {};
  const status = Object.hasOwn(DECISIONS, decision) ? DECISIONS[decision] : fail(400, "invalid_request", "Unknown decision.");
  const blog = isId(req.params.id) ? await Blog.findById(req.params.id).select("slug").lean() : null;
  if (!blog) fail(404, "not_found", "Blog not found.");
  if (await EditorialJob.findOne({ blog: blog._id, active: true }).select("_id").lean()) fail(409, "in_queue", "This blog is in the queue. Cancel the job first.");
  const mergeWith = text(req.body.mergeWith, 250);
  if (["DUPLICATE", "MERGE"].includes(decision) && (!mergeWith || mergeWith === blog.slug || !(await Blog.findOne({ slug: mergeWith }).select("_id").lean()))) fail(400, "merge_target", "Choose the stronger blog that this one overlaps with.");
  // An approval does not survive a new doubt.
  const approved = await BlogRevision.findOne({ blog: blog._id, state: "APPROVED" }).select("_id").lean();
  if (approved) {
    await BlogRevision.findByIdAndUpdate(approved._id, { $set: { state: "DRAFT" }, $unset: { approval: 1 } });
    await shared.dropPlan(blog._id, "The approval was withdrawn.");
  }
  await queue.setStatus(blog._id, status, { note: text(note, 1000), by: oid(req.query.userId), ...(mergeWith ? { mergeWith } : {}) });
  res.json({ message: "Saved. Visitors see no change." });
});

// ── Several blogs at once ────────────────────────────────────────────────────
// dryRun returns the exact number and the reasons for leaving some out. The real call has
// to repeat that number, so a list that changed meanwhile is not touched by surprise.
const review = (id, fields) => ContentReview.findOneAndUpdate({ blog: oid(id) }, { $set: fields }, { upsert: true });
const BULK = {
  PRIORITY: {
    check: (r, v) => (Number.isInteger(v) && v >= -1 && v <= 1 ? (r.priority === v ? "Has this priority already" : "") : fail(400, "invalid_request", "Unknown priority.")),
    async run(r, v) { await review(r._id, { "campaign.priority": v }); await EditorialJob.updateMany({ blog: oid(r._id), state: "QUEUED" }, { $set: { priority: 10 + v * 10 } }); },
    done: "priority changed",
  },
  PRESET: {
    check: (r, v) => (v === "" || Object.hasOwn(PRESETS, v) ? "" : fail(400, "invalid_request", "Unknown preset.")),
    async run(r, v) { await review(r._id, { "campaign.preset": v }); if (v) await EditorialJob.updateMany({ blog: oid(r._id), state: "QUEUED" }, { $set: { preset: v } }); },
    done: "preset assigned",
  },
  EXCLUDE: { check: (r) => (r.excluded ? "Left out already" : ""), run: (r) => review(r._id, { "campaign.excluded": true }), done: "left out of the campaign" },
  INCLUDE: { check: (r) => (r.excluded ? "" : "Takes part already"), run: (r) => review(r._id, { "campaign.excluded": false }), done: "back in the campaign" },
  REVIEW: {
    check: (r) => (["QUEUED", "IN_PROGRESS"].includes(r.editorial) ? "In the queue" : r.draft !== "DRAFT" ? "Has no waiting draft" : r.editorial === "READY_FOR_REVIEW" ? "Is marked already" : ""),
    run: (r, _v, adminId) => queue.setStatus(oid(r._id), "READY_FOR_REVIEW", { note: r.editorialNote, by: oid(adminId) }), done: "marked for review",
  },
  // Only drafts that were opened and marked as read one by one. The checklist and the note
  // are the same as for a single approval.
  APPROVE: {
    check: (r) => (r.draft === "APPROVED" ? "Approved already" : r.draft !== "DRAFT" ? "Has no waiting draft" : !r.readAt ? "Not marked as read" : !["READY_FOR_REVIEW", "AI_IMPROVED"].includes(r.editorial) ? "Still needs a decision of its own" : ""),
    async run(r, _v, adminId, body) {
      const [draft] = await BlogRevision.find({ blog: oid(r._id), state: "DRAFT" }).select("_id").lean();
      if (!draft) fail(409, "not_a_draft", "The draft was replaced meanwhile.");
      const one = await shared.loadRevision(String(draft._id));
      if (!one.rev.read) fail(409, "not_read", "This version was not marked as read.");
      await shared.approveRevision({ ...one, checklist: body.checklist, note: body.note, adminId });
    },
    done: "approved, not public",
  },
};
exports.bulk = wrap("bulk", async (req, res) => {
  const b = req.body ?? {};
  const action = Object.hasOwn(BULK, b.action) ? BULK[b.action] : fail(400, "invalid_request", "Unknown action.");
  const wanted = new Set((Array.isArray(b.ids) ? b.ids : []).filter(isId).slice(0, 2000));
  if (!wanted.size) fail(400, "invalid_request", "Select at least one blog.");
  const rows = (await loadLightRows()).filter((r) => wanted.has(r._id));
  const checked = rows.map((r) => ({ r, why: action.check(r, b.value) }));
  const good = checked.filter((x) => !x.why).map((x) => x.r);
  const skipped = checked.filter((x) => x.why).map(({ r, why }) => ({ slug: r.slug, title: r.title, why }));
  if (b.dryRun !== false) return res.json({ changes: good.length, sample: good.slice(0, 20).map((r) => r.title), skipped: skipped.slice(0, 50), skippedTotal: skipped.length, ...(b.action === "APPROVE" ? { checklist: shared.CHECKLIST } : {}) });
  if (Number(b.confirm) !== good.length) fail(409, "confirmation_mismatch", "The list changed since the preview. Preview it again.");
  if (b.action === "APPROVE" && good.length > 50) fail(400, "too_many", "Approve up to 50 at a time.");
  let n = 0;
  const failed = [];
  for (let i = 0; i < good.length; i += 20) {
    await Promise.all(good.slice(i, i + 20).map(async (r) => {
      try { await action.run(r, b.value, req.query.userId, b); n += 1; } catch (e) { failed.push({ slug: r.slug, title: r.title, why: e.name === "BlogLifecycleError" ? e.message : "Unexpected error" }); }
    }));
  }
  if (n) await queue.log(`${n} ${n === 1 ? "blog" : "blogs"}: ${action.done}.`);
  res.json({ message: `${n} ${action.done}${failed.length ? `, ${failed.length} failed` : ""}.`, changed: n, failed: failed.slice(0, 20) });
});
