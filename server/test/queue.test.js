// 7. Private editorial queue: who may do what, one worker per article, checks, recovery,
// no billed API, no way to publish, and the separate bulk publishing with undo.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const pako = require("pako");
process.env.EDITORIAL_TOKEN_KEY = "ab".repeat(32);
const { models, rows, seed, start, tokenFor, pack, sideEffects, SECRET } = require("./helpers/harness");
const queue = require("../services/editorialQueue");
const scheduler = require("../services/editorialScheduler");

const TOKEN = "sk-ant-oat01-FAKE-START-TOKEN-MUST-NOT-LEAK";
const URL_OK = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOP/fire";
const realFetch = globalThis.fetch;
let api, s, auth, admin, fired, answer;
before(async () => {
  api = await start();
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("http://127.0.0.1")) return realFetch(url, init);
    fired.push({ url: String(url), init });
    return answer();
  };
});
after(() => { globalThis.fetch = realFetch; return api.close(); });
beforeEach(() => {
  s = seed();
  fired = [];
  answer = () => new Response(JSON.stringify({ claude_code_session_url: "https://claude.ai/code/session_x" }), { status: 200 });
  auth = tokenFor(s.admin, "Admin");
  admin = (method, path, body) => api.call(method, "/api/admin/editorial" + path, { auth, body });
});

const LONG = "This paragraph explains the idea in enough detail for the length checks used by the importer to accept it as a real article body. ".repeat(3);
const archived = (over = {}) => s.blog({ status: "ARCHIVED", archive: { archivedFrom: "PUBLISHED", archivedAt: new Date(), reason: "r" }, content: pack(`<h2>Old</h2><p>${LONG}</p>`), ...over });
const raw = (b) => rows(models.Blog).find((x) => String(x._id) === String(b._id));
const editorial = (b) => rows(models.ContentReview).find((x) => String(x.blog) === String(b._id))?.editorial?.status;
const connect = () => admin("PUT", "/connection/BALANCED", { url: URL_OK, token: TOKEN });
const ticket = () => JSON.parse(fired.at(-1).init.body).text.match(/ticket: (\S+)/)[1];
const worker = (path, body = {}, t = ticket()) => api.call("POST", "/api/editorial-worker" + path, { body, headers: { "x-editorial-ticket": t } });
const good = (over = {}) => ({
  outcome: "IMPROVED", title: "Why a closure keeps the old value", summary: "Rewrote the explanation around one concrete bug and ran the sample.",
  markdown: `The counter prints 3 three times, because all callbacks share one variable.\n\n## What happens\n\n${LONG}\n\n\`\`\`js\nconst a = 1;\nconsole.log(a);\n\`\`\``,
  changes: [{ what: "New opening", why: "The old one had no problem to solve" }], checks: [{ what: "Sample", result: "1", method: "RUN" }], sources: [{ title: "MDN", url: "https://developer.mozilla.org/" }], editorialCheck: true, ...over,
});
const startOne = async (over) => { const b = archived(over); await connect(); await admin("POST", "/jobs", { ids: [String(b._id)], startNow: true }); return b; };

test("only an admin reaches the controls, and only a running ticket reaches the worker API", async () => {
  const routes = [["GET", "/state"], ["PATCH", "/settings"], ["POST", "/jobs"], ["GET", "/jobs"], ["PUT", "/connection/BALANCED"], ["POST", "/control/start"], ["POST", "/run"], ["GET", "/events"], ["GET", "/overview"], ["GET", "/authors"], ["GET", "/site-health"], ["GET", "/publish"], ["POST", "/publish/preview"], ["POST", "/publish/x/apply"], ["POST", "/publish/x/undo"]];
  for (const who of [undefined, tokenFor(s.author, "user"), tokenFor(s.reviewer, "reviewer")]) {
    for (const [m, p] of routes) assert.equal((await api.call(m, "/api/admin/editorial" + p, { auth: who, body: m === "GET" ? undefined : {} })).status, 401, `${m} ${p}`);
  }
  await startOne();
  for (const t of ["", "x".repeat(43), auth]) assert.equal((await worker("/next", {}, t)).status, 401);
  // The ticket is no admin login.
  assert.equal((await api.call("GET", "/api/admin/editorial/state", { auth: "Bearer " + ticket() })).status, 401);
});

