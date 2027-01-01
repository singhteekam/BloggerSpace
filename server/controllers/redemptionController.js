/**
 * Phase 4 — gem redemption flow.
 *
 * User-facing handlers (require `authenticate` middleware):
 *   - createRedemption    POST /api/redemptions
 *   - listOwnRedemptions  GET  /api/redemptions/me
 *
 * Admin-facing handlers (require `adminMiddleware`):
 *   - listAllRedemptions  GET    /api/admin/redemptions
 *   - fulfillRedemption   PATCH  /api/admin/redemptions/:id/fulfill
 *   - rejectRedemption    PATCH  /api/admin/redemptions/:id/reject
 *
 * Atomicity guarantee:
 *   Creating a request and deducting gems happens in a single Mongo
 *   transaction via the gemsLedger helper. Rejecting a request and
 *   refunding gems also happens in a single transaction. This makes
 *   the "user balance" + "ledger" + "redemption request" trio always
 *   consistent — there's no window where gems are missing from the
 *   balance but no request exists, or vice versa.
 */

const mongoose = require("mongoose");
const RedemptionRequest = require("../models/RedemptionRequest");
const GemsTransaction = require("../models/GemsTransaction");
const User = require("../models/User");
const { deductGems, awardGems } = require("../utils/gemsLedger");
const sendEmail = require("../services/mailer");
const { notifyEmail } = require("../utils/notify");
const { contactLink } = require("../utils/brand");
const money = require("../utils/rewardMoney");
const rewards = require("../services/rewards");

const IST_OFFSET = 330;
const DAY = 86_400_000;
const istNow = () => new Date(new Date().getTime() + IST_OFFSET * 60000);

// What the member gets, as they agreed to it.
const rewardName = (request) => request.snapshot?.cardName || money.LEGACY_LABELS[request.method] || "gift card";
const rewardValue = (request) =>
  request.snapshot?.currency
    ? money.formatMoney(request.snapshot.localMinor, request.snapshot.currency)
    : `₹${(request.valueInPaise / 100).toFixed(2)}`;

// ─── User: create redemption request ─────────────────────────────────────────
// Express 4 does not catch a rejected handler, which would end the process: it goes to the error handler.
exports.createRedemption = (req, res, next) => createRedemption(req, res).catch(next);

