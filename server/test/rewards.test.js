// Gift cards in several currencies: arithmetic, settings, requests, budget and refunds.
// Real transactions and simultaneous requests are checked separately on a replica set; here the
// "transaction" puts every collection back when it fails.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { models, rows, seed, start, tokenFor, sideEffects } = require("./helpers/harness");
const money = require("../utils/rewardMoney");
const rewards = require("../services/rewards");

const DAY = 86_400_000;
const withRates = (over = {}, rates = { USD: 93_520_000, GBP: 125_000_000, JPY: 595_000, EUR: 110_000_000 }) => {
  const r = money.resolve({});
  const clean = {
    ...r,
    currencies: r.currencies.map((c) => (rates[c.code] ? { ...c, rateMicros: rates[c.code], rateAt: new Date(), source: "Test" } : c)),
    ...over,
  };
  return clean;
};
const openCard = (r, id, country, more = {}) => {
  Object.assign(r.cards.find((c) => c.id === id) ?? r.cards[r.cards.push({ id, name: id, feeMinor: 0, denominations: [] }) - 1], { enabled: true, verified: true, ...more });
  r.countries.find((c) => c.code === country).enabled = true;
  return r;
};

test("Indian redemptions cost exactly what they did before", () => {
  const r = money.resolve({ gemValuePaise: 50, minRedeemGems: 200, maxRedeemGems: 2000 });
  for (const gems of [200, 333, 2000]) {
    const q = money.quote(r, { countryCode: "IN", cardId: "amazon-in", gems });
    assert.deepEqual([q.ok, q.gems, q.basePaise, q.localMinor], [true, gems, gems * 50, gems * 50]);
  }
  assert.equal(money.quote(r, { countryCode: "IN", cardId: "amazon-in", gems: 199 }).code, "BELOW_MINIMUM");
  assert.equal(money.quote(r, { countryCode: "IN", cardId: "amazon-in", gems: 2001 }).code, "ABOVE_MAXIMUM");
  for (const gems of [0, -5, 200.5, "200", NaN, undefined]) assert.equal(money.quote(r, { countryCode: "IN", cardId: "amazon-in", gems }).code, "INVALID_AMOUNT");
  // The older switch still decides until the catalogue is saved for the first time.
  const one = money.resolve({ redemptionMethods: ["AMAZON_GIFT_CARD"] });
  assert.equal(money.quote(one, { countryCode: "IN", cardId: "flipkart-in", gems: 300 }).code, "CARD_UNAVAILABLE");
});

test("conversion uses whole units, rounds up once and handles yen", () => {
  assert.equal(money.localToPaise(1000, "USD", 93_520_000), 93_520); // $10.00 at ₹93.52
  assert.equal(money.localToPaise(1, "USD", 93_520_001), 94); // never down
  assert.equal(money.localToPaise(1000, "JPY", 595_000), 59_500); // ¥1,000 has no smaller unit
  assert.equal(money.paiseToLocal(93_519, "USD", 93_520_000), 999); // shown values round down
  const r = openCard(withRates(), "amazon-us", "US");
  const q = money.quote(r, { countryCode: "US", cardId: "amazon-us", minor: 1000 });
  assert.deepEqual([q.gems, q.basePaise, q.label, q.currency], [1871, 93_520, "$10", "USD"]);
  const jp = openCard(withRates(), "amazon-jp", "JP", { countries: ["JP"], currency: "JPY", denominations: [1000, 3000] });
  assert.deepEqual([money.quote(jp, { countryCode: "JP", cardId: "amazon-jp", minor: 1000 }).gems, money.quote(jp, { countryCode: "JP", cardId: "amazon-jp", minor: 1000 }).label], [1190, "¥1,000"]);
});

test("amounts, fees and currency limits", () => {
  const r = openCard(withRates(), "amazon-us", "US", { denominations: [500, 1000, 2500], feeMinor: 100 });
  r.maxRedeemGems = 2100;
  const at = (minor) => money.quote(r, { countryCode: "US", cardId: "amazon-us", minor });
  assert.equal(at(1500).code, "INVALID_AMOUNT");
  assert.equal(at(1000).gems, Math.ceil(money.localToPaise(1100, "USD", 93_520_000) / 50));
  assert.equal(at(2500).code, "ABOVE_MAXIMUM");
  // A limit in dollars replaces the limit in gems.
  Object.assign(r.currencies.find((c) => c.code === "USD"), { minMinor: 1000, maxMinor: 2500 });
  assert.equal(at(500).code, "BELOW_MINIMUM");
  assert.equal(at(2500).ok, true);
});

