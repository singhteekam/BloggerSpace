// Publication and archive rules, enforced on the Blog model so that every existing
// and future route obeys them — not only the ones that remember to check.
//
//   • A blog becomes public only through approveForPublication(), which records the
//     admin, the time and their note. Any other save() into a public status throws.
//   • applyApprovedContent() puts an approved revision live (see BlogRevision).
//   • While the publishing lock is on nothing new becomes public (publishingLock.js).
//   • An ARCHIVED blog is frozen. Only archiveBlog() / restoreBlog() (and an approved
//     revision that is published with it) move it in or out, using a single atomic update that touches nothing except the archive
//     fields: content, author, slug, dates, likes, comments, views, gems and scores
//     stay byte-for-byte the same, and no email is sent.
const mongoose = require("mongoose");
const { PUBLIC_STATUSES } = require("./publicBlog");
const { assertPublishingOpen } = require("./publishingLock");

const ARCHIVED = "ARCHIVED";
const isPublicStatus = (status) => PUBLIC_STATUSES.includes(status);
const istNow = () => new Date(Date.now() + 330 * 60000); // project convention: dates are stored in IST

class BlogLifecycleError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.name = "BlogLifecycleError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

const archivedError = () =>
  new BlogLifecycleError(409, "blog_archived", "This article is archived. Restore it before making changes.");

// Sends the right response for a lifecycle error. Returns false for any other error.
function sendLifecycleError(error, res) {
  if (!(error instanceof BlogLifecycleError)) return false;
  res.status(error.statusCode).json({ error: error.code, message: error.message });
  return true;
}

// Guard for handlers that must stop BEFORE a side effect (gems, email, delete).
function assertNotArchived(blog) {
  if (blog?.status === ARCHIVED) throw archivedError();
}

// ── Editorial approval ───────────────────────────────────────────────────────
// Phrases earlier versions filled in automatically. They are not a review.
const CANNED_NOTES = new Set(["auto-ok", "approved by admin."]);

const isAiContent = (blog) => ["AI_GENERATED", "AI_ASSISTED"].includes(blog?.contentOrigin);

function cleanApprovalNote(note) {
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length < 10 || CANNED_NOTES.has(text.toLowerCase())) {
    throw new BlogLifecycleError(
      400,
      "approval_note_required",
      "Describe what you checked before publishing (at least 10 characters).",
    );
  }
  return text.slice(0, 1000);
}

// Records an admin's explicit decision and lets the next save() publish the blog.
// `noteRequired` is always on for AI content.
function approveForPublication(blog, { adminId, note, noteRequired = false }) {
  if (!adminId || !mongoose.Types.ObjectId.isValid(adminId)) {
    throw new BlogLifecycleError(403, "approval_required", "Only a signed-in admin can publish an article.");
  }
  const text = noteRequired || isAiContent(blog)
    ? cleanApprovalNote(note)
    : (typeof note === "string" ? note.trim().slice(0, 1000) : "");
  blog.editorialApproval = { approvedBy: new mongoose.Types.ObjectId(adminId), approvedAt: istNow(), note: text };
  blog.$locals.editorialApproval = true;
}

function installLifecycleGuards(schema) {
  schema.post("init", function rememberStatus() {
    this.$locals.loadedStatus = this.status;
  });
  schema.pre("save", async function enforceLifecycle() {
    const from = this.isNew ? null : this.$locals.loadedStatus;
    if (from === ARCHIVED) throw archivedError();
    if (this.status === ARCHIVED) {
      throw new BlogLifecycleError(409, "use_archive_action", "Use the archive action to archive an article.");
    }
    const becomesPublic = isPublicStatus(this.status) && !isPublicStatus(from) && (this.isNew || this.isModified("status"));
    if (becomesPublic && !this.$locals.editorialApproval) {
      throw new BlogLifecycleError(403, "approval_required", "An admin must approve this article before it is published.");
    }
    if (becomesPublic) await assertPublishingOpen();
  });
  schema.post("save", function forgetApproval() {
    this.$locals.loadedStatus = this.status;
    this.$locals.editorialApproval = false;
  });
}

// ── Archive / restore ────────────────────────────────────────────────────────
function requireReason(reason) {
  const text = typeof reason === "string" ? reason.trim() : "";
  if (text.length < 3) throw new BlogLifecycleError(400, "reason_required", "Give a short reason.");
  return text.slice(0, 500);
}

async function loadForTransition(Blog, id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new BlogLifecycleError(404, "blog_not_found", "Blog not found.");
  const blog = await Blog.findById(id).select("slug status authorDetails archive").lean();
  if (!blog) throw new BlogLifecycleError(404, "blog_not_found", "Blog not found.");
  return blog;
}

// `status` is part of the filter, so two admins acting at once cannot both succeed.
async function transition(Blog, blog, update) {
  const updated = await Blog.findOneAndUpdate({ _id: blog._id, status: blog.status }, update, { new: true })
    .select("slug status authorDetails archive")
    .lean();
  if (!updated) throw new BlogLifecycleError(409, "status_changed", "This article was just changed by someone else. Reload and try again.");
  return updated;
}

