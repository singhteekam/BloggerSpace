const mongoose = require("mongoose");

const IST_OFFSET = 330;

const newsletterSchema = new mongoose.Schema({
  subject: { type: String, required: true },
  message: { type: String, required: true },
  recipients: [{ email: String, name: String }],
  recipientCount: { type: Number, default: 0 },
  delivery: {type:String,enum:["ready","processing","complete"]},
  offset: Number, sentCount: Number, failedCount: Number, skippedCount: Number,
  adminCopy: String, failedEmails: [String],
  sentBy: { type: mongoose.Schema.Types.ObjectId, ref: "users", default: null },
  sentAt: {
    type: Date,
    default: () => new Date(new Date().getTime() + IST_OFFSET * 60000),
  },
});

module.exports = mongoose.model("Newsletter", newsletterSchema);
