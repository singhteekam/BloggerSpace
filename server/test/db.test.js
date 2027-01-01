// Database outages, without a database: connecting, the request gate, the session store and the
// sign-in checks. Every record and secret here is made up.
const nodeBuffer = require("buffer");
if (!nodeBuffer.SlowBuffer) nodeBuffer.SlowBuffer = nodeBuffer.Buffer; // see helpers/harness.js

const test = require("node:test");
const assert = require("node:assert");
const session = require("express-session");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

Object.assign(process.env, { CURRENT_JWT_SECRET: "test-current", JWT_SECRET: "test-legacy" });
mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);
mongoose.set("bufferCommands", false);

const dropped = () => Object.assign(new Error("connection 3 to 127.0.0.1:27017 closed"), { name: "MongoNetworkError" });
const settle = () => new Promise((resolve) => setImmediate(resolve));

// db.js remembers what happened, so every test loads its own copy.
function freshDatabase(t, { state = 0 } = {}) {
  delete require.cache[require.resolve("../db/db")];
  const world = { state, now: 1_000_000 };
  for (const level of ["log", "warn", "error"]) t.mock.method(console, level, () => {});
  // An own property over mongoose's accessor (t.mock.getter on it silently ends the test run).
  Object.defineProperty(mongoose.connection, "readyState", { configurable: true, get: () => world.state });
  t.after(() => delete mongoose.connection.readyState);
  t.mock.method(Date, "now", () => world.now);
  world.exit = t.mock.method(process, "exit", () => {});
  return { database: require("../db/db"), world };
}

function response() {
  const res = { code: 200, headers: {}, body: undefined };
  res.status = function (code) { this.code = code; return this; };
  res.set = function (name, value) { Object.assign(this.headers, typeof name === "string" ? { [name]: value } : name); return this; };
  res.json = function (body) { this.body = body; return this; };
  return res;
}

test("a dropped first connection is tried again, further apart each time", async (t) => {
  const { database, world } = freshDatabase(t);
  const waits = [];
  const realTimeout = global.setTimeout;
  t.mock.method(global, "setTimeout", (fn, ms, ...rest) => { waits.push(ms); return realTimeout(fn, 0, ...rest); });
  const connect = t.mock.method(mongoose, "connect", async () => { if (connect.mock.callCount() < 2) throw dropped(); });
  assert.equal(await database({ pause: 100 }), true);
  assert.equal(connect.mock.callCount(), 3);
  assert.equal(waits.length, 2);
  assert.ok(waits[0] >= 50 && waits[0] <= 100, `first pause ${waits[0]}`);
  assert.ok(waits[1] >= 100 && waits[1] <= 200, `second pause ${waits[1]}`);
  assert.equal(connect.mock.calls[0].arguments[1].maxPoolSize, 20);
  assert.equal(world.exit.mock.callCount(), 0);
});

test("an outage never ends the process, and callers arriving together share one attempt", async (t) => {
  const { database, world } = freshDatabase(t);
  const connect = t.mock.method(mongoose, "connect", async () => { throw dropped(); });
  const answers = await Promise.all(Array.from({ length: 50 }, () => database({ pause: 1 })));
  assert.deepEqual([...new Set(answers)], [false]);
  assert.equal(connect.mock.callCount(), 3, "one bounded round, not one per caller");
  assert.equal(world.exit.mock.callCount(), 0);

  // Straight after a failed round nobody tries again; a little later the next caller does.
  assert.equal(await database({ pause: 1 }), false);
  assert.equal(connect.mock.callCount(), 3);
  world.now += 16_000;
  connect.mock.mockImplementation(async () => {});
  assert.equal(await database({ pause: 1 }), true);
  assert.equal(connect.mock.callCount(), 4);
});

test("a mistake such as a wrong password is reported once, without retries", async (t) => {
  const { database, world } = freshDatabase(t);
  const connect = t.mock.method(mongoose, "connect", async () => { throw Object.assign(new Error("bad auth"), { name: "MongoServerError", code: 8000 }); });
  assert.equal(await database({ pause: 1 }), false);
  assert.equal(connect.mock.callCount(), 1);
  assert.equal(console.error.mock.callCount(), 1);
  assert.equal(world.exit.mock.callCount(), 0);
});

