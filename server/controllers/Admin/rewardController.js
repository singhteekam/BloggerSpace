// The Rewards area of the admin panel. Every number here is worked out only when an admin opens it.
const AdminConfig = require("../../models/AdminConfig");
const Blog = require("../../models/Blog");
const GemsTransaction = require("../../models/GemsTransaction");
const RedemptionRequest = require("../../models/RedemptionRequest");
const { Referral } = require("../../models/Referral");
const RewardEvent = require("../../models/RewardEvent");
const User = require("../../models/User");
const VisitorLog = require("../../models/VisitorLog");
const rewards = require("../../services/rewards");
const money = require("../../utils/rewardMoney");
const { istNow } = require("../../utils/blogLifecycle");
const { PUBLIC_STATUSES } = require("../../utils/publicBlog");

const handle = (fn) => async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  try {
    res.json(await fn(req));
  } catch (e) {
    if (e.rewardStatus) return res.status(e.rewardStatus).json({ message: e.message });
    console.error("[rewards]", e?.name, e?.code);
    res.status(500).json({ message: "This could not be completed. Please try again." });
  }
};
const withStates = (settings) => ({ ...settings, currencies: settings.currencies.map((c) => ({ ...c, state: money.rateState(settings, c.code) })) });

exports.settings = handle(async () => {
  const cfg = await rewards.loadConfig();
  return { settings: withStates(money.resolve(cfg)), invitation: rewards.invitation(cfg) };
});
exports.saveSettings = handle(async (req) => ({ settings: withStates(await rewards.saveSettings(req.body ?? {}, req.query.userId)) }));
exports.refreshRates = handle(async (req) => {
  const { settings, ...result } = await rewards.refreshRates(req.query.userId);
  return { settings: withStates(settings), ...result };
});
exports.saveInvitation = handle(async (req) => ({ invitation: await rewards.saveInvitation(req.body, req.query.userId) }));

const MONTH = /^20\d{2}-(0[1-9]|1[0-2])$/;
exports.overview = handle(async (req) => {
  const thisMonth = rewards.monthOf(istNow());
  const month = MONTH.test(req.query.month ?? "") ? req.query.month : thisMonth;
  const range = rewards.monthRange(month);
  const sumUp = { requests: { $sum: 1 }, gems: { $sum: "$gemsAmount" }, paise: { $sum: "$valueInPaise" } };
  const [cfg, groups, pending, liability, ledger] = await Promise.all([
    AdminConfig.findOne({}).lean(),
    RedemptionRequest.aggregate([
      { $match: { createdAt: range } },
      { $group: { _id: { status: "$status", country: { $ifNull: ["$snapshot.country", "IN"] }, card: { $ifNull: ["$snapshot.cardName", "$method"] } }, ...sumUp } },
    ]),
    RedemptionRequest.aggregate([{ $match: { status: "PENDING" } }, { $group: { _id: null, ...sumUp, flagged: { $sum: { $cond: ["$isFlagged", 1, 0] } } } }]),
    User.aggregate([{ $match: { gems: { $gt: 0 }, status: { $ne: "DELETED" } } }, { $group: { _id: null, gems: { $sum: "$gems" }, members: { $sum: 1 } } }]),
    GemsTransaction.aggregate([{ $match: { createdAt: range } }, { $group: { _id: { source: { $ifNull: ["$source", "BLOG_AWARD"] }, type: "$type" }, gems: { $sum: "$amount" }, entries: { $sum: 1 } } }]),
  ]);
  const settings = money.resolve(cfg);
  const total = (match) => groups.filter((g) => match(g._id)).reduce((s, g) => ({ requests: s.requests + g.requests, gems: s.gems + g.gems, paise: s.paise + g.paise }), { requests: 0, gems: 0, paise: 0 });
  const committed = total((g) => g.status !== "REJECTED");
  const split = (key, name = (x) => x) => [...new Set(groups.map((g) => g._id[key]))]
    .map((k) => ({ name: name(k), ...total((g) => g[key] === k && g.status !== "REJECTED") }))
    .filter((x) => x.requests)
    .sort((a, b) => b.paise - a.paise);
  const { monthlyPaise, policy, warnAt } = settings.budget;
  const percent = monthlyPaise ? Math.round((committed.paise / monthlyPaise) * 1000) / 10 : null;
  return {
    month, thisMonth,
    budget: { monthlyPaise, policy, warnAt, committedPaise: committed.paise, remainingPaise: monthlyPaise ? Math.max(0, monthlyPaise - committed.paise) : null, percent, reached: percent === null ? null : (warnAt.filter((n) => percent >= n).at(-1) ?? null) },
    status: { pending: total((g) => g.status === "PENDING"), fulfilled: total((g) => g.status === "FULFILLED"), rejected: total((g) => g.status === "REJECTED") },
    pendingAll: { requests: pending[0]?.requests ?? 0, gems: pending[0]?.gems ?? 0, paise: pending[0]?.paise ?? 0, flagged: pending[0]?.flagged ?? 0 },
    // Gems in members' balances that nobody has asked to redeem yet, at today's value.
    liability: { gems: liability[0]?.gems ?? 0, members: liability[0]?.members ?? 0, paise: (liability[0]?.gems ?? 0) * settings.gemValuePaise },
    countries: split("country", (code) => settings.countries.find((c) => c.code === code)?.name ?? code),
    cards: split("card", (x) => money.LEGACY_LABELS[x] ?? x),
    gems: ledger.map((g) => ({ source: g._id.source, type: g._id.type, gems: g.gems, entries: g.entries })),
    paused: { redemptions: settings.redemptionsPaused, grants: settings.grantsPaused },
    staleRates: settings.cards.filter((c) => c.enabled && money.rateState(settings, c.currency) !== "FRESH").map((c) => c.currency),
  };
});

