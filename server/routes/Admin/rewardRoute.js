const router = require("express").Router();
const c = require("../../controllers/Admin/rewardController");

// Mounted behind adminMiddleware.
router.get("/settings", c.settings);
router.patch("/settings", c.saveSettings);
router.post("/rates/refresh", c.refreshRates);
router.patch("/invitation", c.saveInvitation);
router.get("/overview", c.overview);
router.get("/audit", c.audit);
router.get("/export", c.export);
router.get("/creators", c.creators);

module.exports = router;
