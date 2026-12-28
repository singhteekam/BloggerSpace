// Emails about submissions. Runs inside the existing 10-minute scheduler, so nobody waits for a
// mail server and several submissions become one message. An email names what happened and links
// to our own pages. It never carries submitted text, addresses from it, or a decision note.
const mongoose = require("mongoose");
const AdminConfig = require("../models/AdminConfig");
const Submission = require("../models/Submission");
const ModerationMail = require("../models/ModerationMail");
const User = require("../models/User");
const sendEmail = require("./mailer");
const { notifyEmail } = require("../utils/notify");
const { locate } = require("./moderation");

const MIN = 60000;
const MAX_ATTEMPTS = 5;
const PER_TICK = 20;
const ALERT_GAP = 60 * MIN; // at most one "waiting for review" email an hour
const site = () => String(process.env.FRONTEND_URL || "https://www.singhteekam.in").replace(/\/$/, "");
const NAME = { post: "discussion", reply: "reply", comment: "comment", commentReply: "reply", review: "site review" };
const page = (title, text, path, label) => `<div class="content"><h2>${title}</h2><p>${text}</p><p><a class="btn" href="${site()}${path}">${label}</a></p></div>`;

const TO_AUTHOR = {
  receipt: (n) => [`Your ${n} is waiting for review`, `We received your ${n}. An admin reads it before others can see it.`],
  approved: (n) => [`Your ${n} was approved`, `The version you sent is now public.`],
  rejected: (n) => [`Your ${n} was not approved`, `You can read the reason under My submissions. If an earlier version was approved, it stays public.`],
  changes: (n) => [`Please change your ${n}`, `The admin asked for a change before it can be public. You can read the note and edit the text under My submissions.`],
  hidden: (n) => [`Your ${n} was hidden`, `An admin has hidden it from the site. You can read the reason under My submissions.`],
  restored: (n) => [`Your ${n} is visible again`, `An admin has made it public again.`],
};
const EVENTS = { SUBMIT: ["review", "receipt"], REPORT: ["report"], APPROVE: ["approved"], REJECT: ["rejected"], REQUEST_CHANGES: ["changes"], HIDE: ["hidden"], RESTORE: ["restored"] };

// Turns the events of a submission into one mail per recipient.
async function expand() {
  const subs = await Submission.find({ "outbox.at": { $exists: true } }).limit(50).lean();
  for (const s of subs) {
    for (const o of s.outbox) {
      const stamp = `${s._id}:${o.revision}:${o.event}:${new Date(o.at).getTime()}`;
      const mails = (EVENTS[o.event] ?? []).map((type) => ({ type, to: ["review", "report"].includes(type) ? undefined : s.author }));
      if (o.event === "APPROVE" && o.first && ["reply", "comment", "commentReply"].includes(s.kind)) for (const to of await participants(s)) mails.push({ type: "activity", to });
      for (const m of mails) {
        await ModerationMail.create({ key: `${stamp}:${m.type}:${m.to ?? "admin"}`, submission: s._id, type: m.type, to: m.to, revision: o.revision, state: "QUEUED", due: new Date(), attempts: 0, error: "", createdAt: new Date() })
          .catch((e) => { if (e?.code !== 11000) throw e; });
      }
      await Submission.updateOne({ _id: s._id }, { $pull: { outbox: { revision: o.revision, event: o.event, at: o.at } } });
    }
  }
}

// The people whose text was answered. Never the author of the new text.
async function participants(s) {
  const { doc, parent } = await locate(s);
  const ids = s.kind === "reply" ? [doc?.communityPostAuthor] : [doc?.authorDetails, parent && !parent.isAdminComment ? parent.user : null];
  return [...new Set(ids.filter(Boolean).map(String))].filter((id) => id !== String(s.author)).map((id) => new mongoose.Types.ObjectId(id));
}

// Whoever moves `due` first owns the mail. A lost worker frees it after 15 minutes.
const claim = (id) => ModerationMail.findOneAndUpdate(
  { _id: id, state: { $in: ["QUEUED", "WORKING"] }, due: { $lte: new Date() } },
  { $set: { state: "WORKING", due: new Date(Date.now() + 15 * MIN) }, $inc: { attempts: 1 } },
  { new: true },
).lean();
const done = (m, state) => ModerationMail.findOneAndUpdate({ _id: m._id }, { $set: { state, doneAt: new Date(), error: "" } });
const retryLater = (m, e) => ModerationMail.findOneAndUpdate({ _id: m._id }, {
  $set: m.attempts >= MAX_ATTEMPTS
    ? { state: "FAILED", error: reason(e) }
    : { state: "QUEUED", error: reason(e), due: new Date(Date.now() + 10 * MIN * 2 ** (m.attempts - 1)) },
});
// Mail servers quote addresses in their answers, so only the kind of failure is kept.
const reason = (e) => String(e?.code || e?.responseCode || "The mail server refused it").slice(0, 60);

