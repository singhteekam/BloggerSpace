const router = require("express").Router();
const c = require("../../controllers/Admin/affiliateController");

// All four routes are mounted behind adminMiddleware.
router.get("/", c.list);
router.put("/", c.save);
router.get("/reports", c.reports);
router.put("/reports", c.record);
module.exports = router;
