// 9. Batches of up to 50, the 30-day campaign, new blogs, pictures from data and approvals
// that belong to one exact version. Simulated: Claude is never called.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
process.env.EDITORIAL_TOKEN_KEY = "ab".repeat(32);
const { models, rows, seed, start, tokenFor, pack, sideEffects } = require("./helpers/harness");
const queue = require("../services/editorialQueue");
const scheduler = require("../services/editorialScheduler");
const publishing = require("../services/publishing");
const plan = require("../utils/campaignPlan");
const { buildVisual, placeVisuals } = require("../utils/visuals");
const { atTime, dayOf, addDays } = require("../utils/indianTime");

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
const many = (k, over = {}) => Array.from({ length: k }, () => archived(over));
const jobs = () => rows(models.EditorialJob);
const settings = () => rows(models.EditorialSettings)[0];
const run = () => rows(models.EditorialRun).at(-1);
const connect = () => admin("PUT", "/connection/BALANCED", { url: URL_OK, token: "sk-ant-oat01-FAKE-START-TOKEN" });
const pilot = () => rows(models.EditorialRun).unshift({ _id: "pilot", preset: "BALANCED", state: "FINISHED", done: 1 });
const ticket = () => JSON.parse(fired.at(-1).init.body).text.match(/ticket: (\S+)/)[1];
const worker = (path, body = {}, t = ticket()) => api.call("POST", "/api/editorial-worker" + path, { body, headers: { "x-editorial-ticket": t } });
let n = 0;
const good = (over = {}) => ({ outcome: "IMPROVED", title: `A better title for this subject number ${++n}`, summary: "Rewrote the explanation around one concrete case and checked it.", markdown: `The answer comes first, version ${n}.\n\n## What happens\n\n${LONG}`, changes: [{ what: "New opening", why: "No problem to solve" }], editorialCheck: true, ...over });
async function work(limit = 99) { let k = 0; for (let j; k < limit && (j = (await worker("/next")).json.job); k += 1) { const r = await worker(`/jobs/${j.id}/result`, good()); assert.equal(r.status, 200, r.text); } return k; }
const confirm = async (body) => { const p = (await admin("POST", "/batches/preview", body)).json; return admin("POST", "/batches", { ...body, confirm: p.count }); };
const CHECK = ["accuracy", "code", "links", "authorship"];

test("50 blogs run from one tap in groups of five, survive lost runs, and give one draft each", async () => {
  many(55);
  await connect();
  const body = { scope: "NEXT", count: 50 };
  const p = (await admin("POST", "/batches/preview", body)).json;
  assert.deepEqual([p.count, p.runs, p.presets.map((x) => [x.id, x.count]), p.minutes], [50, 10, [["BALANCED", 50]], null], "no time is claimed before it was measured");
  assert.equal(jobs().length + fired.length, 0, "a preview stores and starts nothing");
  assert.equal((await admin("POST", "/batches", { ...body, confirm: 40 })).status, 409);
  assert.equal((await admin("POST", "/batches/preview", { scope: "NEXT", count: 51 })).status, 400);
  const r = await admin("POST", "/batches", { ...body, confirm: 50 });
  assert.equal(r.status, 200, r.text);
  assert.equal(settings().state, "PAUSED", "the campaign stays off");
  assert.deepEqual([fired.length, run().only.length], [1, 5]);
  // Repeated checks at the same time start nothing twice.
  await Promise.all([scheduler.tick(), scheduler.tick(), scheduler.tick()]);
  assert.equal(fired.length, 1);
  await work(2);
  await worker("/next"); // takes the third and disappears
  run().lastContactAt = new Date(Date.now() - 60 * MIN);
  await scheduler.tick();
  assert.equal(run().errorCode, "LOST_CONTACT");
  assert.equal(rows(models.EditorialBatch)[0].groupSize, 2, "smaller groups after a lost run");
  let guard = 0;
  while (rows(models.EditorialBatch)[0].open && guard++ < 60) {
    settings().waitUntil = null;
    jobs().forEach((j) => { j.notBefore = new Date(0); });
    if ((await scheduler.tick()).ok) { assert.ok(run().only.length <= 5); await work(); await worker("/finish"); }
  }
  const b = (await admin("GET", `/batches/${r.json.batch}`)).json;
  assert.deepEqual([b.state, b.done, b.failed, b.waiting, b.drafts], ["DONE", 50, 0, 0, 50]);
  assert.equal(jobs().length, 50, "five were never touched");
  const drafts = rows(models.BlogRevision).filter((x) => x.state === "DRAFT");
  assert.equal(new Set(drafts.map((d) => String(d.blog))).size, drafts.length);
  assert.equal(drafts.length, 50);
  assert.equal(rows(models.Blog).filter((x) => x.status !== "ARCHIVED").length, 0);
  assert.equal((await scheduler.tick()).idle, "paused");
});

