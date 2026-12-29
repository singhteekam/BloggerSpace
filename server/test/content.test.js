// 6. Content quality dashboard: access, table, labels, revisions, import/export, bulk actions.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const pako = require("pako");
const { models, rows, seed, start, tokenFor, pack, sideEffects, SECRET } = require("./helpers/harness");
const { sanitizeArticle, hashHtml } = require("../utils/contentHtml");
const { analyseArticle } = require("../utils/contentAnalysis");

let api, s, auth, call;
before(async () => { api = await start(); });
after(() => api.close());
beforeEach(() => {
  s = seed();
  auth = tokenFor(s.admin, "Admin");
  call = (method, path, body) => api.call(method, "/api/admin/content" + path, { auth, body });
});

const LONG = "This paragraph explains the idea in enough detail for the length checks used by the importer to accept it as a real article body. ".repeat(3);
const body = (extra = "") => `<h2>Why it happens</h2><p>${LONG}</p>${extra}<pre><code class="language-js">const a = 1;\nconsole.log(a);</code></pre>`;
const raw = (b) => rows(models.Blog).find((x) => String(x._id) === String(b._id));
const html = (b) => pako.inflate(Buffer.from(raw(b).content, "base64"), { to: "string" });
const LIFE = ["status", "archive", "archiveHistory", "content", "title", "category", "tags", "lastUpdatedAt", "editorialApproval", "contentOrigin"];
const identity = (b) => JSON.stringify(Object.entries(raw(b)).filter(([k]) => !LIFE.includes(k)).sort());
const ALL = ["accuracy", "code", "links", "authorship"];
const analyseAll = async () => { await call("POST", "/analyse", {}); await call("POST", "/analyse/compare", {}); };

test("every dashboard route refuses anyone who is not an admin", async () => {
  const b = s.blog({});
  const routes = [
    ["GET", "/summary"], ["GET", "/articles"], ["GET", "/articles/ids"], ["GET", "/inventory"], ["POST", "/labels/import"], ["POST", "/analyse"], ["POST", "/analyse/compare"],
    ["GET", "/bulk"], ["POST", "/bulk/preview"], ["POST", `/bulk/${b._id}/apply`], ["POST", "/export"], ["POST", "/import"], ["GET", `/articles/${b._id}`],
    ["PATCH", `/articles/${b._id}/review`], ["PATCH", `/articles/${b._id}/address`], ["POST", `/articles/${b._id}/drafts`], ["GET", `/revisions/${b._id}`], ["POST", `/revisions/${b._id}/approve`],
    ["POST", `/revisions/${b._id}/publish`], ["POST", `/revisions/${b._id}/rollback`], ["POST", `/revisions/${b._id}/discard`],
  ];
  for (const who of [undefined, tokenFor(s.author, "user"), tokenFor(s.reviewer, "reviewer")]) {
    for (const [m, p] of routes) assert.equal((await api.call(m, "/api/admin/content" + p, { auth: who, body: m === "GET" ? undefined : {} })).status, 401, `${m} ${p}`);
  }
});

test("the table filters, sorts and pages on the server without bodies, emails or private drafts", async () => {
  for (let i = 0; i < 30; i++) s.blog({ title: `React topic ${i}`, category: i % 2 ? "React.js" : "Node.js", blogViews: i });
  s.blog({ title: "Archived one", status: "ARCHIVED", archive: { archivedFrom: "PUBLISHED" } });
  s.blog({ title: "Someone's private draft", status: "DRAFT" });
  const one = await call("GET", "/articles?limit=10&sort=views&dir=desc&category=React.js");
  assert.deepEqual([one.json.total, one.json.pages, one.json.articles.length, one.json.articles[0].views], [15, 2, 10, 29]);
  assert.equal((await call("GET", "/articles?limit=10&page=2&category=React.js")).json.articles.length, 5);
  assert.equal((await call("GET", "/articles?search=topic%2017")).json.articles[0].title, "React topic 17");
  assert.equal((await call("GET", "/articles?status=ARCHIVED")).json.total, 1);
  const everything = await call("GET", "/articles?limit=100");
  assert.equal(everything.json.total, 31);
  assert.ok(!everything.text.includes("private draft") && !everything.text.includes('"content"') && !everything.text.includes(SECRET.email) && !everything.text.includes(SECRET.hash));
  const sum = (await call("GET", "/summary")).json.cards;
  assert.deepEqual([sum.total, sum.published, sum.archived, sum.drafts], [32, 30, 1, 1]);
  assert.equal((await call("GET", "/articles/ids?category=Node.js")).json.ids.length, 15);
  const csv = await call("GET", "/inventory?format=csv&category=Node.js");
  assert.equal(csv.text.trim().split("\r\n").length, 16);
});

