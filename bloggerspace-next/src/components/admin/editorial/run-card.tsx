"use client";

import { useState } from "react";
import { CircleAlert, ExternalLink, Loader2, Pause, Play, RotateCcw, Square, StopCircle } from "lucide-react";
import { Meter, num, Panel } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { duration, editorialApi, formatDay, formatTime, timeAgo, type Live, type StudioState } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { SureButton, TabLink, useAction, useNow } from "./context";

const MINUTE = 60_000;

/** What is happening right now, what went wrong last, and the buttons to start and stop. */
export function RunCard({ live, state }: { live: Live; state: StudioState }) {
  const run = useAction(editorialApi.run);
  const retry = useAction(editorialApi.retryRun);
  const test = useAction(editorialApi.testRun);
  const control = useAction(editorialApi.control);
  const [starting, setStarting] = useState(false);
  const busy = run.isPending || retry.isPending || test.isPending || control.isPending;
  const waiting = live.queue.queued;
  const count = Math.min(waiting, state.settings.batchSize, 10);
  const on = live.state === "RUNNING";
  const failed = !live.run && live.lastRun?.state === "FAILED" ? live.lastRun : null;
  const canStart = state.presets.some((p) => p.available);
  const resumes = Boolean(live.campaignStartedAt) && live.status !== "COMPLETED";

  if (live.run) return <Running live={live} />;
  return (
    <Panel className="space-y-4">
      <div aria-live="polite">
        <p className="text-lg font-semibold leading-snug">{live.status === "WAITING" ? "Waiting before the next try" : live.status === "COMPLETED" ? "Campaign finished" : waiting ? `${num(waiting)} ${waiting === 1 ? "blog is" : "blogs are"} waiting` : on ? "Automation is on" : "Nothing is running"}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          {live.stateNote && !failed ? live.stateNote : on
            ? live.nextStartAt && +new Date(live.nextStartAt) > +new Date(live.now) + 11 * MINUTE ? `The next run can start on ${formatTime(live.nextStartAt)}.` : "The next run starts within ten minutes if there is work left for today."
            : waiting ? "Automation is off. You can run them by hand: no other blog is added." : "Automation is off. Add blogs, or start the campaign when you are ready."}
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
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        <Button className="sm:min-w-44" variant={failed && waiting ? "outline" : "default"} disabled={busy || !waiting || !canStart} onClick={() => run.mutate({})}>{run.isPending ? <Loader2 className="animate-spin" /> : <Play />} {waiting ? `Run ${count} now` : "Run now"}</Button>
        {on ? (
          <Button variant="outline" disabled={busy} onClick={() => control.mutate("pause")}><Pause /> Pause automation</Button>
        ) : <Button variant="outline" disabled={busy || !canStart} onClick={() => (resumes ? control.mutate("resume") : setStarting(true))}>{resumes ? "Resume automation" : "Start campaign…"}</Button>}
      </div>
      {!canStart && <p className="text-sm">Claude is not connected yet. <TabLink to="connections" className="font-medium text-primary underline underline-offset-2">Open Connections</TabLink></p>}
      {canStart && !waiting && !on && <p className="text-xs text-muted-foreground">Run now starts blogs that already wait in the <TabLink to="queue" className="font-medium text-primary underline underline-offset-2">Work Queue</TabLink>. It never adds any.</p>}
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
        <div className="space-y-1.5"><Meter value={run.done} max={run.jobLimit} label="Blogs finished in this batch" />
          <p className="text-xs text-muted-foreground">{run.done} finished, {run.drafts} {run.drafts === 1 ? "draft" : "drafts"} saved{run.failed ? `, ${run.failed} failed` : ""}. Running for {duration(since)}, last contact {timeAgo(run.lastContactAt)}.</p></div>
      )}
      {late && <p className="rounded-lg bg-warning/10 p-3 text-sm">{met ? "Claude has been silent for a while. It may still be working on a long blog." : "This takes longer than usual. The cloud environment may not allow the site's address. You can end the run and try again: no blog is lost."}</p>}
      <div className="grid grid-cols-2 gap-2 *:min-w-0 sm:flex sm:flex-wrap">
        {!test && met && !run.stopRequested && <Button variant="outline" disabled={control.isPending} onClick={() => control.mutate("stopRun")}><Square /> <span className="truncate">Stop after this blog</span></Button>}
        {run.stopRequested && <p className="self-center text-sm text-muted-foreground">Stops after this blog.</p>}
        {live.state === "RUNNING" && !live.pauseAfterRun && <Button variant="outline" disabled={control.isPending} onClick={() => control.mutate("pauseAfterBatch")}><Pause /> <span className="truncate">Pause after batch</span></Button>}
        {live.pauseAfterRun && <p className="self-center text-sm text-muted-foreground">Automation pauses after this batch.</p>}
        <SureButton variant={late ? "default" : "outline"} sure="End it now" pending={control.isPending} onSure={() => control.mutate("endRun")}><StopCircle /> End run</SureButton>
        {run.sessionUrl && <Button asChild variant="outline"><a href={run.sessionUrl} target="_blank" rel="noreferrer">Watch live <ExternalLink /></a></Button>}
      </div>
    </Panel>
  );
}

/** The only place that starts the campaign clock. */
function StartDialog({ state, onClose }: { state: StudioState; onClose: () => void }) {
  const [today] = useState(() => new Date(Date.now() + 330 * MINUTE).toISOString().slice(0, 10)); // the campaign counts Indian days
  const [startDate, setDate] = useState(today);
  const { settings: s, campaign: c } = state;
  const start = useAction(() => editorialApi.control("start", { startDate }), onClose);
  const preset = state.presets.find((p) => p.id === s.preset)!;
  const end = new Date(+new Date(`${startDate || today}T00:00:00+05:30`) + (s.campaignDays - 1) * 86_400_000);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Start the improvement campaign?</DialogTitle><DialogDescription>Claude then works through the archived blogs batch by batch until you pause it. It writes private drafts only and publishes nothing.</DialogDescription></DialogHeader>
        <dl className="grid grid-cols-2 gap-3 text-sm">
          {([["Blogs left", num(c.remaining)], ["Length", `${s.campaignDays} days, to ${formatDay(end.toISOString())}`], ["Needed per day", num(Math.ceil(c.remaining / s.campaignDays))], ["Preset", `${preset.label}: ${preset.model}, ${preset.effort}`]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <label className="block space-y-1.5 text-sm font-medium">First day<Input type="date" min={today} value={startDate} onChange={(e) => setDate(e.target.value)} className="h-11 rounded-lg" /></label>
        <p className="text-sm text-muted-foreground">{c.ceiling ? `At the measured time per blog, up to ${num(c.ceiling)} a day would fit into your working hours. ` : "How many a day are realistic is not known before the first blogs are finished. "}Your Claude plan limit can stop work earlier; it then waits and goes on by itself. No extra usage is bought.</p>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Not yet</Button><Button disabled={start.isPending || !startDate} onClick={() => start.mutate(undefined)}>{start.isPending && <Loader2 className="animate-spin" />} Start campaign</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