test("waiting blogs are kept, joined and never doubled; pause, resume and cancel work on the batch", async () => {
  const five = many(5);
  many(10);
  await connect();
  await admin("POST", "/jobs", { ids: five.map((b) => String(b._id)) });
  const ids = jobs().map((j) => String(j._id));
  const next = (await admin("POST", "/batches/preview", { scope: "NEXT", count: 10 })).json;
  assert.equal(next.count, 10);
  assert.ok(next.excluded.some((e) => /queue already/.test(e.why) && e.count === 5));
  const r = (await confirm({ scope: "WAITING", count: 50 })).json;
  assert.equal(r.total, 5);
  assert.deepEqual(jobs().map((j) => String(j._id)), ids, "the same five jobs");
  assert.equal((await confirm({ scope: "WAITING", count: 50 })).status, 409, "a second tap finds nothing");
  await work(1);
  await admin("POST", `/batches/${r.batch}/pause`);
  assert.ok(!(await worker("/next")).json.job);
  await worker("/finish");
  assert.equal((await scheduler.tick()).idle, "paused");
  assert.equal((await admin("POST", `/batches/${r.batch}/resume`)).status, 200);
  await work(1);
  await admin("POST", `/batches/${r.batch}/cancel`);
  await worker("/finish");
  await scheduler.tick();
  const b = (await admin("GET", `/batches/${r.batch}`)).json;
  assert.deepEqual([b.state, b.done, b.cancelled], ["DONE", 2, 3]);
  await admin("POST", `/batches/${r.batch}/retry`);
  assert.equal(await work(), 3);
});

test("a plan limit pauses, waits longer each time and gives up after some tries; nothing is lost", async () => {
  many(6);
  await connect();
  answer = () => new Response("{}", { status: 429 });
  const r = (await confirm({ scope: "NEXT", count: 6 })).json;
  assert.match(r.message, /Not started yet/);
  const waits = [settings().waitUntil - Date.now()];
  assert.equal((await scheduler.tick()).idle, "waiting after a refused start");
  for (let i = 0; i < 12 && rows(models.EditorialBatch)[0].state === "ACTIVE"; i++) { settings().waitUntil = null; await scheduler.tick(); if (settings().waitUntil) waits.push(settings().waitUntil - Date.now()); }
  assert.ok(waits[1] > waits[0] && fired.length <= 8);
  assert.equal(rows(models.EditorialBatch)[0].state, "PAUSED");
  assert.equal(jobs().filter((j) => j.state === "QUEUED").length, 6);
  assert.ok(fired.every((f) => f.url === URL_OK), "never another model or address");
  answer = () => new Response("{}", { status: 200 });
  await admin("POST", `/batches/${r.batch}/resume`);
  assert.equal(await work(), 5);
});