test("a country, card or rate that is not ready cannot be used", () => {
  const r = withRates();
  assert.equal(money.quote(r, { countryCode: "US", cardId: "amazon-us", minor: 1000 }).code, "COUNTRY_UNAVAILABLE");
  assert.equal(money.quote(r, { countryCode: "BR", cardId: "amazon-in", gems: 300 }).code, "COUNTRY_UNAVAILABLE");
  openCard(r, "amazon-us", "US");
  assert.equal(money.quote(r, { countryCode: "US", cardId: "amazon-in", gems: 300 }).code, "CARD_UNAVAILABLE");
  const usd = r.currencies.find((c) => c.code === "USD");
  usd.rateAt = new Date(Date.now() - 31 * DAY);
  assert.equal(money.rateState(r, "USD"), "STALE");
  assert.equal(money.quote(r, { countryCode: "US", cardId: "amazon-us", minor: 1000 }).code, "RATE_UNAVAILABLE");
  assert.deepEqual(money.publicProgram(r).cards.map((c) => c.id), ["amazon-in", "flipkart-in"]);
  assert.equal(money.publicProgram(r).countries.find((c) => c.code === "US").available, false);
  for (const [code, ok] of [["IN", true], ["GB", true], ["UK", false], ["ZZ", false], ["in", false], ["", false], [null, false], ["QX", false]]) assert.equal(money.isCountry(code), ok, String(code));
});

test("only India is open from the start, and the public view has no budget", () => {
  const p = money.publicProgram(money.resolve({ rewards: { budget: { monthlyPaise: 123456, policy: "PAUSE_ALL", warnAt: [70] } } }));
  assert.deepEqual(p.countries.filter((c) => c.available).map((c) => c.code), ["IN"]);
  assert.equal(p.countries.length, 10);
  assert.ok(!/budget|123456|warnAt|verified/.test(JSON.stringify(p)));
});

test("settings are checked as a whole", () => {
  const before = withRates();
  const bad = (body, text) => assert.throws(() => money.cleanSettings(body, before), (e) => e.rewardStatus === 400 && text.test(e.message));
  const cards = (id, over) => before.cards.map((c) => (c.id === id ? { ...c, ...over } : c));
  const countries = (code, over) => before.countries.map((c) => (c.code === code ? { ...c, ...over } : c));
  bad({ cards: cards("amazon-us", { enabled: true }) }, /confirm first/);
  bad({ cards: cards("amazon-ca", { enabled: true, verified: true }) }, /exchange rate for CAD/);
  bad({ cards: cards("amazon-us", { enabled: true, verified: true, denominations: [] }) }, /at least one amount/);
  bad({ cards: cards("amazon-us", { denominations: [10.5] }) }, /whole number/);
  bad({ cards: cards("amazon-us", { name: "<b>x</b>" }) }, /plain text/);
  bad({ cards: cards("amazon-us", { id: "amazon-in" }) }, /twice/);
  bad({ cards: cards("amazon-us", { countries: ["NZ"] }) }, /Countries first/);
  bad({ countries: countries("US", { enabled: true }) }, /gift card for this country/);
  bad({ countries: before.countries.filter((c) => c.code !== "US") }, /country is missing/);
  bad({ countries: countries("US", { currency: "XXXX" }) }, /currency code/);
  bad({ budget: { monthlyPaise: -1, policy: "WARN", warnAt: [70] } }, /Monthly budget/);
  bad({ budget: { monthlyPaise: 1, policy: "TAKE_BACK", warnAt: [70] } }, /used up/);
  const ok = money.cleanSettings({ cards: cards("amazon-us", { enabled: true, verified: true }), countries: countries("US", { enabled: true }) }, before);
  assert.equal(ok.cards.find((c) => c.id === "amazon-us").enabled, true);
  assert.equal(ok.version, undefined, "only known fields are stored");
  // A typed rate is manual and current; sending the page back unchanged does not renew an old rate.
  const old = new Date("2026-01-01");
  before.currencies.find((c) => c.code === "USD").rateAt = old;
  const same = money.cleanSettings({ currencies: before.currencies }, before).currencies.find((c) => c.code === "USD");
  assert.deepEqual([same.rateAt, same.manual], [old, false]);
  const typed = money.cleanSettings({ currencies: before.currencies.map((c) => (c.code === "USD" ? { ...c, rateMicros: 94_000_000 } : c)) }, before).currencies.find((c) => c.code === "USD");
  assert.ok(typed.manual && typed.rateAt > old && typed.source === "Entered by an admin");
});

