// Test harness: the REAL routers, middlewares and controllers over an in-memory
// data set. It never loads .env, never opens a database connection and never sends
// email or network requests — every record below is synthetic.
// Production runs Node 22. Newer Node removed SlowBuffer, which an old transitive
// dependency of jsonwebtoken still reads at load time; tests only need it to exist.
const nodeBuffer = require("buffer");
if (!nodeBuffer.SlowBuffer) nodeBuffer.SlowBuffer = nodeBuffer.Buffer;

const path = require("path");
const http = require("http");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const pako = require("pako");

// No database exists here: never create collections or indexes, never buffer commands.
mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);
mongoose.set("bufferCommands", false);
mongoose.Model.init = async () => {};
mongoose.Model.createCollection = async () => {};

const ROOT = path.join(__dirname, "..", "..");

Object.assign(process.env, {
  CURRENT_JWT_SECRET: "test-only-secret",
  JWT_SECRET: "test-only-legacy-secret",
  FRONTEND_URL: "https://frontend.test",
  BACKEND_URL: "https://backend.test",
  EMAIL: "admin-inbox@example.test",
  ADMIN_NOTIFICATION_EMAIL: "admin-inbox@example.test",
});
for (const k of ["MONGODB_URI", "REVALIDATE_SECRET", "GOOGLE_GENAI_API_KEY", "SHEET_ID"]) delete process.env[k];

// ── Side effects are replaced BEFORE any controller is loaded ────────────────
const sideEffects = { emails: [], revalidations: [] };
function stubModule(relative, exports) {
  const file = require.resolve(path.join(ROOT, relative));
  require.cache[file] = { id: file, filename: file, loaded: true, exports };
}
stubModule("services/mailer.js", async (to, subject, html) => { if (sideEffects.mailDown) throw Object.assign(new Error("mock outage for " + to), { code: "ETIMEDOUT" }); sideEffects.emails.push({ to, subject, html }); });
stubModule("services/passportAuth.js", { authenticate: () => (_req, _res, next) => next() });
stubModule("utils/revalidate.js", { revalidate: (p) => { sideEffects.revalidations.push(p); } });
const quiet = () => {};
stubModule("utils/Logging/logs.js", { info: quiet, debug: quiet, error: quiet, warn: quiet });
console.log = quiet;
console.debug = quiet;
if (!process.env.TEST_VERBOSE) console.error = quiet;

// ── Minimal in-memory collections ────────────────────────────────────────────
const db = new Map(); // model name → array of plain records
const rows = (Model) => { if (!db.has(Model.modelName)) db.set(Model.modelName, []); return db.get(Model.modelName); };
const same = (a, b) => (a == null || b == null ? a == b : a.toString() === b.toString()); // eslint-disable-line eqeqeq

