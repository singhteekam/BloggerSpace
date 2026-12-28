// Review of everything members write outside their blogs: discussions, replies, comments and
// site reviews. A new or changed text waits in `Submission`; only an admin's decision on that
// exact revision copies it to the place the public pages read.
const mongoose = require("mongoose");
const Blog = require("../models/Blog");
const Community = require("../models/Community");
const Review = require("../models/Review");
const User = require("../models/User");
const Submission = require("../models/Submission");
const ModerationEvent = require("../models/ModerationEvent");
const { PUBLIC_STATUSES } = require("../utils/publicBlog");
const { assertPublishingOpen } = require("../utils/publishingLock");
const { pack, unpack } = require("../utils/contentHtml");
const { cleanPost, plainText, inspectText, MAX_COMMENT, MAX_POST_HTML } = require("../utils/submissionText");
const { istNow } = require("../utils/blogLifecycle");
const { revalidate } = require("../utils/revalidate");

const MAX_WAITING = 20; // per member
const HTML = { post: true, reply: true };
const oid = (v) => (mongoose.Types.ObjectId.isValid(v) ? new mongoose.Types.ObjectId(String(v)) : null);

class ModerationError extends Error {
  constructor(status, message, code = "moderation") { super(message); this.name = "ModerationError"; this.statusCode = status; this.code = code; }
}
const fail = (status, message, code) => { throw new ModerationError(status, message, code); };

// ── The text itself ──────────────────────────────────────────────────────────
function cleanInput(kind, input = {}) {
  const out = { at: new Date() };
  if (HTML[kind]) {
    out.content = cleanPost(input.content);
    if (out.content.length > MAX_POST_HTML) fail(413, "This is too large. Use smaller pictures or less text.");
    if (plainText(out.content).length < 2 && !/<img/i.test(out.content)) fail(400, "Write something first.");
  } else {
    out.content = String(input.content ?? "").replace(/\u0000/g, "").trim();
    const [min, max] = kind === "review" ? [10, 1000] : [1, MAX_COMMENT];
    if (out.content.length < min) fail(400, kind === "review" ? "Review must be at least 10 characters." : "Write something first.");
    if (out.content.length > max) fail(400, `Please stay under ${max} characters.`);
  }
  if (kind === "post") {
    out.title = String(input.title ?? "").replace(/\s+/g, " ").trim();
    out.category = String(input.category ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (out.title.length < 5 || out.title.length > 180) fail(400, "The title needs 5 to 180 characters.");
    if (!out.category) fail(400, "Choose a category.");
  }
  if (kind === "review") {
    out.rating = Math.round(Number(input.rating));
    if (!(out.rating >= 1 && out.rating <= 5)) fail(400, "Rating must be between 1 and 5.");
  }
  return out;
}
const linkReport = (kind, p) => {
  const r = inspectText([p.title, p.content].filter(Boolean).join("\n"), { html: Boolean(HTML[kind]) });
  return { links: r.links, risky: r.risky, words: [p.title, HTML[kind] ? plainText(p.content) : p.content].filter(Boolean).join(" ").slice(0, 2000) };
};
const snapshot = ({ title, category, content, rating }) => ({ title, category, content, rating });
const log = (sub, action, extra) => ModerationEvent.create({ submission: sub._id, action, revision: sub.revision, at: new Date(), ...extra });

// ── The approved copy ────────────────────────────────────────────────────────
// doc: the record that holds it · item: the copy itself · open: may readers see the place it is in?
async function locate(s) {
  if (s.kind === "review") {
    const doc = await Review.findById(s.itemId);
    return { doc, item: doc, open: true };
  }
  if (s.kind === "post" || s.kind === "reply") {
    const doc = await Community.findById(s.kind === "post" ? s.itemId : s.container);
    if (s.kind === "post") return { doc, item: doc, open: true, title: doc?.communityPostTopic };
    return { doc, item: doc?.communityPostComments.find((c) => String(c._id) === String(s.itemId)), open: doc?.communityPostStatus === "PUBLISHED", title: doc?.communityPostTopic, path: doc && `/community/${doc.communityPostId}/${doc.communityPostSlug}` };
  }
  const doc = await Blog.findById(s.container).select("slug title status comments authorDetails");
  const live = Boolean(doc) && PUBLIC_STATUSES.includes(doc.status);
  const at = { doc, title: doc?.title, path: doc && `/blogs/${doc.slug}` };
  if (s.kind === "comment") return { ...at, item: doc?.comments.find((c) => String(c._id) === String(s.itemId)), open: live };
  const parent = doc?.comments.find((c) => String(c._id) === String(s.parentItem));
  return { ...at, parent, item: parent?.commentReplies.find((r) => String(r._id) === String(s.itemId)), open: live && Boolean(parent) && !parent.hidden };
}

const readCopy = (kind, item) => {
  if (!item) return null;
  if (kind === "post") return { title: item.communityPostTopic, category: item.communityPostCategory, content: unpack(item.communityPostContent) };
  if (kind === "reply") return { content: unpack(item.replyCommunityPostContent) };
  if (kind === "commentReply") return { content: item.replyCommentContent };
  return kind === "review" ? { content: item.body, rating: item.rating } : { content: item.content };
};
const isHidden = (kind, item) => (kind === "post" ? item.communityPostStatus !== "PUBLISHED" : kind === "review" ? item.status !== "approved" : item.hidden === true);
const authorOf = (kind, item) => ({ post: item.communityPostAuthor, reply: item.replyCommunityPostAuthor, comment: item.user, commentReply: item.replyCommentUser, review: item.userId })[kind];

const slugify = (t) => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 90) || "discussion";
async function freeSlug(title) {
  const base = slugify(title);
  for (let i = 1; i < 50; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    if (!(await Community.findOne({ communityPostSlug: slug }).select("_id").lean())) return slug;
  }
  return `${base}-${Date.now()}`;
}

