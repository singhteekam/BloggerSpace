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
  source: { type: String, enum: ["ORIGINAL", "EXTERNAL_EDIT", "EDITOR", "IMPORT", "ROLLBACK", "AI_WORKER"], required: true },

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
    type: new mongoose.Schema({ by: mongoose.Schema.Types.ObjectId, at: Date, note: String, checklist: [String],
      contentHash: String, visuals: [String], // the exact text and pictures that were approved
    }, { _id: false }),
    default: undefined,
  },
  publishedAt: Date,
  // An admin states that they read this exact version. Never set automatically.
  read: { type: new mongoose.Schema({ by: mongoose.Schema.Types.ObjectId, at: Date }, { _id: false }), default: undefined },

  // Written by the editorial queue: proposals and evidence for the person who reviews.
  ai: {
    type: new mongoose.Schema({
      job: mongoose.Schema.Types.ObjectId,
      action: String, preset: String, aiModel: String, effort: String,
      reportedModel: String, // what the worker says it runs on
      wordsBefore: Number, wordsAfter: Number,
      outcome: String,
      seoTitle: String, metaDescription: String,
      internalLinks: [String],
      changes: [new mongoose.Schema({ what: String, why: String }, { _id: false })],
      checks: [new mongoose.Schema({ what: String, result: String, method: String }, { _id: false })],
      // Every material statement and what supports it.
      claims: [new mongoose.Schema({ claim: String, support: String, status: String }, { _id: false })],
      sources: [new mongoose.Schema({ title: String, url: String, date: String }, { _id: false })],
      // Pictures drawn from data. `shown` is false when the data did not match the text.
      visuals: [new mongoose.Schema({ id: String, type: { type: String }, title: String, shown: Boolean, problems: [String], text: [String] }, { _id: false })],
      quality: [new mongoose.Schema({ aspect: String, note: String }, { _id: false })],
      concerns: [String],
      authorQuestions: [String],
      leftOut: [String], // what the original had and the draft does not, with the reason
      humanNeeded: String, // what only a person can add to make it worth reading
      usedNotes: Boolean, // built on the owner's own notes or answers
      mergeWith: String,
      warnings: [String],
    }, { _id: false }),
    default: undefined,
  },
});

// Two people saving at once: one of them gets a duplicate-key error, not a lost edit.
blogRevisionSchema.index({ blog: 1, version: 1 }, { unique: true });

module.exports = mongoose.model("BlogRevision", blogRevisionSchema);
