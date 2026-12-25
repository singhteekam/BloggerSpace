const mongoose = require("mongoose");

// One piece of private editorial work on one article.
const STATES = ["QUEUED", "IN_PROGRESS", "DONE", "FAILED", "CANCELLED"];

const editorialJobSchema = new mongoose.Schema({
  // IMPROVE works on an existing article. SEARCH looks for topics and NEW writes a new blog:
  // for these two `blog` holds the id of the topic (TopicIdea), because no article exists yet.
  kind: { type: String, enum: ["IMPROVE", "SEARCH", "NEW"], default: "IMPROVE" },
  blog: { type: mongoose.Schema.Types.ObjectId, ref: "Blog", required: true },
  batch: mongoose.Schema.Types.ObjectId, // EditorialBatch this job belongs to
  sourceKey: String, // article, action and exact text version the work was ordered for
  slug: String,
  title: String,
  action: { type: String, required: true },
  paragraph: { type: String, default: "" },
  preset: { type: String, required: true },
  options: { type: mongoose.Schema.Types.Mixed, default: {} },
  source: { type: String, enum: ["MANUAL", "CAMPAIGN"], default: "MANUAL" },
  priority: { type: Number, default: 0 },

  state: { type: String, enum: STATES, default: "QUEUED" },
  // Present only while QUEUED or IN_PROGRESS. The unique index below then makes it
  // impossible for two jobs, and so two workers, to hold the same article.
  active: { type: Boolean },
  run: mongoose.Schema.Types.ObjectId,
  attempts: { type: Number, default: 0 },
  notBefore: { type: Date, default: () => new Date(0) },
  leaseUntil: Date,
  stage: { type: String, default: "" },
  rejected: { type: Number, default: 0 }, // submissions the checks sent back

  previousStatus: String, // editorial status before queueing, put back when the job is cancelled
  queuedVersion: { type: Number, default: 0 }, // newest version when the job was created

  // What the worker was given. A newer version or live edit refuses the submission.
  baseHash: String,
  baseVersion: Number,

  bytesOut: Number, // size of what the worker was given, for the cost figures
  outcome: String,
  revision: mongoose.Schema.Types.ObjectId,
  error: { type: String, default: "" },
  requestedBy: mongoose.Schema.Types.ObjectId,
  createdAt: { type: Date, default: Date.now },
  startedAt: Date,
  finishedAt: Date,
  day: String, // finishing day in the campaign's time zone, for daily targets and trends
});

editorialJobSchema.index({ blog: 1 }, { unique: true, partialFilterExpression: { active: true } });
editorialJobSchema.index({ state: 1, preset: 1, priority: -1, createdAt: 1 });
editorialJobSchema.index({ day: 1, state: 1 });
editorialJobSchema.index({ batch: 1, state: 1 });

module.exports = mongoose.model("EditorialJob", editorialJobSchema);
module.exports.STATES = STATES;
