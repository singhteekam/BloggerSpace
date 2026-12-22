const User = require("../models/User");
const Community = require("../models/Community");
const sendEmail = require("../services/mailer");
const pako = require("pako");
const { sanitizeArticle } = require("../utils/contentHtml");
const { PUBLIC_AUTHOR_SELECT, pictureUrl, toPublicAuthor } = require("../utils/publicBlog");


exports.getCommunityPostsForSitemap = async (req, res) => {
  try {
    const posts = await Community.find({})
      .select("communityPostId communityPostSlug")
      .lean();
    res.json(posts);
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
};

exports.getAllCommunityPosts = async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page)  || 1);
    const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 20), 50);
    const skip  = (page - 1) * limit;

    const [posts, total] = await Promise.all([
      Community.find({})
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        // Exclude compressed fields — content is not shown in the listing
        .select({ communityPostContent: 0, "communityPostComments.replyCommunityPostContent": 0 })
        .populate("communityPostAuthor", "userName fullName profilePicture")
        .lean(),
      Community.countDocuments({}),
    ]);

    for (const p of posts) if (p.communityPostAuthor) p.communityPostAuthor.profilePicture = pictureUrl(p.communityPostAuthor);

    res.json({
      posts,
      total,
      page,
      pages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Error fetching posts:", error);
    res.status(500).json({ error: "Server error" });
  }
};


exports.createCommunityPost = async (req, res) => {

  try {
    const {
      communityPostSlug,
      communityPostTopic,
      communityPostCategory,
      communityPostContent,
    } = req.body;

    // Compress the content before saving it
    const compressedContentBuffer = pako.deflate(sanitizeArticle(communityPostContent).html, {
      to: "string",
    });
    const compressedContent = Buffer.from(compressedContentBuffer).toString(
      "base64"
    );

    const newCommunityPost = new Community({
      communityPostSlug,
      communityPostTopic,
      communityPostCategory,
      communityPostContent: compressedContent,
      communityPostAuthor: req.query.userId,
      communityPostStatus:"PUBLISHED",
      lastUpdatedAt: new Date(new Date().getTime() + 330 * 60000),
    });
    const savedPost = await newCommunityPost.save();
    // console.log("Post saved...");

    // Sending mail to Admin
    const receiver = process.env.EMAIL;
    const subject = "New community post created!!";
    const html = `
          <div class="content">
            <h2>Hi Admin,</h2>
            <p>New community post created. Post details are given below:</p>
            <p>Post title: <b class="teal-green">${communityPostTopic}</b></p>
            <p>Post Category: <b class="teal-green">${communityPostCategory}</b></p>
            <p>Content:</p> 
            <div class="blog-content">${communityPostContent}</div>
            <p>Community Post link: <a href=${process.env.FRONTEND_URL}/community/post/${savedPost.communityPostId}/${communityPostSlug}>${process.env.FRONTEND_URL}/community/post/${savedPost.communityPostId}/${communityPostSlug}</a></p>
          </div>
          `;

    sendEmail(receiver, subject, html)
      .then((response) => {
        console.log(`Email sent to ${receiver}:`, response);
      })
      .catch((error) => {
        console.error("Error sending email:", error);
      });

    res.json(savedPost);
  } catch (error) {
    console.log("Error:" + error);
    res.status(500).json({ message: "Failed to add post to community" });
  }
};


exports.getCommunityPost = async (req, res) => {
  try {
    const post = await Community.findOne({communityPostSlug: req.params.communityPostSlug})
      .populate("communityPostAuthor", PUBLIC_AUTHOR_SELECT)
      .populate("communityPostComments.replyCommunityPostAuthor", PUBLIC_AUTHOR_SELECT)
      .lean()
      .exec();
      if (!post) return res.status(404).json({ message: "Post not found" });

      const compressedContentBuffer = Buffer.from(post.communityPostContent, "base64");
      const decompressedContent = pako.inflate(compressedContentBuffer, {
        to: "string",
      });
      post.communityPostContent= decompressedContent;

      for (let i = 0; i < post.communityPostComments.length; i++) {
        const compressedContentBuffer = Buffer.from(post.communityPostComments[i].replyCommunityPostContent, "base64");
        const decompressedContent = pako.inflate(compressedContentBuffer, {
          to: "string",
        });
        post.communityPostComments[i].replyCommunityPostContent= decompressedContent;
      }
    
      // Public route: authors and repliers are reduced to allow-listed fields.
      post.communityPostAuthor = toPublicAuthor(post.communityPostAuthor);
      for (const reply of post.communityPostComments) {
        reply.replyCommunityPostAuthor = toPublicAuthor(reply.replyCommunityPostAuthor);
      }

    res.json(post);
  } catch (error) {
    console.error("Error fetching post:", error);
    res.status(500).json({ error: "Server error" });
  }
};



exports.addReplyToCommunityPost = async (req, res) => {
  try {
    const {
      communityPostContent,
    } = req.body;

    const post = await Community.findOne({communityPostId: req.params.communityPostId});

    if(!post)
      return res.status(404).json({ message: "Post not found" });

    // Compress the content before saving it
    const compressedContentBuffer = pako.deflate(sanitizeArticle(communityPostContent).html, {
      to: "string",
    });
    const compressedContent = Buffer.from(compressedContentBuffer).toString(
      "base64"
    );

    const newCommunityPostReply = {
      replyCommunityPostContent: compressedContent,
      replyCommunityPostAuthor: req.query.userId,
      lastUpdatedAt: new Date(new Date().getTime() + 330 * 60000),
    };
    post.communityPostComments.push(newCommunityPostReply);
    await post.save();
    // console.log("Post saved...");

    // Sending mail to Admin
    const receiver = process.env.EMAIL;
    const subject = "New community post comment!!";
    const html = `
    <div class="content">
      <h2>Hello, Admin</h2>
      <p>New comment added on post: <span class="teal-green">${post.communityPostSlug}</span></p>
      <p>Reply: ${communityPostContent}</p>
      <p>Community post link: <a href=${process.env.FRONTEND_URL}/community/${post.communityPostId}/${post.communityPostSlug}>${process.env.FRONTEND_URL}/community/${post.communityPostId}/${post.communityPostSlug}</a></p>
    </div>
    `;

    sendEmail(receiver, subject, html)
      .then((response) => {
        console.log(`Email sent to ${receiver}:`, response);
      })
      .catch((error) => {
        console.error("Error sending email:", error);
      });

    res.json(newCommunityPostReply);
  } catch (error) {
    console.log("Error:" + error);
    res.status(500).json({ message: "Failed to add reply to post" });
  }
};