exports.audit = handle(async (req) => {
  const page = Math.min(10000, Math.max(1, parseInt(req.query.page, 10) || 1));
  const size = 25;
  const [items, total] = await Promise.all([
    RewardEvent.find({}).sort({ at: -1 }).skip((page - 1) * size).limit(size).populate("by", "fullName").lean(),
    RewardEvent.countDocuments({}),
  ]);
  return { items: items.map((e) => ({ id: e._id, kind: e.kind, text: e.text, at: e.at, by: e.by?.fullName ?? "Admin", request: e.request ?? null })), total, pages: Math.ceil(total / size) };
});

// Rows for a CSV file, built in the browser. At most 5,000 a time, newest first.
const EXPORT_LIMIT = 5000;
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "");
exports.export = handle(async (req) => {
  const { type, from, to } = req.query;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  if (!["redemptions", "gems"].includes(type)) throw rewards.stop(400, "Choose what to export.");
  if ([from, to].some((d) => !DAY.test(d ?? "") || !Number.isFinite(Date.parse(d))) || from > to) throw rewards.stop(400, "Choose a valid first and last day.");
  const createdAt = { $gte: new Date(from), $lt: new Date(Date.parse(to) + 86_400_000) };
  const Model = type === "gems" ? GemsTransaction : RedemptionRequest;
  const found = await Model.find({ createdAt }).sort({ createdAt: -1 }).limit(EXPORT_LIMIT + 1).populate("userId", "userName").lean();
  const items = found.slice(0, EXPORT_LIMIT);
  const member = (r) => r.userId?.userName ?? "Deleted member";
  const rows = type === "gems"
    ? [["Date", "Member", "Type", "Reason", "Gems", "Note"], ...items.map((r) => [day(r.createdAt), member(r), r.type, r.source ?? "BLOG_AWARD", r.type === "DEDUCT" ? -r.amount : r.amount, r.note || r.blogTitle || ""])]
    : [["Request", "Date", "Member", "Status", "Country", "Gift card", "Currency", "Amount", "Gems", "Value (INR)", "Rate (INR)", "Flag", "Decided", "Reason or note"], ...items.map((r) => {
        const s = r.snapshot ?? { country: "IN", cardName: money.LEGACY_LABELS[r.method], currency: "INR", localMinor: r.valueInPaise, rateMicros: money.MICROS };
        return [String(r._id), day(r.createdAt), member(r), r.status, s.country, s.cardName, s.currency, s.localMinor / 10 ** money.digitsOf(s.currency), r.gemsAmount, r.valueInPaise / 100, s.rateMicros / money.MICROS, r.flagReason || "", day(r.fulfilledAt ?? r.rejectedAt), r.rejectionReason || r.fulfillmentNote || ""];
      })];
  return { rows, limited: found.length > EXPORT_LIMIT, limit: EXPORT_LIMIT };
});

// How the invitation and the creator texts work out, from records that exist anyway.
exports.creators = handle(async () => {
  const days = 30;
  const trueStart = new Date(Date.now() - days * 86_400_000); // page views are in real UTC
  const start = new Date(istNow().getTime() - days * 86_400_000);
  const byMembers = { createdAt: { $gte: start }, contentOrigin: { $ne: "AI_GENERATED" }, authorDetails: { $ne: null } };
  const [visits, rewardsPage, drafts, submitted, published, joined, referred, referralsPaid, cfg] = await Promise.all([
    VisitorLog.aggregate([{ $match: { timestamp: { $gte: trueStart }, campaign: { $exists: true } } }, { $group: { _id: { campaign: "$campaign", page: "$page" }, visits: { $sum: 1 } } }]),
    VisitorLog.countDocuments({ page: "/gems", timestamp: { $gte: trueStart } }),
    Blog.countDocuments({ ...byMembers, status: "DRAFT" }),
    Blog.countDocuments({ ...byMembers, status: { $nin: ["DRAFT", "ADMIN_DRAFT"] } }),
    Blog.distinct("authorDetails", { ...byMembers, status: { $in: PUBLIC_STATUSES } }),
    User.countDocuments({ createdAt: { $gte: start }, isVerified: true }),
    Referral.countDocuments({ claimedAt: { $gte: start } }),
    Referral.countDocuments({ decidedAt: { $gte: start }, state: "awarded" }),
    AdminConfig.findOne({}).select("analyticsEnabled").lean(),
  ]);
  return {
    days, analytics: cfg?.analyticsEnabled !== false,
    visits: visits.map((v) => ({ from: v._id.campaign, page: v._id.page, visits: v.visits })),
    rewardsPage, drafts, submitted, approvedWriters: published.length, joined, referred, referralsPaid,
  };
});
