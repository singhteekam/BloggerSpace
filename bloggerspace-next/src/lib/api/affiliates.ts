import { isAxiosError } from "axios";
import { api } from "./client";

export const providers = ["Amazon India", "Udemy", "Hostinger"] as const;
export type PartnerLink = {
  code: string;
  provider: (typeof providers)[number];
  title: string;
  description: string;
  url: string;
  image: string;
  expires: string;
  enabled: boolean;
  slugs: string[];
  categories: string[];
};
export type Catalogue = { publicReads?: boolean; enabled: boolean; revision: number; products: PartnerLink[] };
export type Report = {
  code: string;
  date: string;
  clicks: number;
  orders: number;
  confirmedPaise: number;
  pendingPaise: number;
};
export type Ledger = { revision: number; reports: Report[] };
const path = "/api/admin/affiliates";
export const affiliates = {
  catalogue: () => api.get<Catalogue>(path).then((r) => r.data),
  save: ({ revision, enabled, products }: Catalogue) =>
    api.put<Catalogue>(path, { revision, enabled, products }).then((r) => r.data),
  reports: () => api.get<Ledger>(path + "/reports").then((r) => r.data),
  record: (revision: number, rows: Report[]) =>
    api.put<Ledger>(path + "/reports", { revision, rows }).then((r) => r.data),
};
export const reportError = (err: unknown) =>
  (isAxiosError(err) && err.response?.data?.message) || "Could not save. Check the connection and try again.";
export const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