test("analysis finds concrete problems, never awards KEEP, and leaves unknown score parts open", async () => {
  const own = "A closure keeps a live reference to the variables of the function that created it, so later changes are visible inside it too. Each call of the outer function makes a separate set of variables, which is why two counters do not affect each other.";
  s.blog({ slug: "good", title: "Closures explained", content: pack(`<h2>Why</h2><p>${own}</p><pre><code>const a = 1;</code></pre>`) });
  s.blog({ slug: "copy-a", title: "Event loop order", content: pack(`<p>${LONG} The event loop runs microtasks before timers in every case.</p>`) });
  s.blog({ slug: "copy-b", title: "Event loop ordering", content: pack(`<p>${LONG} The event loop runs microtasks before timers in every case.</p>`) });
  s.blog({ slug: "raw", title: "Raw", content: pack(`<p>\`\`\`html</p><p>[Insert image here] ${LONG}</p>`), reviewedBy: [{ Remarks: "Auto-Ok" }] });
  await analyseAll();
  const all = Object.fromEntries((await call("GET", "/articles?limit=100")).json.articles.map((a) => [a.slug, a]));
  assert.deepEqual(all.raw.issues.map((i) => i.code).filter((c) => ["RAW_MARKDOWN", "PLACEHOLDER", "AUTO_PUBLISHED"].includes(c)).sort(), ["AUTO_PUBLISHED", "PLACEHOLDER", "RAW_MARKDOWN"]);
  assert.equal(all["copy-a"].classification, "MERGE");
  assert.ok(all["copy-a"].duplicate && !all.good.duplicate);
  assert.ok(Object.values(all).every((a) => a.classification !== "KEEP"));
  assert.deepEqual([all.good.score, all.good.scoreAssessed], [null, 5]);
  assert.equal(all.good.words > 40 && all.good.codeBlocks, 1);
});

test("labels are independent of publication, and an imported label never replaces a person's", async () => {
  const b = s.blog({ slug: "mine", content: pack(body()) });
  const frozen = JSON.stringify(raw(b));
  assert.equal((await call("PATCH", `/articles/${b._id}/review`, { classification: "HOLD", reason: "Off topic", scores: { accuracy: { points: 15, reason: "Ran the code" } }, note: "Ask the author" })).status, 200);
  assert.equal((await call("PATCH", `/articles/${b._id}/review`, { scores: { accuracy: { points: 21, reason: "Too many" } } })).status, 400);
  assert.equal(JSON.stringify(raw(b)), frozen);
  const labels = [{ slug: "mine", classification: "KEEP", reason: "x" }, { slug: "nope", classification: "KEEP" }];
  const res = await call("POST", "/labels/import", { labels, dryRun: false });
  assert.deepEqual([res.json.accepted, res.json.skippedTotal], [0, 2]);
  const d = (await call("GET", `/articles/${b._id}`)).json;
  assert.equal(d.review.classification, "HOLD");
  assert.deepEqual([d.review.score.points, d.review.score.assessed, d.review.score.total], [20, 25, null]);
  assert.equal(d.review.notes[0].text, "Ask the author");
});

