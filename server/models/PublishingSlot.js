const mongoose = require("mongoose");

// One approved draft with a planned publication time. It is only a wish until the owner
// has unlocked publishing and switched publishing automation on, see services/publishing.js.
// `at` is true UTC, like every Editorial* clock.
const publishingSlotSchema = new mongoose.Schema({
  blog: { type: mongoose.Schema.Types.ObjectId, ref: "Blog", required: true },
  revision: { type: mongoose.Schema.Types.ObjectId, required: true }, // the exact approved version
  plan: String, // entries confirmed together
  at: { type: Date, required: true },
  state: { type: String, enum: ["SCHEDULED", "PUBLISHING", "PUBLISHED", "FAILED", "CANCELLED"], default: "SCHEDULED" },
  active: { type: Boolean }, // present while SCHEDULED or PUBLISHING: one open entry per blog
  title: String, slug: String, category: String, author: String,
  redirectTo: String, // where the address led when it was planned
  error: { type: String, default: "" },
  batch: mongoose.Schema.Types.ObjectId, // ContentBulkAction that can undo it
  createdBy: mongoose.Schema.Types.ObjectId,
  createdAt: { type: Date, default: Date.now },
  claimedAt: Date,
  finishedAt: Date,
});
publishingSlotSchema.index({ blog: 1 }, { unique: true, partialFilterExpression: { active: true } });
publishingSlotSchema.index({ state: 1, at: 1 });

module.exports = mongoose.model("PublishingSlot", publishingSlotSchema);
