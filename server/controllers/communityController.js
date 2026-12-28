const Community = require("../models/Community");
const { pack, unpack } = require("../utils/contentHtml");
const { cleanPost } = require("../utils/submissionText");
const { PUBLIC_AUTHOR_SELECT, toPublicAuthor } = require("../utils/publicBlog");
const { istNow } = require("../utils/blogLifecycle");
const { revalidate } = require("../utils/revalidate");
const { moderated } = require("../utils/moderated");
const moderation = require("../services/moderation");

// A discussion that waits for review is not in this collection at all, and a hidden one has
// another status. Every public read uses this filter.
const PUBLIC = { communityPostStatus: "PUBLISHED" };

exports.getCommunityPostsForSitemap = async (req, res) => {
  try {
    res.json(await Community.find(PUBLIC).select("communityPostId communityPostSlug").lean());
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
};

exports.getAllCommunityPosts = async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page)  || 1);
    const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 20), 50);

    const [posts, total] = await Promise.all([
      Community.find(PUBLIC)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        // Named fields only: texts are not shown in the listing.
        .select("communityPostId communityPostSlug communityPostTopic communityPostCategory communityPostAuthor communityPostStatus communityPostViews createdAt lastUpdatedAt communityPostComments._id communityPostComments.hidden communityPostComments.createdAt")
        .populate("communityPostAuthor", PUBLIC_AUTHOR_SELECT)
        .lean(),
      Community.countDocuments(PUBLIC),
    ]);

    for (const p of posts) {
      p.communityPostAuthor = toPublicAuthor(p.communityPostAuthor);
      p.communityPostComments = (p.communityPostComments ?? []).filter((c) => !c.hidden);
    }

    res.json({ posts, total, page, pages: Math.ceil(total / limit) });
  } catch (error) {
    console.error("Error fetching posts:", error);
    res.status(500).json({ error: "Server error" });
  }
};

exports.createCommunityPost = moderated(async (req, res) => {
  if (req.userRole === "Admin") return res.status(403).json({ message: "Use a member account to start a discussion." });
  const { communityPostTopic: title, communityPostCategory: category, communityPostContent: content } = req.body;
  res.status(202).json(await moderation.submit("post", req.query.userId, { title, category, content }));
});

exports.getCommunityPost = async (req, res) => {
  try {
    const post = await Community.findOne({ communityPostSlug: req.params.communityPostSlug, ...PUBLIC })
      .populate("communityPostAuthor", PUBLIC_AUTHOR_SELECT)
      .populate("communityPostComments.replyCommunityPostAuthor", PUBLIC_AUTHOR_SELECT)
      .lean()
      .exec();
    if (!post) return res.status(404).json({ message: "Post not found" });

    // Cleaned again on the way out: older texts were stored before links had to carry `ugc nofollow`.
    res.json({
      _id: post._id,
      communityPostId: post.communityPostId,
      communityPostSlug: post.communityPostSlug,
      communityPostTopic: post.communityPostTopic,
      communityPostCategory: post.communityPostCategory,
      communityPostStatus: post.communityPostStatus,
      communityPostViews: post.communityPostViews,
      communityPostContent: cleanPost(unpack(post.communityPostContent)),
      communityPostAuthor: toPublicAuthor(post.communityPostAuthor),
      createdAt: post.createdAt,
      lastUpdatedAt: post.lastUpdatedAt,
      communityPostComments: (post.communityPostComments ?? []).filter((r) => !r.hidden).map((r) => ({
        _id: r._id,
        replyCommunityPostContent: cleanPost(unpack(r.replyCommunityPostContent)),
        replyCommunityPostAuthor: toPublicAuthor(r.replyCommunityPostAuthor),
        createdAt: r.createdAt,
        lastUpdatedAt: r.lastUpdatedAt,
      })),
    });
  } catch (error) {
    console.error("Error fetching post:", error);
    res.status(500).json({ error: "Server error" });
  }
};

exports.addReplyToCommunityPost = moderated(async (req, res) => {
  const post = await Community.findOne({ communityPostId: Number(req.params.communityPostId) || -1, ...PUBLIC });
  if (!post) return res.status(404).json({ message: "Post not found" });
  const content = req.body.communityPostContent;
  if (req.userRole !== "Admin") return res.status(202).json(await moderation.submit("reply", req.query.userId, { content }, { container: post._id }));
  const html = cleanPost(content);
  if (!html) return res.status(400).json({ message: "Write something first." });
  post.communityPostComments.push({ replyCommunityPostContent: pack(html), replyCommunityPostAuthor: req.query.userId, lastUpdatedAt: istNow() });
  await post.save();
  revalidate({ paths: [`/community/${post.communityPostId}/${post.communityPostSlug}`] });
  res.json({ published: true });
});
