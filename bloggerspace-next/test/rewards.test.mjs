// Reward numbers, the invitation's memory and the fixed texts. No server needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const require = createRequire(import.meta.url);
function load(path, globals = {}) {
  const source = readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("exports", "require", ...Object.keys(globals), js)(exports, (id) => (id.startsWith("@/") ? load(id.slice(2) + ".ts") : require(id)), ...Object.values(globals));
  return exports;
}
const server = require("../../server/utils/rewardMoney.js"); // pure: no database and no network
const site = load("lib/rewards/program.ts");

const opened = () => {
  const r = server.resolve({});
  for (const c of r.countries) if (["US", "JP"].includes(c.code)) c.enabled = true;
  for (const c of r.cards) if (c.id === "amazon-us") Object.assign(c, { enabled: true, verified: true });
  for (const c of r.currencies) if (c.code !== "INR") Object.assign(c, { rateMicros: c.code === "JPY" ? 560_000 : 84_123_457, rateAt: new Date() });
  return r;
};

test("only India can redeem until an admin opens another country", () => {
  const p = server.publicProgram(server.resolve({}));
  assert.deepEqual(p.countries.filter((c) => c.available).map((c) => c.code), ["IN"]);
  assert.equal(p.countries.length, 10);
  assert.deepEqual(site.cardsIn(p, "US"), []);
  assert.equal(site.smallestReward(p, "US"), null);
  assert.equal(site.smallestReward(p, "IN"), 200);
  assert.ok(site.rewardsOpen(p));
  assert.ok(!site.rewardsOpen({ ...p, redemptionsPaused: true }));
});

test("the website shows the same worth and the same prices as the server decides", () => {
  const r = opened();
  const p = JSON.parse(JSON.stringify(server.publicProgram(r)));
  for (const gems of [0, 1, 199, 200, 777, 2000, 123_456]) {
    assert.equal(site.gemsWorth(p, gems, "INR"), server.formatMoney(gems * r.gemValuePaise, "INR"));
    for (const code of ["USD", "JPY"]) {
      const { rateMicros } = r.currencies.find((c) => c.code === code);
      assert.equal(site.gemsWorth(p, gems, code), server.formatMoney(server.paiseToLocal(gems * r.gemValuePaise, code, rateMicros), code), `${gems} ${code}`);
    }
  }
  const [card] = site.cardsIn(p, "US");
  for (const o of card.options) assert.equal(o.gems, server.quote(r, { countryCode: "US", cardId: card.id, minor: o.minor }).gems);
  assert.equal(site.smallestReward(p, "US"), card.options[0].gems);
});

test("no worth is shown without a rate", () => {
  assert.equal(site.gemsWorth(server.publicProgram(server.resolve({})), 500, "USD"), null);
});

test("the question at the end of a blog fits its subject", () => {
  const { creatorPrompt, GENERIC_PROMPT } = load("lib/creator-prompts.ts");
  for (const [blog, text] of [
    [{ category: "React.js" }, /React problem/], [{ category: "Interview Experience" }, /interview/], [{ category: "Travel" }, /destination/],
    [{ category: "Food" }, /recipe/], [{ category: "Career" }, /career lesson/], [{ category: "Other", tags: ["reactjs"] }, /React problem/],
    [{ category: "Other", title: "How the heart reacts to stress" }, /^Have something worth sharing/],
  ]) assert.match(creatorPrompt(blog), text, JSON.stringify(blog));
  assert.equal(creatorPrompt({}), GENERIC_PROMPT);
});

test("the invitation comes once a visit, waits after a no, and stays away from writers", () => {
  const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
  const fresh = (localStorage = box(), sessionStorage = box()) => ({ ...load("components/creator/invite-state.ts", { localStorage, sessionStorage, Date: Clock }), localStorage });
  let now = 1_800_000_000_000;
  const Clock = { now: () => now };
  const day = 86_400_000;

  const first = fresh();
  assert.ok(first.mayInvite());
  first.markShown();
  assert.ok(!first.mayInvite(), "one in a visit");
  first.waitDays(14);
  assert.ok(!fresh(first.localStorage).mayInvite(), "closed");
  now += 13 * day;
  assert.ok(!fresh(first.localStorage).mayInvite(), "day 13");
  now += day + 1;
  assert.ok(fresh(first.localStorage).mayInvite(), "after 14 days");
  first.startedWriting();
  now += 400 * day;
  assert.ok(!fresh(first.localStorage).mayInvite(), "a writer");
  assert.ok(first.hasStarted());

  const blocked = { getItem() { throw new Error(); }, setItem() { throw new Error(); } };
  assert.ok(!fresh(blocked, blocked).mayInvite(), "a browser that cannot remember a no is not asked");
});

test("achievements follow from the public profile alone", () => {
  const icons = new Proxy({}, { get: () => () => null });
  const source = readFileSync(new URL("../src/lib/achievements.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports, (id) => (id === "lucide-react" ? icons : load(id.slice(2) + ".ts")));
  const ids = (p) => exports.achievements({ blogs: [], ...p }).map((a) => a.id);
  const blog = (slug, month) => ({ slug, createdAt: `2026-${month}-02T10:00:00.000Z` });
  assert.deepEqual(ids({}), []);
  assert.deepEqual(ids({ blogs: [blog("a", "01"), blog("b", "01"), blog("c", "02")] }), ["first"]);
  assert.deepEqual(ids({ blogs: [blog("a", "01"), blog("b", "03"), blog("c", "02")] }), ["consistent", "first"]);
  assert.deepEqual(ids({ reviewerScoreCount: 2, reviewerScoreAvg: 10 }), []);
  assert.deepEqual(ids({ reviewerScoreCount: 3, reviewerScoreAvg: 7 }), ["reviewer"]);
  assert.deepEqual(ids({ blogs: [blog("react-usestate-mistakes-state-not-updating", "01")] }), ["featured", "first"]);
});

test("amounts typed by an admin never pass through a fraction", () => {
  const source = readFileSync(new URL("../src/components/admin/rewards/shared.tsx", import.meta.url), "utf8");
  const [, fn] = /export function toMinor\([^)]*\)[^{]*(\{[\s\S]*?\n\})/.exec(source);
  const toMinor = (text, currency) => new Function("digitsOf", "text", "currency", fn)(site.digitsOf, text, currency);
  for (const [text, code, want] of [["10", "USD", 1000], ["19.99", "USD", 1999], ["0.1", "USD", 10], ["1000", "JPY", 1000], ["10.5", "JPY", null], ["1.999", "USD", null], ["-5", "USD", null], ["abc", "INR", null], ["", "INR", null]])
    assert.equal(toMinor(text, code), want, `${text} ${code}`);
});
