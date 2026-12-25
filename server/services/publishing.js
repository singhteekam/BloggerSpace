// Puts approved drafts on the site, one by one, and runs the owner's confirmed plan.
// Three things have to be true for every single blog: the lock is off, a person approved
// this exact version, and the article has not changed since. The improvement queue never
// calls this file.
const mongoose = require("mongoose");
const Admin = require("../models/Admin");
const Blog = require("../models/Blog");
const ContentReview = require("../models/ContentReview");
const BlogRevision = require("../models/BlogRevision");
const ContentBulkAction = require("../models/ContentBulkAction");
const PublishingSlot = require("../models/PublishingSlot");
const EditorialSettings = require("../models/EditorialSettings");
const { unpack, hashHtml } = require("../utils/contentHtml");
const { istNow } = require("../utils/blogLifecycle");
const { isLocked, assertPublishingOpen } = require("../utils/publishingLock");
const { revalidate } = require("../utils/revalidate");
const { MINUTE, dayOf, atTime, addDays, weekday } = require("../utils/indianTime");
const { PUBLIC_STATUSES } = require("../utils/publicBlog");
const queue = require("./editorialQueue");

const MISSED = 12 * 60 * MINUTE; // an entry this late is not published on its own any more
const DEFAULTS = { locked: true, automation: false, perDay: 5, maxPerDay: 5, times: ["09:00", "11:30", "14:00", "17:00", "20:00"], weekdays: [0, 1, 2, 3, 4, 5, 6], minGap: 60, spreadCategories: true, spreadAuthors: true };
const config = (s) => ({ ...DEFAULTS, ...(s?.publishing ?? {}), locked: isLocked(s) });

const refresh = (slugs) => revalidate({ slugs, paths: ["/", "/blogs", "/adminblogs", "/sitemap.xml"], tags: ["blog-lists"] });

// The approval belongs to one exact text with its pictures. Anything else is not approved.
const visualIds = (rev) => (rev.ai?.visuals ?? []).filter((v) => v.shown).map((v) => v.id).join("|");
function approvalProblem(rev) {
  if (rev?.state !== "APPROVED" || !rev.approval?.by) return "The draft is not approved any more.";
  const hash = hashHtml(unpack(rev.content));
  if (hash !== rev.contentHash || hash !== (rev.approval.contentHash ?? rev.contentHash)) return "The text is not the one that was approved. Read and approve it again.";
  if (rev.approval.visuals && rev.approval.visuals.join("|") !== visualIds(rev)) return "The pictures are not the ones that were approved. Read and approve it again.";
  return "";
}
// Another public blog on the same address would hide one of the two.
const addressTaken = async (blog) => Boolean(await Blog.findOne({ slug: blog.slug, status: { $in: PUBLIC_STATUSES }, _id: { $ne: blog._id } }).select("_id").lean());

// Everything is read and checked again here, because a preview or plan may be days old.
async function publishOne({ blogId, revisionId, adminId }) {
  await assertPublishingOpen();
  const { shared } = require("../controllers/Admin/contentRevisionController");
  const [blog, rev] = await Promise.all([
    Blog.findById(blogId).select("blogId slug title category tags content status authorDetails contentOrigin archive reviewedBy").lean(), BlogRevision.findById(revisionId).lean(),
  ]);
  if (!(await Admin.findById(adminId).select("_id").lean())) throw new Error("The admin account behind this does not exist any more.");
  const problem = approvalProblem(rev);
  if (problem) throw new Error(problem);
  if (blog && (await addressTaken(blog))) throw new Error("Another public blog uses this address now.");
  if (!blog || rev.baseHash !== hashHtml(unpack(blog.content))) throw new Error("The blog changed after the preview.");
  const { at } = await shared.goLive({ blog, rev, adminId, note: rev.approval.note, restore: true });
  await BlogRevision.findByIdAndUpdate(rev._id, { $set: { state: "PUBLISHED", publishedAt: at } });
  await ContentReview.findOneAndUpdate({ blog: blog._id }, { $set: { improvedAt: at, reviewedAt: at, reviewedBy: new mongoose.Types.ObjectId(adminId), approval: { by: rev.approval.by, at: rev.approval.at, note: rev.approval.note, contentHash: rev.contentHash } } }, { upsert: true });
  // Published another way than planned: the plan entry is settled as well.
  await PublishingSlot.updateMany({ blog: blog._id, state: "SCHEDULED" }, { $set: { state: "PUBLISHED", finishedAt: new Date() }, $unset: { active: 1 } });
  return blog;
}

const missedBefore = (c, now = Date.now()) => new Date(Math.max(now - MISSED, +new Date(c.changedAt ?? 0)));

