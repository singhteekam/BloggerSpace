// /api/editorial-worker — the only door for the Claude cloud task. A caller needs the
// ticket of a running run, and can do five things: take the next article of that run,
// report progress, hand in a proposal, report a failure, finish. There is no route here
// that publishes, restores, archives, lists articles or reads people's data.
const Blog = require("../models/Blog");
const ContentReview = require("../models/ContentReview");
const EditorialJob = require("../models/EditorialJob");
const EditorialRun = require("../models/EditorialRun");
const queue = require("../services/editorialQueue");
const { ACTIONS, CHOICES, FLAGS, OUTCOMES, checkStyle, PRESETS } = require("../utils/editorialRules");
const { MAX_HTML_BYTES, unpack, hashHtml, sanitizeArticle, markdownToHtml } = require("../utils/contentHtml");
const { analyseArticle } = require("../utils/contentAnalysis");
const { PUBLIC_STATUSES } = require("../utils/publicBlog");
const { checkBlogDuplicate } = require("../utils/checkBlogDuplicate");
const { shared } = require("./Admin/contentRevisionController");

const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    if (error?.code === 11000) return res.status(409).json({ error: "newer_revision", message: "Someone saved a version at the same moment. Report this article as failed." });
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

const pendingDraft = (all) => all.find((r) => ["DRAFT", "APPROVED"].includes(r.state));

