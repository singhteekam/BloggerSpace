const AdminConfig = require("../../models/AdminConfig");
const rewards = require("../../services/rewards");

const IST_OFFSET = 330;

// Fields the admin can update via PATCH. Any other key in the body is ignored.
const EDITABLE_FIELDS = [
  // Redemption
  "gemValuePaise",
  "minRedeemGems",
  "maxRedeemGems",
  "redemptionCooldownDays",
  "newAccountFlagDays",
  // Grants
  "minGrantGems",
  "maxGrantGems",
  "grantReverseWindowHours",
  // Per-blog caps
  "perBlogAuthorGemsCap",
  "perBlogReviewerGemsCap",
  // Scoring
  "maxBlogScore",
  // Re-verification
  "reverificationPeriodDays",
  // Analytics
  "analyticsEnabled",
  // Emails about member submissions
  "moderationAlerts",
];

// Gift cards, countries, rates and the budget are saved through /admin/rewards/settings.
const PRICE_FIELDS = ["gemValuePaise", "minRedeemGems", "maxRedeemGems", "redemptionCooldownDays"];
const WHOLE_FIELDS = ["gemValuePaise", "minRedeemGems", "maxRedeemGems", "minGrantGems", "maxGrantGems", "perBlogAuthorGemsCap", "perBlogReviewerGemsCap"];

// Editable fields that are booleans (skipped by the numeric coercion below).
const booleanFields = ["analyticsEnabled", "moderationAlerts"];

/**
 * GET /api/admin/config
 * Returns the singleton config document. Creates one with defaults if none exists.
 */
exports.getAdminConfig = async (req, res) => {
  try {
    let config = await AdminConfig.findOne({}).lean();
    if (!config) {
      const created = await AdminConfig.create({});
      config = created.toObject();
    }
    res.json(config);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch config", error: error.message });
  }
};

/**
 * PATCH /api/admin/config
 * Updates the singleton config. Only whitelisted fields are accepted.
 * Validates cross-field invariants (min <= max for both redeem and grant).
 */
exports.updateAdminConfig = async (req, res) => {
  try {
    const updates = {};
    for (const key of EDITABLE_FIELDS) {
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: "No editable fields provided" });
    }


    // Number-field coercion (frontend may send strings from <input>).
    const numberFields = EDITABLE_FIELDS.filter((f) => !booleanFields.includes(f));
    for (const f of numberFields) {
      if (updates[f] !== undefined) {
        const n = Number(updates[f]);
        if (!Number.isFinite(n) || n < 0 || (WHOLE_FIELDS.includes(f) && !Number.isSafeInteger(n)) || (f === "gemValuePaise" && n < 1)) {
          return res.status(400).json({ message: `Invalid value for ${f}` });
        }
        updates[f] = n;
      }
    }

    // Load current values to validate min <= max invariants after merge.
    const current = (await AdminConfig.findOne({}).lean()) ?? {};
    const merged = { ...current, ...updates };

    if (merged.minRedeemGems > merged.maxRedeemGems) {
      return res.status(400).json({ message: "minRedeemGems must be ≤ maxRedeemGems" });
    }
    if (merged.minGrantGems > merged.maxGrantGems) {
      return res.status(400).json({ message: "minGrantGems must be ≤ maxGrantGems" });
    }
    if (updates.reverificationPeriodDays !== undefined && updates.reverificationPeriodDays < 1) {
      return res.status(400).json({ message: "reverificationPeriodDays must be at least 1" });
    }

    const priced = PRICE_FIELDS.filter((f) => updates[f] !== undefined && updates[f] !== current[f]);
    // A request in progress names the version it was priced with, so it is asked to confirm again.
    if (priced.length) updates.rewardsVersion = (current.rewardsVersion ?? 1) + 1;

    updates.updatedAt = new Date(new Date().getTime() + IST_OFFSET * 60000);
    updates.updatedBy = req.query.userId || null;

    const updated = await AdminConfig.findOneAndUpdate(
      {},
      { $set: updates },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).lean();

    if (priced.length) {
      rewards.refreshWebsite();
      await rewards.log("SETTINGS", priced.map((f) => `${f}: ${current[f] ?? "default"} → ${updates[f]}`).join(", "), req.query.userId);
    }
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: "Failed to update config", error: error.message });
  }
};
