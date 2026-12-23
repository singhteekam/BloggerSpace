const mongoose = require("mongoose");

// Activity log of the queue. Short plain sentences, no article text. Kept 90 days.
const editorialEventSchema = new mongoose.Schema({
  at: { type: Date, default: Date.now },
  level: { type: String, enum: ["info", "warning", "error"], default: "info" },
  text: String,
  blog: mongoose.Schema.Types.ObjectId,
});
editorialEventSchema.index({ at: 1 }, { expireAfterSeconds: 90 * 86400 });

module.exports = mongoose.model("EditorialEvent", editorialEventSchema);
