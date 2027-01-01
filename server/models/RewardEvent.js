const mongoose = require("mongoose");
const { istNow } = require("../utils/blogLifecycle");

// Who changed reward settings and who decided a redemption. Append-only, read by admins only.
// The gems themselves are in GemsTransaction; this is the reason behind them.
const rewardEventSchema = new mongoose.Schema(
  {
    kind: { type: String, required: true }, // SETTINGS, RATES, INVITATIONS, FULFILLED, REJECTED
    text: { type: String, required: true, maxlength: 600 },
    by: { type: mongoose.Schema.Types.ObjectId, ref: "admins" },
    request: { type: mongoose.Schema.Types.ObjectId, ref: "RedemptionRequest" },
    at: { type: Date, default: istNow },
  },
  { versionKey: false },
);
rewardEventSchema.index({ at: -1 });

module.exports = mongoose.model("RewardEvent", rewardEventSchema);
