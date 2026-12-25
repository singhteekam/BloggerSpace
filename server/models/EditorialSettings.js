const mongoose = require("mongoose");

// One document (key "main"): how the private editorial queue runs. It holds no switch
// that can publish anything, because the queue can only create drafts.
// Dates in the Editorial* collections are true UTC, like analytics: they are clocks
// for leases and schedules, not article dates.
const triggerSchema = new mongoose.Schema({
  routineId: String,
  token: String, // AES-256-GCM, see utils/editorialSecrets.js. Never sent to a browser.
  label: String, aiModel: String, effort: String, // only used by CUSTOM
  addedAt: Date, lastOkAt: Date, lastError: String,
  lastContactAt: Date, // a run of this task has really reached the site: the only proof that the connection works
}, { _id: false });

// Publishing is separate from improving. Both switches start in the safe position, and a
// document written before they existed counts as locked and off.
const publishingSchema = new mongoose.Schema({
  locked: { type: Boolean, default: true },
  automation: { type: Boolean, default: false }, // publish confirmed plan entries when they are due
  changedAt: Date, changedBy: mongoose.Schema.Types.ObjectId, reason: String,
  perDay: { type: Number, default: 5 },
  maxPerDay: { type: Number, default: 5 },
  times: { type: [String], default: ["09:00", "11:30", "14:00", "17:00", "20:00"] },
  weekdays: { type: [Number], default: [0, 1, 2, 3, 4, 5, 6] }, // 0 = Sunday
  minGap: { type: Number, default: 60 }, // minutes
  spreadCategories: { type: Boolean, default: true },
  spreadAuthors: { type: Boolean, default: true },
}, { _id: false });

const editorialSettingsSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: "main" },
  state: { type: String, enum: ["PAUSED", "RUNNING", "COMPLETED"], default: "PAUSED" },
  stateNote: { type: String, default: "" },
  preset: { type: String, default: "BALANCED" },
  options: { type: mongoose.Schema.Types.Mixed, default: {} },
  batchSize: { type: Number, default: 5 }, // most blogs in one cloud run
  order: { type: String, enum: ["VIEWS", "NEWEST", "IMPROVE_FIRST"], default: "VIEWS" },
  timezone: { type: String, default: "Asia/Kolkata" },
  // The campaign: Indian time slots on chosen weekdays. See utils/campaignPlan.js.
  campaignDays: { type: Number, default: 15 },
  slots: { type: [String], default: undefined },
  weekdays: { type: [Number], default: undefined }, // 0 = Sunday
  dailyCap: { type: Number }, // never exceeded, not even to catch up
  startNow: { type: Boolean, default: false }, // one extra portion right after Start
  duplicatesFirst: { type: Boolean, default: true }, // settle likely duplicates before rewriting anything
  campaignStartedAt: Date, // may lie in the future: automation waits for it
  pauseAfterRun: { type: Boolean, default: false },
  dayTargets: { type: mongoose.Schema.Types.Mixed, default: {} }, // day → target that was valid then, for planned against done
  campaignFinishedAt: Date,
  waitUntil: Date, // set after a run could not start, usually the plan's usage limit
  failedStarts: { type: Number, default: 0 },
  savedPresets: { type: [new mongoose.Schema({ id: String, name: String, preset: String, options: mongoose.Schema.Types.Mixed }, { _id: false })], default: [] },
  publishing: { type: publishingSchema, default: () => ({}) },
  triggers: { type: Map, of: triggerSchema, default: {} },
  lastTickAt: Date,
}, { minimize: false });

module.exports = mongoose.model("EditorialSettings", editorialSettingsSchema);
