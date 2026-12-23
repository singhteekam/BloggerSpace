const mongoose = require("mongoose");
const { DIMENSION_KEYS } = require("../utils/contentScore");

// One editorial record per article. It is an opinion ABOUT an article and never
// decides what visitors can see: that is Blog.status. Deleting this collection would
// lose labels and notes but would not change a single public page.
const { EDITORIAL_STATUSES } = require("../utils/editorialRules");

const CLASSIFICATIONS = ["KEEP", "IMPROVE", "MERGE", "HOLD", "REVIEW"];

const scoreSchema = new mongoose.Schema(
  { points: { type: Number, default: null }, reason: { type: String, default: "" } },
  { _id: false },
);

const contentReviewSchema = new mongoose.Schema({
  blog: { type: mongoose.Schema.Types.ObjectId, ref: "Blog", required: true, unique: true },

  classification: { type: String, enum: CLASSIFICATIONS, default: "REVIEW" },
  // RULE = pattern only, ASSISTANT = read by an AI assistant, ADMIN = decided by a person.
  classificationSource: { type: String, enum: ["RULE", "ASSISTANT", "ADMIN"], default: "RULE" },
  classificationReason: { type: String, default: "" },
  recommendedAction: { type: String, default: "" },
  mergeInto: { type: String, default: "" }, // slug of the article that replaces this one

  // points: null means "a person still has to judge this", never "zero".
  scores: {
    type: new mongoose.Schema(Object.fromEntries(DIMENSION_KEYS.map((k) => [k, scoreSchema])), { _id: false }),
    default: undefined,
  },

  // Measured from the text. Rewritten by every analysis; never edited by hand.
  signals: {
    type: new mongoose.Schema(
      {
        contentHash: String,
        words: Number,
        codeBlocks: Number,
        issues: [new mongoose.Schema({ code: String, severity: String, count: Number, detail: String }, { _id: false })],
        links: [String], // slugs of our own articles this one links to
        signature: { type: [Number], select: false }, // MinHash of the text
        similar: [new mongoose.Schema({ slug: String, title: String, kind: String, score: Number }, { _id: false })],
        measured: mongoose.Schema.Types.Mixed, // automatic part of the score
        analyzedAt: Date,
      },
      { _id: false },
    ),
    default: undefined,
  },

  notes: [new mongoose.Schema({ text: String, by: mongoose.Schema.Types.ObjectId, byName: String, at: Date }, { _id: false })],

  // An admin confirmed that the live text meets the standard. Tied to the exact text:
  // when the article changes, the approval no longer applies.
  approval: {
    type: new mongoose.Schema({ by: mongoose.Schema.Types.ObjectId, at: Date, note: String, contentHash: String }, { _id: false }),
    default: undefined,
  },

  // Where the article stands in the editorial workflow. Independent of Blog.status: an
  // archived article stays archived whatever is written here.
  editorial: {
    type: new mongoose.Schema({
      status: { type: String, enum: EDITORIAL_STATUSES },
      at: Date,
      note: String, // why, in one or two sentences
      mergeWith: String,
      job: mongoose.Schema.Types.ObjectId,
      by: mongoose.Schema.Types.ObjectId, // set when a person chose the status
    }, { _id: false }),
    default: undefined,
  },

  // Wishes of the owner for the improvement campaign.
  campaign: {
    type: new mongoose.Schema({ excluded: Boolean, priority: Number, preset: String }, { _id: false }),
    default: undefined,
  },

  improvedAt: Date, // last time an improved revision went live
  reviewedAt: Date,
  reviewedBy: mongoose.Schema.Types.ObjectId,
});

module.exports = mongoose.model("ContentReview", contentReviewSchema);
module.exports.CLASSIFICATIONS = CLASSIFICATIONS;
