// Allow-list serialisers for every PUBLIC (unauthenticated) blog response.
//
// Rule: a public response is built by COPYING named fields, never by removing
// unwanted ones. A field added to the User or Blog model later therefore stays
// private until someone deliberately adds it here.

const crypto = require("crypto");

// The only statuses the public may ever read.
const PUBLIC_STATUSES = ["PUBLISHED", "ADMIN_PUBLISHED"];
const publicFilter = () => ({ status: { $in: PUBLIC_STATUSES } });

// Mongoose `select` for a populated author / commenter. `status` is needed only to
// anonymise deleted accounts — toPublicAuthor() never copies it to the response.
const PUBLIC_AUTHOR_SELECT = "fullName userName profilePicture status";

// Fields an authenticated author, reviewer or admin screen needs about an author.
const STAFF_AUTHOR_SELECT = "fullName userName email profilePicture status";

const MAX_PUBLIC_PAGE_SIZE = 50;

function parsePaging(query = {}, defaultLimit = 6) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(MAX_PUBLIC_PAGE_SIZE, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

const plain = (doc) => (doc && typeof doc.toObject === "function" ? doc.toObject() : doc);

// Older accounts keep the whole photo (up to 250 KB) as base64 text in the user record.
// Public answers carry its address instead; /api/users/picture/:username sends the image.
function pictureUrl(user) {
  const p = user?.profilePicture;
  if (!p || !user.userName || p.length < 2000 || /^(https?:|data:)/.test(p) || !process.env.BACKEND_URL) return p;
  const version = crypto.createHash("sha1").update(p).digest("hex").slice(0, 10);
  return `${process.env.BACKEND_URL.replace(/\/$/, "")}/api/users/picture/${encodeURIComponent(user.userName)}?v=${version}`;
}

// A populated user → its public fields. Null for missing or deleted accounts, and
// for anything that was not populated (a bare ObjectId has no public fields).
function toPublicAuthor(author) {
  const a = plain(author);
  if (!a || typeof a !== "object" || !a._id || a.status === "DELETED") return null;
  if (a.fullName === undefined && a.userName === undefined && a.profilePicture === undefined) return null;
  return {
    _id: a._id,
    fullName: a.fullName,
    userName: a.userName,
    profilePicture: pictureUrl(a),
  };
}

function toPublicReply(reply) {
  return {
    _id: reply._id,
    replyCommentContent: reply.replyCommentContent,
    replyCommentUser: toPublicAuthor(reply.replyCommentUser),
    isAdminReply: reply.isAdminReply || false,
    commentLikes: reply.commentLikes ?? [],
    createdAt: reply.createdAt,
  };
}

function toPublicComment(comment) {
  return {
    _id: comment._id,
    content: comment.content,
    user: toPublicAuthor(comment.user),
    isAdminComment: comment.isAdminComment || false,
    commentLikes: comment.commentLikes ?? [],
    commentReplies: (comment.commentReplies ?? []).filter((r) => !r.hidden).map(toPublicReply),
    createdAt: comment.createdAt,
  };
}

const PUBLIC_BLOG_FIELDS = [
  "_id", "blogId", "slug", "title", "cover", "category", "tags", "content", "status",
  "createdAt", "lastUpdatedAt", "blogViews", "blogScore",
  "contentOrigin", // drives the AI disclosure on the article page
];

// What a list reads from the database. No list shows comments. "?view=card" is for screens that
// only draw cards: the packed text of every blog is then left out as well.
const listFields = (query = {}) => (query.view === "card" ? "-comments -content" : "-comments");

// Keys absent from the source (because of a `.select()`) stay absent here.
// Editorial data — reviewers, feedback, reports, gems, archive notes — is never copied.
function toPublicBlog(blog) {
  const b = plain(blog);
  if (!b) return null;
  const out = {};
  for (const key of PUBLIC_BLOG_FIELDS) if (b[key] !== undefined) out[key] = b[key];
  if (b.authorDetails !== undefined) out.authorDetails = toPublicAuthor(b.authorDetails);
  if (Array.isArray(b.blogLikes)) {
    out.blogLikes = b.blogLikes
      .filter((l) => l && l.userId)
      .map((l) => ({ userId: l.userId, likedTime: l.likedTime }));
  }
  if (Array.isArray(b.comments)) out.comments = b.comments.filter((c) => !c.hidden).map(toPublicComment);
  return out;
}

const toPublicBlogs = (blogs) => (Array.isArray(blogs) ? blogs.map(toPublicBlog) : []);

module.exports = {
  PUBLIC_STATUSES,
  PUBLIC_AUTHOR_SELECT,
  STAFF_AUTHOR_SELECT,
  publicFilter,
  parsePaging,
  listFields,
  pictureUrl,
  toPublicAuthor,
  toPublicBlog,
  toPublicBlogs,
};
