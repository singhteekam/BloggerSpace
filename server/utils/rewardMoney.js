// Reward arithmetic and settings. Pure functions: no database, no network.
//
// Gems are worth a whole number of paise everywhere (AdminConfig.gemValuePaise). A card in another
// currency is turned into paise with the exchange rate saved by an admin, then into gems. All money
// is in whole minor units (paise, cents, yen) and the multiplication uses BigInt, so no amount ever
// passes through a fraction. Rounding always goes up to the next whole gem, never down.
//
// Country, currency and marketplace are separate: a card lists the countries it can be used in and
// has its own currency.

const MICROS = 1_000_000;
const DAY = 86_400_000;

// Cards that existed before this catalogue. Old requests and old clients use the method name.
const LEGACY = { "amazon-in": "AMAZON_GIFT_CARD", "flipkart-in": "FLIPKART_GIFT_CARD" };
const LEGACY_LABELS = { AMAZON_GIFT_CARD: "Amazon Pay gift card", FLIPKART_GIFT_CARD: "Flipkart gift card" };
const cardForMethod = (method) => Object.keys(LEGACY).find((id) => LEGACY[id] === method) ?? null;

const country = (code, name, currency, enabled = false) => ({ code, name, currency, enabled });
const card = (id, name, countries, currency, over = {}) => ({
  id, name, countries, currency, denominations: [], feeMinor: 0, enabled: false, verified: false, ...over,
});
// The starting point until an admin saves something else. Only India works.
const DEFAULTS = {
  redemptionsPaused: false,
  grantsPaused: false,
  rateMaxAgeDays: 30,
  countryChangeFlagDays: 30,
  countries: [
    country("IN", "India", "INR", true),
    country("US", "United States", "USD"),
    country("GB", "United Kingdom", "GBP"),
    country("CA", "Canada", "CAD"),
    country("AU", "Australia", "AUD"),
    country("AE", "United Arab Emirates", "AED"),
    country("DE", "Germany", "EUR"),
    country("FR", "France", "EUR"),
    country("SG", "Singapore", "SGD"),
    country("JP", "Japan", "JPY"),
  ],
  currencies: [],
  cards: [
    card("amazon-in", LEGACY_LABELS.AMAZON_GIFT_CARD, ["IN"], "INR", { enabled: true, verified: true }),
    card("flipkart-in", LEGACY_LABELS.FLIPKART_GIFT_CARD, ["IN"], "INR", { enabled: true, verified: true }),
    card("amazon-us", "Amazon.com gift card", ["US"], "USD", { denominations: [1000, 2500] }),
    card("walmart-us", "Walmart gift card", ["US"], "USD", { denominations: [1000, 2500] }),
    card("amazon-uk", "Amazon.co.uk gift card", ["GB"], "GBP", { denominations: [1000] }),
    card("amazon-ca", "Amazon.ca gift card", ["CA"], "CAD", { denominations: [1000, 2500] }),
    card("amazon-au", "Amazon.com.au gift card", ["AU"], "AUD", { denominations: [1000, 2500] }),
    card("amazon-ae", "Amazon.ae gift card", ["AE"], "AED", { denominations: [5000] }),
    card("noon-ae", "Noon gift card", ["AE"], "AED", { denominations: [5000] }),
  ],
  budget: { monthlyPaise: 0, policy: "WARN", warnAt: [70, 90, 100] },
};
const GEM_DEFAULTS = { gemValuePaise: 50, minRedeemGems: 200, maxRedeemGems: 2000, redemptionCooldownDays: 7, newAccountFlagDays: 7 };
const POLICIES = ["WARN", "PAUSE_GRANTS", "PAUSE_ALL"];

