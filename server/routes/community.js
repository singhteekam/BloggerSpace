const express = require("express");
const { createCommunityPost, getAllCommunityPosts, getCommunityPost, addReplyToCommunityPost, getCommunityPostsForSitemap } = require("../controllers/communityController");
const router = express.Router();
const authenticate = require("../middlewares/authenticate");
const { submissionLimiter } = require("../middlewares/rateLimit");

router.get("/communityposts", getAllCommunityPosts);

router.get("/sitemap", getCommunityPostsForSitemap);

router.post("/newpost", authenticate, submissionLimiter, createCommunityPost);

router.get("/post/:communityPostSlug", getCommunityPost);

router.post("/:communityPostId/addreply", authenticate, submissionLimiter, addReplyToCommunityPost);

module.exports = router;