// Mounted at /api/admin/editorial behind adminMiddleware (see adminRoute.js).
const express = require("express");
const e = require("../../controllers/Admin/editorialController");
const i = require("../../controllers/Admin/insightsController");
const p = require("../../controllers/Admin/publishBatchController");

const l = require("../../controllers/Admin/libraryController");
const t = require("../../controllers/Admin/topicController");
const plan = require("../../controllers/Admin/planController");

const router = express.Router();

router.get("/live", e.live); // small and frequent
router.get("/state", e.state);
router.get("/analytics", i.analytics);
router.patch("/settings", e.saveSettings);
router.post("/presets", e.savePreset);
router.delete("/presets/:id", e.deletePreset);
router.put("/connection/:preset", e.connect);
router.delete("/connection/:preset", e.disconnect);
router.post("/connection/:preset/check", e.checkConnection);
router.post("/control/:action", e.control);
router.post("/run", e.runNow);
router.post("/campaign/preview", e.previewCampaign); // the calendar, stores nothing

// One tap for up to 50 blogs: preview → confirm the exact number → runs by itself
router.post("/batches/preview", e.previewBatch);
router.post("/batches", e.createBatch);
router.get("/batches", e.batches);
router.get("/batches/:id", e.batchDetail);
router.post("/batches/:id/:action", e.batchAction); // pause, resume, cancel, retry

// New blogs: ideas, searches and private first drafts
router.get("/topics", t.list);
router.post("/topics", t.create);
router.post("/topics/search", t.search);
router.post("/topics/draft", t.draft);
router.patch("/topics/:id", t.update);
router.post("/topics/:id/:action", t.act); // shortlist, dismiss, merge

router.get("/jobs", e.jobs);
router.post("/jobs", e.addJobs);
router.post("/jobs/bulk", e.bulkJobs);
router.patch("/jobs/:id", e.updateJob);
router.get("/runs", e.runs);
router.get("/runs/:id", e.runDetail);
router.post("/runs/:id/retry", e.retryRun);
router.get("/events", e.events);
router.patch("/articles/:id/status", e.setArticleStatus);
router.post("/articles/bulk", l.bulk); // dryRun first, then the same list with its exact number

// Review Center
router.get("/review", l.reviewList);
router.post("/review/:id/decide", l.decide);
router.post("/revisions/:rid/read", l.markRead);

// Publishing Planner. The lock and the automation switch are only changed here.
router.get("/planner", plan.view);
router.patch("/planner/settings", plan.saveSettings);
router.post("/planner/lock", plan.setLock);
router.post("/planner/automation", plan.setAutomation);
router.post("/planner/propose", plan.propose);
router.post("/planner/confirm", plan.confirm);
router.post("/planner/move", plan.move);
router.post("/planner/cancel", plan.cancel);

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
