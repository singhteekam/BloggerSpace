// 2. AI generation only ever creates drafts.  3. Publishing needs an admin's explicit approval.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const { models, rows, seed, start, tokenFor, sideEffects } = require("./helpers/harness");

// Synthetic stand-ins for the Google Sheet queue and the AI model.
let sheet, aiReply;
const fakes = {
  googleapis: { google: { auth: { GoogleAuth: class {} }, sheets: () => ({ spreadsheets: {
    values: { get: async () => ({ data: { values: [sheet[0]] } }) },
    get: async () => ({ data: { sheets: [{ properties: { title: "Sheet1", sheetId: 0 } }] } }),
    batchUpdate: async () => { sheet.shift(); },
  } }) } },
  "@google/genai": { GoogleGenAI: class { models = { generateContent: async () => ({ text: aiReply }) }; } },
};
const realLoad = Module._load;
Module._load = function (id, ...rest) { return fakes[id] ?? realLoad.call(this, id, ...rest); };
const fs = require("node:fs");
const realRead = fs.readFileSync;
fs.readFileSync = (f, ...r) => (String(f).includes("gsheets-service-account") ? "{}" : realRead(f, ...r));

let api, s, admin, find;
before(async () => { api = await start(); });
after(() => api.close());
beforeEach(() => {
  s = seed();
  admin = tokenFor(s.admin, "Admin");
  process.env.AUTO_WRITTEN_BLOG_USERID = s.author._id.toString();
  sheet = [["Synthetic topic", "JavaScript", "a, b"]];
  aiReply = "```html\n<h2>Hello</h2>\n```";
  find = (id) => rows(models.Blog).find((b) => b._id.toString() === id.toString());
});
const edit = (b, over = {}) => ({ slug: b.slug, title: b.title, content: "<p>New</p>", category: "JavaScript", tags: [], ...over });

test("the AI writer stores an unpublished draft without a rating or approval", async () => {
  const res = await api.call("GET", "/api/autowrite/nextblog", { auth: admin });
  assert.equal(res.status, 201);
  const blog = find(res.json.blogId);
  assert.equal(blog.status, "ADMIN_DRAFT");
  assert.equal(blog.contentOrigin, "AI_GENERATED");
  assert.equal(blog.reviewedBy.length, 0);
  assert.equal(blog.editorialApproval, undefined);
  assert.equal((await api.call("GET", `/api/blogs/${blog.slug}`)).status, 404);
  assert.equal(sheet.length, 0);
});

test("a failed generation keeps the topic and stores nothing", async () => {
  aiReply = "";
  assert.equal((await api.call("GET", "/api/autowrite/nextblog", { auth: admin })).status, 500);
  assert.equal(sheet.length, 1);
  assert.equal(rows(models.Blog).length, 0);
});

test("bulk auto-publishing is gone and changes nothing", async () => {
  const b = s.blog({ status: "PENDING_REVIEW" });
  for (const m of ["GET", "POST"]) assert.equal((await api.call(m, "/api/autowrite/autopublish", { auth: admin })).status, 410);
  assert.equal(find(b._id).status, "PENDING_REVIEW");
  assert.equal(sideEffects.emails.length, 0);
});

test("a submitted article needs a rating and a real note", async () => {
  const b = s.blog({ status: "PENDING_REVIEW", reviewedBy: [] });
  const url = `/api/admin/blog/publish/${b._id}`;
  for (const body of [edit(b), edit(b, { rating: 5 }), edit(b, { rating: 5, reviewRemarks: "Auto-Ok" }),
    edit(b, { rating: 5, reviewRemarks: "Approved by admin." }), edit(b, { rating: 9, reviewRemarks: "Checked every example" })]) {
    assert.equal((await api.call("PUT", url, { auth: admin, body })).status, 400);
    assert.equal(find(b._id).status, "PENDING_REVIEW");
  }
  const ok = await api.call("PUT", url, { auth: admin, body: edit(b, { rating: 4, reviewRemarks: "Checked every example" }) });
  assert.equal(ok.status, 200);
  const saved = find(b._id);
  assert.equal(saved.status, "PUBLISHED");
  assert.equal(saved.editorialApproval.approvedBy.toString(), s.admin._id.toString());
  assert.equal(saved.reviewedBy.at(-1).Rating, 4);
});

test("an AI draft cannot be published from the admin editor without a note", async () => {
  const b = s.blog({ status: "ADMIN_DRAFT", contentOrigin: "AI_GENERATED" });
  const url = `/api/admin/blogs/editblog/save/${b._id}`;
  assert.equal((await api.call("PUT", url, { auth: admin, body: edit(b) })).status, 400);
  assert.equal(find(b._id).status, "ADMIN_DRAFT");
  assert.equal((await api.call("PUT", url, { auth: admin, body: edit(b, { approvalNote: "Ran all code samples" }) })).status, 200);
  assert.equal(find(b._id).status, "ADMIN_PUBLISHED");
});

test("an admin can still publish their own article directly", async () => {
  const res = await api.call("POST", "/api/admin/blogs/newblog", { auth: admin, body: edit({ slug: "own", title: "Own post" }) });
  assert.equal(res.status, 200);
  assert.equal(find(res.json._id).status, "ADMIN_PUBLISHED");
});

