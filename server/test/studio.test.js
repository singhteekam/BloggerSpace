// 8. Studio: recovering a stuck run, manual runs with automation off, the publishing lock,
// the planner, and approvals that need a person who has read the draft.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
process.env.EDITORIAL_TOKEN_KEY = "ab".repeat(32);
const { models, rows, seed, start, tokenFor, pack, sideEffects } = require("./helpers/harness");
const scheduler = require("../services/editorialScheduler");
const publishing = require("../services/publishing");

const URL_OK = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOP/fire";
const realFetch = globalThis.fetch;
const MIN = 60000;
let api, s, auth, admin, fired, answer;
before(async () => {
  api = await start();
  globalThis.fetch = async (url, init) => { if (String(url).startsWith("http://127.0.0.1")) return realFetch(url, init); fired.push({ url: String(url), init }); return answer(); };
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
const settings = () => rows(models.EditorialSettings)[0];
const run = () => rows(models.EditorialRun).at(-1);
const jobs = () => rows(models.EditorialJob);
const editorial = (b) => rows(models.ContentReview).find((x) => String(x.blog) === String(b._id))?.editorial?.status;
const connect = (preset = "BALANCED") => admin("PUT", `/connection/${preset}`, { url: URL_OK, token: "sk-ant-oat01-FAKE-START-TOKEN" });
const ticket = () => JSON.parse(fired.at(-1).init.body).text.match(/ticket: (\S+)/)[1];
const worker = (path, body = {}, t = ticket()) => api.call("POST", "/api/editorial-worker" + path, { body, headers: { "x-editorial-ticket": t } });
let n = 0;
const good = (over = {}) => ({ outcome: "IMPROVED", title: `Why a closure keeps the old value ${++n}`, summary: "Rewrote the explanation around one concrete bug and ran the sample.", markdown: `All callbacks share one variable, version ${n}.\n\n## What happens\n\n${LONG}`, changes: [{ what: "New opening", why: "No problem to solve" }], editorialCheck: true, ...over });
const CHECK = ["accuracy", "code", "links", "authorship"];
const NOTE = "Read it fully and ran the sample.";
const draftOf = (b) => rows(models.BlogRevision).find((r) => String(r.blog) === String(b._id) && ["DRAFT", "APPROVED"].includes(r.state));
async function improved(count, over) {
  const list = Array.from({ length: count }, (_, i) => archived(typeof over === "function" ? over(i) : over));
  await connect();
  await admin("POST", "/jobs", { ids: list.map((b) => String(b._id)), startNow: true });
  do {
    for (let j; (j = (await worker("/next")).json.job);) assert.equal((await worker(`/jobs/${j.id}/result`, good())).status, 200);
    await worker("/finish");
  } while ((await scheduler.tick()).ok); // the next group of five
  return list;
}
const approve = (b) => api.call("POST", `/api/admin/content/revisions/${draftOf(b)._id}/approve`, { auth, body: { checklist: CHECK, note: NOTE } });
// The campaign needs one finished run of its preset first.
const pilot = () => rows(models.EditorialRun).unshift({ _id: "pilot", preset: "BALANCED", state: "FINISHED", done: 1 });
const lock = () => { delete settings().publishing; }; // a settings document from before the lock existed

test("a run that never reports back is closed on the next look and does not hold up its blogs", async () => {
  const list = Array.from({ length: 5 }, () => archived());
  await connect();
  await admin("POST", "/jobs", { ids: list.map((b) => String(b._id)), startNow: true });
  const first = ticket();
  let live = (await admin("GET", "/live")).json;
  assert.deepEqual([live.status, live.run.contact, live.run.done, live.queue.queued], ["WORKING", "WAITING", 0, 5], "an accepted start is not a result");
  assert.equal((await admin("POST", "/run", {})).status, 409, "a second tap starts nothing");
  assert.equal(fired.length, 1);
  run().startedAt = new Date(Date.now() - 11 * MIN);
  live = (await admin("GET", "/live")).json;
  assert.equal(live.run, null);
  assert.deepEqual([live.lastRun.errorCode, live.lastRun.contact, live.lastRun.retryable, live.queue.queued], ["NO_CONTACT", "NEVER", true, 5]);
  assert.match(live.lastRun.action, /allowed domains/);
  assert.deepEqual(jobs().map((j) => [j.state, j.attempts]), Array(5).fill(["QUEUED", 0]), "no try is used up");
  assert.equal((await worker("/next", {}, first)).status, 401, "a late worker gets nothing");
  // Automation is off the whole time. Retry adds no blogs and starts the same five.
  const r = await admin("POST", `/runs/${live.lastRun._id}/retry`, {});
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([settings().state, jobs().length, run().jobLimit, String(run().retryOf)], ["PAUSED", 5, 5, live.lastRun._id]);
  assert.equal((await worker("/next")).status, 200);
  assert.ok(settings().triggers.BALANCED.lastContactAt, "contact proves the connection");
});

test("blocked domains stop automation at once, while a proven task gets bounded retries", async () => {
  archived();
  await connect();
  pilot();
  await admin("POST", "/control/start");
  await scheduler.tick();
  run().startedAt = new Date(Date.now() - 11 * MIN);
  await scheduler.tick();
  assert.equal(settings().state, "PAUSED");
  assert.match(settings().stateNote, /allowed domains/);
  assert.equal(fired.length, 1, "no wasteful repetition");
  settings().triggers.BALANCED.lastContactAt = new Date();
  await admin("POST", "/control/resume");
  for (let i = 0; i < 3; i++) {
    settings().waitUntil = null;
    await scheduler.tick();
    run().startedAt = new Date(Date.now() - 11 * MIN);
    await scheduler.tick();
    assert.equal(settings().state, i < 2 ? "RUNNING" : "PAUSED", `try ${i + 1}`);
  }
  assert.equal(fired.length, 4);
});

test("a run can be ended by hand, a held blog keeps its tries, and a double finish is harmless", async () => {
  archived();
  await connect();
  await admin("POST", "/jobs", { next: 1, startNow: true });
  const t = ticket();
  const { job } = (await worker("/next")).json;
  assert.equal((await admin("POST", "/control/endRun")).status, 200);
  assert.deepEqual([run().state, run().errorCode, jobs()[0].state, jobs()[0].attempts], ["FAILED", "ENDED", "QUEUED", 0]);
  assert.equal((await worker(`/jobs/${job.id}/result`, good(), t)).status, 401);
  assert.equal((await admin("POST", "/control/endRun")).status, 409);
  assert.equal((await admin("POST", "/run", {})).status, 200);
  const again = (await worker("/next")).json.job;
  const both = await Promise.all([worker(`/jobs/${again.id}/result`, good()), worker(`/jobs/${again.id}/result`, good())]);
  assert.ok(both.some((r) => r.status === 200));
  assert.equal(rows(models.BlogRevision).filter((r) => r.source === "AI_WORKER" && r.state === "DRAFT").length, 1);
  assert.equal(run().done, 1);
});

test("run selected takes exactly those, run now finds the preset that waits, and cancel gives the old status back", async () => {
  const list = Array.from({ length: 4 }, () => archived());
  await connect();
  await admin("POST", "/jobs", { ids: list.map((b) => String(b._id)) });
  const [a, b] = jobs();
  assert.equal((await admin("POST", "/run", { ids: [String(b._id)] })).json.blogs, 1);
  assert.equal((await worker("/next")).json.job.id, String(b._id));
  await worker(`/jobs/${b._id}/result`, good());
  assert.equal((await worker("/next")).json.job, null);
  await worker("/finish");
  await admin("PATCH", "/settings", { preset: "PREMIUM" });
  const r = await admin("POST", "/run", {});
  assert.equal(r.status, 200, r.text);
  assert.equal(run().preset, "BALANCED");
  await admin("POST", "/control/endRun");
  models.ContentReview.findOneAndUpdate({ blog: a.blog }, { $set: {} });
  a.previousStatus = "NEEDS_ATTENTION";
  const c = (await admin("POST", "/jobs/bulk", { action: "cancel", ids: [String(a._id), String(b._id)] })).json;
  assert.equal(c.changed, 1, "a finished job is not cancelled");
  assert.equal(editorial(list[0]), "NEEDS_ATTENTION");
});

test("a connection test starts Claude without giving it a blog", async () => {
  archived();
  await connect();
  await admin("POST", "/jobs", { next: 1 });
  assert.equal((await admin("POST", "/connection/BALANCED/check", {})).status, 200);
  assert.equal(fired.length, 0, "looking costs nothing");
  assert.equal((await admin("POST", "/connection/BALANCED/check", { start: true })).status, 200);
  assert.equal((await worker("/next")).json.job, null);
  await worker("/finish");
  assert.deepEqual([run().trigger, run().state, jobs()[0].state], ["TEST", "FINISHED", "QUEUED"]);
});

test("the campaign waits for its date, keeps to chosen blogs, and settles likely duplicates first", async () => {
  const [x, plain, dup, first] = [archived({ blogViews: 900 }), archived({ blogViews: 50 }), archived({ blogViews: 1 }), archived({ blogViews: 0 })];
  rows(models.ContentReview).push({ blog: dup._id, signals: { similar: [{ slug: plain.slug, title: "t", kind: "TEXT", score: 0.9 }] } });
  const bulk = (body) => admin("POST", "/articles/bulk", body);
  const preview = (await bulk({ action: "EXCLUDE", ids: [String(x._id)] })).json;
  assert.equal(preview.changes, 1);
  assert.equal((await bulk({ action: "EXCLUDE", ids: [String(x._id)], dryRun: false, confirm: 2 })).status, 409);
  await bulk({ action: "EXCLUDE", ids: [String(x._id)], dryRun: false, confirm: 1 });
  await bulk({ action: "PRIORITY", value: 1, ids: [String(first._id)], dryRun: false, confirm: 1 });
  await connect();
  pilot();
  await admin("PATCH", "/settings", { campaignDays: 1 });
  const tomorrow = new Date(Date.now() + 330 * MIN + 86400000).toISOString().slice(0, 10);
  await admin("POST", "/control/start", { startDate: tomorrow });
  assert.deepEqual(await scheduler.tick(), { idle: "campaign has not begun" });
  assert.equal((await admin("GET", "/state")).json.campaign.day, 0);
  Object.assign(settings(), { campaignStartedAt: new Date(), startNow: true, slots: ["00:00"] });
  await scheduler.tick();
  assert.deepEqual(jobs().map((j) => [j.slug, j.action]).sort(), [[dup.slug, "MERGE_CHECK"], [first.slug, "IMPROVE"], [plain.slug, "IMPROVE"]].sort());
  assert.equal(Object.keys(settings().dayTargets).length, 1);
  await admin("POST", "/control/pauseAfterBatch");
  assert.equal(settings().state, "RUNNING");
  assert.ok((await worker("/next")).json.job, "the batch goes on");
  await worker("/finish");
  assert.equal(settings().state, "PAUSED");
});

test("publishing is locked by default for every way to make something public", async () => {
  const [b] = await improved(1);
  await approve(b);
  const p = (await admin("POST", "/publish/preview", { ids: [String(b._id)], reason: "Test" })).json;
  lock();
  assert.equal((await admin("GET", "/live")).json.publishing.locked, true);
  const before = JSON.stringify(raw(b));
  const rev = draftOf(b)._id;
  const mine = s.blog({ status: "ADMIN_DRAFT" });
  for (const [m, path, body] of [
    ["POST", `/api/admin/editorial/publish/${p.batchId}/apply`, { confirm: 1 }], ["POST", `/api/admin/content/revisions/${rev}/publish`, { restore: true }],
    ["POST", "/api/admin/editorial/planner/automation", { on: true }],
  ]) { const r = await api.call(m, path, { auth, body }); assert.deepEqual([r.status, r.json.error], [423, "publishing_locked"], path); }
  const doc = await models.Blog.findById(mine._id);
  doc.status = "ADMIN_PUBLISHED";
  doc.$locals.editorialApproval = true;
  await assert.rejects(doc.save(), /locked/);
  const { restoreBlog } = require("../utils/blogLifecycle");
  await assert.rejects(restoreBlog(models.Blog, String(b._id), { adminId: String(s.admin._id), reason: "x" }), /locked/);
  assert.equal(JSON.stringify(raw(b)), before);
  assert.equal((await admin("POST", "/planner/lock", { locked: false })).status, 400, "unlocking has to be typed");
  assert.equal((await admin("POST", "/planner/lock", { locked: false, confirm: "UNLOCK" })).status, 200);
  assert.equal(raw(b).status, "ARCHIVED", "unlocking publishes nothing");
  assert.equal((await admin("POST", `/publish/${p.batchId}/apply`, { confirm: 1 })).json.done, 1);
  await admin("POST", "/planner/lock", { locked: true });
  assert.equal((await admin("POST", `/publish/${p.batchId}/undo`)).json.undone, 1, "taking back works while locked");
});

test("a plan is only a proposal, spreads topics, and goes out only unlocked, switched on and due", async () => {
  const list = await improved(6, (i) => ({ category: i < 3 ? "React" : "Java" }));
  for (const b of list) assert.equal((await approve(b)).status, 200);
  const extra = archived();
  const start = publishing.addDays(publishing.dayOf(Date.now()), 1);
  const p = (await admin("POST", "/planner/propose", { startDate: start, perDay: 2, times: ["09:00", "18:00"] })).json;
  assert.deepEqual([p.items.length, p.days, p.unplaced], [6, 3, 0]);
  assert.equal(rows(models.PublishingSlot).length, 0, "nothing is stored yet");
  for (let i = 0; i < 6; i += 2) assert.notEqual(p.items[i].category, p.items[i + 1].category, "two topics a day");
  assert.equal(p.items[0].at, new Date(`${start}T03:30:00Z`).toISOString(), "times are Indian time");
  const items = p.items.map(({ blog, at }) => ({ blog, at }));
  assert.equal((await admin("POST", "/planner/confirm", { items, confirm: 5 })).status, 400);
  assert.equal((await admin("POST", "/planner/confirm", { items: [...items, { blog: String(extra._id), at: items[0].at }], confirm: 7 })).status, 409, "an unapproved blog spoils the plan");
  lock();
  assert.match((await admin("POST", "/planner/confirm", { items, confirm: 6 })).json.message, /locked/);
  assert.equal((await admin("POST", "/planner/confirm", { items, confirm: 6 })).json.planned, 0, "no second entry for a blog");
  const slots = rows(models.PublishingSlot);
  const due = Date.parse(items[0].at) + MIN;
  assert.deepEqual(await publishing.publishDue(due), { publishing: "locked" });
  await admin("POST", "/planner/lock", { locked: false, confirm: "UNLOCK" });
  assert.deepEqual(await publishing.publishDue(due), { publishing: "off" });
  await admin("POST", "/planner/automation", { on: true });
  assert.deepEqual(await publishing.publishDue(Date.parse(items[0].at) - MIN), { publishing: "0 of 0 due", due: 0 });
  assert.deepEqual(await publishing.publishDue(due), { publishing: "1 of 1 due", due: 1 });
  slots[0].finishedAt = new Date(due);
  assert.deepEqual(await publishing.publishDue(due), { publishing: "waiting for the gap between two blogs" }, "never two at once");
  slots[0].finishedAt = new Date(0);
  assert.deepEqual(await publishing.publishDue(due), { publishing: "0 of 0 due", due: 0 }, "never twice");
  assert.deepEqual(slots.map((x) => x.state), ["PUBLISHED", ...Array(5).fill("SCHEDULED")]);
  assert.equal(raw({ _id: slots[0].blog }).status, "PUBLISHED");
  assert.equal((await admin("POST", `/publish/${slots[0].batch}/undo`)).json.undone, 1);
  // A withdrawn approval takes the blog out of the plan, and a very late entry waits for a person.
  await admin("POST", `/review/${slots[1].blog}/decide`, { decision: "TECHNICAL", note: "Check the version" });
  assert.deepEqual([slots[1].state, draftOf({ _id: slots[1].blog }).state], ["CANCELLED", "DRAFT"]);
  await publishing.publishDue(Date.parse(items[2].at) + 13 * 60 * MIN);
  assert.equal(slots[2].state, "SCHEDULED");
  assert.equal((await admin("POST", "/planner/move", { ids: [String(slots[2]._id)], days: 7 })).status, 200);
  assert.equal((await admin("POST", "/planner/cancel", { plan: slots[2].plan })).status, 200);
  assert.equal(slots.filter((x) => x.active).length, 0);
  assert.equal(sideEffects.emails.length, 0);
});

test("several drafts are approved together only when each was marked as read", async () => {
  const [a, b, c] = await improved(3);
  const ids = [a, b, c].map((x) => String(x._id));
  await admin("POST", `/revisions/${draftOf(a)._id}/read`, {});
  await admin("POST", `/revisions/${draftOf(b)._id}/read`, {});
  await admin("POST", `/review/${b._id}/decide`, { decision: "AUTHOR", note: "Ask for the year" });
  const p = (await admin("POST", "/articles/bulk", { action: "APPROVE", ids })).json;
  assert.deepEqual([p.changes, p.skipped.map((x) => x.why).sort()], [1, ["Not marked as read", "Still needs a decision of its own"]]);
  assert.equal((await admin("POST", "/articles/bulk", { action: "APPROVE", ids, dryRun: false, confirm: 1, checklist: ["code"], note: NOTE })).json.changed, 0, "the checklist still counts");
  assert.equal((await admin("POST", "/articles/bulk", { action: "APPROVE", ids, dryRun: false, confirm: 1, checklist: CHECK, note: NOTE })).json.changed, 1);
  assert.deepEqual([a, b, c].map((x) => draftOf(x).state), ["APPROVED", "DRAFT", "DRAFT"]);
  assert.equal(raw(a).status, "ARCHIVED");
  const list = (await admin("GET", "/review?group=ready")).json;
  assert.deepEqual([list.counts.ready, list.counts.author, list.counts.approved], [1, 1, 1]);
  const st = (await admin("GET", "/state")).json;
  assert.deepEqual(st.review, { toRead: 1, read: 1, approved: 1, scheduled: 0, published: 0 });
});

test("the new screens are for admins only and answer with real figures", async () => {
  await improved(1);
  const paths = ["/live", "/state", "/analytics?days=30", "/review", "/planner", "/runs", `/runs/${run()._id}`, "/events"];
  for (const p of paths) {
    assert.equal((await admin("GET", p)).status, 200, p);
    assert.equal((await api.call("GET", "/api/admin/editorial" + p, { auth: tokenFor(s.author, "user") })).status, 401, p);
    assert.ok(!/ticketHash|sk-ant|routineId/.test((await admin("GET", p)).text), p);
  }
  for (const p of ["/planner/lock", "/planner/confirm", "/planner/automation", "/articles/bulk", "/jobs/bulk"]) assert.equal((await api.call("POST", "/api/admin/editorial" + p, { auth: tokenFor(s.reviewer, "reviewer"), body: { locked: false, confirm: "UNLOCK" } })).status, 401, p);
  const a = (await admin("GET", "/analytics?days=7")).json;
  assert.deepEqual([a.days.length, a.days.at(-1).done, a.runs.drafts, a.outcomes], [7, 1, 1, [{ name: "IMPROVED", count: 1 }]]);
});
