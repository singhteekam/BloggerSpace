// Mounted at /api/admin/editorial behind adminMiddleware (see adminRoute.js).
const express = require("express");
const e = require("../../controllers/Admin/editorialController");
const i = require("../../controllers/Admin/insightsController");
const p = require("../../controllers/Admin/publishBatchController");

const router = express.Router();

router.get("/state", e.state);
router.patch("/settings", e.saveSettings);
router.post("/presets", e.savePreset);
router.delete("/presets/:id", e.deletePreset);
router.put("/connection/:preset", e.connect);
router.delete("/connection/:preset", e.disconnect);
router.post("/control/:action", e.control);
router.post("/run", e.runNow);

router.get("/jobs", e.jobs);
router.post("/jobs", e.addJobs);
router.patch("/jobs/:id", e.updateJob);
router.get("/runs", e.runs);
router.get("/events", e.events);
router.patch("/articles/:id/status", e.setArticleStatus);

// Dashboards built from real records
router.get("/overview", i.overview);
router.get("/authors", i.authors);
router.get("/authors/:id", i.author);
router.get("/site-health", i.siteHealth);
router.post("/site-health/live", i.liveChecks);

// Publishing several approved drafts: preview → confirm → batches → undo
router.get("/publish", p.candidates);
router.post("/publish/preview", p.preview);
router.post("/publish/:id/apply", p.apply);
router.post("/publish/:id/undo", p.undo);

module.exports = router;
