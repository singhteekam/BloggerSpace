// Mounted at /api/admin/content behind adminMiddleware (see adminRoute.js).
const express = require("express");
const q = require("../../controllers/Admin/contentQualityController");
const r = require("../../controllers/Admin/contentRevisionController");

const router = express.Router();

// Overview and table
router.get("/summary", q.summary);
router.get("/articles", q.articles);
router.get("/articles/ids", q.matchingIds);
router.get("/inventory", q.inventory);
router.post("/inventory", q.inventory); // the selected blogs only
router.post("/labels/import", q.importLabels);

// Measuring (changes no article)
router.post("/analyse", q.analyse);
router.post("/analyse/compare", q.compareAll);

// Bulk archive / restore: preview → apply in batches
router.get("/bulk", q.bulkHistory);
router.post("/bulk/preview", q.bulkPreview);
router.post("/bulk/:id/apply", q.bulkApply);

// Exchange with outside editors
router.post("/export", r.exportArticles);
router.post("/import", r.importArticles);

// One article
router.get("/articles/:id", r.detail);
router.patch("/articles/:id/review", q.updateReview);
router.patch("/articles/:id/address", q.separateAddress);
router.post("/articles/:id/drafts", r.saveDraft);
router.get("/revisions/:rid", r.revision);
router.post("/revisions/:rid/approve", r.approve);
router.post("/revisions/:rid/publish", r.publish);
router.post("/revisions/:rid/rollback", r.rollback);
router.post("/revisions/:rid/discard", r.discardDraft);

module.exports = router;