test("API keys, other addresses and separately billed models are refused, and the token is never shown", async () => {
  assert.equal((await admin("PUT", "/connection/BALANCED", { url: URL_OK, token: "sk-ant-api03-something-long-enough" })).status, 400);
  assert.equal((await admin("PUT", "/connection/BALANCED", { url: "https://api.anthropic.com/v1/messages", token: TOKEN })).status, 400);
  assert.equal((await admin("PUT", "/connection/BALANCED", { url: "https://evil.test/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOP/fire", token: TOKEN })).status, 400);
  assert.equal((await admin("PUT", "/connection/CUSTOM", { url: URL_OK, token: TOKEN, model: "Fable 5.2" })).status, 409);
  assert.equal((await connect()).status, 200);
  assert.ok(!JSON.stringify(rows(models.EditorialSettings)).includes("MUST-NOT-LEAK"), "stored encrypted");
  const state = await admin("GET", "/state");
  assert.ok(!state.text.includes("MUST-NOT-LEAK") && !/token/i.test(state.text));
  assert.equal(state.json.presets.find((p) => p.id === "BALANCED").available, true);
  assert.equal(state.json.presets.find((p) => p.id === "PREMIUM").available, false);
});

test("a finished job is a private draft: the article, its status and the public site do not change", async () => {
  const b = await startOne();
  const before = JSON.stringify(raw(b));
  assert.equal(fired[0].url, URL_OK);
  assert.ok(!fired[0].init.body.includes(b.title), "no article data in the start call");
  const { json } = await worker("/next");
  assert.equal(json.job.article.slug, b.slug);
  assert.match(json.job.task, /cleaner wording[\s\S]*leftOut[\s\S]*humanNeeded/); // the rules travel with the job
  for (const secret of [...Object.values(SECRET), "Asha", "asha"]) assert.ok(!JSON.stringify(json).includes(secret), "no personal data for the worker");
  assert.equal((await worker("/next")).json.job.id, json.job.id, "asking again returns the same article");
  const done = await worker(`/jobs/${json.job.id}/result`, good());
  assert.equal(done.status, 200, done.text);
  assert.equal((await worker(`/jobs/${json.job.id}/result`, good())).json.message, "Already saved.");
  assert.equal(JSON.stringify(raw(b)), before);
  const drafts = rows(models.BlogRevision).filter((r) => String(r.blog) === String(b._id));
  assert.deepEqual(drafts.map((r) => [r.version, r.state, r.source]), [[1, "SNAPSHOT", "ORIGINAL"], [2, "DRAFT", "AI_WORKER"]]);
  assert.equal(drafts[1].aiAssisted, true);
  assert.equal(editorial(b), "READY_FOR_REVIEW");
  assert.equal((await api.call("GET", `/api/blogs/${b.slug}`)).status, 404);
  assert.equal(sideEffects.emails.length + sideEffects.revalidations.length, 0);
  assert.equal((await worker("/next")).json.job, null);
  assert.equal((await worker("/finish")).status, 200);
  assert.equal((await worker("/next")).status, 401, "the ticket ends with the run");
  // A draft still needs a person: it cannot be published directly.
  assert.equal((await api.call("POST", `/api/admin/content/revisions/${drafts[1]._id}/publish`, { auth, body: { restore: true } })).status, 409);
});

test("filler, invented experience, dead links and unescaped tags are sent back; the fourth refusal ends the try", async () => {
  await startOne();
  const { json } = await worker("/next");
  const send = (over) => worker(`/jobs/${json.job.id}/result`, good(over));
  assert.match((await send({ markdown: "In today's fast-paced digital world closures matter.\n\n" + LONG })).text, /Filler phrase/);
  assert.match((await send({ markdown: "When I worked at a bank this failed.\n\n" + LONG })).text, /Personal claim/);
  assert.match((await send({ markdown: LONG + "\n\n[more](/blogs/not-a-public-article)" })).text, /not public/);
  const last = await send({ markdown: LONG + "\n\n<MyWidget>x</MyWidget>" });
  assert.match(last.text, /not escaped/);
  assert.equal(last.json.retry, false);
  assert.equal(rows(models.BlogRevision).length, 0);
  assert.equal(rows(models.EditorialJob)[0].state, "QUEUED");
});

