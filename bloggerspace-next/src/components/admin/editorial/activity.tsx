"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, RotateCcw } from "lucide-react";
import { Empty, ErrorBox, Panel } from "@/components/admin/kit";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { duration, editorialApi, formatTime, type Run, type StudioEvent } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { Chips, Pager, TabLink, useAction } from "./context";
import { Facts } from "./overview";
import { fieldClass } from "./options";
import type { PanelProps } from "./studio";
import { OUTCOME } from "./work-queue";
import { keepWhilePaging } from "@/lib/utils/keep-while-paging";

const STATE: Record<Run["state"], [string, NonNullable<BadgeProps["variant"]>]> = { STARTING: ["Starting", "secondary"], RUNNING: ["Running", "default"], FINISHED: ["Finished", "success"], FAILED: ["Failed", "destructive"] };
const TRIGGER = { MANUAL: "Started by hand", SCHEDULE: "Started by automation", TEST: "Connection test" };
const CONTACT = { MADE: "Claude reached the site", WAITING: "Waiting for the first contact", NEVER: "Claude never reached the site" };

export function ActivityPanel({ state, live }: PanelProps) {
  const [filter, setFilter] = useState({ state: "", preset: "", trigger: "" });
  const [page, setPage] = useState(1);
  const runs = useQuery({ queryKey: ["editorial", "runs", filter, page], queryFn: ({ signal }) => editorialApi.runs({ page, state: filter.state || undefined, preset: filter.preset || undefined, trigger: filter.trigger || undefined }, signal), placeholderData: keepWhilePaging(["editorial", "runs", filter, page], 3), staleTime: 10_000 });
  const pick = (label: string, key: keyof typeof filter, options: [string, string][]) => <select aria-label={label} value={filter[key]} onChange={(e) => { setFilter({ ...filter, [key]: e.target.value }); setPage(1); }} className={cn(fieldClass, "w-auto min-w-0 flex-1 rounded-full sm:flex-none", filter[key] && "border-primary")}><option value="">{label}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className="min-w-0 space-y-3" aria-label="Cloud runs">
        <div className="flex gap-2">{pick("All results", "state", [["FINISHED", "Finished"], ["FAILED", "Failed"], ["RUNNING", "Running"]])}{pick("All presets", "preset", state.presets.map((p) => [p.id, p.label]))}{pick("All starts", "trigger", [["MANUAL", "By hand"], ["SCHEDULE", "Automation"], ["TEST", "Tests"]])}</div>
        {runs.error && !runs.data ? <ErrorBox message={apiMessage(runs.error)} retry={() => runs.refetch()} /> : !runs.data ? <div className="space-y-2" role="status" aria-busy="true" aria-label="Loading">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
          : !runs.data.runs.length ? <Empty>{Object.values(filter).some(Boolean) ? "No run matches." : "No cloud run has been started yet."}</Empty>
            : <ul className={cn("space-y-2 transition-opacity", runs.isPlaceholderData && "opacity-60")}>{runs.data.runs.map((r) => <RunRow key={r._id} run={r} preset={state.presets.find((p) => p.id === r.preset)?.label ?? r.preset} canRetry={!live.run && live.queue.queued > 0} />)}</ul>}
        <Pager page={page} pages={runs.data?.pages ?? 1} total={runs.data?.total} onPage={setPage} />
      </section>
      <EventLog />
    </div>
  );
}

