const mongoose = require("mongoose");

// Append-only history. The text of a stored version is never changed: every save is a
// new version. Version 1 is the article exactly as it was before the first edit made
// here, so the original can always be put back.
const blogRevisionSchema = new mongoose.Schema({
  blog: { type: mongoose.Schema.Types.ObjectId, ref: "Blog", required: true },
  version: { type: Number, required: true },
  // DRAFT → APPROVED → PUBLISHED. SUPERSEDED = replaced by a later draft.
  // SNAPSHOT = a copy of live text (the original, or an edit made on another screen).
  state: { type: String, enum: ["DRAFT", "APPROVED", "PUBLISHED", "SUPERSEDED", "SNAPSHOT"], required: true },
  source: { type: String, enum: ["ORIGINAL", "EXTERNAL_EDIT", "EDITOR", "IMPORT", "ROLLBACK"], required: true },

  title: { type: String, required: true },
  category: String,
  tags: { type: Array, default: [] },
  content: { type: String, required: true }, // same compression as Blog.content
  contentHash: { type: String, required: true },
  baseHash: { type: String, default: "" }, // live text this draft was written against

  aiAssisted: { type: Boolean, default: false },
  note: { type: String, default: "" },
  createdBy: mongoose.Schema.Types.ObjectId,
  createdAt: Date,
  approval: {
    type: new mongoose.Schema({ by: mongoose.Schema.Types.ObjectId, at: Date, note: String, checklist: [String] }, { _id: false }),
    default: undefined,
  },
  publishedAt: Date,
});

// Two people saving at once: one of them gets a duplicate-key error, not a lost edit.
blogRevisionSchema.index({ blog: 1, version: 1 }, { unique: true });

module.exports = mongoose.model("BlogRevision", blogRevisionSchema);