// 2 for most currencies, 0 for yen, 3 for some dinars.
const digitsOf = (code) => new Intl.NumberFormat("en", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits;
const isCurrency = (code) => /^[A-Z]{3}$/.test(code ?? "") && Intl.supportedValuesOf("currency").includes(code);
const isCountry = (code) => {
  if (typeof code !== "string" || !/^[A-Z]{2}$/.test(code) || ["ZZ", "XA", "XB", "EU", "EZ", "UN", "QO"].includes(code)) return false;
  if (new Intl.Locale(`und-${code}`).region !== code) return false; // an old or informal code such as UK
  return new Intl.DisplayNames(["en"], { type: "region" }).of(code) !== code;
};
const formatMoney = (minor, code) => {
  const digits = digitsOf(code);
  const whole = minor % 10 ** digits === 0;
  return new Intl.NumberFormat(code === "INR" ? "en-IN" : "en-US", {
    style: "currency", currency: code, minimumFractionDigits: whole ? 0 : digits, maximumFractionDigits: digits,
  }).format(minor / 10 ** digits);
};

// The saved settings completed with the starting values.
function resolve(cfg) {
  const saved = cfg?.rewards ?? {};
  const r = { ...structuredClone(DEFAULTS), ...structuredClone(saved) };
  r.budget = { ...DEFAULTS.budget, ...(saved.budget ?? {}) };
  // Until the catalogue is saved for the first time, the older switch for the two Indian cards counts.
  if (!saved.cards && cfg?.redemptionMethods?.length) {
    for (const c of r.cards) if (LEGACY[c.id]) c.enabled = cfg.redemptionMethods.includes(LEGACY[c.id]);
  }
  const wanted = new Set(["INR", ...r.countries.map((c) => c.currency), ...r.cards.map((c) => c.currency)]);
  const known = new Map(r.currencies.map((c) => [c.code, c]));
  r.currencies = [...wanted].map((code) => {
    const c = { code, rateMicros: null, rateAt: null, source: "", manual: false, minMinor: 0, maxMinor: 0, ...known.get(code) };
    return code === "INR" ? { ...c, rateMicros: MICROS, rateAt: null, source: "Base currency" } : c;
  });
  const gems = Object.fromEntries(Object.entries(GEM_DEFAULTS).map(([k, v]) => [k, cfg?.[k] ?? v]));
  return { ...r, ...gems, version: cfg?.rewardsVersion ?? 1 };
}

const rateState = (r, code, now = Date.now()) => {
  if (code === "INR") return "FRESH";
  const c = r.currencies.find((x) => x.code === code);
  if (!c?.rateMicros || !c.rateAt) return "MISSING";
  return now - new Date(c.rateAt).getTime() > r.rateMaxAgeDays * DAY ? "STALE" : "FRESH";
};

const ceilDiv = (a, b) => (a + b - 1n) / b;
const localToPaise = (minor, code, rateMicros) =>
  Number(ceilDiv(BigInt(minor) * BigInt(rateMicros) * 100n, 10n ** BigInt(digitsOf(code)) * BigInt(MICROS)));
// For showing what a balance is worth: rounded down, so a balance never looks bigger than it is.
const paiseToLocal = (paise, code, rateMicros) =>
  Number((BigInt(paise) * 10n ** BigInt(digitsOf(code)) * BigInt(MICROS)) / (BigInt(rateMicros) * 100n));

const problem = (code, message) => ({ ok: false, code, message });

// What one redemption costs. `minor` is the face value in the card's currency; a card without fixed
// amounts (only possible in rupees) takes a number of gems instead.
function quote(r, { countryCode, cardId, minor, gems }, now = Date.now()) {
  const place = r.countries.find((c) => c.code === countryCode);
  if (!place?.enabled) return problem("COUNTRY_UNAVAILABLE", "Rewards cannot be redeemed in this country yet. Your gems stay in your balance.");
  const item = r.cards.find((c) => c.id === cardId);
  if (!item?.enabled || !item.countries.includes(countryCode)) return problem("CARD_UNAVAILABLE", "This gift card is not available in your country.");
  const currency = r.currencies.find((c) => c.code === item.currency);
  const state = rateState(r, item.currency, now);
  if (state !== "FRESH") return problem("RATE_UNAVAILABLE", "The exchange rate for this card is being updated. Please try again later.");

  let face = minor;
  let cost = gems;
  if (!item.denominations.length) {
    if (!Number.isSafeInteger(gems) || gems <= 0) return problem("INVALID_AMOUNT", "Enter a whole number of gems.");
    face = gems * r.gemValuePaise;
  } else if (!item.denominations.includes(minor)) {
    return problem("INVALID_AMOUNT", "Choose one of the available amounts.");
  }
  const basePaise = localToPaise(face + item.feeMinor, item.currency, currency.rateMicros);
  if (item.denominations.length || item.feeMinor) cost = Number(ceilDiv(BigInt(basePaise), BigInt(r.gemValuePaise)));

  // A limit in the card's own currency replaces the general limit in gems.
  if (currency.minMinor ? face < currency.minMinor : cost < r.minRedeemGems)
    return problem("BELOW_MINIMUM", currency.minMinor ? `The smallest reward is ${formatMoney(currency.minMinor, item.currency)}.` : `The smallest redemption is ${r.minRedeemGems} gems.`);
  if (currency.maxMinor ? face > currency.maxMinor : cost > r.maxRedeemGems)
    return problem("ABOVE_MAXIMUM", currency.maxMinor ? `The largest reward is ${formatMoney(currency.maxMinor, item.currency)}.` : `The largest redemption is ${r.maxRedeemGems} gems.`);
  return {
    ok: true, gems: cost, basePaise, localMinor: face, feeMinor: item.feeMinor, currency: item.currency,
    label: formatMoney(face, item.currency), card: { id: item.id, name: item.name }, country: { code: place.code, name: place.name },
    rateMicros: currency.rateMicros, rateAt: currency.rateAt, rateSource: currency.source, gemValuePaise: r.gemValuePaise, version: r.version,
  };
}

// What everybody may see: no budget, no switched-off cards.
function publicProgram(r, now = Date.now()) {
  const open = new Set(r.countries.filter((c) => c.enabled).map((c) => c.code));
  const cards = r.cards
    .filter((c) => c.enabled && c.countries.some((x) => open.has(x)) && rateState(r, c.currency, now) === "FRESH")
    .map((c) => {
      const at = c.countries.filter((x) => open.has(x));
      const options = c.denominations
        .map((minor) => quote(r, { countryCode: at[0], cardId: c.id, minor }, now))
        .filter((q) => q.ok)
        .map((q) => ({ minor: q.localMinor, gems: q.gems, label: q.label }));
      return { id: c.id, name: c.name, countries: at, currency: c.currency, feeMinor: c.feeMinor, freeAmount: !c.denominations.length, options };
    })
    .filter((c) => c.freeAmount || c.options.length);
  const currencies = new Set(r.countries.map((c) => c.currency));
  return {
    version: r.version, gemValuePaise: r.gemValuePaise, minRedeemGems: r.minRedeemGems, maxRedeemGems: r.maxRedeemGems,
    redemptionCooldownDays: r.redemptionCooldownDays, redemptionsPaused: r.redemptionsPaused,
    countries: r.countries.map((c) => ({ code: c.code, name: c.name, currency: c.currency, available: cards.some((x) => x.countries.includes(c.code)) })),
    currencies: r.currencies
      .filter((c) => currencies.has(c.code) && c.rateMicros)
      .map((c) => ({ code: c.code, rateMicros: c.rateMicros, rateAt: c.rateAt, source: c.source, state: rateState(r, c.code, now) })),
    cards,
  };
}

// ── Checking what an admin saves ─────────────────────────────────────────────
const fail = (message) => { throw Object.assign(new Error(message), { rewardStatus: 400 }); };
const whole = (v, min, max, label) => (Number.isSafeInteger(v) && v >= min && v <= max ? v : fail(`${label}: enter a whole number from ${min} to ${max}.`));
const text = (v, max, label) => {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s || s.length > max || /[\u0000-\u001f\u007f<>]/.test(s)) fail(`${label}: enter plain text of up to ${max} characters.`);
  return s;
};
const flag = (v, label) => (typeof v === "boolean" ? v : fail(`${label}: choose on or off.`));
const unique = (list, key, label) => { if (new Set(list.map(key)).size !== list.length) fail(`${label}: the same entry appears twice.`); };
const rows = (v, max, label) => (Array.isArray(v) && v.length && v.length <= max ? v : fail(`${label}: keep between 1 and ${max} entries.`));

