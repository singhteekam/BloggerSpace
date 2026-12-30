import type { Report } from "@/lib/api/affiliates";

const columns = ["code", "date", "clicks", "orders", "confirmed_inr", "pending_inr"];
export const rowsForExport = (items: Report[]) => [
  columns,
  ...items.map((r) => [
    r.code,
    r.date,
    r.clicks,
    r.orders,
    (r.confirmedPaise / 100).toFixed(2),
    (r.pendingPaise / 100).toFixed(2),
  ]),
];
function paise(s: string) {
  const [rupees, fraction = ""] = s.split(".");
  return Number(rupees) * 100 + Number(fraction.padEnd(2, "0"));
}
// Restricted six-column totals, no personal names, free-form descriptions or formulas.
export function parseReport(text: string, codes: string[], today: string) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const cells = (line: string) => line.split(",").map((v) => v.trim().replace(/^"([^"]*)"$/, "$1"));
  if (cells(lines[0]).join(",") !== columns.join(","))
    throw Error("Use the column names and order from the CSV template.");
  if (lines.length < 2 || lines.length > 501) throw Error("Import between 1 and 500 rows.");
  const seen = new Set<string>();
  return lines.slice(1).map((line, i): Report => {
    const row = cells(line);
    const [code, date, clicks, orders, confirmed, pending] = row;
    if (
      row.length !== 6 ||
      !codes.includes(code) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      date > today ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date ||
      ![clicks, orders].every((v) => /^\d{1,11}$/.test(v)) ||
      ![confirmed, pending].every((v) => /^\d{1,9}(\.\d{1,2})?$/.test(v))
    ) {
      throw Error(
        "Check row " +
          (i + 2) +
          ". Use a saved code, YYYY-MM-DD, whole counts and non-negative INR amounts without commas.",
      );
    }
    const key = code + ":" + date;
    if (seen.has(key)) throw Error("Duplicate code and date on row " + (i + 2) + ". Use one daily total per link.");
    seen.add(key);
    return {
      code,
      date,
      clicks: Number(clicks),
      orders: Number(orders),
      confirmedPaise: paise(confirmed),
      pendingPaise: paise(pending),
    };
  });
}
export function totals(items: Report[]) {
  return items.reduce(
    (s, r) => ({
      clicks: s.clicks + r.clicks,
      orders: s.orders + r.orders,
      confirmed: s.confirmed + r.confirmedPaise,
      pending: s.pending + r.pendingPaise,
    }),
    { clicks: 0, orders: 0, confirmed: 0, pending: 0 },
  );
}