// Writes the reviewed text to the public place. Running it twice changes nothing more.
async function putLive(s, p) {
  const at = await locate(s);
  if (!at.open) fail(409, "The article, discussion or comment it belongs to is no longer public.", "parent_hidden");
  const now = istNow();
  if (s.kind === "post") {
    const fields = { communityPostTopic: p.title, communityPostCategory: p.category, communityPostContent: pack(p.content), communityPostStatus: "PUBLISHED", lastUpdatedAt: now };
    const doc = at.doc ?? new Community({ _id: s.itemId, communityPostSlug: await freeSlug(p.title), communityPostAuthor: s.author, communityPostComments: [] });
    Object.assign(doc, fields);
    await doc.save();
    return doc;
  }
  if (s.kind === "review") {
    const u = await User.findById(s.author).select("fullName userName").lean();
    const doc = at.doc ?? new Review({ _id: s.itemId, userId: s.author, fullName: u?.fullName ?? "Member" });
    Object.assign(doc, { fullName: u?.fullName ?? doc.fullName, userName: u?.userName ?? "", body: p.content, rating: p.rating, status: "approved", approvedAt: new Date(), rejectionReason: "" });
    await doc.save();
    return doc;
  }
  if (s.kind === "reply") {
    if (at.item) Object.assign(at.item, { replyCommunityPostContent: pack(p.content), lastUpdatedAt: now, hidden: false });
    else at.doc.communityPostComments.push({ _id: s.itemId, replyCommunityPostContent: pack(p.content), replyCommunityPostAuthor: s.author, lastUpdatedAt: now });
  } else if (s.kind === "comment") {
    if (at.item) Object.assign(at.item, { content: p.content, hidden: false });
    else at.doc.comments.push({ _id: s.itemId, content: p.content, user: s.author });
  } else if (at.item) Object.assign(at.item, { replyCommentContent: p.content, hidden: false });
  else at.parent.commentReplies.push({ _id: s.itemId, replyCommentContent: p.content, replyCommentUser: s.author });
  await at.doc.save();
  return at.doc;
}

