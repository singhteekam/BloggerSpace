"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CircleAlert, Loader2, Pause, Play, RotateCcw, X } from "lucide-react";
import { ErrorBox, Meter, num, Panel } from "@/components/admin/kit";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/hooks/use-debounce";
import { apiMessage } from "@/lib/api/content";
import { duration, editorialApi, formatTime, type Batch, type BatchPreview, type BatchRequest, type Live, type PresetId, type StudioState } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { SureButton, TabLink, useAction } from "./context";
import { Choice } from "./options";

const COUNTS = [1, 5, 10, 20, 40, 50];
const MAX = 50;
export const blogs = (n: number) => `${num(n)} ${n === 1 ? "blog" : "blogs"}`;

/** What exactly would run, counted on the server. Nothing is stored or started by it. */
export function useBatchPreview(body: BatchRequest, enabled = true) {
  const { options: _options, paragraph: _paragraph, ...rest } = body; // they do not change the numbers
  void _options; void _paragraph;
  return useQuery({ queryKey: ["batch-preview", rest], queryFn: ({ signal }) => editorialApi.batchPreview(body, signal), enabled, staleTime: 0, gcTime: 0, placeholderData: keepPreviousData, refetchOnWindowFocus: false, retry: false });
}

export function BatchSummary({ preview: p }: { preview: BatchPreview }) {
  if (!p.count) return <div className="space-y-2 text-sm"><p className="rounded-lg bg-muted px-3 py-2.5">There is nothing to run with this choice.</p><Excluded list={p.excluded} /></div>;
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-muted p-3">
        {([
          ["Blogs", num(p.count)], ["Cloud runs", `${num(p.runs)}, up to 5 blogs each`],
          ["Model", p.presets.map((x) => `${x.label}: ${x.model}, ${x.effort}${p.presets.length > 1 ? ` (${x.count})` : ""}`).join("; ")],
          ["Time", p.minutes ? `About ${duration(p.minutes * 60_000)}, if the plan limit allows it` : "Not measured yet"],
        ] as const).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>)}
      </dl>
      {p.presets.some((x) => !x.available) && <p role="alert" className="rounded-lg bg-warning/10 px-3 py-2">{p.presets.filter((x) => !x.available).map((x) => x.label).join(", ")} is not connected, so this cannot start.</p>}
      {p.onlyCompared > 0 && <p className="text-muted-foreground">{blogs(p.onlyCompared)} of these {p.onlyCompared === 1 ? "is" : "are"} probably a duplicate. Claude compares them first, which needs little usage.</p>}
      <Excluded list={p.excluded} />
      <details className="rounded-lg border border-border px-3 py-1"><summary className="min-h-10 cursor-pointer py-2 font-medium">Which blogs</summary><ol className="mb-2 max-h-48 list-decimal space-y-1 overflow-y-auto break-words pl-5 text-xs">{p.sample.map((t, i) => <li key={i}>{t}</li>)}</ol></details>
    </div>
  );
}
function Excluded({ list }: { list: BatchPreview["excluded"] }) {
  if (!list.length) return null;
  return <div><p className="text-xs font-medium">Not included</p><ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{list.map((e) => <li key={e.why} className="flex justify-between gap-3"><span>{e.why}</span><span className="tabular-nums">{num(e.count)}</span></li>)}</ul></div>;
}

export type RunRequest = { scope: "WAITING" | "NEXT" | "SELECTED"; ids?: string[]; count?: number };
const TEXT = {
  WAITING: ["Run waiting blogs", "Only blogs that already wait in the queue. None is added."],
  NEXT: ["Improve the next blogs", "Archived blogs nobody has started on, in the order from Settings. Blogs that wait, run or are finished are never taken twice."],
  SELECTED: ["Run the selected blogs", "Exactly the ones you ticked."],
} as const;

