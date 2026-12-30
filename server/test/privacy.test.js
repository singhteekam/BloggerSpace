// 1. No public response may contain credentials, private emails or editorial data.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { models, rows, seed, start, tokenFor, pack, SECRET } = require("./helpers/harness");

let api, s, live;
before(async () => { api = await start(); });
after(() => api.close());
beforeEach(() => {
  s = seed();
  live = s.blog({ slug: "live-post", title: "Live post" });
  s.blog({ slug: "admin-post", title: "Admin post", status: "ADMIN_PUBLISHED" });
  s.blog({ slug: "hidden-draft", title: "Hidden draft", status: "PENDING_REVIEW" });
  rows(models.Community).push({
    _id: live._id, communityPostId: 1, communityPostStatus: "PUBLISHED", communityPostSlug: "ask", communityPostTopic: "Ask", communityPostCategory: "General",
    communityPostContent: pack("<p>Q</p>"), communityPostAuthor: s.author._id, createdAt: new Date(),
    communityPostComments: [{ _id: s.other._id, replyCommunityPostContent: pack("<p>A</p>"), replyCommunityPostAuthor: s.other._id }],
  });
});

const FORBIDDEN_KEYS = /"(password|email|userEmail|resetToken|resetTokenExpiration|verificationToken|otpCode|otpExpiry|securityKey|savedBlogs|readingHistory|lastLogin|authType|reviewedBy|feedbackToAuthor|currentReviewer|reportBlog|gems)":/;
function assertClean(res, url) {
  for (const [name, value] of Object.entries(SECRET)) assert.ok(!res.text.includes(value), `${url} leaked ${name}`);
  assert.doesNotMatch(res.text, FORBIDDEN_KEYS, url);
}

test("every public read endpoint returns 200 with no private field", async () => {
  const urls = [
    "/api/blogs/", "/api/blogs/allblogs", "/api/blogs/fetchallblogs", "/api/blogs/allblogs/category/JavaScript",
    "/api/blogs/adminpublished", "/api/blogs/topviewedblogs", "/api/blogs/recommended", "/api/blogs/live-post",
    `/api/blogs/${live.blogId}/related`, `/api/blogs/fetchblog/${live.blogId}`, "/api/blogs/live-post/comments",
    "/api/blogs/searchblogs/live", "/api/community/communityposts", "/api/community/post/ask",
  ];
  for (const url of urls) {
    const res = await api.call("GET", url);
    assert.equal(res.status, 200, url);
    assertClean(res, url);
  }
});

test("the article keeps the public author fields the site displays", async () => {
  const { json } = await api.call("GET", "/api/blogs/live-post");
  assert.deepEqual(Object.keys(json.blog.authorDetails).sort(), ["_id", "fullName", "profilePicture", "userName"]);
  assert.equal(json.blog.authorDetails.fullName, "Asha Author");
  assert.match(json.blog.content, /<p>Body/);
  assert.equal(json.blog.blogLikes.length, 1);
  assert.equal(json.blog.comments[0].commentReplies.length, 1);
});

test("an author who deleted their account is anonymous, and the post stays up", async () => {
  s.blog({ slug: "orphan", authorDetails: s.gone._id });
  const { status, json, text } = await api.call("GET", "/api/blogs/orphan");
  assert.equal(status, 200);
  assert.equal(json.blog.authorDetails, null);
  assert.ok(!text.includes("Deleted Dana"));
});

test("unpublished posts are not readable by id", async () => {
  const draft = s.blog({ slug: "secret", status: "DRAFT" });
  assert.equal((await api.call("GET", `/api/blogs/fetchblog/${draft.blogId}`)).status, 404);
  assert.equal((await api.call("GET", "/api/blogs/secret")).status, 404);
  assert.equal((await api.call("GET", "/api/blogs/secret/comments")).status, 404);
});

test("staff endpoints reject callers without a valid token", async () => {
  const q = `?userId=${s.reviewer._id}&role=Reviewer&email=x`;
  for (const [m, url] of [
    ["GET", "/api/admin/adminblogs"], ["GET", `/api/admin/awaitingauthorblogs${q}`], ["GET", "/api/admin/blogs/published"],
    ["GET", `/api/reviewer/pendingreviewblogs${q}`], ["GET", `/api/reviewer/blog/editblog/${live._id}${q}`],
    ["PATCH", `/api/reviewer/changeusername${q}`], ["POST", `/api/users/uploadprofilepicture${q}`],
  ]) assert.equal((await api.call(m, url, { body: m === "GET" ? undefined : {} })).status, 401, url);
});

test("identity comes from the token, not from ?userId=", async () => {
  const auth = tokenFor(s.other, "user");
  const url = `/api/blogs/editblog/${live._id}?userId=${s.author._id}`;
  assert.equal((await api.call("GET", url, { auth })).status, 403);
  const own = await api.call("GET", `/api/blogs/editblog/${live._id}`, { auth: tokenFor(s.author, "user") });
  assert.equal(own.status, 200);
  assert.ok(!own.text.includes(SECRET.hash));
});

test("staff screens still get the author email but never credentials", async () => {
  const auth = tokenFor(s.admin, "Admin");
  for (const url of [`/api/admin/blog/editblog/${live._id}`, `/api/admin/blogs/editblog/${live._id}`, "/api/admin/allreviewers"]) {
    const res = await api.call("GET", url, { auth });
    assert.equal(res.status, 200, url);
    assert.ok(res.text.includes("@example.test"), url);
    assert.ok(!res.text.includes(SECRET.hash) && !res.text.includes(SECRET.token), url);
  }
});