// redirectTo: slug of a public article that replaces this one. Visitors to the old
// address are then sent there; without it they get a 404.
async function archiveBlog(Blog, id, { adminId, reason, redirectTo = "" }) {
  const text = requireReason(reason);
  const blog = await loadForTransition(Blog, id);
  if (blog.status === ARCHIVED) throw new BlogLifecycleError(409, "already_archived", "This article is already archived.");
  if (!isPublicStatus(blog.status)) {
    throw new BlogLifecycleError(409, "not_published", "Only published articles can be archived.");
  }
  if (redirectTo) {
    const target = await Blog.findOne({ slug: redirectTo, status: { $in: PUBLIC_STATUSES } }).select("_id").lean();
    if (!target || redirectTo === blog.slug) throw new BlogLifecycleError(400, "bad_redirect", "The replacement article must be another published article.");
  }
  const archivedAt = istNow();
  const archivedBy = new mongoose.Types.ObjectId(adminId);
  return transition(Blog, blog, {
    $set: { status: ARCHIVED, archive: { archivedFrom: blog.status, archivedAt, archivedBy, reason: text, ...(redirectTo ? { redirectTo } : {}) } },
    $push: { archiveHistory: { action: "ARCHIVE", from: blog.status, to: ARCHIVED, at: archivedAt, by: archivedBy, reason: text } },
  });
}

async function restoreBlog(Blog, id, { adminId, reason }) {
  await assertPublishingOpen();
  const blog = await loadForTransition(Blog, id);
  if (blog.status !== ARCHIVED) throw new BlogLifecycleError(409, "not_archived", "This article is not archived.");
  const to = blog.archive?.archivedFrom;
  if (!isPublicStatus(to)) {
    throw new BlogLifecycleError(409, "unknown_previous_status", "The previous status was not recorded, so this article cannot be restored automatically.");
  }
  return transition(Blog, blog, {
    $set: { status: to },
    $unset: { archive: 1 },
    $push: {
      archiveHistory: {
        action: "RESTORE", from: ARCHIVED, to, at: istNow(),
        by: new mongoose.Types.ObjectId(adminId),
        reason: typeof reason === "string" ? reason.trim().slice(0, 500) : "",
      },
    },
  });
}

// The first public status decides the byline: ADMIN_PUBLISHED shows the site as author,
// PUBLISHED shows the member. A draft written by an admin has an id that is not in Users.
async function firstPublicStatus(blog) {
  if (blog?.contentOrigin === "AI_GENERATED") return "ADMIN_PUBLISHED"; // the auto-writer stays under the name of the site
  const User = require("../models/User"); // here, because models/Blog loads this file
  const member = blog?.authorDetails ? await User.findById(blog.authorDetails).select("_id").lean() : null;
  return member ? "PUBLISHED" : "ADMIN_PUBLISHED";
}

// ── Approved revisions ───────────────────────────────────────────────────────
// Replaces the live text with an approved one in a single atomic update. The slug,
// author, dates of creation, likes, comments, views and gems do not change and nobody
// is emailed. `expectedContent` is the stored text the editor saw: if someone changed
// the article meanwhile, nothing is written.
//   restore: true — also bring an archived article back.
async function applyApprovedContent(Blog, id, { adminId, note, expectedContent, fields, aiAssisted, restore = false }) {
  if (!adminId || !mongoose.Types.ObjectId.isValid(adminId)) {
    throw new BlogLifecycleError(403, "approval_required", "Only a signed-in admin can publish an article.");
  }
  const text = cleanApprovalNote(note);
  const blog = await Blog.findById(id).select("slug status content archive contentOrigin authorDetails").lean();
  if (!blog) throw new BlogLifecycleError(404, "blog_not_found", "Blog not found.");
  const changed = () => new BlogLifecycleError(409, "live_article_changed", "The live article changed after this draft was written. Compare again before publishing.");
  if (blog.content !== expectedContent) throw changed();

  const by = new mongoose.Types.ObjectId(adminId);
  const at = istNow();
  const $set = { ...fields, lastUpdatedAt: at, editorialApproval: { approvedBy: by, approvedAt: at, note: text } };
  const update = { $set };
  if (aiAssisted && !blog.contentOrigin) $set.contentOrigin = "AI_ASSISTED";
  if (blog.status === "ADMIN_DRAFT") {
    $set.status = await firstPublicStatus(blog);
  } else if (blog.status === ARCHIVED) {
    if (restore) {
      const to = blog.archive?.archivedFrom;
      if (!isPublicStatus(to)) throw new BlogLifecycleError(409, "unknown_previous_status", "The previous status was not recorded, so this article cannot be restored automatically.");
      $set.status = to;
      update.$unset = { archive: 1 };
      update.$push = { archiveHistory: { action: "RESTORE", from: ARCHIVED, to, at, by, reason: text.slice(0, 500) } };
    }
  } else if (!isPublicStatus(blog.status)) {
    throw new BlogLifecycleError(409, "review_required", "This submission is still in the review queue. Publish it from the review screen.");
  }
  const updated = await Blog.findOneAndUpdate({ _id: blog._id, status: blog.status, content: expectedContent }, update, { new: true })
    .select("slug status authorDetails archive")
    .lean();
  if (!updated) throw changed();
  return updated;
}

module.exports = {
  ARCHIVED,
  isPublicStatus,
  istNow,
  applyApprovedContent,
  firstPublicStatus,
  BlogLifecycleError,
  sendLifecycleError,
  assertNotArchived,
  approveForPublication,
  installLifecycleGuards,
  archiveBlog,
  restoreBlog,
};