// Returns the complete new settings. Sections that are not sent stay as they are.
function cleanSettings(body, before, now = new Date()) {
  const next = {};
  for (const key of Object.keys(DEFAULTS)) next[key] = structuredClone(before[key]);
  for (const key of ["redemptionsPaused", "grantsPaused"]) if (body[key] !== undefined) next[key] = flag(body[key], "Pause");
  if (body.rateMaxAgeDays !== undefined) next.rateMaxAgeDays = whole(body.rateMaxAgeDays, 1, 90, "Rate age in days");
  if (body.countryChangeFlagDays !== undefined) next.countryChangeFlagDays = whole(body.countryChangeFlagDays, 0, 365, "Country change window");

  if (body.countries !== undefined) {
    next.countries = rows(body.countries, 80, "Countries").map((c) => {
      if (!isCountry(c?.code)) fail("Countries: use a two-letter country code such as IN.");
      if (!isCurrency(c.currency)) fail(`${c.code}: use a three-letter currency code such as INR.`);
      return { code: c.code, name: text(c.name, 60, c.code), currency: c.currency, enabled: flag(c.enabled, c.code) };
    });
    unique(next.countries, (c) => c.code, "Countries");
  }
  if (body.cards !== undefined) {
    next.cards = rows(body.cards, 100, "Gift cards").map((c) => {
      if (typeof c?.id !== "string" || !/^[a-z][a-z0-9-]{2,39}$/.test(c.id)) fail("Gift cards: use a short id with small letters, such as amazon-us.");
      const name = text(c.name, 60, c.id);
      if (!isCurrency(c.currency)) fail(`${name}: use a three-letter currency code.`);
      const countries = [...new Set(rows(c.countries, 80, name))];
      if (countries.some((x) => !next.countries.some((y) => y.code === x))) fail(`${name}: add its country under Countries first.`);
      if (!Array.isArray(c.denominations) || c.denominations.length > 12) fail(`${name}: use at most 12 amounts.`);
      const denominations = [...new Set(c.denominations.map((d) => whole(d, 1, 1e9, `${name}, amount`)))].sort((a, b) => a - b);
      const out = { id: c.id, name, countries, currency: c.currency, denominations, feeMinor: whole(c.feeMinor ?? 0, 0, 1e8, `${name}, fee`), enabled: flag(c.enabled, name), verified: flag(c.verified ?? false, name) };
      if (out.enabled && !out.verified) fail(`${name}: confirm first that you can buy and send this card.`);
      if (out.enabled && out.currency !== "INR" && !denominations.length) fail(`${name}: add at least one amount.`);
      if (!denominations.length && out.feeMinor) fail(`${name}: a fee needs fixed amounts.`);
      return out;
    });
    unique(next.cards, (c) => c.id, "Gift cards");
  }
  if (body.currencies !== undefined) {
    next.currencies = rows(body.currencies, 80, "Currencies").map((c) => {
      if (!isCurrency(c?.code)) fail("Currencies: use a three-letter currency code.");
      const old = before.currencies.find((x) => x.code === c.code);
      const minMinor = whole(c.minMinor ?? 0, 0, 1e9, `${c.code}, smallest reward`);
      const maxMinor = whole(c.maxMinor ?? 0, 0, 1e9, `${c.code}, largest reward`);
      if (maxMinor && minMinor > maxMinor) fail(`${c.code}: the smallest reward is above the largest.`);
      const out = { code: c.code, rateMicros: old?.rateMicros ?? null, rateAt: old?.rateAt ?? null, source: old?.source ?? "", manual: old?.manual ?? false, minMinor, maxMinor };
      if (c.code === "INR") return { ...out, manual: false };
      const rate = c.rateMicros == null ? null : whole(c.rateMicros, 1, 1e13, `${c.code}, rate`);
      if (c.manual !== undefined) out.manual = flag(c.manual, `${c.code}, manual rate`);
      // Typing a rate, or confirming the old one again, makes it current and keeps the refresh away from it.
      if (rate !== null && (rate !== out.rateMicros || c.confirm === true)) Object.assign(out, { rateMicros: rate, rateAt: now, source: "Entered by an admin", manual: true });
      return out;
    });
    unique(next.currencies, (c) => c.code, "Currencies");
  }
  if (body.budget !== undefined) {
    const b = body.budget ?? {};
    if (!POLICIES.includes(b.policy)) fail("Budget: choose what happens when it is used up.");
    if (!Array.isArray(b.warnAt) || !b.warnAt.length || b.warnAt.length > 5) fail("Budget: use one to five warning levels.");
    const warnAt = [...new Set(b.warnAt.map((n) => whole(n, 1, 100, "Warning level")))].sort((a, c) => a - c);
    next.budget = { monthlyPaise: whole(b.monthlyPaise, 0, 1e11, "Monthly budget"), policy: b.policy, warnAt };
  }

  // Checked on the result, whichever section changed.
  const currencies = new Map(next.currencies.map((c) => [c.code, c]));
  for (const c of next.cards) {
    if (!c.countries.every((x) => next.countries.some((y) => y.code === x))) fail(`${c.name}: its country is missing.`);
    if (c.enabled && c.currency !== "INR" && !currencies.get(c.currency)?.rateMicros) fail(`${c.name}: save an exchange rate for ${c.currency} first.`);
  }
  for (const c of next.countries) {
    if (c.enabled && !next.cards.some((x) => x.enabled && x.countries.includes(c.code))) fail(`${c.name}: switch on a gift card for this country first.`);
  }
  return next;
}

