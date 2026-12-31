import { api } from "./client";
export type Rewards = {
  code: string;
  alias: string;
  eligibility: "claimed" | "declined" | "expired" | "published" | "eligible";
  claimed: boolean;
  canClaim: boolean;
  balance: number;
  total: number;
  pages: number;
  items: { date: string; amount: number; state: "pending" | "awarded" | "declined" | "review" }[];
};
export type Referral = {
  id: string;
  from: string | null;
  to: string | null;
  date: string;
  amount: number;
  blog: { title: string; slug: string } | null;
};
type Queue = { total: number; pages: number; min: number; max: number; items: Referral[] };
export const referrals = {
  mine: (page: number) => api.get<Rewards>("/api/users/referrals", { params: { page } }).then((r) => r.data),
  link: () => api.post<{ code: string; alias: string }>("/api/users/referrals/link").then((r) => r.data),
  claim: (code: string) => api.post("/api/users/referrals/claim", { code }),
  list: (state: string, page: number) =>
    api.get<Queue>("/api/admin/referrals", { params: { state, page } }).then((r) => r.data),
  decide: (id: string, decision: "award" | "decline", amount?: number) =>
    api.post("/api/admin/referrals/" + id, { decision, amount }),
};
