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
}, { _id: false });

const editorialSettingsSchema = new mongoose.Schema({
  key: { type: String, unique: true, default: "main" },
  state: { type: String, enum: ["PAUSED", "RUNNING", "COMPLETED"], default: "PAUSED" },
  stateNote: { type: String, default: "" },
  preset: { type: String, default: "BALANCED" },
  options: { type: mongoose.Schema.Types.Mixed, default: {} },
  batchSize: { type: Number, default: 5 },
  autoTarget: { type: Boolean, default: true }, // remaining articles ÷ remaining days
  dailyTarget: { type: Number, default: 79 },
  order: { type: String, enum: ["VIEWS", "NEWEST", "IMPROVE_FIRST"], default: "VIEWS" },
  timezone: { type: String, default: "Asia/Kolkata" },
  hours: { type: new mongoose.Schema({ from: Number, to: Number }, { _id: false }), default: { from: 0, to: 24 } },
  weekends: { type: Boolean, default: true },
  campaignDays: { type: Number, default: 15 },
  campaignStartedAt: Date,
  campaignFinishedAt: Date,
  waitUntil: Date, // set after a run could not start, usually the plan's usage limit
  failedStarts: { type: Number, default: 0 },
  savedPresets: { type: [new mongoose.Schema({ id: String, name: String, preset: String, options: mongoose.Schema.Types.Mixed }, { _id: false })], default: [] },
  triggers: { type: Map, of: triggerSchema, default: {} },
  lastTickAt: Date,
}, { minimize: false });

module.exports = mongoose.model("EditorialSettings", editorialSettingsSchema);
