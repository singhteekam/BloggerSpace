// Reward settings, budget and audit. The arithmetic is in utils/rewardMoney.js.
const axios = require("axios");
const AdminConfig = require("../models/AdminConfig");
const RedemptionRequest = require("../models/RedemptionRequest");
const RewardEvent = require("../models/RewardEvent");
const EditorialSettings = require("../models/EditorialSettings");
const money = require("../utils/rewardMoney");
const { istNow } = require("../utils/blogLifecycle");
const { isLocked } = require("../utils/publishingLock");
const { revalidate } = require("../utils/revalidate");

const PROGRAM_TAG = "reward-program"; // the website's cached copy of publicProgram()
const stop = (status, message, more = {}) => Object.assign(new Error(message), { rewardStatus: status, ...more });

// ── Invitation to write ──────────────────────────────────────────────────────
const INVITATION = {
  enabled: true,
  delaySeconds: 30,
  scrollPercent: 50,
  readPercent: 80,
  closeDays: 14,
  laterDays: 7,
  title: "Your knowledge is worth sharing.",
  text: "Share your experiences, knowledge and ideas with readers around the world.",
  ctaLabel: "Start Writing",
};
const RANGES = { delaySeconds: [30, 600], scrollPercent: [50, 95], readPercent: [60, 100], closeDays: [14, 365], laterDays: [7, 365] };
function cleanInvitation(body, before) {
  const next = { ...before };
  const fail = (m) => { throw stop(400, m); };
  if (body.enabled !== undefined) next.enabled = typeof body.enabled === "boolean" ? body.enabled : fail("Choose on or off.");
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    if (body[key] === undefined) continue;
    if (!Number.isInteger(body[key]) || body[key] < min || body[key] > max) fail(`Use a whole number from ${min} to ${max}.`);
    next[key] = body[key];
  }
  for (const [key, max] of [["title", 80], ["text", 200], ["ctaLabel", 30]]) {
    if (body[key] === undefined) continue;
    const s = typeof body[key] === "string" ? body[key].trim() : "";
    if (!s || s.length > max || /[<>\u0000-\u001f]/.test(s)) fail(`Use plain text of up to ${max} characters.`);
    next[key] = s;
  }
  return next;
}

// ── Reading ──────────────────────────────────────────────────────────────────
const loadConfig = async (session) => (await AdminConfig.findOne({}, null, session ? { session } : undefined).lean()) ?? {};
const loadRewards = async (session) => money.resolve(await loadConfig(session));
const invitation = (cfg) => ({ ...INVITATION, ...(cfg?.invitations ?? {}) });

async function publicView() {
  const [cfg, editorial] = await Promise.all([loadConfig(), EditorialSettings.findOne({ key: "main" }).select("publishing").lean()]);
  return { ...money.publicProgram(money.resolve(cfg)), publishingOpen: !isLocked(editorial), invitation: invitation(cfg) };
}
const refreshWebsite = () => revalidate({ tags: [PROGRAM_TAG] });

// ── Monthly budget ───────────────────────────────────────────────────────────
// Counted by the Indian calendar month in which the request was made, in the value agreed then.
const monthOf = (istDate) => new Date(istDate).toISOString().slice(0, 7);
const monthRange = (month) => {
  const [y, m] = month.split("-").map(Number);
  return { $gte: new Date(Date.UTC(y, m - 1, 1)), $lt: new Date(Date.UTC(y, m, 1)) };
};
async function countMonth(month, session) {
  const query = RedemptionRequest.aggregate([
    { $match: { createdAt: monthRange(month), status: { $in: ["PENDING", "FULFILLED"] } } },
    { $group: { _id: null, paise: { $sum: "$valueInPaise" } } },
  ]);
  if (session) query.session(session);
  return (await query)[0]?.paise ?? 0;
}
const committed = async (cfg, month, session) => cfg.rewardMonths?.[month] ?? countMonth(month, session);