async function setHidden(s, hidden) {
  const { doc, item } = await locate(s);
  if (!item) return null;
  if (s.kind === "post") item.communityPostStatus = hidden ? "HIDDEN" : "PUBLISHED";
  else if (s.kind === "review") item.status = hidden ? "rejected" : "approved";
  else item.hidden = hidden;
  await doc.save();
  return doc;
}

function refresh(s, doc) {
  if (s.kind === "review") return revalidate({ paths: ["/", "/reviews", "/sitemap.xml"] });
  if (s.kind === "post" || s.kind === "reply") return doc && revalidate({ paths: ["/community", `/community/${doc.communityPostId}/${doc.communityPostSlug}`, ...(s.kind === "post" ? ["/", "/sitemap.xml"] : [])] });
  return doc && revalidate({ slug: doc.slug });
}

// ── Members ──────────────────────────────────────────────────────────────────
async function activeMember(id) {
  const u = await User.findById(id).select("status userName fullName").lean();
  if (!u || u.status !== "ACTIVE") fail(403, "Your account is not active, so nothing can be posted.", "inactive");
  return u;
}

async function submit(kind, authorId, input, place = {}) {
  await activeMember(authorId);
  const pending = cleanInput(kind, input);
  const draft = { kind, author: oid(authorId), container: place.container, parentItem: place.parentItem, itemId: new mongoose.Types.ObjectId() };
  const at = kind === "post" || kind === "review" ? { open: true } : await locate(draft);
  if (!at.open) fail(404, "This discussion is not available.");
  const waiting = await Submission.find({ author: draft.author, status: "PENDING_REVIEW" }).select("kind container parentItem pending").lean();
  // A double tap or a retry after a slow answer is the same submission.
  const twin = waiting.find((w) => w.kind === kind && String(w.container ?? "") === String(draft.container ?? "") && String(w.parentItem ?? "") === String(draft.parentItem ?? "") && w.pending?.content === pending.content && w.pending?.title === pending.title);
  if (twin) return receipt(await Submission.findById(twin._id).lean());
  if (waiting.length >= MAX_WAITING) fail(429, `You already have ${MAX_WAITING} texts waiting for a decision. Please wait for those first.`);
  const now = new Date();
  const s = await Submission.create({
    ...draft, status: "PENDING_REVIEW", revision: 1, isPublic: false, pending, ...linkReport(kind, pending),
    where: { title: at.title ?? (kind === "review" ? "About BloggerSpace" : pending.title), path: at.path ?? "" },
    reported: false, reports: [], note: "", outbox: [{ event: "SUBMIT", revision: 1, first: true, at: now }], createdAt: now, updatedAt: now,
  });
  await log(s, "SUBMIT", { by: draft.author, text: snapshot(pending) });
  return receipt(s);
}

// Gives something that was public before this system existed its own record. It stays public.
async function adopt({ kind, itemId, container, parentItem }) {
  if (!Submission.KINDS.includes(kind) || !oid(itemId)) fail(400, "Unknown item.");
  const known = await Submission.findOne({ itemId: oid(itemId) }).lean();
  if (known) return known;
  const base = { kind, itemId: oid(itemId), container: oid(container) ?? undefined, parentItem: oid(parentItem) ?? undefined };
  const at = await locate(base);
  if (!at.item) fail(404, "This item does not exist any more.");
  const author = authorOf(kind, at.item);
  if (!author || !(await User.findById(author).select("_id").lean())) fail(409, "This was written by the site, not by a member.");
  const text = readCopy(kind, at.item);
  const hidden = isHidden(kind, at.item);
  const now = new Date();
  const waiting = kind === "review" && at.item.status === "pending";
  const s = await Submission.create({
    ...base, author, status: waiting ? "PENDING_REVIEW" : hidden ? "HIDDEN" : "APPROVED", revision: 1, isPublic: !hidden,
    ...(waiting ? { pending: { ...text, at: at.item.createdAt } } : {}), ...linkReport(kind, text),
    where: { title: at.title ?? "About BloggerSpace", path: at.path ?? (kind === "post" ? `/community/${at.doc.communityPostId}/${at.doc.communityPostSlug}` : "") },
    reported: false, reports: [], note: "", outbox: [], createdAt: now, updatedAt: now,
  }).catch((e) => { if (e?.code !== 11000) throw e; return Submission.findOne({ itemId: base.itemId }).lean(); });
  await log(s, "EXISTING", { note: "Was here before reviews started.", text: snapshot(text) });
  return s;
}