test("an article is queued once, and work by a person is never replaced", async () => {
  const b = archived();
  await connect();
  const ids = [String(b._id)];
  assert.equal((await admin("POST", "/jobs", { ids })).json.added, 1);
  assert.deepEqual((await admin("POST", "/jobs", { ids })).json.skipped, [{ slug: b.slug, why: "Already in the queue" }]);
  await admin("POST", "/run", {});
  assert.equal((await admin("POST", "/run", {})).status, 409, "one run at a time");
  const { json } = await worker("/next");
  const detail = (await api.call("GET", `/api/admin/content/articles/${b._id}`, { auth })).json;
  const save = await api.call("POST", `/api/admin/content/articles/${b._id}/drafts`, { auth, body: { title: b.title, html: `<h2>Mine</h2><p>${LONG}</p>`, baseHash: detail.article.contentHash, latestVersion: detail.latestVersion, note: "" } });
  assert.equal(save.status, 200, save.text);
  assert.equal((await worker(`/jobs/${json.job.id}/result`, good())).status, 409);
  assert.equal(rows(models.BlogRevision).find((r) => r.state === "DRAFT").source, "EDITOR");
  assert.equal(editorial(b), "READY_FOR_REVIEW");
});

test("a lost run gives its article back, failures stop after three tries, and a refused start waits", async () => {
  const b = await startOne();
  await worker("/next");
  const job = () => rows(models.EditorialJob)[0];
  const run = () => rows(models.EditorialRun).at(-1);
  run().lastContactAt = new Date(Date.now() - 60 * 60000);
  await queue.recover();
  assert.equal(job().state, "QUEUED");
  assert.equal(run().state, "FAILED");
  assert.ok(rows(models.EditorialSettings)[0].waitUntil > new Date());
  for (let i = 0; i < 2; i++) {
    job().notBefore = new Date(0);
    await admin("POST", "/run", {});
    await worker(`/jobs/${(await worker("/next")).json.job.id}/fail`, { reason: "Could not check the version" });
    await worker("/finish");
  }
  assert.equal(job().state, "FAILED");
  assert.equal(editorial(b), "FAILED");
  assert.equal((await admin("POST", "/control/retryFailed")).json.message, "1 blog is back in the queue.");
  answer = () => new Response("{}", { status: 429, headers: { "retry-after": "7200" } });
  assert.equal((await admin("POST", "/run", {})).status, 409);
  assert.ok(rows(models.EditorialSettings)[0].waitUntil - Date.now() > 7000 * 1000);
  assert.equal(job().state, "QUEUED", "no article is lost when Claude refuses");
});

test("the schedule starts nothing while paused or after the daily limit, and completes on its own", async () => {
  const list = [archived({ blogViews: 1 }), archived({ blogViews: 90 }), archived({ blogViews: 50 })];
  s.blog({}); // a public article is never taken by the campaign
  await connect();
  assert.deepEqual(await scheduler.tick(), { idle: "paused" });
  assert.equal((await admin("POST", "/control/start")).status, 409, "a few blogs have to be tried first");
  rows(models.EditorialRun).push({ _id: "p", preset: "BALANCED", state: "FINISHED", done: 1 });
  await admin("PATCH", "/settings", { dailyCap: 2, slots: ["00:00"], campaignDays: 2 });
  await admin("POST", "/control/start", { at: "SLOT" });
  assert.deepEqual(await scheduler.tick(), { idle: "campaign has not begun" }, "the only start time of today is over");
  assert.equal(fired.length, 0);
  await admin("POST", "/control/start", { at: "NOW" });
  assert.equal((await scheduler.tick()).ok, true);
  assert.deepEqual(await scheduler.tick(), { idle: "run in progress" });
  const seen = [];
  for (let n; (n = (await worker("/next")).json.job);) { seen.push(n.article.slug); await worker(`/jobs/${n.id}/result`, good({ outcome: "UNSUITABLE", title: undefined })); }
  assert.deepEqual(seen, [list[1].slug, list[2].slug], "most viewed first, and no more than the target");
  await worker("/finish");
  assert.deepEqual(await scheduler.tick(), { idle: "next slot has not come" });
  await admin("PATCH", "/settings", { dailyCap: 50, campaignDays: 1 });
  await admin("POST", "/control/start", { at: "NOW", restart: true });
  await scheduler.tick();
  await admin("POST", "/control/pause");
  assert.equal((await worker("/next")).json.job, null, "pause also stops a running schedule");
  await worker("/finish");
  assert.deepEqual(await scheduler.tick(), { idle: "paused" });
  await admin("POST", "/control/resume");
  await scheduler.tick();
  await worker(`/jobs/${(await worker("/next")).json.job.id}/result`, good({ outcome: "UNSUITABLE" }));
  await worker("/finish");
  await admin("POST", "/control/resume", { at: "NOW" });
  assert.deepEqual(await scheduler.tick(), { idle: "completed" });
  const st = (await admin("GET", "/state")).json;
  assert.equal(st.settings.state, "COMPLETED");
  assert.deepEqual([st.progress.total, st.progress.remaining, st.progress.unsuitable], [3, 0, 3]);
});