// Inside the transaction that creates a request. Every request writes the same settings record, so
// two requests at the same moment run one after the other and the second sees the first one's share.
async function commitToBudget(cfg, paise, createdAt, session) {
  const r = money.resolve(cfg);
  const month = monthOf(createdAt);
  const used = await committed(cfg, month, session);
  const { monthlyPaise, policy } = r.budget;
  if (monthlyPaise && policy === "PAUSE_ALL" && used + paise > monthlyPaise)
    throw stop(409, "The reward budget for this month is used up. Your gems stay in your balance and you can redeem them from the first day of next month.", { code: "BUDGET" });
  const wrote = await AdminConfig.updateOne(
    { _id: cfg._id, rewardsVersion: cfg.rewardsVersion ?? { $exists: false } },
    { $set: { [`rewardMonths.${month}`]: used + paise } },
    { session },
  );
  if (!wrote.matchedCount) throw stop(409, "The reward settings were just changed. Please check the amount again.", { code: "QUOTE_CHANGED" });
}
// A rejected request gives its share back to the month it was counted in.
const releaseFromBudget = (paise, createdAt, session) => {
  const key = `rewardMonths.${monthOf(createdAt)}`;
  return AdminConfig.updateOne({ [key]: { $gte: paise } }, { $inc: { [key]: -paise } }, { session });
};

// New gems are a promise too. This never touches gems a member already has, and refunds skip it.
async function grantsBlocked() {
  const cfg = await loadConfig();
  const r = money.resolve(cfg);
  if (r.grantsPaused) return "New gem awards are paused in Rewards → Budget. Nothing was awarded.";
  if (!r.budget.monthlyPaise || r.budget.policy === "WARN") return "";
  return (await committed(cfg, monthOf(istNow()))) >= r.budget.monthlyPaise
    ? "This month's reward budget is used up, so no new gems were awarded. You can change this in Rewards → Budget."
    : "";
}

// ── Changing settings ────────────────────────────────────────────────────────
const log = (kind, text, by, request) =>
  RewardEvent.create({ kind, text: text.slice(0, 600), by, request }).catch((e) => console.error("reward event not saved:", e?.name));

const list = (items) => items.join(", ");
function describe(before, after) {
  const out = [];
  const onOff = (v) => (v ? "on" : "off");
  const byId = (rows, key) => new Map(rows.map((x) => [x[key], x]));
  for (const [section, key] of [["countries", "code"], ["cards", "id"]]) {
    const old = byId(before[section], key), now = byId(after[section], key);
    for (const [id, x] of now) {
      const was = old.get(id);
      if (!was) out.push(`${x.name} added (${onOff(x.enabled)})`);
      else if (was.enabled !== x.enabled) out.push(`${x.name} switched ${onOff(x.enabled)}`);
      else if (JSON.stringify(was) !== JSON.stringify(x)) out.push(`${x.name} changed`);
    }
    for (const [id, x] of old) if (!now.has(id)) out.push(`${x.name} removed`);
  }
  const rates = byId(before.currencies, "code");
  for (const c of after.currencies) {
    const was = rates.get(c.code);
    if (was?.rateMicros !== c.rateMicros && c.code !== "INR") out.push(`${c.code} rate ${was?.rateMicros ? was.rateMicros / money.MICROS : "none"} → ${c.rateMicros ? c.rateMicros / money.MICROS : "none"}`);
    else if (was && (was.minMinor !== c.minMinor || was.maxMinor !== c.maxMinor)) out.push(`${c.code} limits changed`);
    else if (was && String(was.rateAt) !== String(c.rateAt)) out.push(`${c.code} rate confirmed`);
  }
  if (JSON.stringify(before.budget) !== JSON.stringify(after.budget))
    out.push(`Budget ${money.formatMoney(before.budget.monthlyPaise, "INR")} (${before.budget.policy}) → ${money.formatMoney(after.budget.monthlyPaise, "INR")} (${after.budget.policy})`);
  for (const [key, label] of [["redemptionsPaused", "New redemptions paused"], ["grantsPaused", "New gem awards paused"]])
    if (before[key] !== after[key]) out.push(`${label}: ${after[key] ? "yes" : "no"}`);
  for (const [key, label] of [["rateMaxAgeDays", "Rate age"], ["countryChangeFlagDays", "Country change window"]])
    if (before[key] !== after[key]) out.push(`${label}: ${before[key]} → ${after[key]} days`);
  return list(out);
}