const statusError = () => fail(409, "This was changed in the meantime. Open it again.", "stale");

// A changed text waits as a new revision. What readers see stays as it was approved.
async function propose(authorId, id, revision, input) {
  await activeMember(authorId);
  const s = await Submission.findOne({ _id: oid(id), author: oid(authorId) }).lean();
  if (!s) fail(404, "Not found.");
  if (s.status === "HIDDEN") fail(409, "An admin has hidden this, so it cannot be changed.");
  if (s.revision !== Number(revision)) statusError();
  const pending = cleanInput(s.kind, input);
  if (!(await locate(s)).open) fail(409, "The article, discussion or comment it belongs to is no longer public.");
  const now = new Date();
  const next = await Submission.findOneAndUpdate(
    { _id: s._id, revision: s.revision, status: s.status },
    { $set: { pending, status: "PENDING_REVIEW", updatedAt: now, note: "", ...linkReport(s.kind, pending) }, $inc: { revision: 1 }, $push: { outbox: { event: "SUBMIT", revision: s.revision + 1, first: !s.isPublic, at: now } } },
    { new: true },
  ).lean();
  if (!next) statusError();
  await log(next, "EDIT", { by: s.author, text: snapshot(pending) });
  return receipt(next);
}

async function withdraw(authorId, id, revision) {
  const s = await Submission.findOne({ _id: oid(id), author: oid(authorId) }).lean();
  if (!s) fail(404, "Not found.");
  const next = await Submission.findOneAndUpdate(
    { _id: s._id, revision: Number(revision), status: { $in: ["PENDING_REVIEW", "CHANGES_REQUESTED", "REJECTED"] } },
    { $set: { status: s.isPublic ? "APPROVED" : "WITHDRAWN", updatedAt: new Date() }, $unset: { pending: 1 }, $inc: { revision: 1 } },
    { new: true },
  ).lean();
  if (!next) statusError();
  await log(next, "WITHDRAW", { by: s.author });
  return receipt(next);
}

// For a deleted account.
const withdrawAll = (authorId) => Submission.updateMany(
  { author: oid(authorId), status: { $in: ["PENDING_REVIEW", "CHANGES_REQUESTED", "REJECTED"] } },
  { $set: { status: "WITHDRAWN", updatedAt: new Date(), outbox: [], words: "", links: [], risky: false }, $unset: { pending: 1 }, $inc: { revision: 1 } },
);

async function report(userId, target, reason) {
  await activeMember(userId);
  const text = String(reason ?? "").trim().slice(0, 300);
  if (text.length < 5) fail(400, "Say in a few words what is wrong.");
  const s = await adopt(target);
  if (!s.isPublic) fail(404, "This is not public.");
  if (String(s.author) === String(userId)) fail(400, "This is your own text. You can change it under My submissions.");
  if ((s.reports ?? []).some((r) => String(r.by) === String(userId))) return { ok: true };
  if ((s.reports ?? []).length < 20) {
    const now = new Date();
    await Submission.findOneAndUpdate({ _id: s._id }, { $set: { reported: true, updatedAt: now }, $push: { reports: { by: oid(userId), reason: text, at: now }, outbox: { event: "REPORT", revision: s.revision, first: false, at: now } } });
    await log(s, "REPORT", { by: oid(userId), note: text });
  }
  return { ok: true };
}

const receipt = (s) => ({ submission: { id: s._id, kind: s.kind, status: s.status, revision: s.revision }, message: "Received. An admin reads it before others can see it." });