test("a draft goes live only after approval, and rollback brings back the exact original", async () => {
  const original = body("<p>Original wording.</p>");
  const b = s.blog({ slug: "post", content: pack(original), status: "PUBLISHED" });
  const keep = identity(b);
  let d = (await call("GET", `/articles/${b._id}`)).json;
  const save = (over) => call("POST", `/articles/${b._id}/drafts`, { html: body("<p>Improved wording.</p>"), title: "Better title", baseHash: d.article.contentHash, latestVersion: d.latestVersion, aiAssisted: true, ...over });
  assert.equal((await save()).json.version, 2);
  assert.equal(html(b), original); // saving changes nothing in public
  assert.equal((await save()).json.error, "newer_revision"); // a second editor with an old copy
  d = (await call("GET", `/articles/${b._id}`)).json;
  const rid = d.draft._id;
  assert.equal((await call("POST", `/revisions/${rid}/publish`, {})).json.error, "approval_required");
  assert.equal((await call("POST", `/revisions/${rid}/approve`, { checklist: ["accuracy"], note: "Ran every example" })).json.error, "checklist_incomplete");
  assert.equal((await call("POST", `/revisions/${rid}/approve`, { checklist: ALL, note: "ok" })).status, 400);
  assert.equal((await call("POST", `/revisions/${rid}/approve`, { checklist: ALL, note: "Ran every example" })).status, 200);
  assert.equal(html(b), original);
  assert.equal((await call("POST", `/revisions/${rid}/publish`, {})).status, 200);
  assert.match(html(b), /Improved wording/);
  assert.deepEqual([raw(b).title, raw(b).slug, raw(b).status, raw(b).contentOrigin], ["Better title", "post", "PUBLISHED", "AI_ASSISTED"]);
  assert.equal(identity(b), keep); // author, likes, comments, views, gems, dates of creation
  assert.equal((await call("GET", "/summary")).json.cards.improved, 1);

  d = (await call("GET", `/articles/${b._id}`)).json;
  const first = d.revisions.find((r) => r.version === 1);
  assert.equal(first.source, "ORIGINAL");
  assert.equal((await call("POST", `/revisions/${first._id}/rollback`, { note: "The new version had an error" })).status, 200);
  assert.equal(html(b), original);
  d = (await call("GET", `/articles/${b._id}`)).json;
  assert.deepEqual(d.revisions.map((r) => [r.version, r.source]), [[3, "ROLLBACK"], [2, "EDITOR"], [1, "ORIGINAL"]]);
  assert.equal(sideEffects.emails.length, 0);
});

test("an edit made on another screen is never overwritten", async () => {
  const b = s.blog({ slug: "post", content: pack(body()) });
  const d = (await call("GET", `/articles/${b._id}`)).json;
  await call("POST", `/articles/${b._id}/drafts`, { html: body("<p>New.</p>"), baseHash: d.article.contentHash, latestVersion: 0 });
  const { draft } = (await call("GET", `/articles/${b._id}`)).json;
  raw(b).content = pack(body("<p>Edited elsewhere.</p>"));
  assert.equal((await call("POST", `/revisions/${draft._id}/approve`, { checklist: ALL, note: "Ran every example" })).json.error, "live_article_changed");
  assert.match(html(b), /Edited elsewhere/);
});

