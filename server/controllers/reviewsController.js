const Review = require("../models/Review");
const User   = require("../models/User");
const Submission = require("../models/Submission");
const moderation = require("../services/moderation");
const { moderated } = require("../utils/moderated");
const { revalidate } = require("../utils/revalidate");
const { pictureUrl } = require("../utils/publicBlog");

// ── Public ───────────────────────────────────────────────────────────────────

/**
 * GET /api/reviews/approved
 * Returns all approved reviews sorted newest-approved-first.
 * Used by the homepage (server-side fetch) and can also be polled client-side.
 */
const getApprovedReviews = async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page)  || 1);
    const limit = Math.min(50, parseInt(req.query.limit) || 0); // 0 = all (legacy)
    const skip  = limit ? (page - 1) * limit : 0;

    const query = Review.find({ status: "approved" })
      .sort({ approvedAt: -1 })
      .select("fullName userName rating body approvedAt createdAt userId")
      .populate("userId", "userName profilePicture")
      .lean();
    if (limit) { query.skip(skip).limit(limit); }

    const [docs, total] = await Promise.all([
      query,
      Review.countDocuments({ status: "approved" }),
    ]);

    const reviews = docs.map((r) => ({
      ...r,
      profilePicture: pictureUrl(r.userId) ?? null,
      userId: r.userId?._id ?? null,
    }));

    res.json({ reviews, total, page, pages: limit ? Math.ceil(total / limit) : 1 });
  } catch (err) {
    console.error("getApprovedReviews:", err);
    res.status(500).json({ message: "Server error" });
  }
};

// ── Authenticated user ────────────────────────────────────────────────────────

/**
 * GET /api/reviews/me
 * The member's own review: what waits for a decision, or what was decided.
 */
const getMyReview = moderated(async (req, res) => {
  const userId = req.query.userId;
  const s = await Submission.findOne({ author: userId, kind: "review", status: { $ne: "WITHDRAWN" } }).sort({ updatedAt: -1 }).lean();
  const live = await Review.findOne({ userId }).sort({ createdAt: -1 }).select("status rating body rejectionReason createdAt").lean();
  if (!s) return res.json({ review: live ?? null });
  const text = s.pending ?? { rating: live?.rating, content: live?.body };
  const status = { PENDING_REVIEW: "pending", APPROVED: "approved" }[s.status] ?? "rejected";
  res.json({ review: { status, rating: text.rating, body: text.content, rejectionReason: s.note, createdAt: s.createdAt } });
});

/**
 * POST /api/reviews
 * One review per member. A second one replaces the first after an admin has read it.
 */
const createReview = moderated(async (req, res) => {
  const userId = req.query.userId;
  const user = await User.findById(userId).select("isVerified").lean();
  if (!user?.isVerified) return res.status(403).json({ message: "Only verified members can submit a review." });
  const input = { content: req.body.body, rating: req.body.rating };
  const old = await Review.findOne({ userId }).select("_id").lean();
  const s = old
    ? await moderation.adopt({ kind: "review", itemId: old._id })
    : await Submission.findOne({ author: userId, kind: "review", status: { $ne: "WITHDRAWN" } }).lean();
  const out = s ? await moderation.propose(userId, s._id, s.revision, input) : await moderation.submit("review", userId, input);
  res.status(201).json({ ...out, message: "Review received. It appears on the site after an admin has read it." });
});

// ── Admin ─────────────────────────────────────────────────────────────────────

/**
 * GET /api/admin/reviews?status=pending|approved|rejected|all&page=1
 */
const listAdminReviews = async (req, res) => {
  try {
    const { status = "pending", page = 1, limit = 20 } = req.query;
    const filter = !status || status === "all" ? {} : { status };

    const [docs, total] = await Promise.all([
      Review.find(filter)
        .sort({ createdAt: -1 })
        .skip((Number(page) - 1) * Number(limit))
        .limit(Number(limit))
        .populate("userId", "profilePicture")
        .lean(),
      Review.countDocuments(filter),
    ]);
    const reviews = docs.map((r) => ({
      ...r,
      profilePicture: r.userId?.profilePicture ?? null,
      userId: r.userId?._id ?? null,
    }));

    res.json({
      reviews,
      total,
      page: Number(page),
      pages: Math.ceil(total / Number(limit)),
      pendingCount: status === "all"
        ? await Review.countDocuments({ status: "pending" })
        : status === "pending" ? total : undefined,
    });
  } catch (err) {
    console.error("listAdminReviews:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/**
 * PATCH /api/admin/reviews/:id/approve and /reject
 * The older addresses. They take the same path as the review inbox, lock included.
 */
const decideReview = (action) => moderated(async (req, res) => {
  const s = await moderation.adopt({ kind: "review", itemId: req.params.id });
  await moderation.decide(req.query.userId, s._id, { action: action === "reject" && s.status !== "PENDING_REVIEW" ? "hide" : action, revision: s.revision, note: req.body?.reason });
  res.json({ message: action === "approve" ? "Review approved." : "Review rejected.", review: await Review.findById(req.params.id).lean() });
});
const approveReview = decideReview("approve");
const rejectReview = decideReview("reject");

/**
 * DELETE /api/admin/reviews/:id
 */
const deleteReview = async (req, res) => {
  try {
    const review = await Review.findByIdAndDelete(req.params.id);
    if (!review) return res.status(404).json({ message: "Review not found." });
    revalidate({ paths: ["/", "/reviews", "/sitemap.xml"] });
    res.json({ message: "Review deleted." });
  } catch (err) {
    console.error("deleteReview:", err);
    res.status(500).json({ message: "Server error" });
  }
};

module.exports = {
  getApprovedReviews,
  getMyReview,
  createReview,
  listAdminReviews,
  approveReview,
  rejectReview,
  deleteReview,
};
