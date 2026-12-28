const mongoose = require("mongoose");

// Permanent private history of a submission: every version the author sent and every decision.
const moderationEventSchema = new mongoose.Schema({
  submission: { type: mongoose.Schema.Types.ObjectId, required: true },
  action: { type: String, required: true }, // SUBMIT, EDIT, WITHDRAW, APPROVE, REJECT, REQUEST_CHANGES, HIDE, RESTORE, REPORT, DISMISS_REPORT, EXISTING
  revision: Number,
  by: mongoose.Schema.Types.ObjectId,
  role: { type: String, enum: ["member", "admin"], default: "member" },
  note: { type: String, default: "" },
  text: { type: new mongoose.Schema({ title: String, category: String, content: String, rating: Number }, { _id: false }), default: undefined },
  at: { type: Date, default: Date.now },
}, { versionKey: false });
moderationEventSchema.index({ submission: 1, at: -1 });
moderationEventSchema.index({ at: -1 });

module.exports = mongoose.model("ModerationEvent", moderationEventSchema);
