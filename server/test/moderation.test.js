// 9. Nothing a member writes outside their blogs is public before an admin approved that exact text.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { models, rows, seed, start, tokenFor, pack, sideEffects } = require("./helpers/harness");
const { deliverDue } = require("../services/moderationMail");
const moderation = require("../services/moderation");
const { inspectText, cleanPost } = require("../utils/submissionText");

let api, s, asha, omar, admin, blog;
before(async () => { api = await start(); });
after(() => api.close());
beforeEach(() => {
  s = seed();
  [asha, omar, admin] = [tokenFor(s.author, "user"), tokenFor(s.other, "user"), tokenFor(s.admin, "Admin")];
  blog = s.blog({ comments: [] });
});
const subs = () => rows(models.Submission);
const last = () => subs().at(-1);
const inbox = (path = "", body) => api.call(body ? "POST" : "GET", "/api/admin/moderation" + path, { auth: admin, body });
const decide = (sub, action, note = "Reason long enough", revision = sub.revision) => inbox(`/${sub._id}/decide`, { action, revision, note });
const comment = (text, auth = omar) => api.call("POST", `/api/blogs/${blog.slug}/comments`, { auth, body: { content: text } });
const comments = async () => (await api.call("GET", `/api/blogs/${blog.slug}/comments`)).json;
const everywhere = async () => (await Promise.all([`/api/blogs/${blog.slug}`, `/api/blogs/${blog.slug}/comments`, "/api/blogs/allblogs", "/api/community/communityposts", "/api/community/sitemap", "/api/reviews/approved", "/api/blogs/recommended"].map((p) => api.call("GET", p)))).map((r) => r.text).join("");
const lock = (locked) => { rows(models.EditorialSettings)[0].publishing.locked = locked; };
const post = (title = "How do you plan a week of hiking?", content = "<p>I would like to hear your routes.</p>") => api.call("POST", "/api/community/newpost", { auth: omar, body: { communityPostTopic: title, communityPostCategory: "Travel", communityPostContent: content, communityPostStatus: "PUBLISHED" } });

test("a comment, its reply and an edit are private until that exact version is approved", async () => {
  const r = await comment("SECRETDRAFT one");
  assert.equal(r.status, 202);
  assert.equal(r.json.submission.status, "PENDING_REVIEW");
  assert.ok(!(await everywhere()).includes("SECRETDRAFT"));

  assert.equal((await decide(last(), "approve")).status, 200);
  let list = await comments();
  assert.equal(list[0].content, "SECRETDRAFT one");
  assert.equal(list[0].userName, "omar");
  const c = last();

  assert.equal((await api.call("POST", `/api/blogs/${blog.slug}/comments/reply`, { auth: asha, body: { repliedToCommentId: list[0]._id, replyCommentContent: "PRIVATEREPLY" } })).status, 202);
  assert.ok(!(await everywhere()).includes("PRIVATEREPLY"));
  await decide(last(), "approve");
  assert.equal((await comments())[0].commentReplies[0].replyCommentContent, "PRIVATEREPLY");

  // The edit waits, the approved text stays.
  const e = await api.call("PATCH", `/api/submissions/${c._id}`, { auth: omar, body: { revision: c.revision, content: "CHANGED https://spam.example" } });
  assert.equal(e.status, 200);
  assert.ok(!(await everywhere()).includes("CHANGED"));
  assert.equal((await decide(c, "approve", "", 1)).status, 409, "an older revision cannot be approved");
  const now = subs().find((x) => String(x._id) === String(c._id));
  assert.equal((await decide(now, "reject")).status, 200);
  list = await comments();
  assert.equal(list[0].content, "SECRETDRAFT one");
  assert.equal(list[0].commentReplies.length, 1);

  // Hiding the comment hides its replies too.
  const row = (await inbox("?view=all")).json.items.find((i) => String(i.id) === String(c._id));
  assert.equal((await inbox(`/${c._id}/decide`, { action: "hide", revision: row.revision, note: "Off topic text" })).status, 200);
  assert.deepEqual(await comments(), []);
  assert.ok(!(await everywhere()).includes("PRIVATEREPLY"));
});