test("after a first connect, a lost connection is probed and never opened a second time", async (t) => {
  const { database, world } = freshDatabase(t);
  const connect = t.mock.method(mongoose, "connect", async () => { world.state = 1; });
  assert.equal(await database.ready(), true);

  let pings = 0;
  let reachable = false;
  const before = mongoose.connection.db;
  t.after(() => { mongoose.connection.db = before; });
  mongoose.connection.db = { admin: () => ({ command: async () => { pings++; if (!reachable) throw dropped(); } }) };
  world.state = 0;
  assert.deepEqual(await Promise.all([database.ready(), database.ready(), database.ready()]), [false, false, false]);
  assert.equal(pings, 1, "one shared check");
  assert.equal(await database.ready(), false);
  assert.equal(pings, 1, "no new check straight after a failure");

  world.now += 16_000;
  reachable = true;
  assert.equal(await database.ready(), true);
  assert.equal(connect.mock.callCount(), 1);
});

test("a request is not left waiting for a connection that does not come", async (t) => {
  const { database } = freshDatabase(t);
  let finish;
  t.mock.method(mongoose, "connect", () => new Promise((resolve) => { finish = resolve; }));
  assert.equal(await database.ready({ waitMs: 20 }), false);
  finish();
  await settle();
});

test("without the database an API request gets a 503 that says when to retry", async (t) => {
  const { database } = freshDatabase(t);
  t.mock.method(mongoose, "connect", async () => { throw Object.assign(new Error("no"), { name: "MongoParseError" }); });
  const res = response();
  let passed = false;
  await database.requireDatabase({}, res, () => { passed = true; });
  assert.equal(passed, false, "nothing behind the gate runs, so no sign-in check is skipped or guessed");
  assert.equal(res.code, 503);
  assert.equal(res.headers["Retry-After"], "5");
  assert.equal(res.headers["Cache-Control"], "no-store");
});

test("a handler that fails because the connection just dropped answers 503; other failures stay 500", async (t) => {
  const { database, world } = freshDatabase(t, { state: 1 });
  const lost = response();
  await database.requireDatabase({}, lost, () => { world.state = 0; lost.status(500).json({ error: "x" }); });
  assert.equal(lost.code, 503);
  assert.equal(lost.headers["Retry-After"], "5");

  world.state = 1;
  const bug = response();
  await database.requireDatabase({}, bug, () => bug.status(500).json({ error: "x" }));
  assert.equal(bug.code, 500);
});

test("only failures to reach the database count as unavailable", (t) => {
  const { database } = freshDatabase(t);
  const is = (name, message = "", code) => database.isUnavailable(Object.assign(new Error(message), { name, code }));
  for (const name of ["MongoNetworkError", "MongoNetworkTimeoutError", "MongoServerSelectionError", "MongooseServerSelectionError", "MongoPoolClearedError"]) assert.ok(is(name), name);
  assert.ok(is("MongooseError", "Operation `users.findOne()` buffering timed out after 10000ms"));
  assert.ok(is("MongoServerError", "not primary", 10107));
  assert.equal(is("MongoServerError", "E11000 duplicate key", 11000), false);
  assert.equal(is("CastError"), false);
  assert.equal(is("TypeError", "x is not a function"), false);
  assert.equal(database.isUnavailable(undefined), false);
});

test("the session store creates nothing itself, and a failed expiry index is only reported", async (t) => {
  const createSessionStore = require("../db/sessionStore");
  const reported = t.mock.method(console, "error", () => {});
  const unhandled = [];
  const note = (reason) => unhandled.push(reason);
  process.on("unhandledRejection", note);
  t.after(() => process.off("unhandledRejection", note));

  const listeners = {};
  const calls = [];
  const collection = {
    createIndex: async (...args) => { calls.push(args); throw dropped(); },
    findOne: async (filter) => { calls.push(["findOne", filter]); return null; },
  };
  const connection = { readyState: 2, db: { collection: () => collection }, once: (event, fn) => { (listeners[event] ??= []).push(fn); } };
  const store = createSessionStore(session, connection);
  assert.equal(calls.length, 0, "nothing runs before the connection is open");

  connection.readyState = 1;
  for (const event of ["open", "connected"]) for (const fn of listeners[event] ?? []) fn();
  await settle();
  await settle();
  assert.deepEqual(calls, [[{ expires: 1 }, { expireAfterSeconds: 0 }]], "the same index, once");
  assert.equal(reported.mock.callCount(), 1);
  assert.deepEqual(unhandled, []);

  // Still usable, and an expired session is filtered out by the read itself.
  const found = await new Promise((resolve, reject) => store.get("abc", (error, value) => (error ? reject(error) : resolve(value))));
  assert.equal(found ?? null, null);
  const filter = calls.at(-1)[1];
  assert.ok(filter.$or.some((c) => c.expires?.$gt instanceof Date), "reads skip expired sessions");
});