async function alertAdmin(mails) {
  const urgent = mails.some((m) => m.type === "report");
  const config = await AdminConfig.findOne({}).select("moderationAlerts lastModerationAlertAt").lean();
  const on = config?.moderationAlerts !== false && Boolean(process.env.EMAIL);
  const last = config?.lastModerationAlertAt ? new Date(config.lastModerationAlertAt).getTime() : 0;
  if (on && !urgent && Date.now() - last < ALERT_GAP) {
    for (const m of mails) await ModerationMail.findOneAndUpdate({ _id: m._id, state: "QUEUED" }, { $set: { due: new Date(last + ALERT_GAP) } });
    return 0;
  }
  const mine = (await Promise.all(mails.map((m) => claim(m._id)))).filter(Boolean);
  if (!mine.length) return 0;
  const [waiting, reported] = await Promise.all([Submission.countDocuments({ status: "PENDING_REVIEW" }), Submission.countDocuments({ reported: true })]);
  if (!on || (!waiting && !reported)) { await Promise.all(mine.map((m) => done(m, "SKIPPED"))); return 0; } // decided meanwhile
  const parts = [waiting && `${waiting} ${waiting === 1 ? "text is" : "texts are"} waiting for your decision`, reported && `${reported} reported ${reported === 1 ? "item needs" : "items need"} a look`].filter(Boolean);
  try {
    await sendEmail(process.env.EMAIL, reported && urgent ? "Reported content on BloggerSpace" : "Submissions waiting for review", page("Review inbox", `${parts.join(" and ")}. Nothing is public before you approve it.`, "/admin/moderation", "Open the inbox"));
    await AdminConfig.findOneAndUpdate({}, { $set: { lastModerationAlertAt: new Date() } }, { upsert: true });
    await Promise.all(mine.map((m) => done(m, "SENT")));
    return 1;
  } catch (e) { await Promise.all(mine.map((m) => retryLater(m, e))); return 0; }
}

async function tellMember(queued) {
  const m = await claim(queued._id);
  if (!m) return 0;
  const s = await Submission.findById(m.submission).lean();
  const user = await User.findById(m.to).select("email status discussionEmails").lean();
  const to = notifyEmail(user);
  // Out of date: the text was changed, decided or hidden after this message was queued.
  const stale = !s || (m.type === "receipt" ? s.status !== "PENDING_REVIEW" || s.revision !== m.revision : m.type === "hidden" ? s.status !== "HIDDEN" : ["activity", "approved", "restored"].includes(m.type) ? !s.isPublic : s.revision !== m.revision);
  if (!to || user.status !== "ACTIVE" || stale || (m.type === "activity" && user.discussionEmails === false)) { await done(m, "SKIPPED"); return 0; }
  const name = NAME[s.kind] ?? "text";
  let mail;
  if (m.type === "activity") {
    const at = await locate(s);
    if (!at.open || !at.path) { await done(m, "SKIPPED"); return 0; }
    mail = [`New ${name} on BloggerSpace`, page(`New ${name}`, `Someone answered in a conversation you are part of. You can turn these emails off in your settings.`, at.path, "Read it")];
  } else {
    const [title, text] = TO_AUTHOR[m.type](name);
    mail = [title, page(title, text, "/bloggerspace/submissions", "My submissions")];
  }
  try { await sendEmail(to, mail[0], mail[1]); await done(m, "SENT"); return 1; }
  catch (e) { await retryLater(m, e); return 0; }
}

async function deliverDue() {
  await expand();
  const due = await ModerationMail.find({ state: { $in: ["QUEUED", "WORKING"] }, due: { $lte: new Date() } }).sort({ due: 1 }).limit(100).lean();
  if (!due.length) return { idle: true };
  let sent = 0;
  const alerts = due.filter((m) => !m.to);
  if (alerts.length) sent += await alertAdmin(alerts);
  // One receipt per member is enough when several texts arrived together.
  const seen = new Set();
  let tried = 0;
  for (const m of due.filter((x) => x.to)) {
    if (m.type === "receipt") {
      const k = String(m.to);
      if (seen.has(k)) { const c = await claim(m._id); if (c) await done(c, "SKIPPED"); continue; }
      seen.add(k);
    }
    if (++tried > PER_TICK) break;
    sent += await tellMember(m);
  }
  return { sent };
}

async function mailLog({ state = "", page: p = 1 } = {}) {
  const filter = ["QUEUED", "WORKING", "SENT", "SKIPPED", "FAILED"].includes(state) ? { state } : {};
  const [rows, total, failed, queued] = await Promise.all([
    ModerationMail.find(filter).sort({ createdAt: -1 }).skip((p - 1) * 20).limit(20).select("type state attempts error createdAt doneAt due submission").lean(),
    ModerationMail.countDocuments(filter), ModerationMail.countDocuments({ state: "FAILED" }), ModerationMail.countDocuments({ state: "QUEUED" }),
  ]);
  return { items: rows.map((r) => ({ ...r, id: r._id, _id: undefined })), total, page: p, pages: Math.max(1, Math.ceil(total / 20)), failed, queued, configured: Boolean(process.env.EMAIL && process.env.PASS) };
}
async function retry(id) {
  const m = await ModerationMail.findOneAndUpdate({ _id: id, state: "FAILED" }, { $set: { state: "QUEUED", attempts: 0, due: new Date(), error: "" } }, { new: true });
  return Boolean(m);
}

module.exports = { deliverDue, mailLog, retry };