/** Choose a number, see what would run, confirm once. The rest needs no open page. */
export function RunDialog({ request, state, onClose, onDone }: { request: RunRequest; state: StudioState; onClose: () => void; onDone?: () => void }) {
  const { scope, ids } = request;
  const [count, setCount] = useState(request.count ?? 5);
  const [custom, setCustom] = useState(!COUNTS.includes(request.count ?? 5));
  const [preset, setPreset] = useState<PresetId | "">("");
  const valid = Number.isInteger(count) && count >= 1 && count <= MAX;
  const asked = useDebounce(count, 350);
  const body: BatchRequest = { scope, ...(scope === "SELECTED" ? { ids } : { count: asked }), ...(preset ? { preset } : {}) };
  const preview = useBatchPreview(body, Number.isInteger(asked) && asked >= 1 && asked <= MAX);
  const p = preview.data;
  const start = useAction((confirm: number) => editorialApi.startBatch({ ...body, confirm }), () => { onDone?.(); onClose(); });
  const settled = !preview.isFetching && asked === count;
  const usable = state.presets.filter((x) => x.available);
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !start.isPending) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto p-5 sm:p-6">
        <DialogHeader><DialogTitle>{TEXT[scope][0]}</DialogTitle><DialogDescription>{TEXT[scope][1]}</DialogDescription></DialogHeader>
        {scope !== "SELECTED" && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">How many</legend>
            <div className="grid grid-cols-4 gap-2">
              {COUNTS.map((n) => <Button key={n} type="button" variant={!custom && count === n ? "default" : "outline"} aria-pressed={!custom && count === n} className="px-0" onClick={() => { setCustom(false); setCount(n); }}>{n}</Button>)}
              <Button type="button" variant={custom ? "default" : "outline"} aria-pressed={custom} className="col-span-2 px-0" onClick={() => setCustom(true)}>Other</Button>
            </div>
            {custom && <label className="mt-3 block space-y-1.5 text-sm font-medium">Number from 1 to {MAX}<Input type="number" inputMode="numeric" min={1} max={MAX} autoFocus value={Number.isFinite(count) && count ? count : ""} onChange={(e) => setCount(Number(e.target.value))} aria-invalid={!valid} className="h-11 rounded-lg" /></label>}
          </fieldset>
        )}
        {usable.length > 0 && <Choice label="Model" value={preset} onChange={(v) => setPreset(v as PresetId | "")} options={[["", scope === "NEXT" ? "As set in Settings" : "As set for each blog"], ...usable.map((x) => [x.id, `${x.label}: ${x.model}, ${x.effort}`] as [string, string])]} />}
        {preview.error ? <p role="alert" className="text-sm text-destructive">{apiMessage(preview.error)}</p> : !p ? <Skeleton className="h-36 w-full" /> : <div className={cn("transition-opacity", !settled && "opacity-60")} aria-live="polite"><BatchSummary preview={p} /></div>}
        <p className="text-xs text-muted-foreground">Every result is a private draft. You can lock the phone or close the page: the site starts the next group by itself. When the plan limit is reached, work waits and no extra usage is bought.</p>
        <DialogFooter><Button variant="ghost" disabled={start.isPending} onClick={onClose}>Cancel</Button><Button disabled={!p?.count || !valid || !settled || start.isPending || p.presets.some((x) => !x.available)} onClick={() => start.mutate(p!.count)}>{start.isPending ? <Loader2 className="animate-spin" /> : <Play />} {p?.count && settled ? `Run ${blogs(p.count)}` : "Run"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const STATE: Record<Batch["state"], [string, NonNullable<BadgeProps["variant"]>]> = { PREPARING: ["Preparing", "secondary"], ACTIVE: ["Running", "default"], PAUSED: ["Paused", "warning"], DONE: ["Finished", "success"], CANCELLED: ["Cancelled", "outline"] };
const nameOf = (b: Batch) => (b.kind === "CAMPAIGN" ? (/T\d\d:\d\d$/.test(b.slotId ?? "") ? `Campaign, ${b.slotId!.slice(-5)}` : "Campaign, started by hand") : b.kind === "TOPICS" ? "New blogs" : `Your batch of ${num(b.total)}`);

/** One batch with its real progress. An accepted start is never counted as progress. */
export function BatchCard({ batch: b, live, onOpen }: { batch: Batch; live: Live; onOpen?: () => void }) {
  const act = useAction(editorialApi.batchAction);
  const open = ["PREPARING", "ACTIVE", "PAUSED"].includes(b.state);
  const own = b.kind !== "CAMPAIGN";
  const send = (action: "pause" | "resume" | "cancel" | "retry") => act.mutate({ id: b._id, action });
  const left = b.waiting + b.working;
  const [label, tone] = b.kind === "CAMPAIGN" && open && live.state !== "RUNNING" ? STATE.PAUSED : STATE[b.state];
  return (
    <article className="space-y-3">
      <div className="flex items-center justify-between gap-3"><h3 className="min-w-0 break-words text-sm font-medium">{nameOf(b)}</h3><Badge variant={tone}>{label}</Badge></div>
      <div className="space-y-1.5"><Meter value={b.done} max={b.total} label={`${nameOf(b)}: finished`} />
        <p className="text-xs text-muted-foreground"><b className="font-medium text-foreground">{num(b.done)} of {num(b.total)}</b> finished, {num(b.drafts)} {b.drafts === 1 ? "draft" : "drafts"}{left ? `, ${num(left)} to go` : ""}{b.failed ? `, ${num(b.failed)} failed` : ""}{b.cancelled ? `, ${num(b.cancelled)} cancelled` : ""}. {b.runs} cloud {b.runs === 1 ? "run" : "runs"}{b.startedAt ? `, since ${formatTime(b.startedAt)}` : ", none started yet"}.</p>
      </div>
      {b.note && open && <p className="flex gap-2 rounded-lg bg-warning/10 p-3 text-sm"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" /><span className="min-w-0 break-words">{b.note}</span></p>}
      <div className="flex flex-wrap gap-2">
        {own && b.state === "ACTIVE" && <Button size="sm" className="h-11" variant="outline" disabled={act.isPending} onClick={() => send("pause")}><Pause /> Pause</Button>}
        {own && b.state === "PAUSED" && <Button size="sm" className="h-11" disabled={act.isPending} onClick={() => send("resume")}>{act.isPending ? <Loader2 className="animate-spin" /> : <Play />} Resume</Button>}
        {open && b.waiting > 0 && <SureButton size="sm" className="h-11" variant="outline" sure={`Cancel ${blogs(b.waiting)}`} pending={act.isPending} onSure={() => send("cancel")}><X /> Cancel waiting</SureButton>}
        {b.failed + (open ? 0 : b.cancelled) > 0 && <Button size="sm" className="h-11" variant="outline" disabled={act.isPending} onClick={() => send("retry")}><RotateCcw /> Retry {num(b.failed + (open ? 0 : b.cancelled))}</Button>}
        {onOpen && <Button size="sm" className="h-11" variant="ghost" onClick={onOpen}>Each blog</Button>}
      </div>
    </article>
  );
}

const JOB: Record<string, string> = { QUEUED: "Waiting", IN_PROGRESS: "In progress", DONE: "Finished", FAILED: "Failed", CANCELLED: "Cancelled" };
/** Results blog by blog. */
export function BatchDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error, refetch } = useQuery({ queryKey: ["editorial", "batches", id], queryFn: ({ signal }) => editorialApi.batch(id, signal), staleTime: 10_000 });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)] p-5 sm:p-6">
        <DialogHeader><DialogTitle>{data ? nameOf(data) : "Batch"}</DialogTitle><DialogDescription>{data ? `Confirmed ${formatTime(data.createdAt)}.` : "Loading"}</DialogDescription></DialogHeader>
        {error ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : !data ? <Skeleton className="h-64 w-full" /> : (
          <ul className="-mx-2 divide-y divide-border overflow-y-auto px-2 text-sm">
            {data.jobs.map((j) => (
              <li key={j._id} className="py-2.5"><p className="break-words leading-snug">{j.title}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{j.state === "QUEUED" && j.error ? "Did not work, tries again by itself" : JOB[j.state] ?? j.state}{j.startedAt && j.finishedAt ? ` in ${duration(+new Date(j.finishedAt) - +new Date(j.startedAt))}` : ""}{j.state === "DONE" && <>, <TabLink to="review" query={`blog=${j.blog}`} onClick={onClose} className="font-medium text-primary underline underline-offset-2">open</TabLink></>}</p>
                {j.error && j.state !== "DONE" && <p className="mt-0.5 break-words text-xs text-destructive">{j.error}</p>}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Batches that are open now, and the last finished ones on request. */
export function BatchList({ live }: { live: Live }) {
  const [opened, setOpened] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  const past = useQuery({ queryKey: ["editorial", "batches"], queryFn: ({ signal }) => editorialApi.batches(signal), enabled: history, staleTime: 30_000 });
  const done = (past.data?.batches ?? []).filter((b) => !live.batches.some((x) => x._id === b._id));
  return (
    <Panel title="Batches">
      <div className="divide-y divide-border *:py-4 first:*:pt-0 last:*:pb-0">
        {live.batches.map((b) => <BatchCard key={b._id} batch={b} live={live} onOpen={() => setOpened(b._id)} />)}
        <details onToggle={(e) => setHistory(e.currentTarget.open)}>
          <summary className="flex min-h-10 cursor-pointer items-center text-sm text-muted-foreground">{live.batches.length ? "Earlier batches" : "No batch is open. Show earlier ones"}</summary>
          {past.isLoading ? <Skeleton className="mt-2 h-20 w-full" /> : !done.length ? <p className="py-2 text-sm text-muted-foreground">No earlier batch.</p> : <div className="mt-2 divide-y divide-border *:py-4">{done.map((b) => <BatchCard key={b._id} batch={b} live={live} onOpen={() => setOpened(b._id)} />)}</div>}
        </details>
      </div>
      {opened && <BatchDialog id={opened} onClose={() => setOpened(null)} />}
    </Panel>
  );
}
