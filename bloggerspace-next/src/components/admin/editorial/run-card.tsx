"use client";

import { useState } from "react";
import { CircleAlert, ExternalLink, Loader2, Pause, Play, RotateCcw, Sparkles, Square, StopCircle } from "lucide-react";
import { Meter, num, Panel } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { duration, editorialApi, formatTime, timeAgo, type Live, type StudioState } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { BatchCard, blogs, RunDialog, type RunRequest } from "./batches";
import { StartDialog } from "./campaign";
import { SureButton, TabLink, useAction, useNow } from "./context";

const MINUTE = 60_000;

/** What is happening right now, what went wrong last, and the buttons to start and stop. */
export function RunCard({ live, state }: { live: Live; state: StudioState }) {
  const retry = useAction(editorialApi.retryRun);
  const test = useAction(editorialApi.testRun);
  const control = useAction(editorialApi.control);
  const [starting, setStarting] = useState(false);
  const [asking, setAsking] = useState<RunRequest | null>(null);
  const busy = retry.isPending || test.isPending || control.isPending;
  const waiting = live.queue.queued;
  const on = live.state === "RUNNING";
  const failed = !live.run && live.lastRun?.state === "FAILED" ? live.lastRun : null;
  const canStart = state.presets.some((p) => p.available);
  const mine = live.batches.filter((b) => b.state !== "PREPARING" || b.total > 0);
  const { next } = live;

  if (live.run) return <Running live={live} />;
  return (
    <Panel className="space-y-4">
      <div aria-live="polite">
        <p className="text-lg font-semibold leading-snug">{live.status === "WAITING" ? "Waiting before the next try" : live.status === "COMPLETED" ? "Campaign finished" : mine.some((b) => b.state === "ACTIVE" && b.kind !== "CAMPAIGN") ? "Between two groups" : waiting ? `${num(waiting)} ${waiting === 1 ? "blog is" : "blogs are"} waiting` : on ? "Automation is on" : "Nothing is running"}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {live.stateNote && !failed ? `${live.stateNote} ` : ""}{next.reason}{next.startsAt && <> Next start: <b className="whitespace-nowrap font-medium text-foreground">about {formatTime(next.startsAt)}</b>.</>}
        </p>
      </div>
      {failed && (
        <div role="status" className="space-y-3 rounded-lg bg-warning/10 p-3 text-sm">
          <div className="flex gap-2.5"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
            <div className="min-w-0"><p className="break-words font-medium">{failed.error || "The last run failed."}</p><p className="mt-0.5 break-words text-muted-foreground">{failed.action} <span className="whitespace-nowrap">{formatTime(failed.startedAt)}</span></p></div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(waiting > 0 || failed.trigger === "TEST") && <Button size="sm" className="h-10" disabled={busy || !canStart} onClick={() => retry.mutate(failed._id)}>{retry.isPending ? <Loader2 className="animate-spin" /> : <RotateCcw />} Retry this run</Button>}
            {failed.trigger !== "TEST" && <Button size="sm" className="h-10" variant="outline" disabled={busy || !canStart} onClick={() => test.mutate(failed.preset)}>{test.isPending && <Loader2 className="animate-spin" />} Test connection first</Button>}
          </div>
        </div>
      )}
      {mine.length > 0 && <div className="divide-y divide-border rounded-lg border border-border px-3 *:py-3">{mine.map((b) => <BatchCard key={b._id} batch={b} live={live} />)}</div>}
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        {state.waiting > 0 && <Button variant={failed ? "outline" : "default"} disabled={busy || !canStart} onClick={() => setAsking({ scope: "WAITING", count: Math.min(50, state.waiting) })}><Play /> Run {blogs(Math.min(50, state.waiting))}</Button>}
        <Button variant={state.waiting || failed ? "outline" : "default"} disabled={busy || !canStart || !state.eligible} onClick={() => setAsking({ scope: "NEXT" })}><Sparkles /> Improve next blogs</Button>
        {on ? (
          <Button variant="outline" disabled={busy} onClick={() => control.mutate("pause")}><Pause /> Pause automation</Button>
        ) : <Button variant="outline" disabled={busy || !canStart} onClick={() => (live.canResume ? control.mutate("resume") : setStarting(true))}>{live.canResume ? "Resume campaign" : "Start campaign…"}</Button>}
      </div>
      {!canStart && <p className="text-sm">Claude is not connected yet. <TabLink to="connections" className="font-medium text-primary underline underline-offset-2">Open Connections</TabLink></p>}
      <p className="text-xs text-muted-foreground">Last check {timeAgo(live.schedulerAt)}{next.nextCheckAt ? `, next about ${formatTime(next.nextCheckAt)}` : ", time of the next one unknown"}. {next.slotAt ? `Next campaign time: ${formatTime(next.slotAt)}.` : "No campaign time is set."}</p>
      {asking && <RunDialog request={asking} state={state} onClose={() => setAsking(null)} />}
      {starting && <StartDialog state={state} onClose={() => setStarting(false)} />}
    </Panel>
  );
}

