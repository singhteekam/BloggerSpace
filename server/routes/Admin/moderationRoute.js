const router = require("express").Router();
const c = require("../../controllers/submissionsController");

// Mounted behind adminMiddleware in adminRoute.js.
router.get("/counts", c.counts);
router.get("/scan", c.scan); // reads existing public content and changes nothing
router.get("/mail", c.mail);
router.post("/mail/:id/retry", c.retryMail);
router.post("/hide", c.hide);
router.get("/", c.list);
router.get("/:id", c.detail);
router.post("/:id/decide", c.decide);

module.exports = router;
