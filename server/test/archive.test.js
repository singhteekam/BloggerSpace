// 4. Archive and restore are reversible and touch nothing else.  5. Archived articles are not public.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { models, rows, seed, start, tokenFor, sideEffects } = require("./helpers/harness");

let api, s, b, auth, find;
before(async () => { api = await start(); });
after(() => api.close());
beforeEach(() => {
  s = seed();
  b = s.blog({ slug: "old-post", title: "Old post", status: "ADMIN_PUBLISHED", tags: ["only-here"], category: "Rare" });
  s.blog({ slug: "neighbour", title: "Old neighbour" });
  auth = tokenFor(s.admin, "Admin");
  find = () => rows(models.Blog).find((x) => x._id.toString() === b._id.toString());
});
const archive = (body = { reason: "Outdated" }) => api.call("POST", `/api/admin/blogs/archive/${b._id}`, { auth, body });
const restore = () => api.call("POST", `/api/admin/blogs/restore/${b._id}`, { auth, body: { reason: "Rewritten" } });
const LIFECYCLE = ["status", "archive", "archiveHistory"];
const rest = (doc) => JSON.stringify(Object.entries(doc).filter(([k]) => !LIFECYCLE.includes(k)).sort());

test("archive then restore leaves every other field, gem and email untouched", async () => {
  const before = rest(find());
  const gems = JSON.stringify(rows(models.User).map((u) => u.gems));
  assert.equal((await archive()).status, 200);
  assert.equal(find().status, "ARCHIVED");
  const { archivedFrom, archivedBy, archivedAt, reason } = find().archive;
  assert.equal(archivedFrom, "ADMIN_PUBLISHED");
  assert.equal(archivedBy.toString(), s.admin._id.toString());
  assert.equal(reason, "Outdated");
  assert.ok(archivedAt instanceof Date);
  assert.equal(rest(find()), before);

  assert.equal((await restore()).status, 200);
  assert.equal(find().status, "ADMIN_PUBLISHED");
  assert.equal(find().archive, undefined);
  assert.deepEqual(find().archiveHistory.map((h) => h.action), ["ARCHIVE", "RESTORE"]);
  assert.equal(rest(find()), before);
  assert.equal(JSON.stringify(rows(models.User).map((u) => u.gems)), gems);
  assert.equal(sideEffects.emails.length, 0);
  assert.equal(sideEffects.revalidations.length, 2);
  assert.ok(sideEffects.revalidations[0].tags.includes("blog-lists"));
});

test("only an admin can archive, with a reason, and only a published article", async () => {
  for (const other of [undefined, tokenFor(s.author, "user"), tokenFor(s.reviewer, "reviewer")]) {
    assert.equal((await api.call("POST", `/api/admin/blogs/archive/${b._id}`, { auth: other, body: { reason: "Outdated" } })).status, 401);
  }
  assert.equal((await archive({})).status, 400);
  assert.equal((await restore()).status, 409);
  assert.equal(find().status, "ADMIN_PUBLISHED");
  const draft = s.blog({ status: "DRAFT" });
  assert.equal((await api.call("POST", `/api/admin/blogs/archive/${draft._id}`, { auth, body: { reason: "Outdated" } })).status, 409);
});

