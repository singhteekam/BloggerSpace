const mongoose = require("mongoose");

// Plans for new blogs, apart from the improvement of existing ones. Nothing in here is a
// public page: a topic turns into a private draft only when the owner asks for it.
//   SEARCH  a request to look for ideas        IDEA  one idea, found or entered by the owner
const STATES = ["SUGGESTED", "SHORTLISTED", "DISMISSED", "MERGED", "QUEUED", "WORKING", "NEEDS_INFO", "DRAFTED", "FAILED", "DONE"];
const pair = (fields) => new mongoose.Schema(fields, { _id: false });

const topicIdeaSchema = new mongoose.Schema({
  kind: { type: String, enum: ["SEARCH", "IDEA"], default: "IDEA" },
  origin: { type: String, enum: ["OWN", "NOTES", "DISCOVERED"], default: "OWN" },
  state: { type: String, enum: STATES, default: "SHORTLISTED" },
  title: { type: String, required: true },
  pitch: { type: String, default: "" },
  brief: {
    type: pair({
      subject: String, audience: String, language: String, location: String, format: String, visual: String, timeRange: String, preset: String,
      notes: String, // the owner's own words. The only allowed source of personal experience.
      sources: [String],
      media: [pair({ url: String, alt: String, credit: String, licence: String })],
      mediaApproved: Boolean,
    }),
    default: () => ({}),
  },
  // What the search found. `webCheck` is DONE only when pages were really opened.
  webCheck: { type: String, enum: ["DONE", "PENDING", "NONE"], default: "NONE" },
  searchedAt: Date,
  pages: { type: [pair({ title: String, url: String })], default: [] },
  nearest: { type: [pair({ title: String, where: String, slug: String, difference: String })], default: [] },
  overlap: { type: [pair({ title: String, where: String, slug: String, score: Number })], default: [] }, // measured here, not reported
  question: { type: String, default: "" },
  contribution: { type: String, default: "" },
  evidence: { type: [String], default: [] },
  illustration: { type: String, default: "" },
  ask: { type: [String], default: [] }, // facts only the owner has
  answers: { type: String, default: "" },
  note: { type: String, default: "" },
  previous: String, // state before queueing, put back on cancel
  from: mongoose.Schema.Types.ObjectId, // the SEARCH that found it
  mergedInto: mongoose.Schema.Types.ObjectId,
  blog: mongoose.Schema.Types.ObjectId, // the private draft
  createdBy: mongoose.Schema.Types.ObjectId,
  createdAt: { type: Date, default: Date.now }, // true UTC, like the other editorial records
  updatedAt: Date,
});
topicIdeaSchema.index({ kind: 1, state: 1, createdAt: -1 });
topicIdeaSchema.index({ from: 1 });

module.exports = mongoose.model("TopicIdea", topicIdeaSchema);
module.exports.STATES = STATES;
