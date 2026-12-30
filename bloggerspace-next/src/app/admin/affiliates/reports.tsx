"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp } from "lucide-react";
import { toast } from "sonner";
import { Panel, Stats, Empty, ErrorBox, num } from "@/components/admin/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { affiliates, istToday, reportError, type PartnerLink, type Report } from "@/lib/api/affiliates";
import { exportMetrics } from "@/lib/utils/metrics-export";
import { rowsForExport, parseReport, totals } from "./report-data";

const money = (p: number) => (p / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" });
const select = "mt-1 h-11 w-full min-w-0 rounded-lg border border-input bg-background px-2 text-base sm:text-sm";
const changes = (orders: number, clicks: number) => (clicks ? ((orders * 100) / clicks).toFixed(2) + "%" : "—");

export function Reports({ products, admin }: { products: PartnerLink[]; admin: string }) {
  const today = istToday();
  const key = ["affiliate-reports", admin];
  const client = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: affiliates.reports,
    staleTime: 300_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [code, filter] = useState("");
  const [from, start] = useState("");
  const [until, end] = useState("");
  const [selected, pick] = useState<Report[]>([]);
  const [error, warn] = useState("");
  const [index, show] = useState(1);
  const save = useMutation({
    mutationFn: (rows: Report[]) => affiliates.record(query.data!.revision, rows),
    onSuccess: (data) => {
      client.setQueryData(key, data);
      pick([]);
      warn("");
      toast.success("Daily totals saved");
    },
    onError: (err) => warn(reportError(err)),
  });
  if (query.isError) return <ErrorBox message="Could not load reports" retry={() => query.refetch()} />;
  if (!query.data) return <div role="status" aria-busy="true" className="space-y-3"><span className="sr-only">Loading reports</span><Skeleton className="h-10 w-full max-w-sm" /><Skeleton className="h-40 rounded-xl" /></div>;
  const ledger = query.data.reports;
  const rows = ledger.filter(
    (r) => (!code || r.code === code) && (!from || r.date >= from) && (!until || r.date <= until),
  );
  const summary = totals(rows);
  const keys = new Set(ledger.map((r) => r.date + ":" + r.code));
  const replacements = selected.filter((r) => keys.has(r.date + ":" + r.code)).length;
  const pending = totals(selected);
  const page = Math.max(1, Math.min(index, Math.ceil(rows.length / 15)));
  const codes = products.map((p) => p.code);
  const options = products.map((p) => (
    <option key={p.code} value={p.code}>
      {p.code} · {p.provider}
    </option>
  ));
  function preview(csv: string) {
    try {
      pick(parseReport(csv, codes, today));
      warn("");
    } catch (err) {
      pick([]);
      warn((err as Error).message);
    }
  }
  function entry(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const [columns] = rowsForExport([]);
    preview(columns.join(",") + "\n" + columns.map((name) => data.get(String(name))).join(","));
  }
  return (
    <div className="space-y-4">
      <Panel title="Partner performance" aside="Based on imported reports only">
        <div className="mb-4 grid min-w-0 gap-3 text-sm sm:grid-cols-3">
          <label className="min-w-0">
            Link
            <select
              className={select}
              value={code}
              onChange={(e) => {
                filter(e.target.value);
                show(1);
              }}
            >
              <option value="">All links</option>
              {options}
            </select>
          </label>
          <label className="min-w-0">
            From
            <Input
              type="date"
              className="mt-1"
              value={from}
              max={until || today}
              onChange={(e) => {
                start(e.target.value);
                show(1);
              }}
            />
          </label>
          <label className="min-w-0">
            Through
            <Input
              type="date"
              className="mt-1"
              value={until}
              min={from}
              max={today}
              onChange={(e) => {
                end(e.target.value);
                show(1);
              }}
            />
          </label>
        </div>
        {rows.length ? (
          <Stats
            items={[
              { label: "Clicks", value: num(summary.clicks) },
              {
                label: "Orders",
                value: num(summary.orders),
                hint: changes(summary.orders, summary.clicks) + " conversion",
              },
              { label: "Confirmed", value: money(summary.confirmed), hint: "Commission" },
              { label: "Pending", value: money(summary.pending), hint: "Awaiting confirmation" },
            ]}
          />
        ) : (
          <Empty>
            {ledger.length
              ? "No reports match these filters."
              : "No reports yet. Import totals from a partner to see earnings here."}
          </Empty>
        )}
        {rows.length > 0 && (
          <div className="mt-4 divide-y divide-border">
            {products.map((p) => {
              const matches = rows.filter((r) => r.code === p.code);
              if (!matches.length) return null;
              const s = totals(matches);
              return (
                <div key={p.code} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div className="wrap-anywhere">
                    <b>{p.title}</b>
                    <div className="text-xs text-muted-foreground">
                      {p.code} · {p.provider}
                    </div>
                  </div>
                  <span>
                    {num(s.clicks)} clicks · {num(s.orders)} orders · {changes(s.orders, s.clicks)}
                  </span>
                  <strong>{money(s.confirmed)} confirmed</strong>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      <Panel title="Add daily totals" aside="INR · up to 500 rows per file">
        <p className="text-sm leading-6 text-muted-foreground">
          Use the partner dashboard for verified numbers. Match the template to one link code per day. If a partner
          only reports campaign totals, use a single matching code. Never repeat the same totals across links or
          upload buyer details.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => exportMetrics("partner-template", rowsForExport([]))}>
            <Download />
            Template
          </Button>
          <label className="relative flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-muted px-4 text-sm font-semibold focus-within:ring-2 focus-within:ring-primary">
            <FileUp className="size-4" />
            Import CSV
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Import CSV"
              className="sr-only"
              disabled={save.isPending}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                if (file.size > 128000) {
                  pick([]);
                  warn("Choose a CSV under 128 KB.");
                  return;
                }
                try {
                  preview(await file.text());
                } catch {
                  pick([]);
                  warn("Could not open this file.");
                }
              }}
            />
          </label>
        </div>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer py-2 font-semibold">Enter one day manually</summary>
          <form
            className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 [&_label]:min-w-0 [&_input]:mt-1"
            onSubmit={entry}
          >
            <label>
              Link code
              <select required className={select} name="code">
                {options}
              </select>
            </label>
            <label>
              Date
              <Input name="date" type="date" defaultValue={today} max={today} required />
            </label>
            {["Clicks", "Orders", "Confirmed INR", "Pending INR"].map((s, i) => (
              <label key={s}>
                {s}
                <Input
                  name={s.toLowerCase().replace(" ", "_")}
                  type="number"
                  min="0"
                  step={i > 1 ? "0.01" : "1"}
                  required
                />
              </label>
            ))}
            <Button disabled={save.isPending} type="submit" variant="outline">
              Preview totals
            </Button>
          </form>
        </details>
        {error && (
          <p className="mt-4 text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        {!!selected.length && (
          <div className="mt-4 rounded-xl bg-muted p-4 text-sm" aria-live="polite">
            <b>
              {selected.length} rows · {replacements} existing daily totals will be replaced
            </b>
            <p className="mt-1">
              {num(pending.clicks)} clicks · {num(pending.orders)} orders · {money(pending.confirmed)} confirmed ·{" "}
              {money(pending.pending)} pending
            </p>
            <p className="mt-1 wrap-anywhere text-xs">
              {selected.length === 1
                ? selected[0].date + " · " + selected[0].code
                : "Codes · " + [...new Set(selected.map((r) => r.code))].join(", ")}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={save.isPending} onClick={() => save.mutate(selected)}>
                Confirm totals
              </Button>
              <Button disabled={save.isPending} variant="ghost" onClick={() => pick([])}>
                Discard
              </Button>
            </div>
          </div>
        )}
      </Panel>
      {!!rows.length && (
        <Panel
          title="Daily records"
          aside={
            <Button variant="outline" size="sm" onClick={() => exportMetrics("partner-daily", rowsForExport(rows))}>
              <Download />
              Export filtered
            </Button>
          }
        >
          <ul className="divide-y divide-border text-sm">
            {rows.slice((page - 1) * 15, page * 15).map((r) => (
              <li className="flex flex-wrap justify-between gap-1 py-3" key={r.code + r.date}>
                <strong className="wrap-anywhere">
                  {r.date} · {r.code}
                </strong>
                <span>
                  {r.clicks} clicks · {r.orders} orders
                </span>
                <span>
                  {money(r.confirmedPaise)} confirmed · {money(r.pendingPaise)} pending
                </span>
              </li>
            ))}
          </ul>
          {rows.length > 15 && (
            <div className="mt-3 flex items-center gap-3">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => show(page - 1)}>
                Previous
              </Button>
              {page} / {Math.ceil(rows.length / 15)}
              <Button
                size="sm"
                variant="outline"
                disabled={page * 15 >= rows.length}
                onClick={() => show(page + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
