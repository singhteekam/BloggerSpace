const router = require("express").Router();
const authenticate = require("../middlewares/authenticate");
const { submissionLimiter } = require("../middlewares/rateLimit");
const c = require("../controllers/submissionsController");

// Own discussions, replies, comments and site reviews. New ones are created by the routes of
// each kind (blogs, community, reviews).
router.use((_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); }, authenticate);
router.get("/mine", c.mine);
router.patch("/:id", submissionLimiter, c.edit);
router.post("/:id/withdraw", c.withdraw);
router.post("/open", c.open);
router.post("/report", submissionLimiter, c.report);

module.exports = router;