// Body: { cardId, minor | gems, country, expected: { gems, minor }, requestId }.
// `expected` is what the member saw and confirmed; the price itself is always worked out here.
// Older clients send { amount, method } and mean one of the two Indian cards.
async function createRedemption(req, res) {
  const userId = req.query.userId; // set by authenticate middleware
  if (!userId) return res.status(401).json({ error: "Not authenticated" });
  const body = req.body ?? {};
  const legacy = body.cardId === undefined;
  const requestId = typeof body.requestId === "string" && /^[\w-]{16,64}$/.test(body.requestId) ? body.requestId : undefined;

  const user = await User.findById(userId)
    .select("fullName userName email isVerified status gems createdAt rewardCountry rewardCountryHistory")
    .lean();
  if (!user) return res.status(404).json({ error: "User not found" });
  if (user.status && user.status !== "ACTIVE") return res.status(403).json({ error: "Your account is inactive." });
  if (!user.isVerified) return res.status(403).json({ error: "Please verify your email before redeeming." });

  // The same press of the button, sent twice by a slow connection.
  const repeated = requestId && (await RedemptionRequest.findOne({ userId, requestId }).lean());
  if (repeated) return res.status(200).json({ message: "Redemption request submitted", balance: user.gems ?? 0, request: repeated });

  const settings = await rewards.loadRewards();
  if (settings.redemptionsPaused) {
    return res.status(409).json({ code: "PAUSED", error: "New redemptions are paused for now. Your gems stay in your balance." });
  }
  const countryCode = legacy ? user.rewardCountry || "IN" : user.rewardCountry;
  if (!countryCode || (!legacy && body.country !== countryCode)) {
    return res.status(409).json({ code: "COUNTRY_CHANGED", error: "Confirm your country before you redeem.", country: user.rewardCountry || "" });
  }
  const wanted = {
    countryCode,
    cardId: legacy ? money.cardForMethod(body.method ?? "AMAZON_GIFT_CARD") : body.cardId,
    minor: body.minor,
    gems: legacy ? parseInt(body.amount) : body.gems,
  };
  const quote = money.quote(settings, wanted);
  if (!quote.ok) return res.status(quote.code === "INVALID_AMOUNT" || quote.code.endsWith("IMUM") ? 400 : 409).json({ code: quote.code, error: quote.message });
  const seen = body.expected;
  if (!legacy && (seen?.gems !== quote.gems || seen?.minor !== quote.localMinor)) {
    return res.status(409).json({
      code: "QUOTE_CHANGED",
      error: `The price changed. ${quote.label} now costs ${quote.gems} gems. Nothing was taken; please check and confirm again.`,
      quote: { gems: quote.gems, minor: quote.localMinor, label: quote.label },
    });
  }
  if ((user.gems ?? 0) < quote.gems) return res.status(400).json({ error: "Insufficient gems balance" });

  // Block if a PENDING request already exists for this user
  const PENDING_TEXT = "You already have a pending redemption request. Wait for it to be processed.";
  if (await RedemptionRequest.findOne({ userId, status: "PENDING" }).lean()) return res.status(409).json({ error: PENDING_TEXT });

  // Cooldown: reject if last FULFILLED request was within `redemptionCooldownDays`
  const daysLeft = await cooldownLeft(userId, settings.redemptionCooldownDays);
  if (daysLeft) return res.status(429).json({ error: `Cooldown active. Try again in ${daysLeft} day${daysLeft === 1 ? "" : "s"}.` });

  // Flags do not stop a request. They ask the admin to look closer.
  const flags = [];
  const since = (d) => (d ? istNow().getTime() - new Date(d).getTime() : Infinity);
  if (settings.newAccountFlagDays > 0 && since(user.createdAt) < settings.newAccountFlagDays * DAY) {
    flags.push(`Account created less than ${settings.newAccountFlagDays} days ago`);
  }
  const switches = (user.rewardCountryHistory ?? []).filter((h) => h.from && since(h.at) < settings.countryChangeFlagDays * DAY);
  if (switches.length) flags.push(`Country changed in the last ${settings.countryChangeFlagDays} days: ${switches.map((h) => `${h.from} → ${h.to}`).join(", ")}`);

  const createdAt = istNow();
  const snapshot = {
    country: quote.country.code, countryName: quote.country.name, cardId: quote.card.id, cardName: quote.card.name,
    currency: quote.currency, localMinor: quote.localMinor, feeMinor: quote.feeMinor, gems: quote.gems, basePaise: quote.basePaise,
    gemValuePaise: quote.gemValuePaise, rateMicros: quote.rateMicros, rateAt: quote.rateAt, rateSource: quote.rateSource, configVersion: quote.version,
  };

  // ── Atomic: deduct gems + count in the month's budget + create request in one transaction ──
  await rewards.editable(); // the settings record must exist before the transaction writes to it
  let createdRequest = null;
  let newBalance = null;
  try {
    await mongoose.connection.transaction(async (session) => {
      // Deduct gems (uses $gte guard internally — throws if insufficient)
      const { balance, txn } = await deductGems({
        userId,
        amount: quote.gems,
        source: "REDEMPTION_DEDUCT",
        awardedBy: userId, // user-initiated
        note: `Redemption request: ${quote.card.name}, ${quote.label}`,
        session,
      });
      newBalance = balance;

      // Two requests at once both pass the check above. The deduction makes the second one run
      // again after the first, and then it sees the first one here.
      if (await RedemptionRequest.findOne({ userId, status: "PENDING" }, null, { session }).select("_id").lean()) {
        throw Object.assign(new Error("A request is already pending"), { code: "PENDING_EXISTS" });
      }

      // The settings are read again here: a price or a pause changed in between must count.
      const current = await rewards.loadConfig(session);
      const now = money.resolve(current);
      const again = money.quote(now, wanted);
      if (now.redemptionsPaused || !again.ok || again.gems !== quote.gems || again.localMinor !== quote.localMinor) {
        throw rewards.stop(409, "The reward settings were just changed. Please check the amount again.", { code: "QUOTE_CHANGED" });
      }
      await rewards.commitToBudget(current, quote.basePaise, createdAt, session);

      const [doc] = await RedemptionRequest.create(
        [{
          userId,
          gemsAmount: quote.gems,
          valueInPaise: quote.basePaise,
          method: money.LEGACY[quote.card.id] ?? "CARD",
          snapshot,
          ...(requestId ? { requestId } : {}),
          recipientEmail: user.email,
          status: "PENDING",
          isFlagged: flags.length > 0,
          flagReason: flags.join(". "),
          deductTxnId: txn._id,
          createdAt,
        }],
        { session },
      );
      createdRequest = doc;

      // Back-link the txn to the redemption request for audit
      await GemsTransaction.updateOne({ _id: txn._id }, { $set: { redemptionRequestId: doc._id } }, { session });
    });
  } catch (err) {
    if (err.code === "INSUFFICIENT_BALANCE" || err.code === "PENDING_EXISTS") {
      // The other copy of this press may have won.
      const first = requestId && (await RedemptionRequest.findOne({ userId, requestId }).lean());
      if (first) return res.status(200).json({ message: "Redemption request submitted", balance: (user.gems ?? 0) - first.gemsAmount, request: first });
      return err.code === "PENDING_EXISTS" ? res.status(409).json({ error: PENDING_TEXT }) : res.status(400).json({ error: "Insufficient gems balance" });
    }
    if (err.rewardStatus) return res.status(err.rewardStatus).json({ code: err.code, error: err.message });
    console.error("[createRedemption] transaction failed:", err?.name, err?.code);
    return res.status(500).json({ error: "Failed to create redemption request" });
  }

  return res.status(201).json({ message: "Redemption request submitted", balance: newBalance, request: createdRequest });
}