function useAct() { return useAction((a: Parameters<typeof editorialApi.control>[0]) => editorialApi.control(a)); }

function Running({ live }: { live: Live }) {
  const run = live.run!;
  const now = useNow(true);
  const control = useAct();
  const since = now - +new Date(run.startedAt);
  const quiet = run.lastContactAt ? now - +new Date(run.lastContactAt) : since;
  const met = run.contact === "MADE";
  const late = met ? quiet > 20 * MINUTE : since > 3 * MINUTE;
  const test = run.trigger === "TEST";
  return (
    <Panel className="space-y-4 border-primary/40">
      <div>
        <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground"><span aria-hidden="true" className={cn("size-2 rounded-full motion-reduce:animate-none", late ? "bg-warning" : "animate-pulse bg-success")} />{test ? "Connection test" : met ? `Blog ${Math.max(1, run.claimed)} of ${run.jobLimit}` : "Start accepted, waiting for contact"}</p>
        <p className="mt-1 break-words text-lg font-semibold leading-snug" aria-live="polite">{live.current?.title ?? (met ? (test ? "Claude reached the site" : "Between two blogs") : "Claude is starting")}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {live.current ? <>{live.current.action}{live.current.stage && `, ${live.current.stage.toLowerCase()}`}. {duration(now - +new Date(live.current.startedAt))} on this blog.</>
            : met ? "The next step appears here." : <>Claude accepted the start {duration(since)} ago but has not called yet. That usually takes about a minute. No blog has been worked on so far.</>}
        </p>
      </div>
      {!test && met && (
        <div className="space-y-1.5"><Meter value={run.done} max={run.jobLimit} label="Blogs finished in this cloud run" />
          <p className="text-xs text-muted-foreground">{run.done} finished in this cloud run, {run.drafts} {run.drafts === 1 ? "draft" : "drafts"} saved{run.failed ? `, ${run.failed} failed` : ""}. Running for {duration(since)}, last contact {timeAgo(run.lastContactAt)}.</p></div>
      )}
      {live.batches.filter((b) => b.kind !== "CAMPAIGN" || b.total > run.jobLimit).map((b) => <div key={b._id} className="rounded-lg border border-border p-3"><BatchCard batch={b} live={live} /></div>)}
      {late && <p className="rounded-lg bg-warning/10 p-3 text-sm">{met ? "Claude has been silent for a while. It may still be working on a long blog." : "This takes longer than usual. The cloud environment may not allow the site's address. You can end the run and try again: no blog is lost."}</p>}
      <div className="grid grid-cols-2 gap-2 *:min-w-0 sm:flex sm:flex-wrap">
        {!test && met && !run.stopRequested && <Button variant="outline" disabled={control.isPending} onClick={() => control.mutate("stopRun")}><Square /> <span className="truncate">Stop after this blog</span></Button>}
        {run.stopRequested && <p className="self-center text-sm text-muted-foreground">Stops after this blog.</p>}
        {live.state === "RUNNING" && !live.pauseAfterRun && <Button variant="outline" disabled={control.isPending} onClick={() => control.mutate("pauseAfterBatch")}><Pause /> <span className="truncate">Pause after run</span></Button>}
        {live.pauseAfterRun && <p className="self-center text-sm text-muted-foreground">The campaign pauses after this run.</p>}
        <SureButton variant={late ? "default" : "outline"} sure="End it now" pending={control.isPending} onSure={() => control.mutate("endRun")}><StopCircle /> End run</SureButton>
        {run.sessionUrl && <Button asChild variant="outline"><a href={run.sessionUrl} target="_blank" rel="noreferrer">Watch live <ExternalLink /></a></Button>}
      </div>
    </Panel>
  );
}