test("1,185 blogs in 30 days are 40 and 39 a day, in four portions, whatever changes on the way", () => {
  const c = plan.configOf({ campaignDays: 30, dailyCap: 50 });
  const startedAt = atTime("2027-01-01", "05:00");
  const cal = plan.calendar(c, { left: 1185, startedAt, now: +startedAt });
  // After the last start time of a day the clock begins tomorrow, so 30 days stay 30 days.
  const evening = +atTime("2026-12-31", "19:30");
  assert.equal(+plan.beginning(c, { now: evening }), +atTime("2027-01-01", "00:00"));
  assert.equal(+plan.beginning(c, { now: evening, startNow: true }), evening);
  assert.equal(+plan.beginning(c, { now: evening, startDate: "2027-01-05" }), +atTime("2027-01-05", "00:00"));
  assert.equal(+plan.beginning({ ...c, weekdays: [1] }, { now: evening }), +atTime("2027-01-04", "00:00"), "the first Monday");
  assert.equal(plan.calendar(c, { left: 1185, startedAt: plan.beginning(c, { now: evening }), now: evening }).days.length, 30);
  assert.deepEqual([cal.days.length, cal.planned, cal.unplaced], [30, 1185, 0]);
  assert.deepEqual(cal.days.map((d) => d.count), [...Array(15).fill(40), ...Array(15).fill(39)]);
  assert.deepEqual([cal.days[0], cal.days[29]].map((d) => d.slots.map((x) => x.count)), [[10, 10, 10, 10], [10, 10, 10, 9]]);
  assert.equal(plan.dayTarget(c, 1000, 20), 50);
  assert.equal(plan.dayTarget(c, 1185, 10), 50, "the limit is never passed to catch up");
  assert.equal(plan.calendar(c, { left: 1185, startedAt: atTime("2027-01-01", "05:00"), now: +atTime("2027-01-20", "05:00") }).unplaced, 1185 - 11 * 50);
  assert.equal(plan.currentSlot(c, { now: +atTime("2027-01-02", "10:07"), startedAt }).id, "2027-01-02T10:00");
  assert.equal(+plan.nextSlot(c, { now: +atTime("2027-01-02", "18:07"), startedAt }), +atTime("2027-01-03", "06:00"));
});

test("each slot is used once, manual work counts, and the day's number is kept", async () => {
  many(12);
  await connect();
  pilot();
  await admin("PATCH", "/settings", { campaignDays: 2, slots: ["00:00", "00:01"], dailyCap: 50 });
  settings().state = "RUNNING";
  settings().campaignStartedAt = atTime(dayOf(Date.now()), "00:00");
  // Two done by hand first: 12 over two days is 6 today, so 4 are left for today.
  await confirm({ scope: "NEXT", count: 2 });
  await work();
  await worker("/finish");
  await scheduler.tick();
  const slot = rows(models.EditorialBatch).find((b) => b.kind === "CAMPAIGN");
  assert.equal(slot.slotId, `${dayOf(Date.now())}T00:01`);
  assert.equal(slot.total, 3, "half of today's six; the missed slot is not made up");
  await Promise.all([scheduler.tick(), scheduler.tick()]);
  assert.equal(rows(models.EditorialBatch).filter((b) => b.kind === "CAMPAIGN").length, 1);
  await work();
  await worker("/finish");
  assert.equal((await scheduler.tick()).idle, "next slot has not come");
  const st = (await admin("GET", "/state")).json;
  assert.deepEqual([st.campaign.doneToday, st.campaign.dailyTarget, st.campaign.remaining], [5, 6, 7]);
  const live = (await admin("GET", "/live")).json;
  assert.ok(live.next.slotAt && live.next.nextCheckAt && /time slot/.test(live.next.reason));
  const pre = (await admin("POST", "/campaign/preview", { campaignDays: 1, dailyCap: 2 })).json;
  assert.ok(pre.unplaced > 0 && /too few/.test(pre.warnings[0]));
});

test("a new blog on any subject becomes a private draft that nobody else can see", async () => {
  s.blog({ title: "Two days in Jaipur with small children", slug: "jaipur-children" });
  await connect();
  const own = (await admin("POST", "/topics", { origin: "OWN", title: "Two days in Jaipur with small kids and children", brief: {} })).json;
  assert.equal(own.overlap[0].slug, "jaipur-children");
  const notes = "In March 2024 we walked from the station to the old market. The rickshaw was 120 rupees and my daughter slept the whole way.";
  const media = [{ url: "https://res.cloudinary.com/demo/market.jpg", alt: "The old market in the morning", credit: "Photo: owner" }];
  assert.equal((await admin("POST", "/topics", { origin: "NOTES", title: "A slow morning at the old market", brief: { notes, media } })).status, 400, "rights have to be confirmed");
  const made = await admin("POST", "/topics", { origin: "NOTES", title: "A slow morning at the old market", brief: { notes, media, mediaApproved: true, language: "HINGLISH", format: "STORY" } });
  assert.equal(made.status, 200, made.text);
  const idea = () => rows(models.TopicIdea).find((t) => String(t._id) === made.json._id);
  assert.equal(idea().webCheck, "PENDING");
  const r = await admin("POST", "/topics/draft", { ids: [made.json._id], confirm: 1 });
  assert.equal(r.status, 200, r.text);
  const { job } = (await worker("/next")).json;
  assert.deepEqual([job.kind, job.settings.language, job.ownerNotes, job.approvedImages.length], ["NEW", "Hinglish", notes, 1]);
  const body = `Subah ka market sabse shaant hota hai.\n\n## Rasta\n\nIn March 2024 we walked from the station to the old market.\n\n${LONG}`;
  const send = (over) => worker(`/jobs/${job.id}/result`, good({ title: "Subah ka purana market", category: "Travel", markdown: body, ...over }));
  assert.match((await send({ markdown: `${body}\n\n![x](https://elsewhere.test/a.jpg)` })).text, /not approved by the owner/);
  assert.match((await send({ category: "Nonsense" })).text, /category/);
  const ok = await send({});
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await send({})).status, 200, "sent twice after a lost answer");
  const blogs = rows(models.Blog).filter((b) => String(b._id) === job.id);
  assert.deepEqual([blogs.length, blogs[0].status, blogs[0].category, blogs[0].contentOrigin], [1, "ADMIN_DRAFT", "Travel", "AI_ASSISTED"]);
  assert.equal((await api.call("GET", `/api/blogs/${blogs[0].slug}`)).status, 404);
  assert.equal(rows(models.BlogRevision).filter((x) => String(x.blog) === job.id).length, 1);
  assert.equal(idea().state, "DRAFTED");
  await worker("/finish");
  assert.equal((await admin("GET", "/state")).json.progress.total, 0, "new blogs are no part of the campaign");
  assert.equal(sideEffects.emails.length + sideEffects.revalidations.length, 0);
});