async function mine(authorId, page = 1) {
  const filter = { author: oid(authorId) };
  const [rows, total] = await Promise.all([Submission.find(filter).sort({ updatedAt: -1 }).skip((page - 1) * 20).limit(20).lean(), Submission.countDocuments(filter)]);
  const items = [];
  for (const s of rows) {
    // The approved copy is only read where the author needs it as the start of an edit.
    const live = s.isPublic && !s.pending ? readCopy(s.kind, (await locate(s)).item) : null;
    items.push({ id: s._id, kind: s.kind, status: s.status, revision: s.revision, isPublic: s.isPublic, where: s.where, note: s.note, updatedAt: s.updatedAt, createdAt: s.createdAt, text: s.pending ? snapshot(s.pending) : live });
  }
  return { items, total, page, pages: Math.max(1, Math.ceil(total / 20)) };
}

// ── Admin decisions ──────────────────────────────────────────────────────────
const RESULT = { approve: "APPROVED", reject: "REJECTED", changes: "CHANGES_REQUESTED", hide: "HIDDEN", restore: "APPROVED" };
const ACTION = { approve: "APPROVE", reject: "REJECT", changes: "REQUEST_CHANGES", hide: "HIDE", restore: "RESTORE", dismiss: "DISMISS_REPORT" };

async function decide(adminId, id, { action, revision, note }) {
  if (!ACTION[action]) fail(400, "Unknown decision.");
  const text = String(note ?? "").trim().slice(0, 500);
  if (["reject", "changes", "hide"].includes(action) && text.length < 5) fail(400, "Give a short reason. The author reads it.");
  const s = await Submission.findById(oid(id)).lean();
  if (!s) fail(404, "Not found.");
  if (s.revision !== Number(revision)) statusError();
  const by = oid(adminId);
  const now = new Date();
  if (action === "dismiss") {
    const next = await Submission.findOneAndUpdate({ _id: s._id }, { $set: { reported: false, updatedAt: now } }, { new: true }).lean();
    await log(s, ACTION.dismiss, { by, role: "admin", note: text });
    return next;
  }
  const waiting = s.status === "PENDING_REVIEW";
  if (["approve", "reject", "changes"].includes(action) && !waiting) statusError();
  if (action === "hide" && s.status === "HIDDEN") statusError();
  if (action === "restore" && s.status !== "HIDDEN") statusError();

  let live = s.isPublic;
  if (action === "approve" || action === "restore") {
    await assertPublishingOpen();
    const author = await User.findById(s.author).select("status").lean();
    if (author?.status !== "ACTIVE") fail(409, "The author's account is not active, so this cannot be published.", "inactive");
    const at = await locate(s);
    if (!at.open) fail(409, "The article, discussion or comment it belongs to is no longer public.", "parent_hidden");
    if (action === "restore" && !at.item) fail(409, "There is no approved text to bring back.");
    live = true;
  } else if (action === "hide") live = false;

  // Claim first, publish second: if the second step fails, the text is private, never the reverse.
  const set = { status: RESULT[action], isPublic: live, note: text, decidedBy: by, decidedAt: now, updatedAt: now, reported: action === "hide" ? false : Boolean(s.reported) };
  const next = await Submission.findOneAndUpdate(
    { _id: s._id, revision: s.revision, status: s.status },
    { $set: set, ...(action === "approve" || action === "hide" ? { $unset: { pending: 1 } } : {}), $push: { outbox: { event: ACTION[action], revision: s.revision, first: action === "approve" && !s.isPublic, at: now } } },
    { new: true },
  ).lean();
  if (!next) statusError();
  try {
    let doc = null;
    if (action === "approve") doc = await putLive(s, s.pending);
    else if (action === "hide" || action === "restore") doc = await setHidden(s, action === "hide");
    else if (s.kind === "review" && !s.isPublic) await setHidden(s, true); // the older review list shows it as rejected
    if (s.kind === "post" && doc && !next.where?.path) await Submission.findOneAndUpdate({ _id: s._id }, { $set: { where: { title: doc.communityPostTopic, path: `/community/${doc.communityPostId}/${doc.communityPostSlug}` } } });
    if (doc) refresh(s, doc);
  } catch (e) {
    await Submission.findOneAndUpdate({ _id: s._id, revision: s.revision }, { $set: { status: s.status, isPublic: s.isPublic, note: s.note, updatedAt: s.updatedAt, outbox: s.outbox ?? [], ...(s.pending ? { pending: s.pending } : {}) } });
    throw e;
  }
  await log(next, ACTION[action], { by, role: "admin", note: text });
  return next;
}