test("only an admin decides, and only the author sees or changes a submission", async () => {
  await comment("Hello there");
  const id = last()._id;
  for (const auth of [undefined, omar, asha]) {
    assert.equal((await api.call("GET", "/api/admin/moderation", { auth })).status, 401);
    assert.equal((await api.call("POST", `/api/admin/moderation/${id}/decide`, { auth, body: { action: "approve", revision: 1 } })).status, 401);
  }
  assert.equal((await api.call("PATCH", `/api/submissions/${id}`, { auth: asha, body: { revision: 1, content: "mine now" } })).status, 404);
  assert.equal((await api.call("GET", "/api/submissions/mine", { auth: asha })).json.total, 0);
  assert.equal((await api.call("GET", "/api/submissions/mine", { auth: omar })).json.total, 1);
  assert.equal((await api.call("GET", "/api/submissions/mine")).status, 401);
});

test("suspended accounts, archived articles, hidden parents and the publishing lock stop an approval", async () => {
  await comment("Approve me");
  lock(true);
  const locked = await decide(last(), "approve");
  assert.equal(locked.status, 423);
  assert.match(locked.json.message, /locked/i);
  assert.equal(last().status, "PENDING_REVIEW");
  lock(false);

  const member = rows(models.User).find((u) => String(u._id) === String(s.other._id));
  member.status = "INACTIVE";
  assert.equal((await decide(last(), "approve")).status, 409);
  assert.equal((await comment("Again")).status, 401);
  member.status = "ACTIVE";

  const raw = rows(models.Blog).find((b) => String(b._id) === String(blog._id));
  raw.status = "ARCHIVED";
  assert.equal((await decide(last(), "approve")).status, 409);
  assert.equal((await comment("On an archived article")).status, 404);
  raw.status = "PUBLISHED";
  assert.equal(raw.comments.length, 0);
  assert.equal((await decide(last(), "approve")).status, 200);
  assert.equal(rows(models.Blog).find((b) => String(b._id) === String(blog._id)).comments.length, 1);
  assert.equal((await decide(last(), "approve")).status, 409, "a second approval changes nothing");
});

test("a discussion: own fields are ignored, links are marked, risky ones are named", async () => {
  const r = await post(undefined, '<p style="display:none">x</p><script>alert(1)</script><p><a href="https://best-casino.example/?a=1" onclick="x()">www.google.com</a> <a href="javascript:alert(1)">run</a></p><iframe src="https://evil.example"></iframe>');
  assert.equal(r.status, 202);
  assert.equal(rows(models.Community).length, 0);
  const d = (await inbox(`/${last()._id}`)).json;
  assert.equal(d.risky, true);
  assert.deepEqual(d.links[0].flags.sort(), ["gambling", "text names another site"]);
  assert.ok(!/[<>]/.test(d.proposed.content), "the inbox gets plain text");
  await decide(last(), "approve");
  const p = rows(models.Community)[0];
  assert.equal(p.communityPostSlug, "how-do-you-plan-a-week-of-hiking");
  const html = (await api.call("GET", `/api/community/post/${p.communityPostSlug}`)).json.communityPostContent;
  assert.match(html, /rel="ugc nofollow noopener noreferrer"/);
  assert.ok(!/script|iframe|javascript:|onclick|style=/.test(html));
  await post();
  await decide(last(), "approve");
  assert.equal(rows(models.Community)[1].communityPostSlug, "how-do-you-plan-a-week-of-hiking-2", "two discussions never share an address");
  await decide(subs()[0], "hide");
  assert.equal((await api.call("GET", `/api/community/post/${p.communityPostSlug}`)).status, 404);
  assert.equal((await api.call("GET", "/api/community/communityposts")).json.total, 1);
  assert.equal((await api.call("POST", `/api/community/${p.communityPostId}/addreply`, { auth: asha, body: { communityPostContent: "hi there" } })).status, 404);
});

