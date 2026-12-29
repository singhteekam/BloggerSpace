// Mongo-backed rate limiter.
//
// Why not express-rate-limit's in-memory store? Firebase Functions / Cloud Run scale
// to many instances, each with its own memory, so an attacker's requests spread across
// instances and an in-memory counter barely limits anything. A shared Mongo counter is
// consistent across every instance. Each request is ONE atomic update, so parallel requests
// are counted correctly. The
// limiter FAILS OPEN if Mongo errors, so an infra hiccup never locks real users out.

const mongoose = require("mongoose");

const rateLimitSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
// TTL cleanup — Mongo removes the doc once the window is over.
rateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const RateLimit =
  mongoose.models.RateLimit || mongoose.model("RateLimit", rateLimitSchema);

// Each proxy appends the address it saw to X-Forwarded-For. CLIENT_IP_FROM_RIGHT is the
// position, counted from the right, of the entry written by the hosting front end. Check
// it against the real infrastructure before changing it: a wrong number puts all visitors
// in one bucket.
const clientIp = (req) => {
  const hops = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
  const fromRight = Number(process.env.CLIENT_IP_FROM_RIGHT) || 0;
  return (fromRight > 0 ? hops.at(-fromRight) : hops[0]) || req.ip || "unknown";
};

// Starts a new window or counts inside the running one, in a single server-side step.
async function hit(key, windowMs) {
  const step = () =>
    RateLimit.findOneAndUpdate(
      { key },
      [
        { $set: { running: { $gt: ["$expiresAt", "$$NOW"] } } },
        {
          $set: {
            count: { $cond: ["$running", { $add: ["$count", 1] }, 1] },
            expiresAt: { $cond: ["$running", "$expiresAt", { $add: ["$$NOW", windowMs] }] },
          },
        },
        { $unset: "running" },
      ],
      { upsert: true, new: true },
    ).lean();
  try {
    return await step();
  } catch (e) {
    if (e?.code !== 11000) throw e; // two first requests raced to insert: count this one again
    return step();
  }
}

/**
 * rateLimit({ windowMs, max, name, message })
 *   windowMs — window length in ms
 *   max      — max requests per IP per window (within this `name` bucket)
 *   by       — what is counted (default: the IP; use the member after `authenticate`)
 *   name     — bucket label (limiters with the same name share a counter per IP)
 */
function rateLimit({ windowMs, max, name = "rl", message, by = clientIp } = {}) {
  return async (req, res, next) => {
    try {
      const key = `${name}:${by(req)}`;
      const doc = await hit(key, windowMs);
      if (doc && doc.count > max) {
        const retry = Math.max(1, Math.ceil((new Date(doc.expiresAt).getTime() - Date.now()) / 1000));
        res.set("Retry-After", String(retry));
        return res
          .status(429)
          .json({ error: message || "Too many requests. Please try again in a few minutes." });
      }
      return next();
    } catch (_e) {
      // Fail open — never block legitimate users because the limiter errored.
      return next();
    }
  };
}

/**
 * A guard against loops and floods on small public writes (view and visit counters). It counts in
 * the memory of one instance, so it costs no database write. That is weaker than rateLimit():
 * never use it in front of sign-in, codes or anything that sends an email.
 */
function burstLimit({ windowMs = 60_000, max = 60, by = clientIp } = {}) {
  const seen = new Map();
  let resetAt = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= resetAt) {
      seen.clear();
      resetAt = now + windowMs;
    }
    const key = by(req);
    const count = (seen.get(key) || 0) + 1;
    if (count > max) {
      res.set("Retry-After", String(Math.ceil((resetAt - now) / 1000)));
      return res.status(429).json({ error: "Too many requests." });
    }
    // A flood of made-up addresses must not grow the memory without end.
    if (seen.size < 10_000 || seen.has(key)) seen.set(key, count);
    return next();
  };
}

// Ready-made limiters (15-minute windows).
// OTP/email senders are tighter (each call sends an email = abuse + cost vector).
const otpLimiter = rateLimit({
  name: "otp",
  windowMs: 15 * 60 * 1000,
  max: 6,
  message: "Too many code requests. Please wait a few minutes and try again.",
});
const authLimiter = rateLimit({
  name: "auth",
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many attempts. Please wait a few minutes and try again.",
});

// Runs after `authenticate`, so it counts the member and not a shared address.
const submissionLimiter = rateLimit({
  name: "submission",
  windowMs: 15 * 60 * 1000,
  max: 10,
  by: (req) => req.query.userId,
  message: "You are posting very fast. Please wait a few minutes and try again.",
});

module.exports = { rateLimit, burstLimit, clientIp, otpLimiter, authLimiter, submissionLimiter };