test("a search gives ideas that are honest about what was checked", async () => {
  await connect();
  assert.equal((await admin("POST", "/topics/search", { brief: { subject: "Monsoon food in Kerala", language: "ENGLISH" } })).status, 200);
  const { job } = (await worker("/next")).json;
  assert.equal(job.kind, "SEARCH");
  const words = ["banana chips frying", "fish curry storage", "tapioca breakfast costs", "jackfruit seeds uses", "ration shop recipes"];
  const topics = words.map((w, i) => ({ title: `${w} during heavy rain`, pitch: "What changes in the wet months.", question: `Why does ${w} differ?`, contribution: "Compares three local sources.", illustration: "A table of months", evidenceNeeded: ["Prices"], pagesRead: i ? [{ title: "Page", url: "https://example.org/p" }] : [], nearest: [{ title: "Near", where: "example.org", difference: "No prices" }] }));
  assert.match((await worker(`/jobs/${job.id}/result`, { webCheck: "DONE", topics: topics.map((t) => ({ ...t, contribution: "Nobody has ever written about this." })) })).text, /do not say/);
  assert.equal((await worker(`/jobs/${job.id}/result`, { webCheck: "DONE", topics, summary: "Five ideas" })).status, 200);
  await worker("/finish");
  const list = (await admin("GET", "/topics?group=new")).json;
  assert.equal(list.ideas.length, 5);
  assert.deepEqual(list.ideas.map((i) => i.webCheck).sort(), ["DONE", "DONE", "DONE", "DONE", "PENDING"], "no page read means not checked");
  const [a, b] = list.ideas;
  assert.equal((await admin("POST", "/topics/draft", { ids: [a._id], confirm: 1 })).status, 409, "has to be chosen first");
  await admin("POST", `/topics/${a._id}/shortlist`);
  assert.equal((await admin("POST", `/topics/${b._id}/merge`, { into: a._id })).status, 200);
  assert.equal((await admin("POST", `/topics/${list.ideas[2]._id}/dismiss`)).status, 200);
  assert.deepEqual((await admin("GET", "/topics")).json.counts, { new: 2, shortlist: 1, working: 0, drafted: 0, closed: 2 });
  assert.equal((await api.call("GET", "/api/admin/editorial/topics", { auth: tokenFor(s.author, "user") })).status, 401);
});

test("missing sources and risky statements stay open for a person", async () => {
  const [b] = many(1);
  await connect();
  await confirm({ scope: "BLOGS", ids: [String(b._id)] });
  const { job } = (await worker("/next")).json;
  await worker(`/jobs/${job.id}/result`, good({ claims: [{ claim: "The fee is 500 rupees", support: "", status: "SUPPORTED" }, { claim: "This dose is safe", support: "https://example.org/x", status: "HIGH_STAKES" }], sources: [{ title: "X", url: "https://example.org/x", date: "2026-11-02" }] }));
  const rev = rows(models.BlogRevision).find((x) => x.state === "DRAFT");
  assert.equal(rev.ai.claims[0].status, "UNCERTAIN");
  assert.ok(rev.ai.concerns.some((c) => /No source was given/.test(c)) && rev.ai.concerns.some((c) => /qualified person/.test(c)));
  assert.equal(rows(models.ContentReview).find((r) => String(r.blog) === String(b._id)).editorial.status, "TECHNICAL_REVIEW");
  const list = (await admin("GET", "/review?group=technical&need=evidence")).json;
  assert.deepEqual([list.total, list.rows[0].highStakes, list.needs.questions], [1, true, 1]);
});