test("texts from before stay public, can be reported, hidden and brought back", async () => {
  const old = { _id: s.admin._id, communityPostId: 123456, communityPostSlug: "old-post", communityPostTopic: "Old post", communityPostCategory: "Firebase", communityPostContent: pack('<p>See <a href="https://ok.example">this</a></p>'), communityPostStatus: "PUBLISHED", communityPostAuthor: s.other._id, communityPostComments: [], createdAt: new Date(), lastUpdatedAt: new Date() };
  rows(models.Community).push(old);
  assert.match((await api.call("GET", "/api/community/post/old-post")).json.communityPostContent, /ugc nofollow/);
  const target = { kind: "post", itemId: old._id };
  assert.equal((await api.call("POST", "/api/submissions/report", { body: target })).status, 401);
  assert.equal((await api.call("POST", "/api/submissions/report", { auth: asha, body: { ...target, reason: "This looks like an advert" } })).status, 200);
  assert.equal((await api.call("GET", "/api/community/communityposts")).json.total, 1, "a report alone hides nothing");
  assert.equal((await inbox("/counts")).json.reported, 1);
  assert.equal((await inbox("/hide", { ...target, note: "Advert for a tool" })).status, 200);
  assert.equal((await api.call("GET", "/api/community/post/old-post")).status, 404);
  const mine = (await api.call("GET", "/api/submissions/mine", { auth: omar })).json.items[0];
  assert.equal(mine.status, "HIDDEN");
  assert.equal(mine.note, "Advert for a tool");
  assert.equal((await api.call("PATCH", `/api/submissions/${mine.id}`, { auth: omar, body: { revision: mine.revision, title: "Old post again", category: "x", content: "<p>again</p>" } })).status, 409);
  assert.equal((await decide(last(), "restore", "")).status, 200);
  assert.equal((await api.call("GET", "/api/community/post/old-post")).status, 200);
});

test("site reviews use the same inbox", async () => {
  const send = (body, rating = 5) => api.call("POST", "/api/reviews", { auth: omar, body: { body, rating } });
  assert.equal((await send("Clear articles and a calm layout.")).status, 201);
  assert.equal((await send("Clear articles and a very calm layout.", 4)).status, 201, "a second one replaces the first");
  assert.equal(subs().length, 1);
  assert.equal((await api.call("GET", "/api/reviews/approved")).json.total, 0);
  assert.equal((await api.call("GET", "/api/reviews/me", { auth: omar })).json.review.status, "pending");
  await decide(last(), "approve");
  const [r] = (await api.call("GET", "/api/reviews/approved")).json.reviews;
  assert.equal(r.body, "Clear articles and a very calm layout.");
  assert.equal(r.rating, 4);
});

test("emails: one alert, one receipt, no submitted text, no repeat, safe retry", async () => {
  await comment("Visit https://spam.example now");
  await comment("Second text https://spam.example");
  await deliverDue();
  assert.deepEqual(sideEffects.emails.map((e) => e.to).sort(), ["admin-inbox@example.test", s.other.email].sort());
  assert.ok(!sideEffects.emails.some((e) => /spam\.example|Second text|@example\.test/.test(e.html + e.subject)));
  await deliverDue();
  assert.equal(sideEffects.emails.length, 2);

  // Approved: the author hears of it, and the owner of the article hears of the new comment.
  sideEffects.emails.length = 0;
  await decide(subs()[0], "approve");
  sideEffects.mailDown = true;
  await deliverDue();
  const waiting = rows(models.ModerationMail).filter((m) => m.state === "QUEUED");
  assert.equal(waiting.length, 2);
  assert.ok(!JSON.stringify(waiting).includes("example.test"), "no address in the stored error");
  sideEffects.mailDown = false;
  waiting.forEach((m) => { m.due = new Date(0); });
  await deliverDue();
  await deliverDue();
  assert.deepEqual(sideEffects.emails.map((e) => e.to).sort(), [s.author.email, s.other.email].sort());

  // Turned off by the member, and out of date by the time it would be sent.
  sideEffects.emails.length = 0;
  rows(models.User).find((u) => String(u._id) === String(s.author._id)).discussionEmails = false;
  await decide(subs()[1], "approve");
  await decide(subs()[1], "hide");
  await deliverDue();
  assert.equal(sideEffects.emails.length, 1);
  assert.match(sideEffects.emails[0].subject, /hidden/);

  // Five failures end in a visible failure that an admin can send again.
  await comment("Third text");
  sideEffects.mailDown = true;
  for (let i = 0; i < 6; i++) { rows(models.ModerationMail).forEach((m) => { if (m.state === "QUEUED") m.due = new Date(0); }); rows(models.AdminConfig).forEach((c) => { c.lastModerationAlertAt = null; }); await deliverDue(); }
  const log = (await inbox("/mail?state=FAILED")).json;
  assert.equal(log.failed, 2);
  assert.equal((await inbox(`/mail/${log.items[0].id}/retry`, {})).status, 200);
  assert.equal((await inbox("/counts")).json.failedMail, 1);
});

