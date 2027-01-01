// The reward program as the backend publishes it. Prices are decided on the server; this file only
// shows them, with the same rounding (server/utils/rewardMoney.js).

export type RewardCountry = { code: string; name: string; currency: string; available: boolean };
export type RewardCurrency = { code: string; rateMicros: number; rateAt: string | null; source: string; state: "FRESH" | "STALE" | "MISSING" };
export type RewardCard = {
  id: string; name: string; countries: string[]; currency: string; feeMinor: number;
  freeAmount: boolean; // any number of gems between the limits
  options: { minor: number; gems: number; label: string }[];
};
export type RewardProgram = {
  version: number; gemValuePaise: number; minRedeemGems: number; maxRedeemGems: number;
  redemptionCooldownDays: number; redemptionsPaused: boolean;
  countries: RewardCountry[]; currencies: RewardCurrency[]; cards: RewardCard[];
};
export type InvitationSettings = {
  enabled: boolean; delaySeconds: number; scrollPercent: number; readPercent: number;
  closeDays: number; laterDays: number; title: string; text: string; ctaLabel: string;
};
export type PublicProgram = RewardProgram & { publishingOpen: boolean; invitation: InvitationSettings };

const MICROS = 1_000_000;
const digits = new Map<string, number>();
export function digitsOf(currency: string) {
  let n = digits.get(currency);
  if (n === undefined) digits.set(currency, n = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2);
  return n;
}
export function formatMoney(minor: number, currency: string) {
  const d = digitsOf(currency);
  const whole = minor % 10 ** d === 0;
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency, minimumFractionDigits: whole ? 0 : d, maximumFractionDigits: d }).format(minor / 10 ** d);
}
/** What gems are worth in a currency, rounded down. Null without a saved rate. */
export function gemsWorth(program: Pick<RewardProgram, "gemValuePaise" | "currencies">, gems: number, currency: string): string | null {
  const rate = currency === "INR" ? MICROS : program.currencies.find((c) => c.code === currency)?.rateMicros;
  if (!rate) return null;
  const paise = BigInt(Math.max(0, Math.floor(gems)) * program.gemValuePaise);
  return formatMoney(Number((paise * BigInt(10 ** digitsOf(currency)) * BigInt(MICROS)) / (BigInt(rate) * BigInt(100))), currency);
}
export const cardsIn = (program: RewardProgram, country: string) =>
  program.cards.filter((c) => c.countries.includes(country) && program.countries.some((x) => x.code === country && x.available));
/** The fewest gems that buy something in this country. */
export function smallestReward(program: RewardProgram, country: string): number | null {
  const prices = cardsIn(program, country).flatMap((c) => (c.freeAmount ? [program.minRedeemGems] : c.options.map((o) => o.gems)));
  return prices.length ? Math.min(...prices) : null;
}
export const rewardsOpen = (program: RewardProgram) => !program.redemptionsPaused && program.countries.some((c) => c.available);