test("refreshed rates: manual ones stay, jumps and nonsense are refused", () => {
  const r = withRates({}, { USD: 93_520_000, GBP: 125_000_000 });
  r.currencies.find((c) => c.code === "GBP").manual = true;
  const out = money.applyRates(r, { INR: 94, GBP: 0.74, EUR: 0.85, JPY: 0, CAD: "1.3", AED: 3.6725 }, "Source");
  const rate = (code) => out.currencies.find((c) => c.code === code).rateMicros;
  assert.deepEqual([rate("USD"), rate("GBP"), rate("EUR"), rate("JPY"), rate("CAD"), rate("AED")], [94_000_000, 125_000_000, 110_588_235, null, null, 25_595_643]);
  assert.match(money.applyRates(r, { INR: 150 }, "S").skipped.find((s) => s.code === "USD").reason, /20%/);
  assert.throws(() => money.applyRates(r, { INR: "94" }, "S"), /rupee rate/);
});

// ── Over the real routes ─────────────────────────────────────────────────────
let app, s;
before(async () => { app = await start(); });
after(() => app.close());
beforeEach((t) => {
  s = seed();
  Object.assign(s.author, { gems: 5000, createdAt: new Date("2025-01-01"), rewardCountry: "IN" });
  const touched = [models.User, models.GemsTransaction, models.RedemptionRequest, models.AdminConfig];
  t.mock.method(mongoose.connection, "transaction", async (fn) => {
    const copies = touched.map((M) => structuredCloneRows(rows(M)));
    try { return await fn({}); } catch (e) { touched.forEach((M, i) => rows(M).splice(0, Infinity, ...copies[i])); throw e; }
  });
  for (const M of [models.GemsTransaction, models.RedemptionRequest]) {
    const create = M.create;
    t.mock.method(M, "create", async (docs) => (Array.isArray(docs) ? Promise.all(docs.map((d) => create(d))) : create(docs)));
  }
  t.mock.method(models.RedemptionRequest, "aggregate", (stages) => {
    const m = stages[0].$match;
    const total = rows(models.RedemptionRequest).filter((r) => m.status.$in.includes(r.status) && r.createdAt >= m.createdAt.$gte && r.createdAt < m.createdAt.$lt).reduce((n, r) => n + r.valueInPaise, 0);
    return Object.assign(Promise.resolve(total ? [{ paise: total }] : []), { session() {} });
  });
});
const structuredCloneRows = (list) => list.map((r) => ({ ...r, ...(r.rewardMonths ? { rewardMonths: { ...r.rewardMonths } } : {}) }));
const redeem = (body, who = s.author) => app.call("POST", "/api/users/redemptions", { auth: tokenFor(who, who.role), body });
const india = (gems, over) => ({ cardId: "amazon-in", country: "IN", gems, expected: { gems, minor: gems * 50 }, requestId: "request-" + "x".repeat(10), ...over });
const admin = (method, url, body) => app.call(method, "/api/admin/" + url, { auth: tokenFor(s.admin, "Admin"), body });
const balance = () => rows(models.User).find((u) => String(u._id) === String(s.author._id)).gems;
const config = () => rows(models.AdminConfig)[0];
const month = () => rewards.monthOf(new Date(Date.now() + 330 * 60000));

test("a request takes the gems once and keeps what was agreed", async () => {
  const first = await redeem(india(400));
  assert.equal(first.status, 201, first.text);
  assert.equal(balance(), 4600);
  const [r] = rows(models.RedemptionRequest);
  assert.deepEqual([r.method, r.valueInPaise, r.snapshot.country, r.snapshot.cardName, r.snapshot.localMinor, r.snapshot.configVersion], ["AMAZON_GIFT_CARD", 20_000, "IN", "Amazon Pay gift card", 20_000, 1]);
  assert.equal(config().rewardMonths[month()], 20_000);
  // The same press again is answered with the first request; a new one has to wait.
  const again = await redeem(india(400));
  assert.deepEqual([again.status, again.json.request._id, balance()], [200, String(r._id), 4600]);
  assert.equal((await redeem(india(400, { requestId: "another-request-1" }))).status, 409);
  assert.equal(rows(models.RedemptionRequest).length, 1);
});

