"use client";

import { useState } from "react";
import Link from "next/link";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowUpToLine, ExternalLink, RotateCcw, X } from "lucide-react";
import { Empty, ErrorBox, Panel } from "@/components/admin/kit";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, formatTime, type Job, type StudioState } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { useAction } from "./studio";

const STATES: [Job["state"] | "", string][] = [["", "All"], ["QUEUED", "Waiting"], ["IN_PROGRESS", "In progress"], ["DONE", "Finished"], ["FAILED", "Failed"], ["CANCELLED", "Cancelled"]];
const TONE: Record<Job["state"], NonNullable<BadgeProps["variant"]>> = { QUEUED: "secondary", IN_PROGRESS: "default", DONE: "success", FAILED: "destructive", CANCELLED: "outline" };
const OUTCOME: Record<string, string> = {
  IMPROVED: "Improved", PARTIAL: "Partly improved", TECHNICAL_REVIEW: "Technical review", AUTHOR_CONFIRMATION: "Ask the author", MERGE: "Merge suggested", DUPLICATE: "Duplicate", UNSUITABLE: "Not suitable",
};
const time = (a?: string, b?: string) => (a && b ? `${Math.max(1, Math.round((+new Date(b) - +new Date(a)) / 60000))} min` : "");

export function Queue({ data }: { data: StudioState }) {
  const [state, setState] = useState<Job["state"] | "">("");
  const [page, setPage] = useState(1);
  const jobs = useQuery({ queryKey: ["editorial", "jobs", state, page], queryFn: () => editorialApi.jobs({ state: state || undefined, page }), placeholderData: keepPreviousData, refetchInterval: data.run ? 15_000 : false });
  const control = useAction(editorialApi.control);
  const update = useAction(({ id, ...body }: { id: string; action?: "cancel" | "retry"; priority?: number }) => editorialApi.updateJob(id, body));
  const [sure, setSure] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1">{STATES.map(([v, l]) => <Button key={l} size="sm" variant={state === v ? "secondary" : "ghost"} className="px-3" aria-pressed={state === v} onClick={() => { setState(v); setPage(1); }}>{l}</Button>)}</div>
        <div className="flex gap-2">
          {data.queue.failed > 0 && <Button size="sm" variant="outline" disabled={control.isPending} onClick={() => control.mutate("retryFailed")}><RotateCcw /> Retry {data.queue.failed} failed</Button>}
          {data.queue.queued > 0 && (sure
            ? <><Button size="sm" variant="destructive" disabled={control.isPending} onClick={() => { control.mutate("cancelPending"); setSure(false); }}>Cancel {data.queue.queued} jobs</Button><Button size="sm" variant="ghost" onClick={() => setSure(false)}>Keep</Button></>
            : <Button size="sm" variant="ghost" onClick={() => setSure(true)}>Cancel all waiting</Button>)}
        </div>
      </div>
      {jobs.error ? <ErrorBox message={apiMessage(jobs.error)} retry={() => jobs.refetch()} /> : !jobs.data ? <Skeleton className="h-64 w-full" /> : !jobs.data.jobs.length ? <Empty>{state ? "Nothing here." : "The queue is empty. Add articles on the Overview tab or from the article list."}</Empty> : (
        <ul className={cn("divide-y divide-border rounded-xl border border-border bg-card", jobs.isPlaceholderData && "opacity-60")}>
          {jobs.data.jobs.map((j) => (
            <li key={j._id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1 basis-64">
                <Link href={`/admin/content-quality/${j.blog}`} className="break-words font-medium hover:text-primary hover:underline">{j.title}</Link>
                <p className="mt-0.5 break-words text-xs text-muted-foreground">
                  {j.actionLabel} · {j.preset.toLowerCase()} · {j.source === "CAMPAIGN" ? "automation" : "by hand"} · {formatTime(j.finishedAt ?? j.startedAt ?? j.createdAt)}
                  {j.state === "DONE" && time(j.startedAt, j.finishedAt) && ` · ${time(j.startedAt, j.finishedAt)}`}{j.attempts > 1 && ` · try ${j.attempts}`}{j.stage && j.state === "IN_PROGRESS" && ` · ${j.stage}`}
                </p>
                {j.error && j.state !== "DONE" && <p className="mt-1 break-words text-xs text-destructive">{j.error}{j.state === "QUEUED" && new Date(j.notBefore) > new Date() ? ` Next try ${formatTime(j.notBefore)}.` : ""}</p>}
              </div>
              <Badge variant={TONE[j.state]}>{j.state === "DONE" ? OUTCOME[j.outcome ?? ""] ?? "Finished" : STATES.find(([v]) => v === j.state)?.[1]}</Badge>
              {j.state === "QUEUED" && <span className="flex">
                <Button size="icon" variant="ghost" title="Do this first" aria-label={`Do "${j.title}" first`} disabled={update.isPending || j.priority >= 100} onClick={() => update.mutate({ id: j._id, priority: 100 })}><ArrowUpToLine /></Button>
                <Button size="icon" variant="ghost" title="Cancel" aria-label={`Cancel "${j.title}"`} disabled={update.isPending} onClick={() => update.mutate({ id: j._id, action: "cancel" })}><X /></Button>
              </span>}
              {j.state === "FAILED" && <Button size="sm" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ id: j._id, action: "retry" })}><RotateCcw /> Retry</Button>}
              {j.state === "DONE" && <Button asChild size="sm" variant="outline"><Link href={`/admin/content-quality/${j.blog}`}>Review</Link></Button>}
            </li>
          ))}
        </ul>
      )}
      {(jobs.data?.pages ?? 1) > 1 && <Pager page={page} pages={jobs.data!.pages} onPage={setPage} />}
    </div>
  );
}

