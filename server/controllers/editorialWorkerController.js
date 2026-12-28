// /api/editorial-worker — the only door for the Claude cloud task. A caller needs the
// ticket of a running run, and can do five things: take the next job of that run, report
// progress, hand in a proposal, report a failure, finish. There is no route here that
// publishes, restores, archives, lists articles or reads people's data.
const Blog = require("../models/Blog");
const ContentReview = require("../models/ContentReview");
const EditorialJob = require("../models/EditorialJob");
const EditorialRun = require("../models/EditorialRun");
const queue = require("../services/editorialQueue");
const topicWork = require("../services/topicWork");
const { readDraft, text, list } = require("../services/draftIntake");
const { ACTIONS, CHOICES, FLAGS, OUTCOMES, PRESETS } = require("../utils/editorialRules");
const { unpack, hashHtml } = require("../utils/contentHtml");
const { analyseArticle } = require("../utils/contentAnalysis");
const { PUBLIC_STATUSES } = require("../utils/publicBlog");
const { shared } = require("./Admin/contentRevisionController");

const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ error: "newer_revision", message: "Another version was saved at the same moment. Send the result once more." });
    console.error("editorial worker failed:", error);
    res.status(500).json({ error: "worker_failed", message: "Something went wrong on the site. Try once more, then report the article as failed." });
  }
};

exports.guard = async (req, res, next) => {
  try {
    const run = await queue.findRun(req.get("x-editorial-ticket"));
    if (!run) return res.status(401).json({ error: "ticket_invalid", message: "This ticket is not valid any more. Stop the run." });
    await queue.touch(run);
    req.run = run;
    next();
  } catch (error) {
    next(error);
  }
};

// Hands out a job and notes its size for the cost figures.
async function give(res, run, job, body, extra = {}) {
  const bytes = Buffer.byteLength(JSON.stringify(body), "utf8");
  await Promise.all([EditorialJob.findByIdAndUpdate(job._id, { $set: { bytesOut: bytes, ...extra } }), EditorialRun.findByIdAndUpdate(run._id, { $inc: { bytesOut: bytes } })]);
  return res.json({ job: body });
}
const pendingDraft = (all) => all.find((r) => ["DRAFT", "APPROVED"].includes(r.state));

exports.next = wrap(async (req, res) => {
  // An article that cannot be worked on is closed and the next one is taken.
  for (let i = 0; i < 20; i += 1) {
    // Read again on each round, because the number of taken articles changes.
    const run = await EditorialRun.findById(req.run._id).lean();
    const job = run?.active ? await queue.claim(run) : null;
    if (!job) return res.json({ job: null, message: "No more articles in this run. Call finish." });
    if (queue.isTopicJob(job)) {
      const body = await topicWork.payload(job);
      if (body) return give(res, run, job, body);
      await EditorialJob.findOneAndUpdate({ _id: job._id }, { $set: { state: "CANCELLED", error: "The topic no longer exists.", finishedAt: new Date() }, $unset: { active: 1, leaseUntil: 1 } });
      await EditorialRun.findByIdAndUpdate(run._id, { $inc: { claimed: -1, skipped: 1 } });
      continue;
    }
    const blog = await Blog.findById(job.blog).select("slug title category tags content status createdAt").lean();
    const all = blog ? await shared.loadRevisions(blog._id) : [];
    const draft = pendingDraft(all);
    // Saved by an earlier try whose last step was lost: closed now, not written again.
    const saved = all.find((r) => String(r.ai?.job) === String(job._id) && r.version > (job.queuedVersion ?? 0));
    if (saved) { await queue.finishJob(run, job, { outcome: saved.ai.outcome, revision: saved._id, status: statusFor(saved.ai), note: saved.note, mergeWith: saved.ai.mergeWith }); continue; }
    // A person saved or approved something after this was queued: leave their work alone.
    const byPerson = all.some((r) => r.version > (job.queuedVersion ?? 0) && r.state !== "SNAPSHOT" && r.source !== "AI_WORKER");
    if (!blog || draft?.state === "APPROVED" || byPerson) {
      await EditorialJob.findOneAndUpdate({ _id: job._id }, { $set: { state: "CANCELLED", error: blog ? "Someone worked on this article after it was queued." : "The article no longer exists.", finishedAt: new Date() }, $unset: { active: 1, leaseUntil: 1 } });
      await EditorialRun.findByIdAndUpdate(req.run._id, { $inc: { claimed: -1, skipped: 1 } });
      if (blog) await queue.setStatus(blog._id, draft?.state === "APPROVED" ? "APPROVED" : "READY_FOR_REVIEW");
      continue;
    }
    const live = unpack(blog.content);
    const useDraft = draft && job.action !== "REGENERATE" && job.action !== "IMPROVE";
    const html = useDraft ? unpack(draft.content) : live;
    const [review, open] = await Promise.all([
      ContentReview.findOne({ blog: blog._id }).lean(),
      Blog.find({ status: { $in: PUBLIC_STATUSES } }).select("slug title").lean(),
    ]);
    const s = analyseArticle({ html, title: blog.title, category: blog.category });
    const o = job.options ?? {};
    // Only what the work needs. No author name, no e-mail, no comments, no statistics.
    return give(res, run, job, {
        id: String(job._id),
        kind: "IMPROVE",
        task: ACTIONS[job.action][1],
        action: job.action,
        ...(job.action === "PARAGRAPH" ? { paragraph: job.paragraph } : {}),
        settings: {
          ...Object.fromEntries(Object.keys(CHOICES).map((k) => [k, CHOICES[k][o[k]] ?? Object.values(CHOICES[k])[0]])),
          ...(o.lengthTarget ? { lengthTargetWords: o.lengthTarget } : {}),
          wanted: Object.keys(FLAGS).filter((k) => o[k]).map((k) => FLAGS[k][0]),
          notWanted: Object.keys(FLAGS).filter((k) => !o[k]).map((k) => FLAGS[k][0]),
        },
        ownerNote: o.note ?? "",
        article: { slug: blog.slug, title: useDraft ? draft.title : blog.title, category: blog.category ?? "", tags: blog.tags ?? [], firstPublished: blog.createdAt, words: s.words, html },
        knownIssues: s.issues.map((x) => x.detail || x.code),
        editorNotes: list([...(review?.notes ?? [])].reverse(), 5).map((n) => text(n.text, 400)),
        ...(review?.editorial?.note && job.action !== "IMPROVE" ? { lastReview: review.editorial.note } : {}),
        similarArticles: list(review?.signals?.similar, 5).map((x) => ({ slug: x.slug, title: x.title, sharesText: x.kind === "TEXT" })),
        publicArticles: open.filter((b) => b.slug !== blog.slug).slice(0, 80).map((b) => ({ slug: b.slug, title: b.title })),
    }, { baseHash: hashHtml(live), baseVersion: all[0]?.version ?? 0 });
  }
  res.json({ job: null, message: "No more articles in this run. Call finish." });
});