// ── Admin reading ────────────────────────────────────────────────────────────
const VIEWS = {
  waiting: { status: "PENDING_REVIEW" }, edits: { status: "PENDING_REVIEW", isPublic: true }, links: { status: "PENDING_REVIEW", risky: true },
  reported: { reported: true }, hidden: { status: "HIDDEN" }, decided: { status: { $in: ["APPROVED", "REJECTED", "CHANGES_REQUESTED"] } }, all: {},
};
const LIST_FIELDS = "kind author where status revision isPublic pending.title pending.at links risky reported note updatedAt createdAt";

// Site reviews sent before this inbox existed get their record here, so nothing waits unseen.
async function adoptOldReviews() {
  const old = await Review.find({ status: "pending" }).select("_id").limit(50).lean();
  for (const r of old) await adopt({ kind: "review", itemId: r._id }).catch(() => null); // the member is gone
}

async function counts() {
  await adoptOldReviews();
  const [waiting, edits, links, reported, hidden, comments, oldest] = await Promise.all([
    ...["waiting", "edits", "links", "reported", "hidden"].map((v) => Submission.countDocuments(VIEWS[v])),
    Submission.countDocuments({ ...VIEWS.waiting, kind: { $in: ["comment", "commentReply"] } }),
    Submission.findOne(VIEWS.waiting).sort({ updatedAt: 1 }).select("updatedAt").lean(),
  ]);
  return { waiting, edits, links, reported, hidden, comments, oldest: oldest?.updatedAt ?? null };
}