test("an older client keeps working", async () => {
  s.author.rewardCountry = "";
  const res = await redeem({ amount: 250, method: "FLIPKART_GIFT_CARD" });
  assert.equal(res.status, 201, res.text);
  assert.equal(rows(models.RedemptionRequest)[0].snapshot.cardId, "flipkart-in");
  s.other.rewardCountry = "US";
  Object.assign(s.other, { gems: 900 });
  assert.equal((await redeem({ amount: 250, method: "AMAZON_GIFT_CARD" }, s.other)).json.code, "COUNTRY_UNAVAILABLE");
});

test("a changed price, country or pause stops the request and takes nothing", async () => {
  const stale = await redeem(india(400, { expected: { gems: 400, minor: 19_000 } }));
  assert.deepEqual([stale.status, stale.json.code, stale.json.quote.minor], [409, "QUOTE_CHANGED", 20_000]);
  assert.equal((await redeem(india(400, { country: "US" }))).json.code, "COUNTRY_CHANGED");
  assert.equal((await redeem(india(400, { cardId: { $ne: "" } }))).json.code, "CARD_UNAVAILABLE");
  assert.equal((await redeem(india(6000))).status, 400);
  rows(models.AdminConfig).push({ _id: new mongoose.Types.ObjectId(), rewards: { redemptionsPaused: true } });
  assert.equal((await redeem(india(400))).json.code, "PAUSED");
  assert.equal(balance(), 5000);
  assert.equal(rows(models.RedemptionRequest).length, 0);
});

test("the monthly budget stops new requests only when that was chosen", async () => {
  const budget = (policy) => ({ monthlyPaise: 30_000, policy, warnAt: [70, 90, 100] });
  rows(models.AdminConfig).push({ _id: new mongoose.Types.ObjectId(), rewards: { budget: budget("PAUSE_ALL") }, rewardMonths: { [month()]: 15_000 } });
  const over = await redeem(india(400));
  assert.deepEqual([over.status, over.json.code, balance(), config().rewardMonths[month()]], [409, "BUDGET", 5000, 15_000]);
  assert.equal(rows(models.GemsTransaction).length, 0);
  assert.equal((await redeem(india(300))).status, 201);
  assert.equal(config().rewardMonths[month()], 30_000);
  assert.match(await rewards.grantsBlocked(), /used up/);
  const grant = await admin("POST", `gems/grant/${s.other._id}`, { amount: 5 });
  assert.equal(grant.status, 409);
  config().rewards.budget = budget("WARN");
  assert.equal(await rewards.grantsBlocked(), "");
  config().rewards.grantsPaused = true;
  assert.match(await rewards.grantsBlocked(), /paused/);
});

test("a rejection needs a reason, returns the gems once and frees the budget", async () => {
  await redeem(india(400));
  const id = rows(models.RedemptionRequest)[0]._id;
  assert.equal((await admin("PATCH", `redemptions/${id}/reject`, { reason: " " })).status, 400);
  const res = await admin("PATCH", `redemptions/${id}/reject`, { reason: "The account check failed" });
  assert.equal(res.status, 200, res.text);
  assert.deepEqual([balance(), config().rewardMonths[month()]], [5000, 0]);
  assert.equal((await admin("PATCH", `redemptions/${id}/reject`, { reason: "Once more please" })).status, 409);
  assert.equal((await admin("PATCH", `redemptions/${id}/fulfill`, {})).status, 409);
  assert.equal(balance(), 5000);
  assert.deepEqual(rows(models.RewardEvent).map((e) => e.kind), ["REJECTED"]);
  assert.match(sideEffects.emails.at(-1).html, /The account check failed/);
});

