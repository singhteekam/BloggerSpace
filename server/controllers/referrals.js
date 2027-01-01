const mongoose = require("mongoose");
const { randomBytes } = require("node:crypto");
const User = require("../models/User");
const Blog = require("../models/Blog");
const Config = require("../models/AdminConfig");
const { Invite, Referral } = require("../models/Referral");
const { awardGems } = require("../utils/gemsLedger");
const { grantsBlocked } = require("../services/rewards");
const { istNow } = require("../utils/blogLifecycle");
const { PUBLIC_STATUSES } = require("../utils/publicBlog");

const active = { status: "ACTIVE", isVerified: true };
const days = 7 * 86400000;
function stop(status, message) {
  throw Object.assign(new Error(message), { referralStatus: status });
}
const handle = (fn) => async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  try {
    res.json(await fn(req));
  } catch (e) {
    if (e.referralStatus) return res.status(e.referralStatus).json({ message: e.message });
    if (e.code === 11000)
      return res.status(409).json({ message: "Already recorded. Refresh to check the current status." });
    console.error("Referral operation failed", e.name, e.code);
    res.status(503).json({ message: "Unable to confirm this change. Refresh to check its status." });
  }
};
async function member(req) {
  if (req.userRole === "Admin") stop(403, "Please use a member account.");
  const m = await User.findOne({ _id: req.query.userId, ...active })
    .select("createdAt gems userName")
    .lean();
  if (!m) stop(403, "Use an active verified member account.");
  return m;
}
function newWriter(m) {
  const age = istNow().getTime() - new Date(m.createdAt).getTime();
  return age >= 0 && age < days;
}
// Retain the private random identifier for already-shared links and cached clients.
function makeAlias(name) {
  const stem =
    String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 18) || "writer";
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const { randomInt } = require("node:crypto");
  return stem + "-" + Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("");
}
exports.link = handle(async (req) => {
  const { _id, userName } = await member(req);
  for (let attempt = 0; attempt < 3; attempt++) {
    const saved = await Invite.findById(_id).lean();
    if (saved?.alias) return { code: saved.code, alias: saved.alias };
    const alias = makeAlias(userName);
    try {
      if (saved) {
        const updated = await Invite.findOneAndUpdate(
          { _id, alias: { $exists: false } },
          { $set: { alias } },
          { new: true },
        ).lean();
        if (updated) return { code: updated.code, alias };
      } else {
        const code = randomBytes(12).toString("hex");
        await Invite.create({ _id, code, alias, createdAt: istNow() });
        return { code, alias };
      }
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }
  stop(409, "Refresh and try creating the link again.");
});
const hasPublished = (id) =>
  Blog.findOne({ authorDetails: id, status: { $in: [...PUBLIC_STATUSES, "ARCHIVED"] } })
    .select("_id")
    .lean();
exports.claim = handle(async (req) => {
  const m = await member(req);
  const code = typeof req.body?.code === "string" ? req.body.code.trim().toLowerCase() : "";
  const legacy = /^[0-9a-f]{24}$/.test(code);
  if (!legacy && !/^[a-z0-9]{1,18}-[a-z0-9]{6}$/.test(code)) stop(400, "Invalid invite code.");
  if (!newWriter(m)) stop(422, "Invitations can be accepted in the first seven days only.");
  const invite = await Invite.findOne(legacy ? { code } : { alias: code }).lean();
  if (!invite) stop(422, "Invite not found. Check the link with the person who sent it.");
  if (String(m._id) === String(invite._id)) stop(422, "You cannot accept your own invitation.");
  if (invite.createdAt > m.createdAt)
    stop(422, "This link was created after your account. Only earlier invitations qualify.");
  if (
    !(await User.findOne({ _id: invite._id, ...active })
      .select("_id")
      .lean())
  )
    stop(422, "This invitation is no longer available.");
  if (await Referral.findById(m._id).lean()) stop(409, "You have already accepted an invitation.");
  if (await hasPublished(m._id)) stop(422, "Accept the invitation before your first blog is published.");
  await Referral.create({ _id: m._id, inviter: invite._id, state: "pending", claimedAt: istNow() });
  return { ok: true };
});
const pageOf = (req) => Math.min(10000, Math.max(1, parseInt(req.query.page, 10) || 1));
const size = 15;
async function publicBlogs(entries) {
  const ids = entries.filter((r) => r.state === "pending").map((r) => r._id);
  if (!ids.length) return new Map();
  const blogs = await Blog.find({ authorDetails: { $in: ids }, status: { $in: PUBLIC_STATUSES } })
    .select("_id slug authorDetails title")
    .sort({ createdAt: -1 })
    .lean();
  return new Map(blogs.map((b) => [String(b.authorDetails), b]));
}
exports.mine = handle(async (req) => {
  const m = await member(req);
  const filter = { inviter: m._id },
    page = pageOf(req);
  const [link, claimed, list, total] = await Promise.all([
    Invite.findById(m._id).lean(),
    Referral.findById(m._id).select("state").lean(),
    Referral.find(filter)
      .sort({ claimedAt: -1 })
      .skip((page - 1) * size)
      .limit(size)
      .lean(),
    Referral.countDocuments(filter),
  ]);
  const [blogs, published] = await Promise.all([
    publicBlogs(list),
    !claimed && newWriter(m) ? hasPublished(m._id) : null,
  ]);
  const eligibility = claimed
    ? claimed.state === "declined"
      ? "declined"
      : "claimed"
    : !newWriter(m)
      ? "expired"
      : published
        ? "published"
        : "eligible";
  return {
    code: link?.code || "",
    alias: link?.alias || "",
    eligibility,
    balance: m.gems || 0,
    claimed: !!claimed,
    canClaim: eligibility === "eligible",
    total,
    pages: Math.ceil(total / size),
    items: list.map((r) => ({
      date: r.claimedAt,
      amount: r.amount || 0,
      state: r.state === "pending" && blogs.has(String(r._id)) ? "review" : r.state,
    })),
  };
});
exports.list = handle(async (req) => {
  const filter = { state: ["awarded", "declined"].includes(req.query.state) ? req.query.state : "pending" };
  const page = pageOf(req);
  const [entries, total, cfg] = await Promise.all([
    Referral.find(filter)
      .sort({ claimedAt: -1 })
      .skip((page - 1) * size)
      .limit(size)
      .lean(),
    Referral.countDocuments(filter),
    Config.findOne({}).select("minGrantGems maxGrantGems").lean(),
  ]);
  const [users, blogs] = await Promise.all([
    User.find({ _id: { $in: entries.flatMap((r) => [r.inviter, r._id]) }, ...active })
      .select("userName")
      .lean(),
    publicBlogs(entries),
  ]);
  const names = new Map(users.map((m) => [String(m._id), m.userName || "Member"]));
  return {
    total,
    pages: Math.ceil(total / size),
    min: Math.max(1, cfg?.minGrantGems ?? 1),
    max: cfg?.maxGrantGems ?? 100,
    items: entries.map((r) => {
      const blog = blogs.get(String(r._id));
      return {
        id: r._id,
        from: names.get(String(r.inviter)) || null,
        to: names.get(String(r._id)) || null,
        date: r.claimedAt,
        amount: r.amount || 0,
        blog: blog ? { title: blog.title, slug: blog.slug } : null,
      };
    }),
  };
});
exports.decide = handle(async (req) => {
  const { id } = req.params;
  const { decision, amount } = req.body || {};
  if (!/^[a-f0-9]{24}$/.test(id) || !["award", "decline"].includes(decision)) stop(400, "Invalid decision.");
  const grant = decision === "award",
    admin = req.query.userId;
  const blocked = grant && (await grantsBlocked());
  if (blocked) stop(409, blocked);
  // The conditional claim, balance and ledger must commit or roll back together.
  // No fallback to a nontransactional payment on a standalone MongoDB.
  // transaction() resolves with the database's commit reply, so the answer is built here.
  await mongoose.connection.transaction(async (session) => {
    const row = await Referral.findOneAndUpdate(
      { _id: id, state: "pending" },
      {
        $set: {
          state: grant ? "awarded" : "declined",
          decidedAt: istNow(),
          decidedBy: admin,
        },
      },
      { new: true, session },
    ).lean();
    if (!row) stop(409, "This referral is already decided or unavailable.");
    if (!grant) return;
    const cfg = await Config.findOne({}, null, { session }).select("minGrantGems maxGrantGems").lean();
    if (
      !Number.isSafeInteger(amount) ||
      amount < Math.max(1, cfg?.minGrantGems ?? 1) ||
      amount > (cfg?.maxGrantGems ?? 100)
    )
      stop(422, "Choose a whole number within the admin grant limits.");
    const people = await User.find({ _id: { $in: [row.inviter, row._id] }, ...active }, null, { session })
      .select("_id")
      .lean();
    if (people.length !== 2) stop(422, "Both accounts must be active and verified.");
    const blog = await Blog.findOne({ authorDetails: row._id, status: { $in: PUBLIC_STATUSES } }, null, {
      session,
    })
      .sort({ createdAt: 1 })
      .select("_id")
      .lean();
    if (!blog) stop(422, "The invited writer needs a public blog.");
    const { txn } = await awardGems({
      userId: row.inviter,
      source: "REFERRAL",
      amount,
      awardedBy: admin,
      note: "Refer & Earn · Invited writer published a blog",
      session,
    });
    await Referral.updateOne({ _id: id }, { $set: { amount, blog: blog._id, transaction: txn._id } }, { session });
  });
  return { ok: true };
});
