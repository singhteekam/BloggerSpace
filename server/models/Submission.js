const mongoose = require("mongoose");

// One thing a member wrote for the public: a discussion, a reply, a comment or a site review.
//
// The text that waits for a decision lives ONLY here. The approved copy lives where it always
// did (Blog.comments, communities, reviews). Pages read those, so an unapproved text cannot
// become visible by forgetting a filter. Times are true UTC.
const KINDS = ["post", "reply", "comment", "commentReply", "review"];
const STATUSES = ["PENDING_REVIEW", "APPROVED", "REJECTED", "CHANGES_REQUESTED", "HIDDEN", "WITHDRAWN"];
const Id = mongoose.Schema.Types.ObjectId;

const submissionSchema = new mongoose.Schema({
  kind: { type: String, enum: KINDS, required: true },
  author: { type: Id, ref: "users", required: true },
  container: Id, // the blog, or the discussion a reply belongs to
  parentItem: Id, // the comment a blog reply answers
  itemId: { type: Id, required: true }, // id of the approved copy, fixed from the start
  where: { title: String, path: String }, // what it was written under, for the inbox

  status: { type: String, enum: STATUSES, default: "PENDING_REVIEW" },
  revision: { type: Number, default: 1 }, // grows with every change by the author
  isPublic: { type: Boolean, default: false }, // an approved copy exists and is not hidden
  pending: { type: new mongoose.Schema({ title: String, category: String, content: String, rating: Number, at: Date }, { _id: false }), default: undefined },

  links: { type: [new mongoose.Schema({ href: String, label: String, flags: [String] }, { _id: false })], default: [] },
  risky: { type: Boolean, default: false },
  words: String, // the latest text without markup, only for the search in the inbox
  reported: { type: Boolean, default: false },
  reports: { type: [new mongoose.Schema({ by: Id, reason: String, at: Date }, { _id: false })], default: [] },

  note: { type: String, default: "" }, // the last decision note, shown to the author
  decidedBy: Id,
  decidedAt: Date,
  // Written in the same update as the change it is about, so no message is lost.
  outbox: { type: [new mongoose.Schema({ event: String, revision: Number, first: Boolean, at: Date }, { _id: false })], default: [] },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });

submissionSchema.index({ itemId: 1 }, { unique: true });
submissionSchema.index({ status: 1, updatedAt: 1 });
submissionSchema.index({ author: 1, updatedAt: -1 });
submissionSchema.index({ reported: 1, updatedAt: 1 }, { partialFilterExpression: { reported: true } });
submissionSchema.index({ "outbox.at": 1 }, { sparse: true });

module.exports = mongoose.model("Submission", submissionSchema);
Object.assign(module.exports, { KINDS, STATUSES });