test("related blogs: never the same one twice, never the blog itself", async () => {
  s.blog({ slug: "same-category", title: "Another live post" });
  for (let i = 0; i < 4; i++) s.blog({ slug: `filler-${i}`, title: `Zzz ${i}`, category: "Travel", tags: ["x"] });
  const slugs = (await api.call("GET", `/api/blogs/${live.blogId}/related`)).json.blogs.map((b) => b.slug);
  assert.equal(slugs.length, 4);
  assert.equal(new Set(slugs).size, 4, slugs.join());
  assert.ok(!slugs.includes("live-post"));
});

test("lists carry no comments, and a card list no text either", async () => {
  for (const url of ["/api/blogs/allblogs", "/api/blogs/fetchallblogs", "/api/blogs/allblogs/category/JavaScript", "/api/blogs/adminpublished", "/api/blogs/recommended"]) {
    const { json } = await api.call("GET", url);
    assert.ok(json.blogs.length, url);
    assert.ok(json.blogs.every((b) => b.comments === undefined && b.slug && b.title), url);
    const card = await api.call("GET", `${url}?view=card`);
    assert.ok(card.json.blogs.every((b) => b.content === undefined && b.slug && b.title && b.authorDetails !== undefined), url);
  }
  // The site still reads the text from the full list, for reading time and the first sentences.
  const { json } = await api.call("GET", "/api/blogs/allblogs");
  assert.ok(json.blogs.every((b) => typeof b.content === "string"));
});

test("one view adds one to the counter, and only to a public blog", async () => {
  const before = live.blogViews ?? 0;
  const res = await api.call("PATCH", "/api/blogs/updateblogviews", { body: { blogSlug: "live-post" } });
  assert.equal(res.status, 200);
  assert.equal(res.json.totalViews, before + 1);
  for (const body of [{ blogSlug: "hidden-draft" }, { blogSlug: "nothing-here" }, {}]) {
    assert.equal((await api.call("PATCH", "/api/blogs/updateblogviews", { body })).status, 404, JSON.stringify(body));
  }
});

test("the burst guard stops a flood from one address and nobody else", () => {
  const { burstLimit } = require("../middlewares/rateLimit");
  const guard = burstLimit({ max: 2 });
  const ask = (ip) => {
    let status = 200;
    const res = { set() {}, status(c) { status = c; return this; }, json() {} };
    guard({ headers: { "x-forwarded-for": ip } }, res, () => {});
    return status;
  };
  assert.deepEqual([ask("1.1.1.1"), ask("1.1.1.1"), ask("1.1.1.1"), ask("2.2.2.2")], [200, 200, 429, 200]);
});

test("suggestions include only public blog metadata and search stays literal across fields", async () => {
  s.blog({ title: "A hidden detail", slug: "numbers", category: "Math", cover: "bars:teal", tags: ["C++"] });
  const result = await api.call("GET", "/api/blogs/allblogs?view=suggestions");
  assert.equal(result.status, 200);
  assertClean(result, "suggestions");
  assert.deepEqual(result.json.blogs.map(b => b.slug).sort(), ["admin-post", "live-post", "numbers"]);
  for (const b of result.json.blogs) assert.ok(Object.keys(b).every(key => ["slug", "title", "category", "cover", "tags"].includes(key)));
  const find = async q => (await api.call("GET", "/api/blogs/fetchallblogs?scope=all&search=" + q)).json.blogs.map(b => b.slug);
  assert.deepEqual(await find("C%2B%2B"), ["numbers"]);
  assert.deepEqual(await find("math"), ["numbers"]);
  assert.deepEqual(await find("math&category=JavaScript"), []);
  assert.deepEqual(await find(".*"), []);
  assert.deepEqual(await find("hidden"), ["numbers"]);
});

test("userinfo rejects invalid sessions with 401 before a database lookup", async (t) => {
  const jwt = require("jsonwebtoken");
  const lookup = t.mock.method(models.User, "findById");
  const claims = { userId: String(s.author._id) };
  const issue = (opts) => "Bearer " + jwt.sign(claims, process.env.CURRENT_JWT_SECRET, opts);
  for (const auth of [
    undefined, "Bearer bad-token", "Basic not-a-session",
    issue({ expiresIn: -1 }), issue({ notBefore: 3600 }),
    "Bearer " + jwt.sign(claims, "unrelated-test-key"),
    "Bearer " + jwt.sign({ userId: "invalid" }, process.env.CURRENT_JWT_SECRET),
  ]) {
    const result = await api.call("GET", "/api/users/userinfo", { auth });
    assert.equal(result.status, 401);
    assert.deepEqual(result.json, { error: "Authentication required. Please login!" });
  }
  assert.equal(lookup.mock.callCount(), 0);
});

test("userinfo keeps valid sessions working and leaves server failures distinguishable", async (t) => {
  const jwt = require("jsonwebtoken");
  const auth = tokenFor(s.author, "user");
  const oldClaim = "Bearer " + jwt.sign({ currentuserId: String(s.author._id) }, process.env.CURRENT_JWT_SECRET);
  const info = (token) => api.call("GET", "/api/users/userinfo", { auth: token });
  for (const token of [auth, oldClaim]) {
    const result = await info(token);
    assert.equal(result.status, 200);
    assert.equal(result.json._id, String(s.author._id));
    assert.ok(!result.text.includes(SECRET.hash));
  }
  const secret = process.env.CURRENT_JWT_SECRET;
  try {
    delete process.env.CURRENT_JWT_SECRET;
    assert.equal((await info(auth)).status, 500);
  } finally { process.env.CURRENT_JWT_SECRET = secret; }
  t.mock.method(models.User, "findById", async () => { throw new Error("synthetic data service outage"); });
  const result = await info(auth);
  assert.equal(result.status, 500);
  assert.deepEqual(result.json, { error: "Internal server error" });
});
