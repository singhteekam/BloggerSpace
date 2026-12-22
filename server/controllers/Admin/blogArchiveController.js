const Blog = require("../../models/Blog");
const User = require("../../models/User");
const { revalidate } = require("../../utils/revalidate");
const { parsePaging, STAFF_AUTHOR_SELECT } = require("../../utils/publicBlog");
const { ARCHIVED, archiveBlog, restoreBlog, sendLifecycleError } = require("../../utils/blogLifecycle");

// Archiving changes every list that can contain the article, so this purges the shared
// list data (tag) as well as the page itself, the author's profile and the sitemap.
async function purge(blog) {
  const author = blog.authorDetails
    ? await User.findById(blog.authorDetails).select("userName").lean()
    : null;
  revalidate({
    slug: blog.slug,
    username: author?.userName,
    paths: ["/", "/blogs", "/adminblogs", "/sitemap.xml"],
    tags: ["blog-lists"],
  });
}

const handle = (action, successMessage) => async (req, res) => {
  try {
    // adminMiddleware sets query.userId from the verified token.
    const blog = await action(Blog, req.params.id, { adminId: req.query.userId, reason: req.body?.reason });
    await purge(blog);
    res.json({ message: successMessage, blog: { _id: blog._id, slug: blog.slug, status: blog.status, archive: blog.archive ?? null } });
  } catch (error) {
    if (sendLifecycleError(error, res)) return;
    console.error("Archive action failed:", error);
    res.status(500).json({ error: "archive_failed", message: "The archive action failed. Nothing was changed." });
  }
};

exports.archive = handle(archiveBlog, "Article archived. It can be restored at any time.");
exports.restore = handle(restoreBlog, "Article restored.");

exports.listArchived = async (req, res) => {
  try {
    const { page, limit, skip } = parsePaging(req.query, 20);
    const filter = { status: ARCHIVED };
    const [blogs, total] = await Promise.all([
      Blog.find(filter)
        .select("blogId title slug category tags status createdAt lastUpdatedAt blogViews authorDetails archive archiveHistory")
        .sort({ lastUpdatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("authorDetails", STAFF_AUTHOR_SELECT)
        .lean(),
      Blog.countDocuments(filter),
    ]);
    res.json({ blogs, total, page, pages: Math.ceil(total / limit) || 1 });
  } catch (error) {
    console.error("Error fetching archived blogs:", error);
    res.status(500).json({ error: "Failed to fetch archived blogs" });
  }
};