function valueAt(obj, dotted) {
  return dotted.split(".").reduce((v, k) => {
    if (Array.isArray(v)) return v.map((x) => x?.[k]);
    return v?.[k];
  }, obj);
}
function test(value, cond) {
  const any = (fn) => (Array.isArray(value) ? value.some(fn) : fn(value));
  if (cond instanceof RegExp) return any((v) => cond.test(v ?? ""));
  if (cond && typeof cond === "object" && !(cond instanceof mongoose.Types.ObjectId) && !(cond instanceof Date)) {
    return Object.entries(cond).every(([op, arg]) => {
      if (op === "$in") return any((v) => arg.some((a) => same(a, v)));
      if (op === "$nin") return !any((v) => arg.some((a) => same(a, v)));
      if (op === "$ne") return !any((v) => same(v, arg));
      if (op === "$gt") return any((v) => v != null && v > arg);
      if (op === "$gte") return any((v) => v != null && v >= arg);
      if (op === "$lt") return any((v) => v != null && v < arg);
      if (op === "$lte") return any((v) => v != null && v <= arg);
      if (op === "$exists") return (value !== undefined) === arg;
      if (op === "$regex") return any((v) => new RegExp(arg, cond.$options).test(v ?? ""));
      if (op === "$options") return true;
      throw new Error("fake db: unsupported operator " + op);
    });
  }
  return any((v) => same(v, cond));
}
function matches(doc, filter = {}) {
  return Object.entries(filter).every(([k, cond]) =>
    k === "$and" ? cond.every((f) => matches(doc, f)) :
    k === "$or" ? cond.some((f) => matches(doc, f)) : test(valueAt(doc, k), cond));
}
function project(doc, select) {
  if (!select || typeof select !== "string") return doc;
  const all = select.split(/\s+/).filter(Boolean);
  // "+x" only adds a hidden field to the default ones. MongoDB refuses "x" together with "x.y".
  const keys = all.filter((k) => !k.startsWith("+"));
  const plain = all.map((k) => k.replace(/^\+/, ""));
  const clash = plain.find((k) => plain.some((other) => other.startsWith(k + ".")));
  if (clash) throw new Error(`Path collision at ${clash}`);
  if (!keys.length) return doc;
  if (keys.every((k) => k.startsWith("-"))) {
    const out = { ...doc };
    for (const k of keys) delete out[k.slice(1)];
    return out;
  }
  const out = keys.includes("-_id") ? {} : { _id: doc._id };
  for (const k of keys) {
    const [head, ...rest] = k.split(".");
    if (!rest.length) { if (doc[k] !== undefined) out[k] = doc[k]; } else if (Array.isArray(doc[head]) && typeof doc[head][0] === "object") doc[head].forEach((d, i) => { ((out[head] ??= [])[i] ??= {})[rest.join(".")] = valueAt(d, rest.join(".")); }); else if (Array.isArray(doc[head])) out[head] = []; else if (doc[head] != null) (out[head] ??= {})[rest.join(".")] = valueAt(doc[head], rest.join("."));
  }
  return out;
}
function populateRef(id, select) {
  if (id == null) return id;
  const User = mongoose.model("users");
  const u = rows(User).find((r) => same(r._id, id));
  return u ? project(structuredCloneSafe(u), select) : null;
}
const structuredCloneSafe = (v) => {
  if (v == null || typeof v !== "object" || v instanceof mongoose.Types.ObjectId || v instanceof Date) return v;
  if (Array.isArray(v)) return v.map(structuredCloneSafe);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, structuredCloneSafe(x)]));
};
function applyPopulate(doc, where, select) {
  const [head, ...rest] = where.split(".");
  if (doc == null || doc[head] === undefined) return;
  if (!rest.length) {
    if (doc[head] instanceof mongoose.Types.ObjectId) doc[head] = populateRef(doc[head], select);
    return;
  }
  const next = doc[head];
  (Array.isArray(next) ? next : [next]).forEach((d) => applyPopulate(d, rest.join("."), select));
}

const inOrder = (list, order) => [...list].sort((a, b) => {
  for (const [key, dir] of Object.entries(order)) if (a[key] > b[key] || a[key] < b[key]) return (a[key] > b[key] ? 1 : -1) * dir;
  return 0;
});
// Unique indexes. Partial ones: at most one record with active: true (per article for jobs).
const UNIQUE = { EditorialBatch: ["slotId"], BlogRevision: ["blog", "version"], ModerationMail: ["key"], Submission: ["itemId"] };
const UNIQUE_ACTIVE = { EditorialJob: "blog", EditorialRun: "active", PublishingSlot: "blog" };
function assertUnique(Model, doc) {
  const key = UNIQUE_ACTIVE[Model.modelName];
  const all = UNIQUE[Model.modelName];
  if (all && all.every((k) => doc[k] !== undefined) && rows(Model).some((d) => !same(d._id, doc._id) && all.every((k) => same(d[k], doc[k])))) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
  if (key && doc.active === true && rows(Model).some((d) => d !== doc && d.active === true && same(d[key], doc[key]))) throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
}

