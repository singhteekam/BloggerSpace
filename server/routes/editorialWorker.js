// Mounted at /api/editorial-worker. Every route needs the ticket of a running run.
const express = require("express");
const w = require("../controllers/editorialWorkerController");
const { rateLimit } = require("../middlewares/rateLimit");

const router = express.Router();
router.use(rateLimit({ windowMs: 10 * 60 * 1000, max: 300, name: "editorial-worker" }));
router.use(w.guard);
router.post("/next", w.next);
router.post("/jobs/:id/progress", w.progress);
router.post("/jobs/:id/result", w.result);
router.post("/jobs/:id/fail", w.fail);
router.post("/finish", w.finish);

module.exports = router;
