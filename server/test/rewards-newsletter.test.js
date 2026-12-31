const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { models, rows, seed, start, tokenFor, sideEffects } = require("./helpers/harness");
const { istNow } = require("../utils/blogLifecycle");
const mongoose = require("mongoose");
const { dispatch } = require("../services/newsletter");
let app;
before(async () => {
  app = await start();
});
after(() => app.close());
const call = (u, url, body) =>
  app.call(body ? "POST" : "GET", "/api/" + url, {
    auth: u && tokenFor(u, u.role),
    body,
  });
const member = "users/referrals";
const queue = "admin/referrals";
test("new writers choose one invitation, private results, admin and publication gates, single ledger credit", async (t) => {
  const s = seed();
  const link = await call(s.author, member + "/link", {});
  assert.equal(link.status, 200);
  const code = link.json.code;
  assert.match(code, /^[0-9a-f]{24}$/);
  assert.equal((await call(s.author, member + "/link", {})).json.code, code);
  assert.equal((await call(null, member)).status, 401);
  assert.ok([401, 403].includes((await call(s.author, queue)).status));
  s.author.createdAt = istNow();
  assert.equal((await call(s.author, member + "/claim", { code })).status, 422);
  s.other.createdAt = istNow();
  assert.equal((await call(s.other, member + "/claim", { code })).status, 200);
  assert.equal((await call(s.other, member + "/claim", { code })).status, 409);
  const mine = await call(s.author, member);
  assert.equal(mine.json.items[0].state, "pending");
  for (const privateField of [s.other.email, s.other.userName, String(s.other._id)])
    assert.ok(!mine.text.includes(privateField));
  // Simulate a session for the in-memory router tests. Real transactions need a replica set.
  t.mock.method(mongoose.connection, "transaction", async (fn) => {
    const copy = rows(models.Referral).map((r) => ({ ...r }));
    try {
      return await fn({});
    } catch (e) {
      rows(models.Referral).splice(0, Infinity, ...copy);
      throw e;
    }
  });
  const create = models.GemsTransaction.create;
  t.mock.method(models.GemsTransaction, "create", async (docs) => Promise.all(docs.map((d) => create(d))));
  const award = (amount) => call(s.admin, queue + "/" + s.other._id, { decision: "award", amount });
  assert.equal((await award(5)).status, 422);
  s.blog({ authorDetails: s.other._id, slug: "real-story" });
  assert.equal((await call(s.admin, queue)).json.items[0].blog.slug, "real-story");
  assert.equal((await call(s.author, member)).json.items[0].state, "review");
  assert.equal((await award(101)).status, 422);
  assert.equal((await award(5)).status, 200);
  assert.equal((await award(5)).status, 409);
  assert.equal((await call(s.author, member)).json.balance, 55);
  assert.deepEqual(
    rows(models.GemsTransaction).map((r) => r.source),
    ["REFERRAL"],
  );
});
test("existing authors, expired accounts and links made after signup cannot claim", async () => {
  const s = seed();
  const { json } = await call(s.author, member + "/link", {});
  s.other.createdAt = new Date(istNow().valueOf() - 86400000 * 8);
  assert.equal((await call(s.other, member + "/claim", json)).status, 422);
  s.other.createdAt = new Date(istNow().valueOf() - 60000);
  assert.equal((await call(s.other, member + "/claim", json)).status, 422);
  s.other.createdAt = istNow();
  s.blog({ authorDetails: s.other._id, status: "ARCHIVED" });
  assert.equal((await call(s.other, member + "/claim", json)).status, 422);
  assert.equal(rows(models.Referral).length, 0);
});
test("mail concurrency is bounded and individual errors are counted", async () => {
  const users = Array.from({ length: 12 }, (_, i) => ({ email: i + "@example.test" }));
  let active = 0,
    peak = 0;
  const result = await dispatch(users, "news", "<p>hello</p>", async (to, sub, body, attachments, opts) => {
    active++;
    peak = Math.max(active, peak);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    assert.ok(opts.headers["List-Unsubscribe"]);
    if (to === "1@example.test") throw new Error("simulated SMTP rejection");
  });
  assert.equal(peak, 3);
  assert.deepEqual(result, { sent: 11, failed: ["1@example.test"] });
});
test("newsletter claims a batch once, rechecks consent, tracks admin copy, skips opted out recipients and isolates failures", async () => {
  const s = seed();
  process.env.EMAIL = "copy@example.test";
  const users = Array.from({ length: 12 }, (_, i) => ({
    ...s.author,
    _id: new mongoose.Types.ObjectId(),
    email: "test" + i + "@example.test",
    newsletterOptIn: true,
  }));
  rows(models.User).push(...users);
  const selectedUsers = [...users, s.author, users[0]].map((u) => ({ value: u.email }));
  const requestId = "abcdef123456abcdef123456";
  const body = { requestId, offset: 0, subject: "Hello", message: "Example", selectedUsers };
  const send = (payload) => call(s.admin, "admin/newsletter/send", payload);
  const first = await send(body);
  assert.equal(first.status, 200);
  assert.equal(first.json.total, 13);
  assert.equal(first.json.sentCount, 10);
  assert.equal(first.json.adminCopy, "sent");
  assert.equal((await send(body)).status, 409);
  assert.equal((await send({ requestId, offset: 11 })).status, 409);
  users[10].newsletterOptIn = false;
  sideEffects.mailDown = true;
  const last = await send({ requestId, offset: 10 });
  assert.equal(last.json.done, true);
  assert.equal(last.json.failedCount, 1);
  assert.equal(last.json.skippedCount, 2);
  assert.equal(last.json.sentCount, 10);
  assert.equal(sideEffects.emails.length, 11);
  assert.equal((await send({ requestId, offset: 10 })).status, 409);
  assert.equal((await call(s.admin, "admin/newsletter/history")).json.newsletters[0].delivery, "complete");
});
test("an unconfirmed send cannot be replayed, even by the same admin", async () => {
  const s = seed();
  const requestId = "abcdef123456abcdef123457";
  await models.Newsletter.create({ _id: requestId, offset: 0, delivery: "processing", sentBy: s.admin._id });
  const attempt = await call(s.admin, "admin/newsletter/send", { requestId, offset: 0, resume: true });
  assert.equal(attempt.status, 409);
  assert.equal(sideEffects.emails.length, 0);
});
test("SMTP outage including the separate admin copy cannot crash the process", async () => {
  const s = seed();
  process.env.EMAIL = "copy@example.test";
  s.author.newsletterOptIn = true;
  sideEffects.mailDown = true;
  const body = {
    requestId: "abcdef123456abcdef123458",
    offset: 0,
    subject: "Test",
    message: "Body",
    selectedUsers: [{ value: s.author.email }],
  };
  const attempt = await call(s.admin, "admin/newsletter/send", body);
  assert.equal(attempt.status, 200);
  assert.equal(attempt.json.failedCount, 1);
  assert.equal(attempt.json.sentCount, 0);
  assert.equal(attempt.json.adminCopy, "failed");
  assert.equal((await call(s.admin, "admin/newsletter/history")).status, 200);
});

