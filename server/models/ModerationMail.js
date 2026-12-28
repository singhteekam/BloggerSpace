const mongoose = require("mongoose");

// One email about a submission. `key` is unique per event and recipient, so an event that is
// handled twice still leads to one email. No address and no submitted text is stored.
const moderationMailSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  submission: { type: mongoose.Schema.Types.ObjectId, required: true },
  type: { type: String, required: true }, // review, report (to the admin) · receipt, approved, rejected, changes, hidden, activity (to a member)
  to: mongoose.Schema.Types.ObjectId, // member; empty for the admin inbox
  revision: Number,
  state: { type: String, enum: ["QUEUED", "WORKING", "SENT", "SKIPPED", "FAILED"], default: "QUEUED" },
  due: { type: Date, default: Date.now },
  attempts: { type: Number, default: 0 },
  error: { type: String, default: "" }, // short reason, never an address
  createdAt: { type: Date, default: Date.now },
  doneAt: Date,
}, { versionKey: false });
moderationMailSchema.index({ state: 1, due: 1 });
moderationMailSchema.index({ doneAt: 1 }, { expireAfterSeconds: 90 * 86400 }); // failures have no doneAt and stay

module.exports = mongoose.model("ModerationMail", moderationMailSchema);