// Rates from a table "units per one US dollar", so that one request covers every currency.
function applyRates(before, table, source, now = new Date()) {
  const inr = table.INR;
  const changed = [], skipped = [];
  const usable = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;
  if (!usable(inr)) fail("The rate service sent no rupee rate. Nothing was changed.");
  const currencies = before.currencies.map((c) => {
    if (c.code === "INR") return c;
    const unit = c.code === "USD" ? 1 : table[c.code];
    if (c.manual) { skipped.push({ code: c.code, reason: "Entered by hand" }); return c; }
    if (!usable(unit)) { skipped.push({ code: c.code, reason: "Not in the source" }); return c; }
    const rateMicros = Math.round((inr / unit) * MICROS);
    // A jump this large is more likely a fault in the source than the market.
    if (c.rateMicros && Math.abs(rateMicros - c.rateMicros) / c.rateMicros > 0.2) { skipped.push({ code: c.code, reason: "Changed by more than 20%, please check it" }); return c; }
    changed.push({ code: c.code, from: c.rateMicros, to: rateMicros });
    return { ...c, rateMicros, rateAt: now, source };
  });
  return { currencies, changed, skipped };
}

module.exports = {
  MICROS, LEGACY, LEGACY_LABELS, DEFAULTS, GEM_DEFAULTS, POLICIES, cardForMethod, digitsOf, isCurrency, isCountry, formatMoney,
  resolve, rateState, localToPaise, paiseToLocal, quote, publicProgram, cleanSettings, applyRates,
};