class FakeQuery {
  constructor(Model, filter, one) { Object.assign(this, { Model, filter, one, pops: [], n: Infinity, k: 0 }); }
  select(s) { this.sel = s; return this; }
  sort(s) { this.order = s; return this; }
  skip(k) { this.k = k; return this; }
  limit(n) { this.n = n; return this; }
  populate(p, s) { this.pops.push([p, s]); return this; }
  lean() { this.isLean = true; return this; }
  async exec() {
    let list = rows(this.Model).filter((d) => matches(d, this.filter));
    if (this.order) {
      list = inOrder(list, this.order);
    }
    list = list.slice(this.k, this.k + this.n);
    if (this.one) list = list.slice(0, 1);
    const out = list.map((raw) => {
      // A real document saves only what changed. This one is stored whole, so it is loaded whole.
      const whole = !this.isLean && this.Model.modelName === "Blog";
      const doc = whole ? structuredCloneSafe(raw) : project(structuredCloneSafe(raw), this.sel);
      if (this.isLean) { this.pops.forEach(([p, s]) => applyPopulate(doc, p, s)); return doc; }
      const hydrated = this.Model.hydrate(doc);
      // Populated paths on hydrated documents, restricted to the selected fields.
      this.pops.forEach(([p, s]) => {
        const ref = hydrated.get(p);
        if (ref instanceof mongoose.Types.ObjectId) {
          const u = populateRef(ref, s);
          hydrated.$set(p, u ? mongoose.model("users").hydrate(u) : null);
        }
      });
      return hydrated;
    });
    return this.one ? out[0] ?? null : out;
  }
  then(a, b) { return this.exec().then(a, b); }
  catch(b) { return this.exec().catch(b); }
}

function applyUpdate(doc, update) {
  const set = (d, k, v) => {
    const parts = k.split("."); const last = parts.pop();
    parts.reduce((o, p) => (o[p] ??= {}), d)[last] = v;
  };
  const ops = Object.keys(update).some((k) => k.startsWith("$")) ? update : { $set: update };
  for (const [op, fields] of Object.entries(ops)) {
    for (const [k, v] of Object.entries(fields)) {
      if (k.includes("$[]")) { continue; }
      if (op === "$set") set(doc, k, v);
      else if (op === "$unset") delete doc[k];
      else if (op === "$push") (doc[k] ??= []).push(...(v?.$each ?? [v]));
      else if (op === "$pull") doc[k] = (doc[k] ?? []).filter((x) => !matches(x, v));
      else if (op === "$inc") set(doc, k, (valueAt(doc, k) ?? 0) + v);
      else throw new Error("fake db: unsupported update " + op);
    }
  }
}

function installModel(Model) {
  Model.find = (f) => new FakeQuery(Model, f, false);
  Model.findOne = (f) => new FakeQuery(Model, f, true);
  Model.findById = (id) => new FakeQuery(Model, { _id: id?._id ?? id }, true);
  Model.countDocuments = async (f) => rows(Model).filter((d) => matches(d, f)).length;
  Model.distinct = async (key, f) => [...new Map(rows(Model).filter((d) => matches(d, f)).flatMap((d) => d[key]).map((v) => [String(v), v])).values()];
  Model.findOneAndUpdate = (f, update, opts = {}) => {
    let doc = (opts.sort ? inOrder(rows(Model), opts.sort) : rows(Model)).find((d) => matches(d, f));
    const before = doc && structuredCloneSafe(doc);
    if (!doc && opts.upsert) rows(Model).push(doc = { _id: new mongoose.Types.ObjectId(), ...f });
    if (doc) {
      const next = structuredCloneSafe(doc);
      applyUpdate(next, update);
      assertUnique(Model, Object.assign(Object.create({}), next, { active: next.active && !(before?.active) ? true : undefined }));
      applyUpdate(doc, update);
    }
    const value = doc ? (opts.new ? structuredCloneSafe(doc) : before) : null;
    const q = { select: () => q, lean: () => q, populate: () => q, exec: async () => value, then: (a, b) => Promise.resolve(value).then(a, b) };
    return q;
  };
  Model.findByIdAndUpdate = (id, update, opts) => Model.findOneAndUpdate({ _id: id?._id ?? id }, update, opts);
  Model.updateOne = async (f, update) => { const n = (await Model.findOneAndUpdate(f, update)) ? 1 : 0; return { matchedCount: n, modifiedCount: n }; };
  Model.updateMany = async (f, update) => rows(Model).filter((d) => matches(d, f)).forEach((d) => applyUpdate(d, update));
  Model.findByIdAndDelete = Model.findByIdAndRemove = async (id) => {
    const list = rows(Model); const i = list.findIndex((d) => same(d._id, id?._id ?? id));
    return i < 0 ? null : list.splice(i, 1)[0];
  };
  Model.create = async (d) => { const doc = { _id: new mongoose.Types.ObjectId(), ...structuredCloneSafe(d) }; assertUnique(Model, doc); rows(Model).push(doc); return doc; };
  Model.bulkWrite = async (ops) => { for (const { updateOne: u } of ops) await Model.findOneAndUpdate(u.filter, u.update, { upsert: u.upsert }); };
  Model.aggregate = async (stages) => {
    const list = rows(Model).filter((d) => matches(d, stages[0].$match));
    if (stages[1]?.$project?.likes) return list.map((d) => ({ _id: d._id, likes: d.blogLikes?.length ?? 0, comments: d.comments?.length ?? 0 }));
    const total = list.reduce((s, d) => s + (d.blogScore ?? 0), 0);
    return list.length ? [{ _id: null, count: list.length, sum: total, best: Math.max(...list.map((d) => d.blogScore ?? 0)) }] : [];
  };
  Model.syncIndexes = async () => {};
}