async function ownJob(req, res) {
  const job = /^[0-9a-f]{24}$/i.test(req.params.id) ? await EditorialJob.findOne({ _id: req.params.id, run: req.run._id }).lean() : null;
  if (!job) res.status(404).json({ error: "job_not_found", message: "This article does not belong to this run." });
  return job;
}

exports.progress = wrap(async (req, res) => {
  const job = await ownJob(req, res);
  if (!job) return;
  if (job.state !== "IN_PROGRESS") return res.status(409).json({ error: "job_closed", message: "This article is already closed. Take the next one." });
  await EditorialJob.findByIdAndUpdate(job._id, { $set: { stage: text(req.body?.stage, 60), leaseUntil: queue.later(queue.LEASE) } });
  res.json({ message: "Noted." });
});

const MAX_REJECTED = 4;
// A clean report still says what a machine cannot settle, so it is not "ready" then.
const statusFor = (ai) => (ai.outcome !== "IMPROVED" ? OUTCOMES[ai.outcome].status
  : ai.claims?.some((c) => c.status === "HIGH_STAKES") ? "TECHNICAL_REVIEW"
    : ai.concerns?.length || ai.checks?.some((c) => c.method === "NOT_RUN") ? "AI_IMPROVED" : "READY_FOR_REVIEW");
