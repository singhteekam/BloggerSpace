"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "@/components/ui/link";
import { adminRewards, type RewardOverview } from "@/lib/api/admin-rewards";
import { apiMessage } from "@/lib/api/content";
import { exportMetrics } from "@/lib/utils/metrics-export";
import { Empty, ErrorBox, Meter, num, Panel, Stats } from "../kit";
import { SOURCE_LABELS } from "./ledger";
import { rupees, selectClass } from "./shared";

const tab = (t: string) => `/admin/rewards?tab=${t}`;
export const useOverview = (month?: string) => useQuery({ queryKey: ["admin-rewards", "overview", month ?? ""], queryFn: () => adminRewards.overview(month), staleTime: 60_000 });

/** How much of the monthly budget is taken. Without a budget it only shows the sum. */
export function BudgetPanel({ o }: { o?: RewardOverview }) {
  const b = o?.budget;
  return (
    <Panel title="Monthly budget" aside={<Link href={tab("budget")} className="text-primary underline underline-offset-4">Change</Link>}>
      {!b ? <div className="h-16" /> : b.monthlyPaise ? (
        <>
          <p className="text-sm"><b className="text-2xl font-semibold tabular-nums">{rupees(b.committedPaise)}</b> <span className="text-muted-foreground">of {rupees(b.monthlyPaise)}, {rupees(b.remainingPaise ?? 0)} left</span></p>
          <div className="mt-3"><Meter value={b.committedPaise / 100} max={b.monthlyPaise / 100} label="Budget used" /></div>
          {b.reached !== null && <p className="mt-3 flex items-center gap-2 text-sm text-warning"><AlertTriangle aria-hidden="true" className="size-4 shrink-0" />{b.percent}% is used. This is above your {b.reached}% warning level.</p>}
        </>
      ) : <p className="text-sm text-muted-foreground"><b className="text-foreground">{rupees(b.committedPaise)}</b> committed. No budget is set, so nothing is limited.</p>}
    </Panel>
  );
}