// Persist document.save() into the in-memory rows. The schema's own save hooks still
// run (they are Mongoose's), so lifecycle guards are exercised for real.
function persist(doc) {
  const list = rows(doc.constructor);
  const plain = doc.toObject({ depopulate: true });
  const i = list.findIndex((d) => same(d._id, doc._id));
  if (i < 0) list.push(plain); else list[i] = plain;
}

const load = (rel) => require(path.join(ROOT, rel));
const Blog = load("models/Blog.js");
const models = {
  Blog,
  User: load("models/User.js"),
  Admin: load("models/Admin.js"),
  Community: load("models/Community.js"),
  AdminConfig: load("models/AdminConfig.js"),
  GemsTransaction: load("models/GemsTransaction.js"),
  ContentReview: load("models/ContentReview.js"),
  BlogRevision: load("models/BlogRevision.js"),
  ContentBulkAction: load("models/ContentBulkAction.js"),
  Invite: load("models/Referral.js").Invite,
  Referral: load("models/Referral.js").Referral,
  Newsletter: load("models/Newsletter.js"),
  AffiliateCatalogue: load("models/AffiliateCatalogue.js"),
  EditorialSettings: load("models/EditorialSettings.js"),
  EditorialJob: load("models/EditorialJob.js"),
  EditorialRun: load("models/EditorialRun.js"),
  EditorialEvent: load("models/EditorialEvent.js"),
  PublishingSlot: load("models/PublishingSlot.js"),
  EditorialBatch: load("models/EditorialBatch.js"),
  TopicIdea: load("models/TopicIdea.js"),
  Review: load("models/Review.js"),
  Submission: load("models/Submission.js"),
  ModerationEvent: load("models/ModerationEvent.js"),
  ModerationMail: load("models/ModerationMail.js"),
  RedemptionRequest: load("models/RedemptionRequest.js"),
  RewardEvent: load("models/RewardEvent.js"),
};
Object.values(models).forEach(installModel);
Object.values(models).forEach((M) => {
  // The driver-level write is the only part of save() that is replaced.
  M.prototype.$__handleSave = function (_options, callback) { persist(this); callback(null, { matchedCount: 1, insertedId: this._id }); };
});
const pack = (html) => Buffer.from(pako.deflate(html)).toString("base64");
const oid = () => new mongoose.Types.ObjectId();

// ── Synthetic people — obviously fake "secrets" that must never leak ─────────
const SECRET = {
  hash: "FAKE-HASH-MUST-NOT-LEAK",
  token: "FAKE-TOKEN-MUST-NOT-LEAK",
  email: "private.author@example.test",
  commenter: "private.commenter@example.test",
  reviewer: "private.reviewer@example.test",
};
const person = (over) => ({
  _id: oid(), fullName: "Test Person", userName: "testperson", email: "x@example.test", profilePicture: "p.png",
  password: SECRET.hash, resetToken: SECRET.token, verificationToken: SECRET.token, otpCode: SECRET.token,
  status: "ACTIVE", role: "user", isVerified: true, authType: "Google", lastVerifiedAt: new Date(), gems: 50,
  savedBlogs: [], followers: [], following: [], reviewedBlogs: [], readingHistory: [], createdAt: new Date(), ...over,
});

