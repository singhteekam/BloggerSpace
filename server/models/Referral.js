const mongoose = require("mongoose");
const id = mongoose.Schema.Types.ObjectId;
// One invite per inviter, one referral per new writer. Neither uses a public username.
const invite = new mongoose.Schema(
  {
    _id: id,
    code: { type: String, required: true, unique: true },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false },
);
const referral = new mongoose.Schema(
  {
    _id: id,
    inviter: { type: id, required: true },
    claimedAt: { type: Date, required: true },
    state: { type: String, enum: ["pending", "awarded", "declined"], required: true },
    amount: Number,
    decidedBy: id,
    decidedAt: Date,
    blog: id,
    transaction: id,
  },
  { versionKey: false },
);
referral.index({ inviter: 1, claimedAt: -1 });
referral.index({ state: 1, claimedAt: -1 });
exports.Invite = mongoose.model("WriterInvite", invite);
exports.Referral = mongoose.model("WriterReferral", referral);