// Whole days until the next request is allowed (fulfilledAt is stored in IST, like every date).
const cooldownLeft = async (userId, days) =>
  days > 0 ? daysLeftFrom(await RedemptionRequest.findOne({ userId, status: "FULFILLED" }).sort({ fulfilledAt: -1 }).select("fulfilledAt").lean(), days) : 0;
function daysLeftFrom(last, days) {
  if (!(days > 0) || !last?.fulfilledAt) return 0;
  const left = days * DAY - (istNow().getTime() - new Date(last.fulfilledAt).getTime());
  return left > 0 ? Math.ceil(left / DAY) : 0;
}

// ─── User: country for rewards ───────────────────────────────────────────────
// Chosen by the member. Nothing is guessed from the network address.
exports.setRewardCountry = async (req, res) => {
  const { country } = req.body ?? {};
  if (!money.isCountry(country)) return res.status(400).json({ error: "Choose a country from the list." });
  try {
    const user = await User.findById(req.query.userId).select("rewardCountry rewardCountryHistory").lean();
    if (!user) return res.status(404).json({ error: "User not found" });
    const from = user.rewardCountry ?? "";
    if (from !== country) {
      const history = [...(user.rewardCountryHistory ?? []), { from, to: country, at: istNow() }].slice(-10);
      await User.updateOne({ _id: req.query.userId }, { $set: { rewardCountry: country, rewardCountryHistory: history } });
    }
    res.json({ country });
  } catch (error) {
    console.error("[setRewardCountry]", error?.name);
    res.status(500).json({ error: "Your country could not be saved. Please try again." });
  }
};

// ─── Public: what can be redeemed where ──────────────────────────────────────
// Read by the website's server and kept there until an admin changes something.
exports.rewardProgram = async (_req, res) => {
  try {
    res.set("Cache-Control", "public, max-age=60");
    res.json(await rewards.publicView());
  } catch (error) {
    console.error("[rewardProgram]", error?.name);
    res.set("Cache-Control", "no-store");
    res.status(503).json({ error: "Reward information is not available right now." });
  }
};