// Called by the scheduler. Does nothing unless the owner has unlocked publishing AND
// switched its automation on.
async function publishDue(now = Date.now()) {
  const s = await EditorialSettings.findOne({ key: "main" }).lean();
  const c = config(s);
  // A run that crashed half-way: the version itself knows whether it went live.
  for (const slot of await PublishingSlot.find({ state: "PUBLISHING", claimedAt: { $lt: new Date(now - 15 * MINUTE) } }).lean()) {
    const rev = await BlogRevision.findById(slot.revision).select("state").lean();
    await finish(slot, rev?.state === "PUBLISHED" ? {} : { error: "The site stopped while this one was being published. Nothing was made public. Plan it again." });
  }
  if (c.locked) return { publishing: "locked" };
  if (!c.automation) return { publishing: "off" };
  const today = dayOf(now);
  const doneToday = await PublishingSlot.countDocuments({ state: "PUBLISHED", finishedAt: { $gte: atTime(today, "00:00") } });
  if (doneToday >= c.maxPerDay) return { publishing: "daily limit reached" };
  // One per check, and never closer together than the owner allowed.
  const [last] = await PublishingSlot.find({ state: "PUBLISHED" }).sort({ finishedAt: -1 }).limit(1).select("finishedAt").lean();
  if (last && now - new Date(last.finishedAt) < (c.minGap - 10) * MINUTE) return { publishing: "waiting for the gap between two blogs" };
  // What came due while publishing was locked or switched off stays where it is until the
  // owner gives it a new time. Unlocking never lets a pile of old entries out.
  const due = await PublishingSlot.find({ state: "SCHEDULED", at: { $lte: new Date(now), $gt: missedBefore(c, now) } }).sort({ at: 1 }).limit(1).lean();
  let done = 0;
  for (const slot of due) {
    const mine = await PublishingSlot.findOneAndUpdate({ _id: slot._id, state: "SCHEDULED" }, { $set: { state: "PUBLISHING", claimedAt: new Date(now) } }, { new: true }).lean();
    if (!mine) continue;
    const adminId = String(slot.createdBy);
    try {
      const before = await Blog.findById(slot.blog).select("slug content status archive").lean();
      if (before && slot.redirectTo !== undefined && (before.archive?.redirectTo ?? "") !== slot.redirectTo) throw new Error("The redirect of this blog was changed after it was planned. Plan it again.");
      const blog = await publishOne({ blogId: slot.blog, revisionId: slot.revision, adminId });
      const record = await ContentBulkAction.create({
        action: "PUBLISH", state: "DONE", reason: "Published by the plan", createdBy: slot.createdBy, createdAt: istNow(), finishedAt: istNow(),
        items: [{ blog: slot.blog, slug: before.slug, redirectTo: before.archive?.redirectTo ?? "", revision: slot.revision, previousHash: hashHtml(unpack(before.content)), previousStatus: before.status, state: "DONE", error: "" }],
      });
      await finish(slot, { batch: record._id });
      refresh([blog.slug]);
      await queue.log(`Published by the plan: "${slot.title}".`, { blog: slot.blog });
      done += 1;
    } catch (error) {
      await finish(slot, { error: String(error.message).slice(0, 300) });
      await queue.log(`Not published: "${slot.title}". ${error.message}`, { level: "error", blog: slot.blog });
    }
  }
  return { publishing: `${done} of ${due.length} due`, due: due.length };
}
const finish = (slot, { error = "", batch }) =>
  PublishingSlot.findByIdAndUpdate(slot._id, { $set: { state: error ? "FAILED" : "PUBLISHED", error, finishedAt: new Date(), ...(batch ? { batch } : {}) }, $unset: { active: 1 } });

const cancelSlots = (filter, why = "") => PublishingSlot.updateMany({ ...filter, state: "SCHEDULED" }, { $set: { state: "CANCELLED", error: why, finishedAt: new Date() }, $unset: { active: 1 } });

// ── Proposal ─────────────────────────────────────────────────────────────────
// Spreads blogs over days and times. It only returns a list: nothing is stored until the
// owner confirms it. Blogs that share a topic, author or category are kept apart.
function propose(blogs, { startDate, perDay, maxPerDay, times, weekdays, minGap, spreadCategories, spreadAuthors, taken = [], now = Date.now() }) {
  const left = [...blogs];
  const items = [];
  const busy = taken.map((x) => +new Date(x.at));
  const perDayTaken = busy.reduce((m, t) => m.set(dayOf(t), (m.get(dayOf(t)) ?? 0) + 1), new Map());
  const slots = [...new Set(times)].sort();
  const limit = Math.min(perDay, maxPerDay);
  for (let d = 0, day = startDate; left.length && d < 730; d += 1, day = addDays(startDate, d)) {
    if (!weekdays.includes(weekday(day))) continue;
    let room = limit - (perDayTaken.get(day) ?? 0);
    for (const time of slots) {
      if (room <= 0 || !left.length) break;
      const at = +atTime(day, time);
      if (at < now + 10 * MINUTE || busy.some((t) => Math.abs(t - at) < minGap * MINUTE)) continue;
      const near = items.filter((x) => at - x.at <= 3 * 86400000);
      const sameDay = items.filter((x) => dayOf(x.at) === day);
      const cost = (b) => near.filter((x) => (b.similar ?? []).includes(x.slug) || (x.similar ?? []).includes(b.slug)).length * 10
        + (spreadAuthors ? sameDay.filter((x) => x.author === b.author).length * 2 : 0) + (spreadCategories ? sameDay.filter((x) => x.category === b.category).length * 3 : 0);
      let best = 0;
      left.slice(0, 40).forEach((b, i) => { if (cost(b) < cost(left[best])) best = i; });
      items.push({ ...left.splice(best, 1)[0], at });
      busy.push(at);
      room -= 1;
    }
  }
  return { items: items.map((x) => ({ ...x, at: new Date(x.at).toISOString() })), unplaced: left.length };
}

module.exports = { config, dayOf, atTime, addDays, publishOne, publishDue, cancelSlots, propose, refresh, missedBefore, approvalProblem, addressTaken, visualIds };