test("a picture that does not match the text is left out", () => {
  const html = "<p>Tea costs 20 rupees and coffee costs 35 rupees.</p>[[visual:cost]]";
  const visual = (values) => ({ id: "cost", type: "BARS", title: "Price of a cup", caption: "Prices from the text", alt: "Tea and coffee prices", unit: "rupees", source: "The article", bars: values, items: values, data: values });
  const wrong = placeVisuals(html, [visual([{ label: "Tea", value: 20 }, { label: "Coffee", value: 53 }])], "AUTO");
  assert.equal(wrong.report[0].shown, false);
  assert.ok(!/<svg|data:image|\[\[visual/.test(wrong.html));
  assert.ok(wrong.report[0].problems.length);
  assert.ok(buildVisual({ id: "x", type: "ROUTE", title: "Map", lat: 1, lng: 2, stops: [] }, html).problems.length);
});

test("an approval belongs to one exact text; a change, a new redirect or the lock stops the release", async () => {
  const list = many(3);
  await connect();
  await confirm({ scope: "BLOGS", ids: list.map((b) => String(b._id)) });
  await work();
  await worker("/finish");
  const draft = (b) => rows(models.BlogRevision).find((r) => String(r.blog) === String(b._id) && ["DRAFT", "APPROVED"].includes(r.state));
  for (const b of list) assert.equal((await api.call("POST", `/api/admin/content/revisions/${draft(b)._id}/approve`, { auth, body: { checklist: CHECK, note: "Read it fully and checked it." } })).status, 200);
  assert.equal(draft(list[0]).approval.contentHash, draft(list[0]).contentHash);
  const day = addDays(dayOf(Date.now()), 1);
  const items = list.map((b, i) => ({ blog: String(b._id), at: atTime(day, `0${7 + i * 1}:00`).toISOString() }));
  assert.equal((await admin("POST", "/planner/confirm", { items, confirm: 3 })).json.planned, 3);
  const slots = rows(models.PublishingSlot);
  const at = (i) => +slots[i].at + 5 * MIN;
  settings().publishing = {};
  assert.deepEqual(await publishing.publishDue(at(0)), { publishing: "locked" });
  // Unlocked only after the first entry came due: that one stays where it is.
  settings().publishing = { locked: false, automation: true, changedAt: new Date(+slots[0].at + 10 * MIN) };
  assert.deepEqual(await publishing.publishDue(+slots[0].at + 20 * MIN), { publishing: "0 of 0 due", due: 0 });
  draft(list[1]).content = pack("<p>Changed behind the approval</p>");
  assert.deepEqual(await publishing.publishDue(at(1)), { publishing: "0 of 1 due", due: 1 });
  assert.match(slots[1].error, /not the one that was approved/);
  rows(models.Blog).find((b) => String(b._id) === String(list[2]._id)).archive.redirectTo = "somewhere-else";
  await publishing.publishDue(at(2));
  assert.match(slots[2].error, /redirect/);
  assert.equal(rows(models.Blog).filter((b) => b.status !== "ARCHIVED").length, 0, "nothing went out");
});

test("work never shares a run with another batch, and hand-ordered work goes before the campaign", async () => {
  many(8);
  await connect();
  pilot();
  await admin("PATCH", "/settings", { campaignDays: 1, slots: ["00:00"] });
  await admin("POST", "/control/start", { at: "NOW" });
  await scheduler.tick();
  assert.equal(run().trigger, "SCHEDULE");
  assert.equal((await confirm({ scope: "NEXT", count: 1 })).status, 409, "all eight belong to the slot already");
  await admin("POST", "/control/stopRun");
  await worker("/finish");
  assert.equal(settings().state, "PAUSED");
  assert.equal((await scheduler.tick()).idle, "paused");
  assert.ok(queue);
});