test("a reason is required, changes can be requested, and a double tap is one submission", async () => {
  await comment("Same text");
  await comment("Same text");
  assert.equal(subs().length, 1);
  assert.equal((await decide(last(), "reject", " ")).status, 400);
  assert.equal((await decide(last(), "changes", "Please name the source")).status, 200);
  const mine = (await api.call("GET", "/api/submissions/mine", { auth: omar })).json.items[0];
  assert.equal(mine.status, "CHANGES_REQUESTED");
  assert.equal(mine.note, "Please name the source");
  assert.equal((await api.call("PATCH", `/api/submissions/${mine.id}`, { auth: omar, body: { revision: 1, content: "Same text, source: my diary" } })).json.submission.revision, 2);
  const d = (await inbox(`/${last()._id}`)).json;
  assert.deepEqual(d.history.map((h) => h.action).sort(), ["EDIT", "REQUEST_CHANGES", "SUBMIT"]);
  assert.equal((await api.call("POST", `/api/submissions/${mine.id}/withdraw`, { auth: omar, body: { revision: 2 } })).json.submission.status, "WITHDRAWN");
});

test("a deleted account leaves no waiting text behind", async () => {
  await comment("Waiting words");
  assert.ok(subs()[0].pending);
  await moderation.withdrawAll(subs()[0].author);
  assert.deepEqual([subs()[0].status, subs()[0].pending, subs()[0].words], ["WITHDRAWN", undefined, ""]);
  assert.equal((await decide(last(), "approve")).status, 409);
});

test("blogs need the author's own answers, and only admins can generate a whole article", async () => {
  const send = (submissionNotes, slug) => api.call("POST", "/api/blogs/newblog", { auth: omar, body: { slug, title: "T " + slug, content: "<p>x</p>", category: "Travel", tags: [], submissionNotes } });
  assert.equal((await send({ aiUse: "NONE" }, "a-1")).status, 400);
  const ok = { contribution: "My own notes from three days on the route.", aiUse: "RESEARCH", verified: "Walked it and checked the times." };
  assert.ok((await send(ok, "a-2")).status < 300);
  const b = rows(models.Blog).find((x) => x.slug === "a-2");
  assert.equal(b.contentOrigin, "AI_ASSISTED");
  assert.equal(b.submissionNotes.contribution, ok.contribution);
  b.status = "PUBLISHED";
  assert.ok(!(await api.call("GET", "/api/blogs/a-2")).text.includes("submissionNotes"));
  assert.equal((await api.call("POST", "/api/blogs/generateblog", { auth: omar, body: { title: "Anything" } })).status, 403);
});

test("link checks name what is wrong without opening anything", () => {
  const f = (t, html) => inspectText(t, { html }).links[0]?.flags ?? [];
  assert.deepEqual(f("see https://nodejs.org/api/fs.html"), []);
  assert.ok(f("https://bit.ly/x").includes("short link, hides its target"));
  assert.ok(f("http://10.0.0.1/a").includes("number instead of a name"));
  assert.ok(f("https://xn--pple-43d.com").includes("look-alike letters"));
  assert.ok(f("https://a.example/?url=https://b.example").includes("sends the reader on to another site"));
  assert.ok(f('<a href="https://a.example"></a>', true).includes("no visible text"));
  assert.equal(inspectText("Great guest post service").risky, true);
  assert.ok(!cleanPost('<a href="data:text/html,x">y</a><img src="data:image/svg+xml;base64,AA">').includes("data:"));
});