test("authors and reviewers cannot publish, and cannot rewrite a live article", async () => {
  const live = s.blog({});
  const author = tokenFor(s.author, "user");
  const reviewer = tokenFor(s.reviewer, "reviewer");
  for (const auth of [author, reviewer]) {
    assert.equal((await api.call("PUT", `/api/admin/blog/publish/${live._id}`, { auth, body: edit(live) })).status, 401);
  }
  assert.equal((await api.call("PUT", `/api/blogs/editblog/save/${live._id}?draft=true`, { auth: author, body: edit(live) })).status, 409);
  assert.equal((await api.call("POST", "/api/blogs/saveasdraft", { auth: author, body: { ...edit(live), id: live._id } })).status, 409);
  assert.equal((await api.call("PUT", `/api/reviewer/blog/savedraft/${live._id}`, { auth: reviewer, body: edit(live) })).status, 409);
  assert.equal((await api.call("POST", `/api/reviewer/discardqueue/${live._id}`, { auth: reviewer, body: {} })).status, 409);
  assert.equal((await api.call("POST", "/api/reviewer/feedbacktoauthor", { auth: reviewer, body: { id: live._id, feedback: "x" } })).status, 409);
  assert.equal(find(live._id).status, "PUBLISHED");
  assert.equal(find(live._id).content, live.content);
});

test("the model itself refuses to publish without an approval", async () => {
  const b = s.blog({ status: "PENDING_REVIEW" });
  const doc = await models.Blog.findById(b._id);
  doc.status = "PUBLISHED";
  await assert.rejects(doc.save(), /approve/);
  await assert.rejects(new models.Blog({ slug: "x", title: "X", content: "x", status: "ADMIN_PUBLISHED" }).save(), /approve/);
});

test("the author submission flow still works", async () => {
  const auth = tokenFor(s.author, "user");
  const body = { ...edit({ slug: "mine", title: "Mine" }), userId: s.author._id, authorEmail: "a@example.test", aiAssisted: true };
  const draft = await api.call("POST", "/api/blogs/saveasdraft", { auth, body });
  assert.equal(draft.status, 200);
  assert.equal(find(draft.json._id).contentOrigin, "AI_ASSISTED");
  assert.equal((await api.call("PUT", `/api/blogs/editblog/save/${draft.json._id}`, { auth, body: edit({ slug: "mine", title: "Mine" }) })).status, 200);
  assert.equal(find(draft.json._id).status, "PENDING_REVIEW");
});

test("member covers persist through a draft, edits, review and resetting to automatic", async () => {
  const auth = tokenFor(s.author, "user");
  const body = edit({ slug: "mine", title: "Mine" }, { cover: "mountains:plum" });
  const draft = await api.call("POST", "/api/blogs/saveasdraft", { auth, body });
  assert.equal(draft.status, 200);
  const id = draft.json._id;
  assert.equal(find(id).cover, body.cover);
  const update = async fields => api.call("PUT", "/api/blogs/editblog/save/" + id + "?draft=true", { auth, body: { ...body, ...fields } });
  assert.equal((await update({ cover: undefined })).status, 200);
  assert.equal(find(id).cover, body.cover);
  assert.equal((await update({ cover: "topic-103:sky" })).status, 200);
  assert.equal(find(id).cover, "topic-103:sky");
  for (const cover of ["topic-104:sky", "topic-0:sun", "bogus:sun", "doors:bogus", "https://bad.example/tracking.jpg", "data:image/png;base64,AA", {}, null])
    assert.equal((await update({ cover })).status, 400);
  assert.equal((await update({ cover: "" })).status, 200);
  assert.equal(find(id).cover, "");
  const url = "https://res.cloudinary.com/myblog/image/upload/v123/bloggerspace/content/a987xyz.webp";
  assert.equal((await api.call("PUT", "/api/blogs/editblog/save/" + id, { auth, body: { ...body, cover: url } })).status, 200);
  assert.equal(find(id).cover, url);
  assert.equal(find(id).status, "PENDING_REVIEW");
  assert.equal((await update({ cover: "" })).status, 409);
  assert.equal((await api.call("GET", "/api/blogs/mine")).status, 404);
});

test("admin cover saves respect the publishing lock and reach public cards", async () => {
  const body = edit({ slug: "original", title: "Original" }, { cover: "camera:coral" });
  const auth = admin;
  const draft = await api.call("POST", "/api/admin/blogs/saveasdraft", { auth, body });
  assert.equal(draft.status, 200);
  const id = draft.json._id;
  assert.equal(find(id).cover, body.cover);
  const url = "/api/admin/blogs/editblog/save/" + id;
  assert.equal((await api.call("PUT", url, { auth, body })).status, 200);
  assert.equal((await api.call("GET", "/api/blogs/original")).json.blog.cover, body.cover);
  assert.equal((await api.call("GET", "/api/blogs/allblogs?view=card")).json.blogs[0].cover, body.cover);
  rows(models.EditorialSettings)[0].publishing.locked = true;
  assert.equal((await api.call("PUT", url, { auth, body: { ...body, cover: "" } })).status, 423);
  assert.equal(find(id).cover, body.cover);
});