async function list({ view = "waiting", kind = "", q = "", page = 1 }) {
  const filter = { ...(VIEWS[view] ?? VIEWS.waiting) };
  const kinds = String(kind).split(",").filter((k) => Submission.KINDS.includes(k));
  if (kinds.length) filter.kind = { $in: kinds };
  const text = String(q).trim().slice(0, 80);
  if (text) {
    const like = { $regex: text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    const people = await User.find({ $or: [{ userName: like }, { fullName: like }] }).select("_id").limit(50).lean();
    filter.$or = [{ "where.title": like }, { words: like }, { author: { $in: people.map((p) => p._id) } }];
  }
  const oldestFirst = ["waiting", "edits", "links", "reported"].includes(view) || !VIEWS[view];
  const [rows, total] = await Promise.all([
    Submission.find(filter).sort({ updatedAt: oldestFirst ? 1 : -1 }).skip((page - 1) * 20).limit(20).select(LIST_FIELDS).lean(),
    Submission.countDocuments(filter),
  ]);
  const people = new Map((await User.find({ _id: { $in: rows.map((r) => r.author) } }).select("userName fullName status").lean()).map((u) => [String(u._id), u]));
  const items = rows.map((r) => ({ id: r._id, kind: r.kind, status: r.status, revision: r.revision, isEdit: r.isPublic && r.status === "PENDING_REVIEW", isPublic: r.isPublic, risky: r.risky, links: r.links?.length ?? 0, reported: r.reported, title: r.pending?.title || r.where?.title || "", at: r.updatedAt, author: person(people.get(String(r.author))) }));
  return { items, total, page, pages: Math.max(1, Math.ceil(total / 20)) };
}
const person = (u) => (u ? { userName: u.userName, fullName: u.fullName, status: u.status } : { userName: null, fullName: "Deleted member", status: "DELETED" });

async function detail(id) {
  const s = await Submission.findById(oid(id)).lean();
  if (!s) fail(404, "Not found.");
  const [at, u, events, approved, rejected, hidden, waiting] = await Promise.all([
    locate(s), User.findById(s.author).select("userName fullName status isVerified createdAt authType").lean(),
    ModerationEvent.find({ submission: s._id }).sort({ at: -1 }).limit(40).lean(),
    ...["APPROVED", "REJECTED", "HIDDEN", "PENDING_REVIEW"].map((status) => Submission.countDocuments({ author: s.author, status })),
  ]);
  const live = readCopy(s.kind, at.item);
  // Submitted markup never reaches the inbox: it gets plain text and the addresses as text.
  const show = (t) => t && { title: t.title, category: t.category, rating: t.rating, content: HTML[s.kind] ? plainText(t.content) : t.content, pictures: HTML[s.kind] ? (t.content.match(/<img\b/gi) ?? []).length : 0 };
  return {
    id: s._id, kind: s.kind, status: s.status, revision: s.revision, isPublic: s.isPublic, risky: s.risky, reported: s.reported, note: s.note, where: s.where, parentOpen: at.open,
    parent: at.parent ? at.parent.content.slice(0, 600) : null,
    proposed: show(s.pending), current: s.isPublic || s.status === "HIDDEN" ? show(live) : null, links: s.links, reports: (s.reports ?? []).map((r) => ({ reason: r.reason, at: r.at })),
    createdAt: s.createdAt, updatedAt: s.updatedAt, decidedAt: s.decidedAt,
    author: { ...person(u), id: u?._id, isVerified: u?.isVerified, joinedAt: u?.createdAt, history: { approved, rejected, hidden, waiting } },
    history: events.map((e) => ({ action: e.action, revision: e.revision, role: e.role, note: e.note, at: e.at, text: show(e.text) })),
  };
}

// Reads what is already public and names what deserves a look. It changes nothing.
async function scan() {
  const found = [];
  const check = (kind, text, html, extra) => { const r = inspectText(text, { html }); if (r.risky || r.outside) found.push({ kind, ...extra, words: r.words, links: r.links, risky: r.risky }); };
  const [posts, blogs, users] = await Promise.all([
    Community.find({ communityPostStatus: "PUBLISHED" }).limit(500).lean(),
    Blog.find({ status: { $in: PUBLIC_STATUSES }, "comments.0": { $exists: true } }).select("slug title comments").limit(500).lean(),
    User.find({ status: "ACTIVE", $or: [{ bio: { $gt: "" } }, { "socialLinks.website": { $gt: "" } }, { "socialLinks.github": { $gt: "" } }, { "socialLinks.linkedin": { $gt: "" } }] }).select("userName bio socialLinks").limit(1000).lean(),
  ]);
  for (const p of posts) {
    check("post", `${p.communityPostTopic}\n${unpack(p.communityPostContent)}`, true, { itemId: p._id, title: p.communityPostTopic });
    for (const c of p.communityPostComments ?? []) if (!c.hidden) check("reply", unpack(c.replyCommunityPostContent), true, { itemId: c._id, container: p._id, title: p.communityPostTopic });
  }
  for (const b of blogs) for (const c of b.comments) {
    if (c.hidden) continue;
    if (!c.isAdminComment) check("comment", c.content, false, { itemId: c._id, container: b._id, title: b.title });
    for (const r of c.commentReplies ?? []) if (!r.hidden && !r.isAdminReply) check("commentReply", r.replyCommentContent, false, { itemId: r._id, container: b._id, parentItem: c._id, title: b.title });
  }
  for (const u of users) check("profile", [u.bio, ...Object.values(u.socialLinks ?? {})].filter(Boolean).join("\n"), false, { title: u.userName });
  return { checked: { posts: posts.length, blogs: blogs.length, profiles: users.length }, found };
}

module.exports = { ModerationError, submit, propose, withdraw, withdrawAll, report, mine, adopt, decide, counts, list, detail, scan, locate, isHidden };