test("while the database fails, sign-in checks neither pass nor claim the person is signed out", async (t) => {
  for (const level of ["log", "warn", "error"]) t.mock.method(console, level, () => {});
  const User = require("../models/User");
  const Admin = require("../models/Admin");
  const authenticate = require("../middlewares/authenticate");
  const adminOnly = require("../middlewares/adminMiddleware");
  const reviewerOnly = require("../middlewares/reviewerMiddleware");
  const fail = () => { const query = Promise.reject(dropped()); query.catch(() => {}); return { select: () => ({ lean: () => query }), lean: () => query }; };
  t.mock.method(User, "findById", fail);
  t.mock.method(Admin, "findById", fail);

  const id = new mongoose.Types.ObjectId().toString();
  const run = async (middleware, payload, secret = "test-current", token = jwt.sign(payload, secret)) => {
    const res = response();
    const seen = [];
    await middleware({ headers: { authorization: "Bearer " + token }, query: {} }, res, (...args) => seen.push(args));
    return { res, seen };
  };
  for (const [name, middleware, payload, secret] of [
    ["member", authenticate, { userId: id }],
    ["member, older token", authenticate, { userId: id }, "test-legacy"],
    ["admin on a member route", authenticate, { userId: id, role: "Admin" }],
    ["admin", adminOnly, { userId: id, role: "Admin" }],
    ["reviewer", reviewerOnly, { userId: id, role: "reviewer" }],
  ]) {
    const { res, seen } = await run(middleware, payload, secret);
    assert.equal(res.body, undefined, `${name}: no 401`);
    assert.equal(seen.length, 1, name);
    assert.equal(seen[0][0]?.name, "MongoNetworkError", `${name}: the error goes on, never a plain next()`);
  }

  // A bad or expired token is still refused, database or not.
  for (const middleware of [authenticate, adminOnly, reviewerOnly]) {
    for (const token of ["not-a-token", jwt.sign({ userId: id, role: "Admin" }, "someone-else"), jwt.sign({ userId: id, exp: 1 }, "test-current")]) {
      const { res, seen } = await run(middleware, null, null, token);
      assert.equal(res.code, 401);
      assert.equal(seen.length, 0);
    }
  }
});

test("a database failure during social sign-in is handed to passport instead of ending the process", async (t) => {
  for (const level of ["log", "warn", "error"]) t.mock.method(console, level, () => {});
  for (const name of ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "GITHUB_APP_CLIENT_ID", "GITHUB_APP_CLIENT_SECRET"]) process.env[name] ??= "test";
  const User = require("../models/User");
  const passport = require("../services/passportAuth");
  t.mock.method(User, "findOne", async () => { throw dropped(); });
  const axios = require("axios");
  t.mock.method(axios.Axios.prototype, "request", async () => { throw new Error("provider down"); });

  const profile = { emails: [{ value: "person@example.test", verified: true }], photos: [{ value: "https://example.test/p" }] };
  for (const strategy of ["google", "github"]) {
    const verify = passport._strategy(strategy)._verify;
    assert.equal(verify.length, 4, "passport counts the arguments");
    const calls = [];
    await verify("access", "refresh", profile, (...args) => calls.push(args));
    assert.equal(calls.length, 1, strategy);
    assert.ok(calls[0][0] instanceof Error, strategy);
    assert.equal(calls[0][1], undefined, "no user is signed in");
  }
});

test("a database failure in a redemption request reaches the error handler", async (t) => {
  const User = require("../models/User");
  const { createRedemption } = require("../controllers/redemptionController");
  t.mock.method(User, "findById", () => ({ select: () => ({ lean: async () => { throw dropped(); } }) }));
  const passed = [];
  const res = response();
  await createRedemption({ query: { userId: "someone" }, body: { amount: 500 } }, res, (error) => passed.push(error));
  assert.equal(passed[0]?.name, "MongoNetworkError");
  assert.equal(res.body, undefined);
});