export function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (n: number) => void }) {
  return (
    <nav className="flex items-center justify-between text-sm" aria-label="Pages">
      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <span className="text-muted-foreground">Page {page} of {pages}</span>
      <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </nav>
  );
}

export function Activity() {
  const runs = useQuery({ queryKey: ["editorial", "runs"], queryFn: editorialApi.runs });
  const events = useQuery({ queryKey: ["editorial", "events"], queryFn: editorialApi.events });
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Cloud runs">
        {!runs.data ? <Skeleton className="h-40 w-full" /> : !runs.data.length ? <p className="text-sm text-muted-foreground">No run yet.</p> : (
          <ul className="divide-y divide-border">
            {runs.data.map((r) => (
              <li key={r._id} className="space-y-1 py-3 text-sm first:pt-0">
                <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{formatTime(r.startedAt)}</span><Badge variant={r.state === "FAILED" ? "destructive" : r.state === "FINISHED" ? "success" : "default"}>{r.state.toLowerCase()}</Badge><span className="text-xs text-muted-foreground">{r.preset.toLowerCase()}, {r.trigger === "SCHEDULE" ? "automatic" : "by hand"}{time(r.startedAt, r.finishedAt) && `, ${time(r.startedAt, r.finishedAt)}`}</span></div>
                <p className="break-words text-muted-foreground">{r.done} of {r.jobLimit} finished{r.failed ? `, ${r.failed} failed` : ""}. {r.error || r.summary}</p>
                {r.sessionUrl && <a href={r.sessionUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">Open on claude.ai <ExternalLink className="size-3" /></a>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Log"><Events list={events.data} /></Panel>
    </div>
  );
}

export function Events({ list }: { list?: { _id: string; at: string; level: string; text: string; blog?: string }[] }) {
  if (!list) return <Skeleton className="h-40 w-full" />;
  if (!list.length) return <p className="text-sm text-muted-foreground">Nothing has happened yet.</p>;
  return (
    <ul className="space-y-3 text-sm">
      {list.map((e) => (
        <li key={e._id} className="flex gap-3">
          <span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", e.level === "error" ? "bg-destructive" : e.level === "warning" ? "bg-warning" : "bg-muted-foreground/50")} />
          <p className="min-w-0 break-words">{e.blog ? <Link href={`/admin/content-quality/${e.blog}`} className="hover:text-primary hover:underline">{e.text}</Link> : e.text}<span className="block text-xs text-muted-foreground">{e.level !== "info" && `${e.level === "error" ? "Error" : "Warning"}, `}{formatTime(e.at)}</span></p>
        </li>
      ))}
    </ul>
  );
}
