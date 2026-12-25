"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bars, ErrorBox, Meter, num, Panel } from "@/components/admin/kit";
import { apiMessage } from "@/lib/api/content";
import { duration, editorialApi } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { Chips } from "./context";
import { Facts } from "./overview";
import { PanelSkeleton, type PanelProps } from "./studio";
import { OUTCOME } from "./work-queue";

const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

const size = (bytes: number) => (bytes < 1e6 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

/** Everything here is counted from finished work. Only the Firebase cost is an estimate, and says so. */
export function AnalyticsPanel({ state }: PanelProps) {
  const [days, setDays] = useState("30");
  const { data: a, error, refetch, isPlaceholderData } = useQuery({ queryKey: ["editorial", "analytics", Number(days)], queryFn: ({ signal }) => editorialApi.analytics(Number(days), signal), placeholderData: keepPreviousData, staleTime: 120_000 });
  if (error && !a) return <ErrorBox message={apiMessage(error)} retry={() => refetch()} />;
  if (!a) return <PanelSkeleton />;
  const sum = (k: "done" | "approved" | "published") => a.days.reduce((n, d) => n + d[k], 0);
  const planned = a.days.filter((d) => d.target);
  const series = (k: "done" | "approved" | "published") => a.days.map((d) => ({ label: day(d.day), value: d[k], target: k === "done" ? d.target : null }));
  const most = Math.max(1, ...a.outcomes.map((o) => o.count));
  return (
    <div className="space-y-4">
      <Chips label="Period" value={days} onChange={setDays} options={[["7", "7 days"], ["14", "14 days"], ["30", "30 days"], ["90", "90 days"]]} />
      <div className={cn("grid items-start gap-4 transition-opacity lg:grid-cols-2", isPlaceholderData && "opacity-60")}>
        <Panel title="Blogs finished per day" aside={planned.length ? `${num(planned.reduce((n, d) => n + d.done, 0))} of ${num(planned.reduce((n, d) => n + (d.target ?? 0), 0))} planned` : `${num(sum("done"))} in total`} className="lg:col-span-2"><Bars data={series("done")} unit="blogs" empty="No blog was finished in this period." />{planned.length > 0 && <p className="mt-2 text-xs text-muted-foreground">The short line marks the target of that day.</p>}</Panel>
        <Panel title="Approved per day" aside={`${num(sum("approved"))} in total`}><Bars data={series("approved")} unit="approved" empty="No draft was approved in this period." /></Panel>
        <Panel title="Published per day" aside={`${num(sum("published"))} in total`}><Bars data={series("published")} unit="published" empty="No improved blog was published in this period." /></Panel>
        <Panel title="Results of finished blogs">
          {!a.outcomes.length ? <p className="text-sm text-muted-foreground">No result yet.</p> : <ul className="space-y-3">{a.outcomes.map((o) => <li key={o.name} className="space-y-1.5 text-sm"><p className="flex justify-between gap-3"><span>{OUTCOME[o.name] ?? o.name}</span><b className="font-medium tabular-nums">{num(o.count)}</b></p><Meter value={o.count} max={most} label={OUTCOME[o.name] ?? o.name} /></li>)}</ul>}
        </Panel>
        <Panel title="Cloud runs">
          <Facts items={[["Started", num(a.runs.total)], ["Finished normally", num(a.runs.finished)], ["Failed", num(a.runs.failed)], ["Drafts saved", num(a.runs.drafts)], ["Working time", a.runs.minutes ? duration(a.runs.minutes * 60_000) : "None yet"]]} />
          {a.runs.reasons.length > 0 && <div className="mt-3 border-t border-border pt-3 text-sm"><p className="mb-1.5 font-medium">Why runs failed</p><ul className="space-y-1.5 text-muted-foreground">{a.runs.reasons.map((r) => <li key={r.name} className="flex justify-between gap-3"><span className="min-w-0 break-words">{r.name}</span><span className="tabular-nums">{num(r.count)}</span></li>)}</ul></div>}
          {a.presets.length > 0 && <div className="mt-3 border-t border-border pt-3 text-sm"><p className="mb-1.5 font-medium">Time per blog</p><ul className="space-y-1.5 text-muted-foreground">{a.presets.map((p) => <li key={p.preset} className="flex justify-between gap-3"><span>{state.presets.find((x) => x.id === p.preset)?.label ?? p.preset}, {num(p.count)} {p.count === 1 ? "blog" : "blogs"}</span><span>{p.minutes ? `${Math.round(p.minutes)} min` : "Not measured"}</span></li>)}</ul></div>}
        </Panel>
        <Panel title="Usage and cost" aside={`Last ${a.usage.days} days`} className="lg:col-span-2">
          <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
            <Facts items={[["Calls from Claude", a.usage.countedRuns ? num(a.usage.calls) : "Counted from this version on"], ["Sent to Claude", a.usage.countedRuns ? size(a.usage.bytesOut) : "Not measured yet"], ["Received", a.usage.countedRuns ? size(a.usage.bytesIn) : "Not measured yet"], ["Ten-minute checks", `About ${num(a.usage.checks)}`]]} />
            <Facts items={[["Runs measured", `${num(a.usage.countedRuns)} of ${num(a.usage.runs)}`], ["Blogs tried again", num(a.usage.retriedBlogs)], ["Runs repeated by you", num(a.usage.retriedRuns)], ["Firebase, estimated", <b key="usd" className="font-medium">{a.usage.firebaseUsd < 0.01 ? "Below $0.01" : `About $${a.usage.firebaseUsd.toFixed(2)}`}</b>]]} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">{a.usage.assumptions}</p>
          <div className="mt-3 border-t border-border pt-3 text-sm"><p className="mb-1 font-medium">Not known to this page</p><ul className="list-disc space-y-1 pl-4 text-muted-foreground">{a.usage.unknown.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </Panel>
        <Panel title="Archived blogs assessed by category" className="lg:col-span-2">
          <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">{a.categories.map((c) => <li key={c.name} className="space-y-1.5 text-sm"><p className="flex justify-between gap-3"><span className="min-w-0 break-words">{c.name || "No category"}</span><span className="shrink-0 tabular-nums text-muted-foreground">{num(c.assessed)} of {num(c.total)}</span></p><Meter value={c.assessed} max={c.total} label={c.name || "No category"} /></li>)}</ul>
        </Panel>
      </div>
      <p className="text-xs text-muted-foreground">How much of your Claude plan these runs used is not available to this page. See <a className="font-medium text-primary underline underline-offset-2" href="https://claude.ai/settings/usage" target="_blank" rel="noreferrer">usage on claude.ai</a>.</p>
    </div>
  );
}