test("an article that needs the author's own experience stops early with questions and no draft", async () => {
  const b = await startOne();
  const job = (await worker("/next")).json.job;
  const early = { outcome: "AUTHOR_CONFIRMATION", summary: "Only a general description. It needs what the author saw and did." };
  const refused = await worker(`/jobs/${job.id}/result`, early);
  assert.equal(refused.status, 422);
  assert.match(refused.json.errors.join(" "), /authorQuestions/);
  assert.equal((await worker(`/jobs/${job.id}/result`, { ...early, authorQuestions: ["Which part did you build yourself?"] })).status, 200);
  assert.equal(editorial(b), "AUTHOR_APPROVAL_REQUIRED");
  assert.equal(rows(models.BlogRevision).filter((r) => r.state === "DRAFT").length, 0);
  assert.match(rows(models.ContentReview).find((r) => String(r.blog) === String(b._id)).editorial.note, /Which part did you build yourself/);
  await worker("/finish");
});

test("a draft keeps what was left out and what only a person can add", async () => {
  await startOne();
  await worker(`/jobs/${(await worker("/next")).json.job.id}/result`, good({ leftOut: ["An old version table, because it no longer applies."], humanNeeded: "A real case from the author's own project." }));
  const { ai } = rows(models.BlogRevision).find((r) => r.state === "DRAFT");
  assert.deepEqual([ai.leftOut.length, ai.humanNeeded], [1, "A real case from the author's own project."]);
  await worker("/finish");
});

test("bulk publishing takes only approved drafts, needs the exact number, and can be undone", async () => {
  s.blog({ slug: "other-article" });
  const b = await startOne({ archive: { archivedFrom: "PUBLISHED", archivedAt: new Date(), reason: "r", redirectTo: "other-article" } });
  const other = archived();
  await worker(`/jobs/${(await worker("/next")).json.job.id}/result`, good());
  await worker("/finish");
  const draft = rows(models.BlogRevision).find((r) => r.state === "DRAFT");
  const ids = [String(b._id), String(other._id)];
  assert.equal((await admin("POST", "/publish/preview", { ids, reason: "Test" })).json.ready, 0, "not approved yet");
  const checklist = ["accuracy", "code", "links", "authorship"];
  assert.equal((await api.call("POST", `/api/admin/content/revisions/${draft._id}/approve`, { auth, body: { checklist, note: "Read it fully and ran the sample." } })).status, 200);
  assert.equal(editorial(b), "APPROVED");
  assert.equal(raw(b).status, "ARCHIVED", "approval alone publishes nothing");
  const p = (await admin("POST", "/publish/preview", { ids, reason: "Test" })).json;
  assert.deepEqual([p.ready, p.blocked, p.publicAfter - p.publicBefore], [1, 1, 1]);
  assert.equal((await admin("POST", `/publish/${p.batchId}/apply`, { confirm: 2 })).status, 400);
  const original = raw(b).content;
  const r = (await admin("POST", `/publish/${p.batchId}/apply`, { confirm: 1 })).json;
  assert.deepEqual([r.done, r.left, r.failed], [1, 0, []]);
  assert.equal(raw(b).status, "PUBLISHED");
  assert.equal(raw(b).archive, undefined, "the old redirect is gone");
  assert.match(pako.inflate(Buffer.from(raw(b).content, "base64"), { to: "string" }), /share one variable/);
  assert.equal(raw(other).status, "ARCHIVED");
  const u = (await admin("POST", `/publish/${p.batchId}/undo`)).json;
  assert.deepEqual([u.undone, u.failed], [1, []]);
  assert.deepEqual([raw(b).status, raw(b).content === original, raw(b).archive.redirectTo], ["ARCHIVED", true, "other-article"]);
  assert.equal(sideEffects.emails.length, 0);
});

test("dashboards count real records and show no private account data", async () => {
  const b = s.blog({});
  archived();
  for (const path of ["/overview", "/authors", `/authors/${s.author._id}`, "/site-health", "/publish", "/jobs", "/runs", "/events"]) {
    const r = await admin("GET", path);
    assert.equal(r.status, 200, path + r.text);
    for (const v of Object.values(SECRET)) assert.ok(!r.text.includes(v), path);
  }
  const o = (await admin("GET", "/overview")).json;
  assert.deepEqual(o.articles, { total: 2, public: 1, archived: 1, publicWithIssues: 0 });
  assert.deepEqual([o.engagement.views, o.engagement.likes, o.engagement.comments, o.people.members], [7, 1, 1, 3]);
  assert.ok(b);
});
