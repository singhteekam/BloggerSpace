const mongoose = require("mongoose");

// Blogs the owner confirmed with one tap, or one time slot of the campaign. The scheduler
// works through it in small cloud runs, so it goes on with every phone and laptop off.
// The jobs carry the id of their batch; how far it is, is counted from them.
const editorialBatchSchema = new mongoose.Schema({
  kind: { type: String, enum: ["MANUAL", "CAMPAIGN", "TOPICS"], default: "MANUAL" },
  // PREPARING: saved, but its jobs are not all queued yet. A crash there is made good later.
  state: { type: String, enum: ["PREPARING", "ACTIVE", "PAUSED", "DONE", "CANCELLED"], default: "PREPARING" },
  open: { type: Boolean }, // present until it is done or cancelled
  slotId: { type: String }, // "2027-01-04T06:00": one batch per slot, however often the scheduler looks
  day: String,
  items: { type: [new mongoose.Schema({ blog: mongoose.Schema.Types.ObjectId, action: String, preset: String }, { _id: false })], default: [] },
  options: { type: mongoose.Schema.Types.Mixed, default: {} },
  total: { type: Number, default: 0 },
  groupSize: { type: Number, default: 5 }, // blogs per cloud run; becomes smaller after a run that did not finish
  runs: { type: Number, default: 0 },
  note: { type: String, default: "" }, // why it is paused
  createdBy: mongoose.Schema.Types.ObjectId,
  createdAt: { type: Date, default: Date.now }, // true UTC
  startedAt: Date,
  finishedAt: Date,
});
editorialBatchSchema.index({ slotId: 1 }, { unique: true, partialFilterExpression: { slotId: { $exists: true } } });
editorialBatchSchema.index({ open: 1, createdAt: 1 });
editorialBatchSchema.index({ createdAt: -1 });

module.exports = mongoose.model("EditorialBatch", editorialBatchSchema);
