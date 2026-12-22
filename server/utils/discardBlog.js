const Blog = require("../models/Blog");
const mongoose = require("mongoose");

// Permanently removes an UNPUBLISHED blog: "Discard" on the author's own Drafts,
// Pending and Needs-revision tabs. Everything else is refused — live articles and
// archived articles must never be deleted from here, and an author can only remove
// their own work.
const REMOVABLE_STATUSES = ["DRAFT", "PENDING_REVIEW", "AWAITING_AUTHOR"];

exports.discardBlogFromDB = async (req, res) => {
  try {
    const blogId = req.params.id;
    if (!mongoose.Types.ObjectId.isValid(blogId)) return res.status(404).json({ error: "Blog not found." });

    const blog = await Blog.findById(blogId).select("status authorDetails").lean();
    if (!blog) return res.status(404).json({ error: "Blog not found." });

    // Set by the auth middlewares from the verified token.
    const isOwner = blog.authorDetails?.toString() === req.query.userId;
    if (!isOwner && req.userRole !== "Admin") {
      return res.status(403).json({ error: "not_owner", message: "You can only discard your own blogs." });
    }
    if (!REMOVABLE_STATUSES.includes(blog.status)) {
      return res.status(409).json({ error: "not_removable", message: "Only unpublished drafts can be discarded here." });
    }

    await Blog.findByIdAndDelete(blogId);
    res.json({ message: "Blog discarded successfully." });
  } catch (error) {
    console.error("Error discarding blog:", error);
    res.status(500).json({ error: "An error occurred while discarding the blog." });
  }
};