test("an archived article disappears from every public endpoint", async () => {
  const lists = [
    "/api/blogs/", "/api/blogs/allblogs", "/api/blogs/fetchallblogs", "/api/blogs/fetchallblogs?tag=only-here", "/api/blogs/fetchallblogs?search=Old",
    "/api/blogs/allblogs/category/Rare", "/api/blogs/adminpublished", "/api/blogs/topviewedblogs", "/api/blogs/recommended",
    "/api/blogs/searchblogs/Old", "/api/blogs/sitemap", "/api/blogs/categories", "/api/blogs/tags", "/api/users/profile/asha", "/api/users/profile/asha/blogs",
  ];
  const appears = async () => {
    const seen = [];
    for (const url of lists) {
      const res = await api.call("GET", url);
      assert.equal(res.status, 200, url);
      if (/old-post|only-here|"Rare"/.test(res.text)) seen.push(url);
    }
    return seen;
  };
  assert.ok((await appears()).length >= 12); // proves the check can fail
  await archive();
  assert.deepEqual(await appears(), []);

  for (const url of ["/api/blogs/old-post", "/api/blogs/old-post/comments", "/api/blogs/old-post/views", `/api/blogs/fetchblog/${b.blogId}`, `/api/blogs/${b.blogId}/related`, `/api/blogs/${b._id}/likecheck`]) {
    assert.equal((await api.call("GET", url)).status, 404, url);
  }
  const reader = tokenFor(s.other, "user");
  assert.equal((await api.call("POST", `/api/blogs/${b._id}/like`, { auth: reader })).status, 404);
  assert.equal((await api.call("POST", "/api/blogs/old-post/comments", { auth: reader, body: { content: "hi", userId: s.other._id } })).status, 404);
});

test("no other operation can edit, publish, discard, delete or charge gems for it", async () => {
  await archive();
  const frozen = JSON.stringify(find());
  const body = { slug: "old-post", title: "Old post", content: "<p>x</p>", category: "Rare", rating: 5, reviewRemarks: "Checked every example", approvalNote: "Checked every example" };
  const owner = tokenFor(s.author, "user");
  for (const [m, url, who] of [
    ["PUT", `/api/admin/blog/publish/${b._id}`, auth], ["PUT", `/api/admin/blogs/editblog/save/${b._id}`, auth], ["PUT", `/api/admin/blogs/edit/${b._id}`, auth],
    ["POST", `/api/admin/blogs/discard/${b._id}`, auth], ["POST", `/api/admin/blogs/adminblogdiscard/${b._id}`, auth], ["POST", `/api/admin/discard/blog/${b._id}`, auth],
    ["PATCH", `/api/admin/assign/blog/${b._id}`, auth], ["PATCH", `/api/admin/gems/update/${b._id}`, auth], ["DELETE", `/api/admin/users/${s.author._id}/blog/${b._id}`, auth],
    ["PUT", `/api/blogs/editblog/save/${b._id}`, owner], ["POST", `/api/users/discard/blog/${b._id}`, owner],
  ]) assert.equal((await api.call(m, url, { auth: who, body })).status, 409, url);
  assert.equal((await api.call("DELETE", `/api/admin/blogs/delete/${b._id}`, { auth })).status, 400);
  assert.equal((await api.call("POST", "/api/admin/blogs/saveasdraft", { auth, body: { ...body, id: b._id } })).status, 409);
  assert.equal(JSON.stringify(find()), frozen);
  assert.equal(rows(models.User)[0].gems, 50);
  assert.equal(sideEffects.emails.length, 0);
});

test("saved entries are kept and flagged, and the slug stays reserved", async () => {
  rows(models.User).find((u) => u.userName === "omar").savedBlogs = [{ slug: "old-post", title: "Old post" }, { slug: "neighbour", title: "N" }];
  await archive();
  const res = await api.call("GET", "/api/users/savedblogs?page=1", { auth: tokenFor(s.other, "user") });
  assert.deepEqual(res.json.blogs.map((x) => [x.slug, x.available]), [["neighbour", true], ["old-post", false]]);
  assert.equal((await api.call("POST", "/api/blogs/isuniqueslug", { body: { slug: "old-post" } })).json.message, "Already exists");
});

test("authors can discard only their own unpublished work", async () => {
  const draft = s.blog({ status: "DRAFT" });
  const url = `/api/users/discard/blog/${draft._id}`;
  assert.equal((await api.call("POST", url, { auth: tokenFor(s.other, "user"), body: {} })).status, 403);
  assert.equal((await api.call("POST", url, { auth: tokenFor(s.author, "user"), body: {} })).status, 200);
});
