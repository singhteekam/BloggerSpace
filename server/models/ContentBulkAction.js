const mongoose = require("mongoose");

// A bulk archive or restore: first a preview, then the same list applied in batches.
// Kept afterwards as the record needed to undo it.
const contentBulkActionSchema = new mongoose.Schema({
  action: { type: String, enum: ["ARCHIVE", "RESTORE", "PUBLISH"], required: true },
  state: { type: String, enum: ["PREVIEW", "RUNNING", "DONE"], default: "PREVIEW" },
  reason: { type: String, default: "" },
  items: [new mongoose.Schema(
    {
      blog: mongoose.Schema.Types.ObjectId,
      slug: String,
      redirectTo: { type: String, default: "" },
      revision: mongoose.Schema.Types.ObjectId, // PUBLISH: the approved version
      previousHash: String, // PUBLISH: live text before, so that it can be put back
      previousStatus: String,
      state: { type: String, enum: ["PENDING", "DONE", "FAILED", "UNDONE"], default: "PENDING" },
      error: { type: String, default: "" },
    },
    { _id: false },
  )],
  createdBy: mongoose.Schema.Types.ObjectId,
  createdAt: Date,
  finishedAt: Date,
});

module.exports = mongoose.model("ContentBulkAction", contentBulkActionSchema);