test("export then import creates drafts only, keeps formatting and removes unsafe markup", async () => {
  const b = s.blog({ slug: "post", content: pack(body()), title: "Post" });
  const fixed = await call("POST", "/export", { ids: [String(b._id)] });
  assert.ok(!fixed.text.includes(SECRET.email));
  const [a] = fixed.json.articles;
  const markdown = `# Heading\n\n${LONG}\n\n- one\n- two\n\n[docs](https://nodejs.org/)\n\n\`\`\`js\nif (1 < 2) {\n  run();\n}\n\`\`\`\n\n<script>alert(1)</script><p onclick="x()">Safe text</p>`;
  const files = [{ name: "new.md", text: `---\nslug: brand-new\ntitle: "Brand: new"\nnew: true\ncategory: Node.js\ntags: [node, api]\naiAssisted: true\n---\n${markdown}` }];
  const payload = { articles: [{ ...a, html: undefined, markdown, aiAssisted: true, changeSummary: "Rewritten" }], files };
  const dry = await call("POST", "/import", payload);
  assert.deepEqual([dry.json.ready, dry.json.saved, rows(models.BlogRevision).length], [2, 0, 0]);
  const live = JSON.stringify(raw(b));
  const done = await call("POST", "/import", { ...payload, dryRun: false });
  assert.equal(done.json.saved, 2);
  assert.equal(JSON.stringify(raw(b)), live);
  const { draft } = (await call("GET", `/articles/${b._id}`)).json;
  assert.match(draft.html, /<h2>Heading<\/h2>[\s\S]*<li>one<\/li>[\s\S]*href="https:\/\/nodejs.org\/"[\s\S]*language-js">if \(1 &lt; 2\) \{\n {2}run\(\);/);
  assert.ok(!/<script|onclick/.test(draft.html));
  const fresh = rows(models.Blog).find((x) => x.slug === "brand-new");
  assert.deepEqual([fresh.status, fresh.title, fresh.contentOrigin], ["ADMIN_DRAFT", "Brand: new", "AI_ASSISTED"]);
  assert.equal((await api.call("GET", "/api/blogs/brand-new")).status, 404);
  // The same file again: that would hide the version that now exists.
  assert.match((await call("POST", "/import", { ...payload, dryRun: false })).json.results[0].errors[0], /Version 2 was saved/);
});

test("a new article can name a member as author and keeps that byline when published", async () => {
  const text = (slug, author) => `---\nslug: ${slug}\ntitle: "Title ${slug}"\nnew: true\ncategory: Node.js\nauthor: ${author}\naiAssisted: true\n---\n${LONG}`;
  const send = async (dryRun) => (await call("POST", "/import", { dryRun, files: [{ name: "a.md", text: text("by-member", s.author.userName) }, { name: "b.md", text: text("by-nobody", "no-such-user") }] })).json;
  assert.match((await send(true)).results[1].errors[0], /no active account/);
  assert.equal((await send(false)).saved, 1);
  const fresh = rows(models.Blog).find((x) => x.slug === "by-member");
  assert.deepEqual([fresh.status, String(fresh.authorDetails)], ["ADMIN_DRAFT", String(s.author._id)]);
  assert.equal((await api.call("GET", "/api/blogs/by-member")).status, 404);
  const { draft } = (await call("GET", `/articles/${fresh._id}`)).json;
  await call("POST", `/revisions/${draft._id}/approve`, { checklist: ALL, note: "Ran every example" });
  assert.equal((await call("POST", `/revisions/${draft._id}/publish`, {})).json.status, "PUBLISHED");
  const page = (await api.call("GET", "/api/blogs/by-member")).json;
  assert.equal((page.blog ?? page).authorDetails.userName, s.author.userName);
  assert.equal(sideEffects.emails.length, 0);
});

test("import rejects unfinished, outdated and unknown files", async () => {
  const b = s.blog({ slug: "post", content: pack(body()) });
  const baseHash = hashHtml(body());
  const why = async (a) => (await call("POST", "/import", { articles: [a], dryRun: false })).json.results[0].errors.join(" ");
  assert.match(await why({ slug: "post", baseHash, html: body("<p>[VERIFY: which version?]</p>") }), /Unfinished/);
  assert.match(await why({ slug: "post", baseHash: "old", html: body("<p>x</p>") }), /changed after this file was exported/);
  assert.match(await why({ slug: "missing", baseHash, html: body() }), /No blog with this slug/);
  assert.match(await why({ slug: "post", baseHash, html: body() }), /Nothing changed/);
  assert.match(await why({ slug: "post", new: true, title: "T", category: "C", html: body() }), /already exists/);
  assert.equal(rows(models.BlogRevision).length, 0);
  assert.equal(html(b), body());
});

test("bulk archive shows its effects first, needs the exact count, and can be undone", async () => {
  const target = s.blog({ slug: "guide", title: "Guide", category: "React.js", content: pack(body()) });
  const a = s.blog({ slug: "old-a", title: "Old A", category: "Only here", content: pack(body("<p>A</p>")) });
  const c = s.blog({ slug: "old-c", title: "Old C", category: "React.js", status: "ADMIN_PUBLISHED" });
  const index = s.blog({ slug: "index", title: "Index", content: pack(body('<p><a href="https://www.singhteekam.in/blogs/old-a">Old A</a> and <a href="/blogs/guide">Guide</a></p>')) });
  const draft = s.blog({ status: "ADMIN_DRAFT", slug: "draft" });
  await analyseAll();
  await call("PATCH", `/articles/${a._id}/review`, { classification: "MERGE", mergeInto: "guide" });
  const frozen = [a, c].map((b) => JSON.stringify(Object.entries(raw(b)).filter(([k]) => !["status", "archive", "archiveHistory"].includes(k))));
  const gems = JSON.stringify(rows(models.User).map((u) => u.gems));

  const p = (await call("POST", "/bulk/preview", { action: "ARCHIVE", ids: [a, c, draft].map((x) => String(x._id)), reason: "Merged" })).json;
  assert.deepEqual([p.report.selected, p.skipped, p.report.publicBefore, p.report.publicAfter], [2, 1, 4, 2]);
  assert.deepEqual(p.report.emptyCategories, ["Only here"]);
  assert.deepEqual(p.report.redirects, [{ from: "old-a", to: "guide" }]);
  assert.deepEqual([p.report.brokenLinks.links, p.report.brokenLinks.sample[0].slug], [1, "index"]);
  assert.equal(raw(a).status, "PUBLISHED"); // a preview changes nothing
  assert.equal((await call("POST", `/bulk/${p.bulkId}/apply`, { confirm: 3 })).status, 400);
  const applied = (await call("POST", `/bulk/${p.bulkId}/apply`, { confirm: 2 })).json;
  assert.deepEqual([applied.done, applied.left, applied.failed.length], [2, 0, 0]);
  assert.equal(raw(a).status, "ARCHIVED");
  assert.ok(sideEffects.revalidations.at(-1).slugs.includes("index")); // the page that lost a link
  assert.deepEqual((await api.call("GET", "/api/blogs/old-a")).json.redirectTo, "guide");
  assert.equal((await api.call("GET", "/api/blogs/old-c")).json.redirectTo, undefined);
  const shown = (await api.call("GET", "/api/blogs/index")).json.blog.content;
  assert.match(shown, /<p>Old A and <a href="\/blogs\/guide">Guide<\/a><\/p>/);
  assert.match(html(index), /old-a/); // the stored text is untouched

  const u = (await call("POST", "/bulk/preview", { action: "RESTORE", undoOf: p.bulkId, reason: "Undo" })).json;
  assert.equal((await call("POST", `/bulk/${u.bulkId}/apply`, { confirm: 2 })).json.done, 2);
  assert.deepEqual([raw(a).status, raw(c).status], ["PUBLISHED", "ADMIN_PUBLISHED"]);
  assert.deepEqual([a, c].map((b) => JSON.stringify(Object.entries(raw(b)).filter(([k]) => !["status", "archive", "archiveHistory"].includes(k)))), frozen);
  assert.equal(JSON.stringify(rows(models.User).map((x) => x.gems)), gems);
  assert.equal(sideEffects.emails.length, 0);
  assert.equal(raw(target).status, "PUBLISHED");
});

test("an archive plan is accepted only while it describes the site completely", async () => {
  const [keep, a, c] = ["guide", "old-a", "old-c"].map((slug) => s.blog({ slug, title: slug, content: pack(body(`<p>${slug}</p>`)) }));
  const twin = s.blog({ slug: "old-c", title: "Old C twin" }); // two old articles with one address
  const item = (b, extra) => ({ id: String(b._id), slug: raw(b).slug, ...extra });
  const plan = { keep: [item(keep)], archive: [item(a, { redirectTo: "guide" }), item(c), item(twin)] };
  const preview = (p) => call("POST", "/bulk/preview", { action: "ARCHIVE", plan: p, reason: "Smaller collection" });
  const refused = async (p, why) => { const r = await preview(p); assert.equal(r.status, 409); assert.match(r.json.message, why); };

  await refused(plan, /guide: stays public but is not labelled Keep/);
  await call("POST", "/labels/import", { dryRun: false, labels: [{ id: String(keep._id), slug: "guide", classification: "KEEP" }] });
  await refused({ ...plan, archive: plan.archive.slice(0, 2) }, /old-c: public, but missing from the plan/);
  await refused({ ...plan, archive: [...plan.archive, item(keep)] }, /guide: listed twice/);
  await refused({ ...plan, archive: [item(a, { redirectTo: "old-c" }), item(c), item(twin)] }, /does not stay public/);
  await refused({ ...plan, archive: [{ id: String(a._id), slug: "old-c" }, item(c), item(twin)] }, /not a public blog with this id/);
  const fresh = s.blog({ slug: "new-one", title: "Published after the plan was made" });
  await refused(plan, /new-one: public, but missing/);
  await call("POST", "/bulk/preview", { action: "ARCHIVE", ids: [String(fresh._id)], reason: "Test" }).then((r) => call("POST", `/bulk/${r.json.bulkId}/apply`, { confirm: 1 }));

  const [first, second, third] = plan.archive; // the second one got its own address after the plan was made
  const p = (await preview({ ...plan, archive: [first, { ...second, slug: "earlier-address", newSlug: second.slug }, third] })).json;
  assert.deepEqual([p.report.selected, p.report.publicAfter, p.report.redirects], [3, 1, [{ from: "old-a", to: "guide" }]]);
  await call("POST", `/bulk/${p.bulkId}/apply`, { confirm: 3 });
  assert.deepEqual([keep, a, c, twin].map((b) => raw(b).status), ["PUBLISHED", "ARCHIVED", "ARCHIVED", "ARCHIVED"]);
  assert.equal((await api.call("GET", "/api/blogs/old-a")).json.redirectTo, "guide");
  assert.equal(sideEffects.emails.length, 0);
});

test("an article that shares its address with another one can get its own", async () => {
  const [a, b, other] = [["same", "First"], ["same", "Second"], ["other", "Other"]].map(([slug, title]) => s.blog({ slug, title, content: pack(body(`<p>${title}</p>`)) }));
  assert.deepEqual((await api.call("GET", "/api/blogs/sitemap")).json.map((x) => x.slug).sort(), ["other", "same"]);
  assert.equal((await call("GET", `/articles/${b._id}`)).json.article.sharesAddressWith, "First");
  const move = (x, slug) => call("PATCH", `/articles/${x._id}/address`, { slug });
  assert.deepEqual([(await move(other, "new")).status, (await move(b, "other")).status, (await move(b, "Not OK")).status], [409, 409, 400]);
  const before = JSON.stringify({ ...raw(b), slug: "" });
  assert.equal((await move(b, "second")).status, 200);
  assert.equal(JSON.stringify({ ...raw(b), slug: "" }), before);
  assert.deepEqual([raw(a).slug, (await api.call("GET", "/api/blogs/second")).json.blog.title, (await api.call("GET", "/api/blogs/same")).json.blog.title], ["same", "Second", "First"]);
});

test("an archived article returns only when its new text is published with restore", async () => {
  const b = s.blog({ slug: "post", content: pack(body()), status: "ARCHIVED", archive: { archivedFrom: "PUBLISHED", reason: "Weak" } });
  const d = (await call("GET", `/articles/${b._id}`)).json;
  await call("POST", `/articles/${b._id}/drafts`, { html: body("<p>New.</p>"), baseHash: d.article.contentHash, latestVersion: 0 });
  const { draft } = (await call("GET", `/articles/${b._id}`)).json;
  await call("POST", `/revisions/${draft._id}/approve`, { checklist: ALL, note: "Ran every example" });
  assert.equal((await call("POST", `/revisions/${draft._id}/publish`, {})).json.error, "archived");
  assert.equal(raw(b).status, "ARCHIVED");
  assert.equal((await call("POST", `/revisions/${draft._id}/publish`, { restore: true })).status, 200);
  assert.deepEqual([raw(b).status, raw(b).archive], ["PUBLISHED", undefined]);
});

test("a submission still in the review queue cannot be published from here", async () => {
  const b = s.blog({ slug: "post", content: pack(body()), status: "UNDER_REVIEW" });
  const d = (await call("GET", `/articles/${b._id}`)).json;
  await call("POST", `/articles/${b._id}/drafts`, { html: body("<p>New.</p>"), baseHash: d.article.contentHash, latestVersion: 0 });
  const { draft } = (await call("GET", `/articles/${b._id}`)).json;
  await call("POST", `/revisions/${draft._id}/approve`, { checklist: ALL, note: "Ran every example" });
  assert.equal((await call("POST", `/revisions/${draft._id}/publish`, {})).json.error, "review_required");
  assert.equal(raw(b).status, "UNDER_REVIEW");
});

test("what the editor can format survives saving, and hidden text tricks do not", () => {
  const kept = [
    '<p style="margin-left:4em">in</p>',
    '<p><span style="font-family:Georgia, serif;font-size:20px;color:#2563eb">big</span><mark data-color="#fde68a" style="background-color:#fde68a;color:inherit">m</mark></p>',
    '<figure class="blog-figure fig-left" style="width:50%"><img src="https://example.com/a.png" alt="A" /><figcaption>Caption</figcaption></figure>',
    '<pre class="code-block-lowlight"><code class="language-javascript">if (a &lt; b) {\n  run();\n}</code></pre>',
  ];
  for (const html of kept) assert.equal(sanitizeArticle(html).html, html);
  assert.ok(!/font-size/.test(sanitizeArticle('<span style="font-size:1px">hidden</span><span style="font-size:0">x</span>').html));
  assert.ok(!/url|expression/.test(sanitizeArticle('<span style="font-family:url(https://evil.test/f)">x</span>').html));
});

test("sanitising keeps quiz, table and video markup and reports hidden code", () => {
  const quiz = '<div class="question-card"><ul class="options"><li><input type="checkbox" checked disabled /> 1</li></ul></div>';
  assert.match(sanitizeArticle(quiz).html, /<input type="checkbox" checked(="")? disabled(="")? \/>/);
  const table = '<table><tr><td colspan="2" style="text-align:center;position:fixed">x</td></tr></table><iframe src="https://www.youtube.com/embed/abc"></iframe><iframe src="https://evil.test/x"></iframe>';
  const out = sanitizeArticle(table).html;
  assert.ok(out.includes("youtube.com/embed/abc") && !out.includes("evil.test") && !out.includes("position") && out.includes("text-align:center"));
  const hidden = "<pre><code>return <AgGridReact rowData={rows} />;</code></pre>";
  assert.deepEqual(sanitizeArticle(hidden).removed, [{ tag: "aggridreact", count: 1 }]);
  assert.ok(analyseArticle({ html: hidden }).issues.some((i) => i.code === "HIDDEN_CODE"));
  assert.ok(!/javascript:/.test(sanitizeArticle('<a href="javascript:alert(1)">x</a><img src="x" onerror="alert(1)">').html));
});

test("partial snippets and output blocks are not reported as broken code", () => {
  const codes = (html) => analyseArticle({ html, title: "t" }).issues.map((i) => i.code);
  assert.ok(!codes('<pre><code class="language-js">origin: (o, done) =&gt; {\n  done(null, true);\n},</code></pre>').includes("CODE_SYNTAX"));
  assert.ok(!codes('<pre><code class="language-text">function\nundefined</code></pre>').includes("CODE_SYNTAX"));
  assert.ok(codes('<pre><code class="language-js">const a = {\n  b: 1;\n};</code></pre>').includes("CODE_SYNTAX"));
});

test("public answers carry the address of a stored photo, not the photo", async () => {
  const s = seed();
  const png = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(4000, 1)]).toString("base64");
  rows(models.User).find((u) => u.userName === "asha").profilePicture = png;
  const other = rows(models.User).find((u) => u.userName === "omar");
  other.profilePicture = Buffer.from("<script>alert(1)</script>".padEnd(3000)).toString("base64");
  const blog = s.blog({ slug: "with-photo", comments: [] });
  const { call, close } = await start();
  const res = await call("GET", `/api/blogs/${blog.slug}`);
  assert.equal(res.status, 200);
  assert.ok(!res.text.includes(png.slice(0, 200)));
  assert.match(res.json.blog.authorDetails.profilePicture, /^https:\/\/backend\.test\/api\/users\/picture\/asha\?v=[0-9a-f]{10}$/);
  const profile = await call("GET", "/api/users/profile/asha");
  assert.ok(!/@/.test(profile.text.replace(/https?:[^"]+/g, "")), "a profile must not show any part of the email address");
  assert.equal((await call("GET", "/api/users/picture/asha?v=1")).status, 200);
  assert.equal((await call("GET", "/api/users/picture/omar")).status, 404, "only real images are served");
  await close();
});