function seed() {
  db.clear();
  sideEffects.emails.length = 0;
  sideEffects.mailDown = false;
  sideEffects.revalidations.length = 0;
  const author = person({ fullName: "Asha Author", userName: "asha", email: SECRET.email });
  const other = person({ fullName: "Omar Other", userName: "omar", email: SECRET.commenter });
  const reviewer = person({ fullName: "Ravi Reviewer", userName: "ravi", email: SECRET.reviewer, role: "reviewer", reviewerStatus: "approved" });
  const gone = person({ fullName: "Deleted Dana", userName: "dana", status: "DELETED", email: "deleted@example.test" });
  rows(models.User).push(author, other, reviewer, gone);
  const admin = { _id: oid(), fullName: "Ada Admin", userName: "ada", email: "ada@example.test", password: SECRET.hash, role: "Admin", isVerified: true, savedBlogs: [] };
  rows(models.Admin).push(admin);

  // Publishing is locked by default. Most tests are about what happens once it is open;
  // the lock has its own tests, which call lockPublishing().
  rows(models.EditorialSettings).push(new models.EditorialSettings({ key: "main", publishing: { locked: false } }).toObject());

  let n = 1000;
  const blog = (over) => {
    const b = {
      _id: oid(), blogId: ++n, slug: "slug-" + n, title: "Title " + n, category: "JavaScript", tags: ["js"],
      content: pack("<p>Body " + n + "</p>"), authorDetails: author._id, status: "PUBLISHED",
      currentReviewer: "", feedbackToAuthor: [{ ReviewerEmail: SECRET.reviewer, Feedback: "internal feedback" }],
      reviewedBy: [{ ReviewedBy: { Id: reviewer._id, Email: SECRET.reviewer, Role: "reviewer" }, Rating: 4, Remarks: "internal remark" }],
      reportBlog: [{ by: SECRET.commenter }], createdAt: new Date("2024-01-02"), lastUpdatedAt: new Date("2024-02-03"),
      blogLikes: [{ userId: other._id, likedTime: new Date() }], blogViews: 7, blogScore: 5,
      comments: [{
        _id: oid(), content: "Nice", user: other._id, isAdminComment: false, commentLikes: [], createdAt: new Date(),
        commentReplies: [{ _id: oid(), replyCommentContent: "Thanks", replyCommentUser: author._id, isAdminReply: false, commentLikes: [], createdAt: new Date() }],
      }],
      gems: { authorGems: 10, reviewerGems: 0, reviewerUserId: null, reviewerAwards: [], awarded: true, awardedAt: new Date(), awardedBy: admin._id },
      ...over,
    };
    rows(models.Blog).push(b);
    return b;
  };
  return { author, other, reviewer, gone, admin, blog };
}

const tokenFor = (u, role) => "Bearer " + jwt.sign({ userId: u._id.toString(), role }, process.env.CURRENT_JWT_SECRET);

function buildApp() {
  const app = express();
  app.use(express.json({ limit: "10mb" })); // same as app.js
  app.use("/api/blogs", load("routes/blogs.js"));
  app.use("/api/users", load("routes/users.js"));
  app.use("/api/admin", load("routes/Admin/adminRoute.js"));
  app.use("/api/reviewer", load("routes/Reviewer/reviewerRoute.js"));
  app.use("/api/community", load("routes/community.js"));
  app.use("/api/reviews", load("routes/reviewsRoute.js"));
  app.use("/api/submissions", load("routes/submissions.js"));
  app.use("/api/editorial-worker", load("routes/editorialWorker.js"));
  app.use("/api/autowrite", load("middlewares/adminMiddleware.js"), load("routes/autoWriteBlogs.js"));
  return app;
}

async function start() {
  const server = http.createServer(buildApp());
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { auth, body, headers } = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, text, json };
  };
  return { call, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

module.exports = { models, rows, seed, start, tokenFor, pack, SECRET, sideEffects, stubModule };
