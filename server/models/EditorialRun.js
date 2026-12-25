const mongoose = require("mongoose");

// One Claude cloud session. Its ticket opens only the worker API, only for the jobs of
// this run, and only until it expires. The ticket itself is never stored.
const editorialRunSchema = new mongoose.Schema({
  preset: String,
  // TEST only proves that Claude can start and reach this site. It is never given a blog.
  trigger: { type: String, enum: ["MANUAL", "SCHEDULE", "TEST"] },
  state: { type: String, enum: ["STARTING", "RUNNING", "FINISHED", "FAILED"], default: "STARTING" },
  active: { type: Boolean }, // one run at a time
  ticketHash: { type: String, select: false },
  expiresAt: Date,
  stopRequested: { type: Boolean, default: false },
  jobLimit: Number,
  only: { type: [mongoose.Schema.Types.ObjectId], default: undefined }, // the jobs of this run
  batch: mongoose.Schema.Types.ObjectId,
  // What is known about the start itself. ACCEPTED only means that Claude took the request.
  dispatch: { type: String, enum: ["SENT", "ACCEPTED", "UNSURE", "REFUSED"] },
  calls: { type: Number, default: 0 }, // requests of the worker, and the text sent and received
  bytesOut: { type: Number, default: 0 },
  bytesIn: { type: Number, default: 0 },
  retryOf: mongoose.Schema.Types.ObjectId,
  claimed: { type: Number, default: 0 },
  skipped: { type: Number, default: 0 }, // handed out, but someone had already worked on them
  drafts: { type: Number, default: 0 },
  done: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
  sessionUrl: { type: String, default: "" },
  error: { type: String, default: "" },
  errorCode: { type: String, default: "" }, // key of RUN_ERRORS in utils/editorialRules.js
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
