import { api } from "./client";
import type { InvitationSettings } from "@/lib/rewards/program";

export type Country = { code: string; name: string; currency: string; enabled: boolean };
export type Currency = { code: string; rateMicros: number | null; rateAt: string | null; source: string; manual: boolean; minMinor: number; maxMinor: number; state: "FRESH" | "STALE" | "MISSING"; confirm?: boolean };
export type GiftCard = { id: string; name: string; countries: string[]; currency: string; denominations: number[]; feeMinor: number; enabled: boolean; verified: boolean };
export type Budget = { monthlyPaise: number; policy: "WARN" | "PAUSE_GRANTS" | "PAUSE_ALL"; warnAt: number[] };
export type RewardSettings = {
  version: number; redemptionsPaused: boolean; grantsPaused: boolean; rateMaxAgeDays: number; countryChangeFlagDays: number;
  countries: Country[]; currencies: Currency[]; cards: GiftCard[]; budget: Budget;
  gemValuePaise: number; minRedeemGems: number; maxRedeemGems: number;
};
export type SettingsPatch = Partial<Pick<RewardSettings, "redemptionsPaused" | "grantsPaused" | "rateMaxAgeDays" | "countryChangeFlagDays" | "countries" | "currencies" | "cards" | "budget">>;
type Sum = { requests: number; gems: number; paise: number };
export type RewardOverview = {
  month: string; thisMonth: string;
  budget: Budget & { committedPaise: number; remainingPaise: number | null; percent: number | null; reached: number | null };
  status: { pending: Sum; fulfilled: Sum; rejected: Sum };
  pendingAll: Sum & { flagged: number };
  liability: { gems: number; members: number; paise: number };
  countries: ({ name: string } & Sum)[]; cards: ({ name: string } & Sum)[];
  gems: { source: string; type: "AWARD" | "DEDUCT"; gems: number; entries: number }[];
  paused: { redemptions: boolean; grants: boolean }; staleRates: string[];
};
export type RewardEventRow = { id: string; kind: string; text: string; at: string; by: string; request: string | null };
export type CreatorStats = {
  days: number; analytics: boolean; visits: { from: string; page: string; visits: number }[];
  rewardsPage: number; drafts: number; submitted: number; approvedWriters: number; joined: number; referred: number; referralsPaid: number;
};

const get = <T,>(path: string, params?: object) => api.get<T>(`/api/admin/rewards${path}`, { params }).then((r) => r.data);
export const adminRewards = {
  settings: () => get<{ settings: RewardSettings; invitation: InvitationSettings }>("/settings"),
  save: (version: number, patch: SettingsPatch) => api.patch<{ settings: RewardSettings }>("/api/admin/rewards/settings", { version, ...patch }).then((r) => r.data),
  refreshRates: () => api.post<{ settings: RewardSettings; changed: { code: string }[]; skipped: { code: string; reason: string }[] }>("/api/admin/rewards/rates/refresh").then((r) => r.data),
  saveInvitation: (body: Partial<InvitationSettings>) => api.patch<{ invitation: InvitationSettings }>("/api/admin/rewards/invitation", body).then((r) => r.data),
  overview: (month?: string) => get<RewardOverview>("/overview", { month }),
  audit: (page: number) => get<{ items: RewardEventRow[]; total: number; pages: number }>("/audit", { page }),
  export: (type: "redemptions" | "gems", from: string, to: string) => get<{ rows: (string | number)[][]; limited: boolean; limit: number }>("/export", { type, from, to }),
  creators: () => get<CreatorStats>("/creators"),
};