// ─── User: list own redemption history ───────────────────────────────────────
// Also returns the user-relevant redemption config (rate, min, max) so the
// UI can show "₹X per gem", "minimum N gems", etc. without needing admin access.
exports.listOwnRedemptions = async (req, res) => {
  const userId = req.query.userId;
  if (!userId) return res.status(401).json({ error: "Not authenticated" });

  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(parseInt(req.query.limit) || 10, 50);
    const skip = (page - 1) * limit;

    const [settings, member, requests, total, pendingCount, cooldownLast] = await Promise.all([
      rewards.loadRewards(),
      User.findById(userId).select("rewardCountry").lean(),
      RedemptionRequest.find({ userId })
        .select("-fulfilledBy -rejectedBy -isFlagged -flagReason -requestId")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      RedemptionRequest.countDocuments({ userId }),
      RedemptionRequest.countDocuments({ userId, status: "PENDING" }),
      RedemptionRequest.findOne({ userId, status: "FULFILLED" }).sort({ fulfilledAt: -1 }).select("fulfilledAt").lean(),
    ]);
    const cooldownDaysLeft = daysLeftFrom(cooldownLast, settings.redemptionCooldownDays);

    res.json({
      requests,
      total,
      pendingCount,
      cooldownDaysLeft,
      page,
      pages: Math.ceil(total / limit),
      // Public subset of redemption config for the user UI
      config: {
        gemValuePaise: settings.gemValuePaise,
        minRedeemGems: settings.minRedeemGems,
        maxRedeemGems: settings.maxRedeemGems,
        redemptionCooldownDays: settings.redemptionCooldownDays,
        methods: settings.cards.filter((c) => c.enabled && money.LEGACY[c.id]).map((c) => money.LEGACY[c.id]),
      },
      country: member?.rewardCountry ?? "",
      program: money.publicProgram(settings),
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch redemption history" });
  }
};

// ─── Admin: list all redemption requests with status filter ───────────────────
exports.listAllRedemptions = async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(parseInt(req.query.limit) || 20, 50);
    const skip = (page - 1) * limit;
    const status = req.query.status || null; // 'PENDING' | 'FULFILLED' | 'REJECTED' | null
    const filter = {};
    if (["PENDING", "FULFILLED", "REJECTED"].includes(status)) filter.status = status;
    if (req.query.flagged === "1") filter.isFlagged = true;

    const [requests, total, pendingCount] = await Promise.all([
      RedemptionRequest.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("userId", "fullName userName email gems createdAt isVerified rewardCountry rewardCountryHistory")
        .populate("fulfilledBy", "fullName email")
        .populate("rejectedBy", "fullName email")
        .lean(),
      RedemptionRequest.countDocuments(filter),
      RedemptionRequest.countDocuments({ status: "PENDING" }),
    ]);

    res.json({
      requests,
      total,
      pendingCount,
      page,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch redemption requests" });
  }
};

// ─── Admin: mark request as FULFILLED ─────────────────────────────────────────
exports.fulfillRedemption = async (req, res) => {
  const { id } = req.params;
  const { note } = req.body;
  const adminId = req.query.userId;

  try {
    const found = await RedemptionRequest.findById(id);
    if (!found) return res.status(404).json({ error: "Request not found" });
    if (found.status !== "PENDING") {
      return res.status(409).json({ error: `Request already ${found.status.toLowerCase()}` });
    }
    const cleanNote = (note ?? "").toString().trim().slice(0, 500);
    if (found.isFlagged && req.body.checked !== true) {
      return res.status(400).json({ error: "This request is flagged. Confirm that you have checked the account first." });
    }

    // Checked and changed in one step, so a rejection at the same moment cannot also go through.
    const request = await RedemptionRequest.findOneAndUpdate(
      { _id: id, status: "PENDING" },
      { $set: { status: "FULFILLED", fulfilledAt: istNow(), fulfilledBy: adminId, fulfillmentNote: cleanNote } },
      { new: true },
    );
    if (!request) return res.status(409).json({ error: "This request was just decided. Refresh to see it." });
    await rewards.log("FULFILLED", `${rewardName(request)}, ${rewardValue(request)} for ${request.gemsAmount} gems${request.isFlagged ? " (flag checked)" : ""}${cleanNote ? `. Note: ${cleanNote}` : ""}`, adminId, request._id);

    // Best-effort email to user (skipped when missing / self-deleted)
    const user = await User.findById(request.userId).select("email fullName userName status").lean();
    const to = notifyEmail(user);
    if (to) {
      sendEmail(
        to,
        `Your redemption has been fulfilled — ${request.gemsAmount} gems`,
        `<div class="content">
          <h2>Your redemption is on its way!</h2>
          <p>Hi ${escapeHtml(user.fullName || user.userName || "there")},</p>
          <p>We've sent your <b>${escapeHtml(rewardName(request))} worth ${rewardValue(request)}</b> to <b>${request.recipientEmail}</b>. Please check your inbox (and spam folder) shortly.</p>
          ${request.fulfillmentNote ? `<p style="background:#ecfdf5;border-left:4px solid #10b981;padding:12px;margin:16px 0;"><b>Note from admin:</b><br/>${escapeHtml(request.fulfillmentNote)}</p>` : ""}
          <p>Thank you for being part of BloggerSpace!</p>
        </div>`
      ).catch((e) => console.error("[fulfillRedemption] email send failed:", e?.message));
    }

    res.json({ message: "Marked as fulfilled", request });
  } catch (error) {
    console.error("Error fulfilling redemption:", error);
    res.status(500).json({ error: "Failed to fulfill request" });
  }
};

// ─── Admin: reject request and atomically refund the gems ─────────────────────
exports.rejectRedemption = async (req, res) => {
  const { id } = req.params;
  const { reason } = req.body;
  const adminId = req.query.userId;

  try {
    // The member sees the reason, so a rejection without one is not possible.
    const cleanReason = (reason ?? "").toString().trim().slice(0, 500);
    if (cleanReason.length < 5) return res.status(400).json({ error: "Write a short reason. The member will see it." });
    const found = await RedemptionRequest.findById(id);
    if (!found) return res.status(404).json({ error: "Request not found" });
    if (found.status !== "PENDING") {
      return res.status(409).json({ error: `Request already ${found.status.toLowerCase()}` });
    }

    // Atomic: refund gems + mark request rejected + give the amount back to the month's budget
    let refundTxn = null;
    let request = null;
    await mongoose.connection.transaction(async (session) => {
      // Claimed first: gems come back only for the call that moves the request out of PENDING.
      request = await RedemptionRequest.findOneAndUpdate(
        { _id: id, status: "PENDING" },
        { $set: { status: "REJECTED", rejectedAt: istNow(), rejectedBy: adminId, rejectionReason: cleanReason } },
        { new: true, session },
      );
      if (!request) return;
      const { txn } = await awardGems({
        userId: request.userId,
        amount: request.gemsAmount,
        source: "REDEMPTION_REFUND",
        awardedBy: adminId,
        note: cleanReason,
        redemptionRequestId: request._id,
        session,
      });
      refundTxn = txn;

      await RedemptionRequest.updateOne({ _id: id }, { $set: { refundTxnId: txn._id } }, { session });
      request.refundTxnId = txn._id;
      await rewards.releaseFromBudget(request.valueInPaise, request.createdAt, session);
    });
    if (!request) return res.status(409).json({ error: "This request was just decided. Refresh to see it." });
    await rewards.log("REJECTED", `${rewardName(request)}, ${rewardValue(request)}: ${request.gemsAmount} gems returned. Reason: ${cleanReason}`, adminId, request._id);

    // Best-effort email (skipped when missing / self-deleted)
    const user = await User.findById(request.userId).select("email fullName userName status").lean();
    const to = notifyEmail(user);
    if (to) {
      sendEmail(
        to,
        `Your redemption request was not approved`,
        `<div class="content">
          <h2>Redemption request update</h2>
          <p>Hi ${escapeHtml(user.fullName || user.userName || "there")},</p>
          <p>Your request to redeem <b>${request.gemsAmount} gems</b> was not approved. The gems have been refunded to your balance.</p>
          ${cleanReason ? `<p style="background:#fef2f2;border-left:4px solid #ef4444;padding:12px;margin:16px 0;"><b>Reason:</b><br/>${escapeHtml(cleanReason)}</p>` : ""}
          <p>If you think this was a mistake, write to ${contactLink()}.</p>
        </div>`
      ).catch((e) => console.error("[rejectRedemption] email send failed:", e?.message));
    }

    res.json({ message: "Request rejected and gems refunded", request, refundTransaction: refundTxn });
  } catch (error) {
    console.error("Error rejecting redemption:", error);
    res.status(500).json({ error: "Failed to reject request" });
  }
};

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}
