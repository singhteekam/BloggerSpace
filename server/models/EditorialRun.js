const mongoose = require("mongoose");

// One Claude cloud session. Its ticket opens only the worker API, only for the jobs of
// this run, and only until it expires. The ticket itself is never stored.
const editorialRunSchema = new mongoose.Schema({
  preset: String,
  trigger: { type: String, enum: ["MANUAL", "SCHEDULE"] },
  state: { type: String, enum: ["STARTING", "RUNNING", "FINISHED", "FAILED"], default: "STARTING" },
  active: { type: Boolean }, // one run at a time
  ticketHash: { type: String, select: false },
  expiresAt: Date,
  stopRequested: { type: Boolean, default: false },
  jobLimit: Number,
  claimed: { type: Number, default: 0 },
  done: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
  sessionUrl: { type: String, default: "" },
  error: { type: String, default: "" },
  summary: { type: String, default: "" },
  startedBy: mongoose.Schema.Types.ObjectId,
  startedAt: { type: Date, default: Date.now },
  firstContactAt: Date,
  lastContactAt: Date,
  finishedAt: Date,
});
editorialRunSchema.index({ active: 1 }, { unique: true, partialFilterExpression: { active: true } });
editorialRunSchema.index({ ticketHash: 1 });
editorialRunSchema.index({ startedAt: -1 });

module.exports = mongoose.model("EditorialRun", editorialRunSchema);