test("readable signup aliases are stable, work after rename and keep legacy links valid", async () => {
  const s = seed();
  const legacy = "abcdef1234567890abcdef12";
  await models.Invite.create({ _id: s.author._id, code: legacy, createdAt: istNow() });
  const { json: link } = await call(s.author, member + "/link", {});
  assert.match(link.alias, /^asha-[a-z0-9]{6}$/);
  assert.equal(link.code, legacy);
  s.author.userName = "another";
  assert.equal((await call(s.author, member + "/link", {})).json.alias, link.alias);
  s.other.createdAt = istNow();
  assert.equal((await call(s.other, member)).json.eligibility, "eligible");
  assert.equal((await call(s.other, member + "/claim", { code: link.alias.toUpperCase() })).status, 200);
  assert.equal((await call(s.other, member)).json.eligibility, "claimed");
  assert.equal((await call(s.other, member + "/claim", { code: legacy })).status, 409);
  s.reviewer.createdAt = istNow();
  assert.equal((await call(s.reviewer, member + "/claim", { code: legacy })).status, 200);
});
test("dashboard explains why a member cannot claim and does not create rejected attributions", async () => {
  const s = seed();
  s.other.createdAt = new Date(istNow().getTime() - 8 * 86400000);
  assert.equal((await call(s.other, member)).json.eligibility, "expired");
  s.other.createdAt = istNow();
  s.blog({ authorDetails: s.other._id });
  assert.equal((await call(s.other, member)).json.eligibility, "published");
  assert.equal(rows(models.Referral).length, 0);
});