function RunRow({ run: r, preset, canRetry }: { run: Run; preset: string; canRetry: boolean }) {
  const [open, setOpen] = useState(false);
  const detail = useQuery({ queryKey: ["editorial", "runs", r._id], queryFn: () => editorialApi.runDetail(r._id), enabled: open });
  const retry = useAction(editorialApi.retryRun);
  const [label, tone] = STATE[r.state];
  // "Finished" alone would hide that a run ended without doing anything.
  const result = r.trigger === "TEST" ? CONTACT[r.contact] : r.claimed ? `${r.done} of ${r.claimed} finished, ${r.drafts ?? 0} ${r.drafts === 1 ? "draft" : "drafts"} saved` : r.active ? CONTACT[r.contact] : "No blog was worked on";
  return (
    <li className="rounded-xl border border-border bg-card">
      <details onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer list-none px-4 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="flex flex-wrap items-center gap-2"><Badge variant={tone}>{label}</Badge><span className="font-medium">{formatTime(r.startedAt)}</span><span className="text-muted-foreground">{preset}</span><span className="ml-auto text-xs font-medium text-primary">{open ? "Less" : "Details"}</span></span>
          <span className="mt-1 block text-muted-foreground">{result}</span>
          {r.error && <span className="mt-1 block break-words">{r.error}</span>}
        </summary>
        <div className="space-y-4 border-t border-border p-4">
          <Facts items={[
            ["Run", <code key="c" className="text-xs">{r._id}</code>], ["Start", TRIGGER[r.trigger]], ["Contact", CONTACT[r.contact]], ["Started", formatTime(r.startedAt)], ["Ended", r.finishedAt ? formatTime(r.finishedAt) : "Still open"],
            ["Duration", r.finishedAt ? duration(+new Date(r.finishedAt) - +new Date(r.startedAt)) : "Not finished"], ["Asked for", r.trigger === "TEST" ? "No blogs" : `${r.jobLimit} blogs`], ["Fetched", r.claimed], ["Finished", r.done], ["Skipped", r.skipped ?? 0], ["Failed", r.failed], ["Drafts saved", r.drafts ?? 0],
          ]} />
          {r.action && <p className="rounded-lg bg-warning/10 p-3 text-sm"><b className="font-medium">What to do:</b> {r.action}</p>}
          {r.summary && <p className="break-words text-sm text-muted-foreground">{r.summary}</p>}
          {detail.isLoading ? <Skeleton className="h-12 w-full" /> : detail.data && detail.data.jobs.length > 0 && <ul className="divide-y divide-border text-sm">{detail.data.jobs.map((j) => <li key={j._id} className="py-2"><TabLink to="review" query={`blog=${j.blog}`} className="break-words hover:text-primary hover:underline">{j.title}</TabLink><span className="block text-xs text-muted-foreground">{j.outcome ? OUTCOME[j.outcome] ?? j.outcome : j.state.toLowerCase().replace("_", " ")}{j.error && `: ${j.error}`}</span></li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            {r.retryable && <Button size="sm" className="h-10" disabled={retry.isPending || (!canRetry && r.trigger !== "TEST")} onClick={() => retry.mutate(r._id)}><RotateCcw /> Retry this run</Button>}
            {r.sessionUrl && <Button asChild size="sm" variant="outline" className="h-10"><a href={r.sessionUrl} target="_blank" rel="noreferrer">Session on claude.ai <ExternalLink /></a></Button>}
          </div>
        </div>
      </details>
    </li>
  );
}

function EventLog() {
  const [level, setLevel] = useState("all");
  const [page, setPage] = useState(1);
  const { data, error, refetch, isPlaceholderData } = useQuery({ queryKey: ["editorial", "events", level, page], queryFn: ({ signal }) => editorialApi.events({ page, level: level === "all" ? undefined : level }, signal), placeholderData: keepWhilePaging(["editorial", "events", level, page], 3), staleTime: 15_000 });
  return (
    <Panel title="Log" className="space-y-3">
      <Chips label="Level" value={level} onChange={(l) => { setLevel(l); setPage(1); }} options={[["all", "All"], ["warning", "Warnings"], ["error", "Errors"]]} />
      {error && !data ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : <div className={cn("transition-opacity", isPlaceholderData && "opacity-60")}><Events list={data?.events} /></div>}
      <Pager page={page} pages={data?.pages ?? 1} onPage={setPage} />
    </Panel>
  );
}

const DOT = { info: "bg-muted-foreground/50", warning: "bg-warning", error: "bg-destructive" };
export function Events({ list }: { list?: StudioEvent[] }) {
  if (!list) return <Skeleton className="h-32 w-full" />;
  if (!list.length) return <p className="text-sm text-muted-foreground">Nothing has happened yet.</p>;
  return <ol className="space-y-3">{list.map((e) => <li key={e._id} className="flex gap-3 text-sm"><span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", DOT[e.level])} /><span className="min-w-0"><span className="block break-words">{e.level !== "info" && <span className="sr-only">{e.level}: </span>}{e.text}</span><time dateTime={e.at} className="text-xs text-muted-foreground">{formatTime(e.at)}</time></span></li>)}</ol>;
}