exports.next = wrap(async (req, res) => {
  // An article that cannot be worked on is closed and the next one is taken.
  for (let i = 0; i < 20; i += 1) {
    // Read again on each round, because the number of taken articles changes.
    const run = await EditorialRun.findById(req.run._id).lean();
    const job = run?.active ? await queue.claim(run) : null;
    if (!job) return res.json({ job: null, message: "No more articles in this run. Call finish." });
    const blog = await Blog.findById(job.blog).select("slug title category tags content status createdAt").lean();
    const all = blog ? await shared.loadRevisions(blog._id) : [];
    const draft = pendingDraft(all);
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
    await EditorialJob.findByIdAndUpdate(job._id, { $set: { baseHash: hashHtml(live), baseVersion: all[0]?.version ?? 0 } });

    const [review, open] = await Promise.all([
      ContentReview.findOne({ blog: blog._id }).lean(),
      Blog.find({ status: { $in: PUBLIC_STATUSES } }).select("slug title").lean(),
    ]);
    const s = analyseArticle({ html, title: blog.title, category: blog.category });
    const o = job.options ?? {};
    // Only what the work needs. No author name, no e-mail, no comments, no statistics.
    return res.json({
      job: {
        id: String(job._id),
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
      },
    });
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
exports.result = wrap(async (req, res) => {
  const job = await ownJob(req, res);
  if (!job) return;
  // The same answer again, for example after a lost connection, changes nothing.
  if (job.state === "DONE") return res.json({ message: "Already saved.", status: "saved" });
  if (job.state !== "IN_PROGRESS") return res.status(409).json({ error: "job_closed", message: "This article is already closed. Take the next one." });

  const b = req.body ?? {};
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
  if (!rule) return refuse([`outcome must be one of ${Object.keys(OUTCOMES).join(", ")}.`]);

  const blog = await Blog.findById(job.blog).select("slug title category tags content status authorDetails contentOrigin").lean();
  const all = blog ? await shared.loadRevisions(blog._id) : [];
  const live = blog ? unpack(blog.content) : "";
  // A person's newer work always wins over the worker's.
  const newer = all.find((r) => r.version > job.baseVersion && r.state !== "SNAPSHOT");
  if (!blog || hashHtml(live) !== job.baseHash || newer) {
    await queue.releaseJob({ ...job, attempts: 99 }, newer ? "Someone saved a newer version while the worker was writing, so its draft was not used." : "The article changed while the worker was writing.");
    if (newer) await queue.setStatus(job.blog, "READY_FOR_REVIEW", { note: "Edited by hand" });
    await EditorialRun.findByIdAndUpdate(req.run._id, { $inc: { failed: 1 } });
    return res.status(409).json({ error: "article_changed", retry: false, message: "The article was edited by a person meanwhile. Take the next article." });
  }

  const note = text(b.summary, 1000);
  if (note.length < 20) errors.push("summary must say in one to three sentences what was done and why.");
  const mergeWith = text(b.mergeWith, 250);
  if (["MERGE", "DUPLICATE"].includes(b.outcome)) {
    if (!mergeWith || mergeWith === blog.slug || !(await Blog.findOne({ slug: mergeWith }).select("_id").lean())) errors.push("mergeWith must be the slug of the stronger article, taken from similarArticles or publicArticles.");
  }

  let saved = null;
  const hasText = typeof b.markdown === "string" && b.markdown.trim() ? "markdown" : typeof b.html === "string" && b.html.trim() ? "html" : null;
  if (rule.draft === true && !hasText) errors.push("markdown is missing.");
  if (hasText && rule.draft) {
    const raw = hasText === "markdown" ? await markdownToHtml(b.markdown) : b.html;
    if (Buffer.byteLength(raw, "utf8") > MAX_HTML_BYTES) return refuse(["The article is larger than 600 KB."]);
    const { html, removed } = sanitizeArticle(raw);
    const check = shared.checkDraft(html, { removed, before: analyseArticle({ html: live }) });
    errors.push(...check.errors, ...checkStyle(html, live, job.action));
    if (hashHtml(html) === job.baseHash) errors.push("Nothing changed.");
    const title = text(b.title, 200) || blog.title;
    const dup = await checkBlogDuplicate(Blog, { title, excludeId: blog._id, original: blog });
    if (dup) errors.push(dup);
    const lost = removed.filter((r) => !["html", "head", "body", "meta", "title", "style"].includes(r.tag));
    if (lost.length) errors.push(`These tags were not escaped or are not allowed: ${lost.map((r) => `<${r.tag}>`).join(", ")}. Put sample markup inside code.`);
    const open = new Set((await Blog.find({ status: { $in: PUBLIC_STATUSES } }).select("slug").lean()).map((x) => x.slug));
    const dead = check.links.filter((l) => l !== blog.slug && !open.has(l) && /-/.test(l));
    if (dead.length) errors.push(`Links to articles that are not public: ${dead.slice(0, 5).join(", ")}. Use only slugs from publicArticles.`);
    if (list(b.changes, 1).length === 0) errors.push("changes must list what was changed and why.");
    if (errors.length) return refuse(errors);

    const info = queue.presetInfo(await queue.settings(), job.preset);
    const httpUrl = (u) => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.href.slice(0, 500) : ""; } catch { return ""; } };
    saved = await shared.addDraft({
      blog, all, adminId: String(job.requestedBy ?? "0".repeat(24)), title, category: blog.category, tags: shared.cleanTags(b.tags, blog.tags),
      html, note, aiAssisted: true, source: "AI_WORKER",
      ai: {
        job: job._id, action: job.action, preset: job.preset, aiModel: info.model || PRESETS[job.preset].model, effort: info.effort, reportedModel: text(b.model, 60),
        wordsBefore: analyseArticle({ html: live }).words, wordsAfter: check.words, outcome: b.outcome,
        seoTitle: text(b.seoTitle, 120), metaDescription: text(b.metaDescription, 320),
        internalLinks: list(b.internalLinks, 10).map((x) => text(x, 250)).filter((x) => open.has(x)),
        changes: list(b.changes, 25).map((c) => ({ what: text(c?.what, 400), why: text(c?.why, 400) })).filter((c) => c.what),
        checks: list(b.checks, 40).map((c) => ({ what: text(c?.what, 300), result: text(c?.result, 400), method: ["RUN", "DOCS", "NOT_RUN"].includes(c?.method) ? c.method : "NOT_RUN" })).filter((c) => c.what),
        sources: list(b.sources, 20).map((c) => ({ title: text(c?.title, 200), url: httpUrl(c?.url) })).filter((c) => c.url),
        quality: list(b.quality, 12).map((c) => ({ aspect: text(c?.aspect, 60), note: text(c?.note, 400) })).filter((c) => c.aspect && c.note),
        concerns: list(b.concerns, 15).map((c) => text(c, 400)).filter(Boolean),
        authorQuestions: list(b.authorQuestions, 10).map((c) => text(c, 400)).filter(Boolean),
        mergeWith, warnings: check.warnings.slice(0, 15),
      },
    });
  }
  if (errors.length) return refuse(errors);

  // A clean report still says what a machine cannot settle, so it is not "ready" then.
  const status = b.outcome === "IMPROVED" && saved && (list(b.concerns, 1).length || list(b.checks, 40).some((c) => c?.method === "NOT_RUN")) ? "AI_IMPROVED" : rule.status;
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