exports.result = wrap(async (req, res) => {
  const job = await ownJob(req, res);
  if (!job) return;
  // The same answer again, for example after a lost connection, changes nothing.
  if (job.state === "DONE") return res.json({ message: "Already saved.", status: "saved" });
  if (job.state !== "IN_PROGRESS") return res.status(409).json({ error: "job_closed", message: "This article is already closed. Take the next one." });

  const b = req.body ?? {};
  void EditorialRun.findByIdAndUpdate(req.run._id, { $inc: { bytesIn: Number(req.get("content-length")) || 0 } }).exec();
  const rule = OUTCOMES[b.outcome];
  const errors = [];
  const refuse = async (messages) => {
    const rejected = job.rejected + 1;
    if (rejected >= MAX_REJECTED) {
      await queue.releaseJob(job, `The draft did not pass the checks: ${messages[0]}`);
      await EditorialRun.findByIdAndUpdate(req.run._id, { $inc: { failed: 1 } });
      return res.status(422).json({ error: "rejected", errors: messages, retry: false, message: "Closed after four tries. Take the next article." });
    }
    await EditorialJob.findByIdAndUpdate(job._id, { $set: { rejected, stage: "Correcting", leaseUntil: queue.later(queue.LEASE) } });
    return res.status(422).json({ error: "rejected", errors: messages, retry: true, message: "Correct these points and send the result again." });
  };
  const lastTry = job.rejected + 1 >= MAX_REJECTED - 1; // the third and fourth try
  if (queue.isTopicJob(job)) {
    const r = await topicWork.accept(job, b, { lastTry });
    if (r.gone) { await queue.releaseJob({ ...job, attempts: 99 }, "The topic no longer exists."); return res.status(409).json({ error: "job_closed", message: "This topic was removed. Take the next one." }); }
    if (r.errors) return refuse(r.errors);
    const done = await queue.finishJob(req.run, job, r);
    return res.json({ message: r.revision ? "Saved as a private draft." : "Saved.", status: "saved", closed: Boolean(done) });
  }
  if (!rule) return refuse([`outcome must be one of ${Object.keys(OUTCOMES).join(", ")}.`]);

  const blog = await Blog.findById(job.blog).select("slug title category tags content status authorDetails contentOrigin").lean();
  const all = blog ? await shared.loadRevisions(blog._id) : [];
  const live = blog ? unpack(blog.content) : "";
  // A person's newer work always wins over the worker's.
  const own = all.find((r) => String(r.ai?.job) === String(job._id) && r.version > job.baseVersion);
  if (own) {
    // This very job saved its draft already and only its last step was lost.
    await queue.finishJob(req.run, job, { outcome: own.ai.outcome, revision: own._id, status: statusFor(own.ai), note: own.note, mergeWith: own.ai.mergeWith });
    return res.json({ message: "Already saved.", status: "saved" });
  }
  const newer = all.find((r) => r.version > job.baseVersion && r.state !== "SNAPSHOT");
  if (!blog || hashHtml(live) !== job.baseHash || newer) {
    await queue.releaseJob({ ...job, attempts: 99 }, newer ? "Someone saved a newer version while the worker was writing, so its draft was not used." : "The article changed while the worker was writing.");
    if (newer) await queue.setStatus(job.blog, "READY_FOR_REVIEW", { note: "Edited by hand" });
    await EditorialRun.findByIdAndUpdate(req.run._id, { $inc: { failed: 1 } });
    return res.status(409).json({ error: "article_changed", retry: false, message: "The article was edited by a person meanwhile. Take the next article." });
  }

  let note = text(b.summary, 1000);
  if (note.length < 20) errors.push("summary must say in one to three sentences what was done and why.");
  const mergeWith = text(b.mergeWith, 250);
  if (["MERGE", "DUPLICATE"].includes(b.outcome)) {
    if (!mergeWith || mergeWith === blog.slug || !(await Blog.findOne({ slug: mergeWith }).select("_id").lean())) errors.push("mergeWith must be the slug of the stronger article, taken from similarArticles or publicArticles.");
  }

  let saved = null;
  let ai = { outcome: b.outcome };
  const hasText = [b.markdown, b.html].some((x) => typeof x === "string" && x.trim());
  if (rule.draft === true && !hasText) errors.push("markdown is missing.");
  if (hasText && rule.draft) {
    const d = await readDraft(b, { blog, live, options: job.options, action: job.action, lastTry });
    errors.push(...d.errors);
    if (d.hash === job.baseHash) errors.push("Nothing changed.");
    if (!d.ai?.changes.length) errors.push("changes must list what was changed and why.");
    if (errors.length) return refuse(errors);

    const info = queue.presetInfo(await queue.settings(), job.preset);
    ai = {
      job: job._id, action: job.action, preset: job.preset, aiModel: info.model || PRESETS[job.preset].model, effort: info.effort,
      wordsBefore: analyseArticle({ html: live }).words, outcome: b.outcome, mergeWith, ...d.ai,
    };
    saved = await shared.addDraft({
      blog, all, adminId: String(job.requestedBy ?? "0".repeat(24)), title: d.title, category: blog.category, tags: shared.cleanTags(b.tags, blog.tags),
      html: d.html, note, aiAssisted: true, source: "AI_WORKER", ai,
    });
  }
  if (!saved && b.outcome === "AUTHOR_CONFIRMATION") {
    // No draft was written, because it would have stayed generic. The questions are the result.
    const ask = list(b.authorQuestions, 10).map((q) => text(q, 300)).filter(Boolean);
    if (!ask.length) errors.push("authorQuestions must list what only the author can give.");
    note = `${note} Questions for the author: ${ask.join(" ")}`.slice(0, 2000);
  }
  if (errors.length) return refuse(errors);

  const status = saved ? statusFor(ai) : rule.status;
  const closed = await queue.finishJob(req.run, job, { outcome: b.outcome, revision: saved?._id, status, note, mergeWith });
  res.json({ message: saved ? "Saved as a private draft." : "Saved.", status: "saved", closed: Boolean(closed) });
});

exports.fail = wrap(async (req, res) => {
  const job = await ownJob(req, res);
  if (!job) return;
  if (job.state !== "IN_PROGRESS") return res.status(409).json({ error: "job_closed", message: "This article is already closed. Take the next one." });
  await queue.releaseJob(job, text(req.body?.reason, 300) || "The worker gave no reason.");
  await EditorialRun.findByIdAndUpdate(req.run._id, { $inc: { failed: 1 } });
  res.json({ message: "Noted. Take the next article." });
});

exports.finish = wrap(async (req, res) => {
  await queue.closeRun(req.run, { state: "FINISHED", summary: text(req.body?.summary, 600) });
  const run = await EditorialRun.findById(req.run._id).lean();
  await queue.log(run?.trigger === "TEST" ? "Connection test passed: Claude started and reached the site." : `Run finished: ${run?.done ?? 0} done, ${run?.drafts ?? 0} drafts saved, ${run?.failed ?? 0} failed.`);
  res.json({ message: "Run closed. Stop now." });
});