const VERSION_TEXT = "Another admin changed the reward settings. Reload the page and try again.";
async function store(cfg, rewards) {
  const version = cfg.rewardsVersion ?? 1;
  const saved = await AdminConfig.findOneAndUpdate(
    { _id: cfg._id, ...(cfg.rewardsVersion == null ? { rewardsVersion: { $exists: false } } : { rewardsVersion: version }) },
    { $set: { rewards, rewardsVersion: version + 1, redemptionMethods: rewards.cards.filter((c) => c.enabled && money.LEGACY[c.id]).map((c) => money.LEGACY[c.id]) } },
    { new: true },
  ).lean();
  if (!saved) throw stop(409, VERSION_TEXT);
  refreshWebsite();
  return money.resolve(saved);
}
async function editable() {
  const cfg = await loadConfig();
  if (cfg._id) return cfg;
  await AdminConfig.create({});
  return loadConfig();
}

async function saveSettings(body, by) {
  const cfg = await editable();
  const before = money.resolve(cfg);
  if (body?.version !== before.version) throw stop(409, VERSION_TEXT);
  const next = money.cleanSettings(body, before);
  const text = describe(before, money.resolve({ ...cfg, rewards: next }));
  if (!text) return before;
  const after = await store(cfg, next);
  await log("SETTINGS", text, by);
  return after;
}

// One free request, only when an admin asks for it. Nothing personal is sent.
// Frankfurter publishes central bank rates, needs no key and allows storing them.
const RATES_URL = "https://api.frankfurter.dev/v2/rates";
async function refreshRates(by, get = axios.get) {
  const cfg = await editable();
  const before = money.resolve(cfg);
  const quotes = before.currencies.map((c) => c.code).filter((c) => c !== "USD");
  let data;
  try {
    ({ data } = await get(RATES_URL, { params: { base: "USD", quotes: quotes.join(",") }, timeout: 8000, maxContentLength: 100_000, maxRedirects: 0 }));
  } catch {
    throw stop(502, "The rate service did not answer. The saved rates stay in use; you can also type a rate.");
  }
  if (!Array.isArray(data)) throw stop(502, "The rate service sent an unexpected answer. Nothing was changed.");
  const table = Object.fromEntries(data.filter((x) => x?.base === "USD" && quotes.includes(x.quote)).map((x) => [x.quote, x.rate]));
  const { currencies, changed, skipped } = money.applyRates(before, table, "Frankfurter (central bank rates)");
  if (!changed.length) return { settings: before, changed, skipped };
  const { version: _v, ...rest } = before;
  const next = Object.fromEntries(Object.keys(money.DEFAULTS).map((k) => [k, rest[k]]));
  const settings = await store(cfg, { ...next, currencies });
  await log("RATES", `Rates refreshed: ${list(changed.map((c) => `${c.code} ${c.to / money.MICROS}`))}`, by);
  return { settings, changed, skipped };
}

async function saveInvitation(body, by) {
  const cfg = await editable();
  const next = cleanInvitation(body ?? {}, invitation(cfg));
  await AdminConfig.updateOne({ _id: cfg._id }, { $set: { invitations: next } });
  refreshWebsite();
  await log("INVITATIONS", `Invitation ${next.enabled ? "on" : "off"}, home after ${next.delaySeconds}s and ${next.scrollPercent}%, blogs at ${next.readPercent}%`, by);
  return next;
}

module.exports = {
  PROGRAM_TAG, INVITATION, stop, loadConfig, loadRewards, editable, invitation, publicView, refreshWebsite, monthOf, monthRange, committed,
  commitToBudget, releaseFromBudget, grantsBlocked, log, saveSettings, refreshRates, saveInvitation, cleanInvitation,
};
