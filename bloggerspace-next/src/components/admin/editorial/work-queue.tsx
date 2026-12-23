"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowUpToLine, Loader2, Play, Plus, RotateCcw, Sparkles, X } from "lucide-react";
import { Empty, ErrorBox, num, Panel } from "@/components/admin/kit";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { duration, editorialApi, formatTime, type AddJobs, type Job, type PresetId } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { Chips, Pager, SelectionBar, SureButton, TabLink, useAction, useStudioNav } from "./context";
import type { PanelProps } from "./studio";

type State = Job["state"] | "ALL";
const TONE: Record<Job["state"], [string, NonNullable<BadgeProps["variant"]>]> = { QUEUED: ["Queued", "secondary"], IN_PROGRESS: ["Processing", "default"], DONE: ["Finished", "success"], FAILED: ["Failed", "destructive"], CANCELLED: ["Cancelled", "outline"] };
export const OUTCOME: Record<string, string> = {
  IMPROVED: "Improved", PARTIAL: "Partially improved", TECHNICAL_REVIEW: "Needs technical review", AUTHOR_CONFIRMATION: "Needs author confirmation", MERGE: "Merge candidate", DUPLICATE: "Duplicate", UNSUITABLE: "Not suitable", OTHER: "Other",
};
const selectClass = "h-11 rounded-full border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function WorkQueue({ query, live, state: data }: PanelProps) {
  const { setQuery } = useStudioNav();
  const params = new URLSearchParams(query);
  const state = (params.get("state") ?? "QUEUED") as State;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const open = (next: { state?: State; page?: number }) => { const p = new URLSearchParams({ state: next.state ?? state }); if (next.page && next.page > 1) p.set("page", String(next.page)); setQuery(p); if (next.state) setPicked([]); };
  const jobs = useQuery({ queryKey: ["editorial", "jobs", state, page], queryFn: ({ signal }) => editorialApi.jobs({ state: state === "ALL" ? undefined : state, page }, signal), placeholderData: keepPreviousData, staleTime: 5_000 });
  const [picked, setPicked] = useState<string[]>([]);
  const [count, setCount] = useState(data.settings.batchSize);
  const [preset, setPreset] = useState<PresetId | "">("");
  const [adding, setAdding] = useState(false);
  const clear = () => setPicked([]);
  const run = useAction(editorialApi.run, clear);
  const bulk = useAction(editorialApi.bulkJobs, clear);
  const control = useAction(editorialApi.control);
  const update = useAction(({ id, ...body }: { id: string; action?: "cancel" | "retry"; priority?: number }) => editorialApi.updateJob(id, body));
  const busy = run.isPending || bulk.isPending || control.isPending;
  const { queued, failed } = live.queue;
  const waitingFor = (p: PresetId) => live.queue.byPreset[p] ?? 0;
  const usable = data.presets.filter((p) => p.available);
  const n = Math.min(count, preset ? waitingFor(preset) : queued);
  const rows = jobs.data?.jobs ?? [];
  const pickable = rows.filter((j) => j.state === "QUEUED" || j.state === "FAILED");
  const chosen = rows.filter((j) => picked.includes(j._id));
  const allQueued = chosen.length > 0 && chosen.every((j) => j.state === "QUEUED");

  return (
    <div className="space-y-4">
      <Panel>
        <div className="flex flex-wrap items-center gap-2">
          <Button className="min-w-40 flex-1 sm:flex-none" disabled={busy || Boolean(live.run) || !n || !usable.length} onClick={() => run.mutate({ count, preset: preset || undefined })}>{run.isPending ? <Loader2 className="animate-spin" /> : <Play />} {live.run ? "Run in progress" : n ? `Run ${n} now` : "Nothing to run"}</Button>
          <select aria-label="How many blogs to run" className={selectClass} value={count} onChange={(e) => setCount(Number(e.target.value))}>{Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1} {i ? "blogs" : "blog"}</option>)}</select>
          {usable.length > 1 && <select aria-label="Preset to run" className={selectClass} value={preset} onChange={(e) => setPreset(e.target.value as PresetId | "")}><option value="">Any preset</option>{usable.map((p) => <option key={p.id} value={p.id}>{p.label} ({waitingFor(p.id)})</option>)}</select>}
          <Button variant="outline" className="flex-1 sm:ml-auto sm:flex-none" onClick={() => setAdding(true)}><Plus /> Add blogs</Button>
        </div>
        <p className="mt-2.5 text-xs text-muted-foreground">Runs blogs that already wait, also while automation is off. One run at a time, up to ten blogs. {!usable.length && <TabLink to="connections" className="font-medium text-primary underline underline-offset-2">Connect Claude first</TabLink>}</p>
      </Panel>

      <Chips label="Show" value={state} onChange={(v) => open({ state: v })} options={[["QUEUED", "Waiting", queued], ["IN_PROGRESS", "Processing", live.queue.running], ["FAILED", "Failed", failed], ["DONE", "Finished"], ["CANCELLED", "Cancelled"], ["ALL", "All"]]} />

      {pickable.length > 0 && (
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 text-sm">
          <label className="flex min-h-10 items-center gap-2.5"><input type="checkbox" className="size-5 accent-primary" checked={pickable.every((j) => picked.includes(j._id))} onChange={(e) => setPicked(e.target.checked ? pickable.map((j) => j._id) : [])} /> Select this page</label>
          {state === "FAILED" && failed > 0 && <Button size="sm" className="h-10" variant="outline" disabled={busy} onClick={() => control.mutate("retryFailed")}><RotateCcw /> Retry all {num(failed)}</Button>}
          {state === "QUEUED" && queued > rows.length && <SureButton size="sm" className="h-10" variant="ghost" sure={`Cancel all ${num(queued)}`} pending={control.isPending} onSure={() => control.mutate("cancelPending")}>Cancel all</SureButton>}
        </div>
      )}

      {jobs.error && !jobs.data ? <ErrorBox message={apiMessage(jobs.error)} retry={() => jobs.refetch()} /> : !jobs.data ? <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div> : !rows.length ? (
        <Empty>{state === "QUEUED" ? "No blog is waiting. Press Add blogs, or pick some in the Blog Library." : state === "FAILED" ? "No job has failed." : "Nothing here."}</Empty>
      ) : (
        <ul className={cn("divide-y divide-border overflow-hidden rounded-xl border border-border bg-card transition-opacity", jobs.isPlaceholderData && "opacity-60")}>
          {rows.map((j) => {
            const [label, tone] = TONE[j.state];
            const canPick = j.state === "QUEUED" || j.state === "FAILED";
            const paused = j.state === "QUEUED" && +new Date(j.notBefore) > +new Date(live.now);
            return (
              <li key={j._id} className={cn("flex items-start gap-3 px-3 py-3 text-sm sm:px-4", picked.includes(j._id) && "bg-primary/5")}>
                {canPick && <label className="-m-2 p-2 pt-2.5"><input type="checkbox" className="size-5 accent-primary" aria-label={`Select ${j.title}`} checked={picked.includes(j._id)} onChange={(e) => setPicked(e.target.checked ? [...picked, j._id] : picked.filter((x) => x !== j._id))} /></label>}
                <div className="min-w-0 flex-1">
                  <p className="break-words font-medium leading-snug">{j.title}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <Badge variant={j.state === "DONE" && j.outcome !== "IMPROVED" ? "secondary" : tone}>{j.state === "DONE" ? OUTCOME[j.outcome ?? ""] ?? label : label}</Badge>
                    <span>{data.presets.find((p) => p.id === j.preset)?.label ?? j.preset}</span><span>{j.actionLabel}</span>{j.priority > 10 && <span>First in line</span>}{j.attempts > 0 && j.state !== "DONE" && <span>Try {j.attempts} of 3</span>}
                    <span>{j.state === "DONE" && j.startedAt && j.finishedAt ? `Took ${duration(+new Date(j.finishedAt) - +new Date(j.startedAt))}` : `Since ${formatTime(j.startedAt && j.state === "IN_PROGRESS" ? j.startedAt : j.createdAt)}`}</span>
                    {j.stage && j.state === "IN_PROGRESS" && <span>{j.stage}</span>}
                  </p>
                  {j.error && j.state !== "DONE" && <p className="mt-1.5 break-words text-xs text-destructive">{j.error}{paused && ` Automation tries again from ${formatTime(j.notBefore)}.`}</p>}
                </div>
                {j.state === "QUEUED" && <Button size="icon" variant="ghost" className="-my-1 hidden shrink-0 sm:inline-flex" title="Do this first" aria-label={`Do "${j.title}" first`} disabled={update.isPending || j.priority >= 100} onClick={() => update.mutate({ id: j._id, priority: 100 })}><ArrowUpToLine /></Button>}
                {j.state === "FAILED" && <Button size="sm" className="h-10 shrink-0" variant="outline" disabled={update.isPending} onClick={() => update.mutate({ id: j._id, action: "retry" })}><RotateCcw /> Retry</Button>}
                {j.state === "DONE" && <Button asChild size="sm" className="h-10 shrink-0" variant="outline"><TabLink to="review" query={`blog=${j.blog}`}>Review</TabLink></Button>}
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} pages={jobs.data?.pages ?? 1} total={jobs.data?.total} onPage={(p) => { open({ page: p }); clear(); }} />

      <SelectionBar count={picked.length} onClear={clear}>
        {allQueued && <Button size="sm" className="h-10 shrink-0" disabled={busy || Boolean(live.run) || picked.length > 10 || !usable.length} title={picked.length > 10 ? "Up to ten at once" : undefined} onClick={() => run.mutate({ ids: picked, preset: preset || undefined })}><Play /> Run selected</Button>}
        {allQueued && <Button size="sm" className="h-10 shrink-0" variant="outline" disabled={busy} onClick={() => bulk.mutate({ action: "priority", ids: picked, value: 100 })}><ArrowUpToLine /> First</Button>}
        {allQueued && usable.length > 0 && (
          <select aria-label="Change the preset" className={cn(selectClass, "h-10 shrink-0")} value="" disabled={busy} onChange={(e) => bulk.mutate({ action: "preset", ids: picked, value: e.target.value })}><option value="" disabled>Preset…</option>{data.presets.filter((p) => !p.billed && (p.id !== "CUSTOM" || p.connected)).map((p) => <option key={p.id} value={p.id}>{p.label}{p.connected ? "" : " (not connected)"}</option>)}</select>
        )}
        {allQueued && <SureButton size="sm" className="h-10 shrink-0" variant="outline" sure={`Cancel ${picked.length}`} pending={bulk.isPending} onSure={() => bulk.mutate({ action: "cancel", ids: picked })}><X /> Cancel</SureButton>}
        {chosen.some((j) => j.state === "FAILED") && <Button size="sm" className="h-10 shrink-0" disabled={busy} onClick={() => bulk.mutate({ action: "retry", ids: picked })}><RotateCcw /> Retry selected</Button>}
      </SelectionBar>
      {adding && <AddDialog eligible={data.eligible} canStart={Boolean(usable.length) && !live.run} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddDialog({ eligible, canStart, onClose }: { eligible: number; canStart: boolean; onClose: () => void }) {
  const [startNow, setStart] = useState(false);
  const add = useAction((body: AddJobs) => editorialApi.addJobs(body), onClose);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add blogs to the queue</DialogTitle><DialogDescription>{num(eligible)} archived blogs have not been started. They are taken in the order set in Settings: your priorities, then likely duplicates, then the most valuable.</DialogDescription></DialogHeader>
        <label className="flex min-h-10 items-center gap-2.5 text-sm"><input type="checkbox" className="size-5 accent-primary" checked={startNow && canStart} disabled={!canStart} onChange={(e) => setStart(e.target.checked)} /> Start Claude right after adding</label>
        <div className="grid grid-cols-2 gap-2">{[5, 10].map((n) => <Button key={n} variant="outline" disabled={add.isPending || !eligible} onClick={() => add.mutate({ next: n, startNow: startNow && canStart })}><Sparkles /> Next {n}</Button>)}</div>
        <SureButton variant="ghost" disabled={!eligible} sure={`Queue all ${num(eligible)}`} pending={add.isPending} onSure={() => add.mutate({ all: true })}>Queue all that are left</SureButton>
        <p className="text-sm text-muted-foreground">To choose them yourself, open the <TabLink to="library" query="status=ARCHIVED&editorial=NOT_STARTED" onClick={onClose} className="font-medium text-primary underline underline-offset-2">Blog Library</TabLink>.</p>
      </DialogContent>
    </Dialog>
  );
}