function Split({ title, rows }: { title: string; rows?: { name: string; paise: number; requests: number }[] }) {
  const max = Math.max(...(rows ?? []).map((r) => r.paise), 0);
  return (
    <Panel title={title}>
      {!rows?.length ? <p className="py-4 text-sm text-muted-foreground">No requests in this month.</p> : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.name} className="text-sm">
              <p className="mb-1.5 flex justify-between gap-3"><span className="min-w-0 wrap-anywhere">{r.name}</span><span className="shrink-0 tabular-nums"><b className="font-semibold">{rupees(r.paise)}</b> <span className="text-muted-foreground">· {num(r.requests)}</span></span></p>
              <Meter value={r.paise / 100} max={max / 100} label={r.name} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function Overview() {
  const [month, setMonth] = useState("");
  const q = useOverview(month || undefined);
  if (q.isError) return <ErrorBox message={apiMessage(q.error, "The overview could not be loaded.")} retry={() => q.refetch()} />;
  const o = q.data;
  return (
    <div className="space-y-5" aria-busy={q.isFetching}>
      {o && (o.paused.redemptions || o.paused.grants || o.staleRates.length > 0) && (
        <ul className="space-y-1 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm">
          {o.paused.redemptions && <li>New redemptions are paused. <Link href={tab("budget")} className="underline underline-offset-4">Change</Link></li>}
          {o.paused.grants && <li>New gem awards are paused. <Link href={tab("budget")} className="underline underline-offset-4">Change</Link></li>}
          {o.staleRates.length > 0 && <li>The rate for {o.staleRates.join(", ")} is too old, so those cards are hidden. <Link href={tab("rates")} className="underline underline-offset-4">Update rates</Link></li>}
        </ul>
      )}
      <Stats items={[
        { label: "Waiting for you", value: o && num(o.pendingAll.requests), hint: o && (o.pendingAll.flagged ? `${rupees(o.pendingAll.paise)}, ${num(o.pendingAll.flagged)} flagged` : rupees(o.pendingAll.paise)), href: tab("requests") },
        { label: "Sent this month", value: o && rupees(o.status.fulfilled.paise), hint: o && `${num(o.status.fulfilled.requests)} ${o.status.fulfilled.requests === 1 ? "request" : "requests"}` },
        { label: "Committed this month", value: o && rupees(o.budget.committedPaise), hint: "Waiting and sent" },
        { label: "Gems not redeemed", value: o && rupees(o.liability.paise), hint: o && `${num(o.liability.gems)} gems, ${num(o.liability.members)} ${o.liability.members === 1 ? "member" : "members"}` },
      ]} />
      <div className="flex items-center gap-2 text-sm"><label htmlFor="reward-month">Month</label><Input id="reward-month" type="month" value={month || o?.month || ""} max={o?.thisMonth} onChange={(e) => setMonth(e.target.value)} className="w-44" /></div>
      <div className="grid gap-5 lg:grid-cols-3"><BudgetPanel o={o} /><Split title="By country" rows={o?.countries} /><Split title="By gift card" rows={o?.cards} /></div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Gems this month" aside={<Link href={tab("history")} className="text-primary underline underline-offset-4">Full history</Link>}>
          {!o?.gems.length ? <Empty>No gem movements in this month.</Empty> : (
            <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th scope="col" className="pb-2 font-medium">Reason</th><th scope="col" className="pb-2 text-right font-medium">Entries</th><th scope="col" className="pb-2 text-right font-medium">Gems</th></tr></thead>
              <tbody className="divide-y divide-border">{o.gems.map((g) => <tr key={g.source + g.type}><td className="py-2">{SOURCE_LABELS[g.source as keyof typeof SOURCE_LABELS] ?? g.source}</td><td className="py-2 text-right tabular-nums">{num(g.entries)}</td><td className="py-2 text-right font-semibold tabular-nums">{g.type === "DEDUCT" ? "−" : "+"}{num(g.gems)}</td></tr>)}</tbody></table>
          )}
        </Panel>
        <ExportPanel />
      </div>
    </div>
  );
}

const istDay = (back = 0) => new Date(Date.now() + 330 * 60_000 - back * 86_400_000).toISOString().slice(0, 10);
function ExportPanel() {
  const [type, setType] = useState<"redemptions" | "gems">("redemptions");
  const [from, setFrom] = useState(() => istDay(30));
  const [to, setTo] = useState(() => istDay());
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      const { rows, limited, limit } = await adminRewards.export(type, from, to);
      if (rows.length < 2) { toast.info("There is nothing in these days."); return; }
      exportMetrics(`bloggerspace-${type}-${from}-to-${to}`, rows);
      if (limited) toast.warning(`The file holds the newest ${num(limit)} rows. Choose fewer days for the rest.`);
    } catch (e) { toast.error(apiMessage(e)); } finally { setBusy(false); }
  }
  return (
    <Panel title="Download as CSV">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5 text-sm"><label htmlFor="csv-type">Content</label><select id="csv-type" value={type} onChange={(e) => setType(e.target.value as typeof type)} className={selectClass}><option value="redemptions">Redemptions</option><option value="gems">Gem history</option></select></div>
        <div className="space-y-1.5 text-sm"><label htmlFor="csv-from">From</label><Input id="csv-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></div>
        <div className="space-y-1.5 text-sm"><label htmlFor="csv-to">To</label><Input id="csv-to" type="date" value={to} min={from} max={istDay()} onChange={(e) => setTo(e.target.value)} /></div>
      </div>
      <Button type="button" variant="outline" className="mt-4" busy={busy} busyLabel="Preparing…" onClick={download}>Download</Button>
      <p className="mt-3 text-xs text-muted-foreground">Contains member names, no email addresses.</p>
    </Panel>
  );
}