test("new accounts and a late country change are flagged, and a flag must be checked", async () => {
  s.author.rewardCountry = "GB";
  const country = (code) => app.call("PATCH", "/api/users/reward-country", { auth: tokenFor(s.author, "user"), body: { country: code } });
  assert.equal((await country("UK")).status, 400);
  assert.equal((await country("IN")).status, 200);
  assert.equal((await redeem(india(400))).status, 201);
  const [r] = rows(models.RedemptionRequest);
  assert.ok(r.isFlagged && /GB → IN/.test(r.flagReason));
  const mine = await app.call("GET", "/api/users/redemptions/me", { auth: tokenFor(s.author, "user") });
  assert.ok(!/flagReason|GB → IN/.test(mine.text), "a member does not see the flag");
  assert.equal((await admin("PATCH", `redemptions/${r._id}/fulfill`, { note: "Sent" })).status, 400);
  assert.equal((await admin("PATCH", `redemptions/${r._id}/fulfill`, { note: "Sent", checked: true })).status, 200);
});

test("later settings never change an open request", async () => {
  await redeem(india(400));
  const saved = structuredClone(rows(models.RedemptionRequest)[0].snapshot);
  assert.equal((await admin("PATCH", "config", { gemValuePaise: 10 })).status, 200);
  assert.equal(config().rewardsVersion, 2);
  assert.deepEqual(rows(models.RedemptionRequest)[0].snapshot, saved);
  assert.equal((await admin("PATCH", "config", { gemValuePaise: 0 })).status, 400);
  assert.equal((await admin("PATCH", "config", { gemValuePaise: 10.5 })).status, 400);
});

test("only admins change settings, and an old page cannot overwrite a newer one", async () => {
  for (const [method, url] of [["GET", "settings"], ["PATCH", "settings"], ["POST", "rates/refresh"], ["GET", "overview"], ["GET", "audit"], ["GET", "export"], ["PATCH", "invitation"]]) {
    assert.equal((await app.call(method, "/api/admin/rewards/" + url, { auth: tokenFor(s.author, "user") })).status, 401, url);
  }
  const { settings } = (await admin("GET", "rewards/settings")).json;
  const saved = await admin("PATCH", "rewards/settings", { version: settings.version, budget: { monthlyPaise: 500_000, policy: "PAUSE_GRANTS", warnAt: [90, 70] } });
  assert.equal(saved.status, 200, saved.text);
  assert.deepEqual(saved.json.settings.budget.warnAt, [70, 90]);
  assert.equal((await admin("PATCH", "rewards/settings", { version: settings.version, grantsPaused: true })).status, 409);
  assert.deepEqual(sideEffects.revalidations, [{ tags: ["reward-program"] }]);
  assert.match(rows(models.RewardEvent)[0].text, /₹5,000 \(PAUSE_GRANTS\)/);
  assert.deepEqual(config().redemptionMethods, ["AMAZON_GIFT_CARD", "FLIPKART_GIFT_CARD"]);
});

test("rates come from one request and a failure changes nothing", async () => {
  const calls = [];
  const ok = async (url, opts) => { calls.push([url, opts.params]); return { data: [{ base: "USD", quote: "INR", rate: 93.52 }, { base: "USD", quote: "GBP", rate: 0.748 }] }; };
  const out = await rewards.refreshRates(s.admin._id, ok);
  assert.equal(calls.length, 1);
  assert.deepEqual(Object.keys(calls[0][1]), ["base", "quotes"], "nothing about members or the site is sent");
  assert.equal(out.settings.currencies.find((c) => c.code === "USD").rateMicros, 93_520_000);
  const before = structuredClone(config().rewards);
  await assert.rejects(rewards.refreshRates(s.admin._id, async () => { throw new Error("down"); }), /did not answer/);
  await assert.rejects(rewards.refreshRates(s.admin._id, async () => ({ data: "<html>" })), /unexpected/);
  assert.deepEqual(config().rewards, before);
});

test("the public program says whether blogs are being published, and the invitation has limits", async () => {
  const open = await app.call("GET", "/api/users/reward-program");
  assert.deepEqual([open.status, open.json.publishingOpen, open.json.invitation.closeDays], [200, true, 14]);
  rows(models.EditorialSettings)[0].publishing.locked = true;
  assert.equal((await app.call("GET", "/api/users/reward-program")).json.publishingOpen, false);
  assert.equal((await admin("PATCH", "rewards/invitation", { delaySeconds: 1 })).status, 400);
  assert.equal((await admin("PATCH", "rewards/invitation", { title: "<img>" })).status, 400);
  assert.equal((await admin("PATCH", "rewards/invitation", { enabled: false, title: "Write with us" })).json.invitation.enabled, false);
});
