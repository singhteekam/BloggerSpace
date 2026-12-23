"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, ExternalLink, Loader2, Pause, Play, Plug, Sparkles, Square } from "lucide-react";
import { toast } from "sonner";
import { ErrorBox, Meter, num, Page, Panel, Stats } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, formatTime, timeAgo, type AddJobs, type EditorialStatus, type StudioState } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { Connection } from "./connection";
import { ImproveDialog } from "./improve-dialog";
import { Activity, Queue } from "./queue";
import { StudioSettingsForm } from "./settings-form";

const TABS = [["overview", "Overview"], ["queue", "Queue"], ["activity", "Activity"], ["settings", "Settings"], ["connection", "Connection"]] as const;

/** Runs one server action, reports the answer and reloads everything the queue touches. */
export function useAction<T>(fn: (v: T) => Promise<{ message: string }>, after?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => { toast.success(r.message); after?.(); },
    onError: (e) => toast.error(apiMessage(e), { duration: 8000 }),
    onSettled: () => { qc.invalidateQueries({ queryKey: ["editorial"] }); qc.invalidateQueries({ queryKey: ["content"] }); },
  });
}

export function Studio() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = TABS.find(([k]) => k === params.get("tab"))?.[0] ?? "overview";
  const { data, error, refetch } = useQuery({
    queryKey: ["editorial", "state"], queryFn: editorialApi.state, staleTime: 5_000,
    refetchInterval: (q) => (q.state.data?.run ? 10_000 : 45_000),
  });
  // A link can bring articles along, for example ?add=<id>,<id>.
  const linked = (params.get("add") ?? "").split(",").filter((x) => /^[0-9a-f]{24}$/.test(x)).slice(0, 50);
  const go = (next: string) => router.replace(next === "overview" ? pathname : `${pathname}?tab=${next}`, { scroll: false });

  return (
    <Page title="AI Editorial Studio" intro="Claude improves articles in the cloud and leaves private drafts for you to read. It cannot publish anything.">
      {error && !data ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : !data ? <div className="space-y-4"><Skeleton className="h-40 w-full" /><Skeleton className="h-64 w-full" /></div> : (
        <>
          <Status data={data} connect={() => go("connection")} />
          <Tabs value={tab} onValueChange={go}>
            <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"><TabsList>{TABS.map(([k, l]) => <TabsTrigger key={k} value={k}>{l}{k === "queue" && data.queue.queued > 0 && <span className="ml-1.5 tabular-nums opacity-70">{num(data.queue.queued)}</span>}</TabsTrigger>)}</TabsList></div>
            <TabsContent value="overview"><Overview data={data} /></TabsContent>
            <TabsContent value="queue"><Queue data={data} /></TabsContent>
            <TabsContent value="activity"><Activity /></TabsContent>
            <TabsContent value="settings"><StudioSettingsForm data={data} /></TabsContent>
            <TabsContent value="connection"><Connection data={data} /></TabsContent>
          </Tabs>
          {linked.length > 0 && <ImproveDialog request={{ ids: linked }} onClose={() => router.replace(pathname, { scroll: false })} />}
        </>
      )}
    </Page>
  );
}

function headline(d: StudioState): [title: string, text: string] {
  if (d.run) {
    const text = d.current ? `${d.current.action}${d.current.stage ? `, ${d.current.stage.toLowerCase()}` : ""}. Started ${timeAgo(d.current.startedAt)}.` : d.run.claimed ? "Between two articles." : "The cloud task was started. First contact usually takes about a minute.";
    return [d.current ? d.current.title : "Claude is starting", d.run.stopRequested ? `${text} The run stops after this article.` : text];
  }
  if (d.status === "WAITING") return ["Waiting for the plan limit", `Claude could not start. The next try is at ${formatTime(d.waitUntil)}. No extra usage is bought.`];
  if (d.status === "COMPLETED") return ["Campaign finished", d.settings.stateNote || "There is no archived article left to work on."];
  if (d.status === "IDLE") return ["Automation is on", d.insideHours ? "The next run starts within ten minutes if there is work left for today." : "Outside working hours. It continues by itself."];
  return ["Automation is off", d.settings.stateNote || "Nothing starts by itself. You can still start single runs."];
}

function Status({ data, connect }: { data: StudioState; connect: () => void }) {
  const control = useAction(editorialApi.control);
  const run = useAction(editorialApi.run);
  const [title, text] = headline(data);
  const on = data.settings.state === "RUNNING";
  const preset = data.presets.find((p) => p.id === data.settings.preset)!;
  const busy = control.isPending || run.isPending;
  const health = { ONLINE: "Online", STARTING: "Starting", NEVER_RUN: "Has not run yet", LAST_RUN_FAILED: "Last run failed", READY: "Ready" }[data.worker.health];

  return (
    <Panel className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-72" aria-live="polite">
          <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span aria-hidden="true" className={cn("size-2 rounded-full", data.run ? "animate-pulse bg-success motion-reduce:animate-none" : on ? "bg-success" : data.status === "WAITING" ? "bg-warning" : "bg-muted-foreground/50")} />
            {data.run ? `Article ${Math.max(1, data.run.claimed)} of ${data.run.jobLimit} in this run` : on ? "On" : "Off"}
          </p>
          <p className="mt-1 break-words text-lg font-semibold leading-snug">{title}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {on
            ? <Button className="flex-1 sm:flex-none" variant="outline" disabled={busy} onClick={() => control.mutate("pause")}><Pause /> Pause</Button>
            : <Button className="flex-1 sm:flex-none" disabled={busy || !preset.available} onClick={() => control.mutate(data.campaign.startedAt && data.status !== "COMPLETED" ? "resume" : "start")}>{control.isPending ? <Loader2 className="animate-spin" /> : <Play />} {data.campaign.startedAt && data.status !== "COMPLETED" ? "Resume" : "Start"} automation</Button>}
          {data.run
            ? <Button className="flex-1 sm:flex-none" variant="outline" disabled={busy || data.run.stopRequested} onClick={() => control.mutate("stopRun")}><Square /> Stop after this article</Button>
            : data.queue.queued > 0 && <Button className="flex-1 sm:flex-none" variant="outline" disabled={busy || !preset.available} onClick={() => run.mutate({})}><Play /> Run {Math.min(data.queue.queued, data.settings.batchSize)} now</Button>}
        </div>
      </div>
      {!data.ready ? <Notice>The server setting that protects the start keys is missing, so Claude cannot be connected yet.</Notice>
        : !preset.available && <Notice action={<Button size="sm" onClick={connect}><Plug /> Connect</Button>}>{preset.label} is not connected to its cloud task. It needs one start key from claude.ai, which only you can create.</Notice>}
      {data.worker.lastError && !data.run && <Notice>{data.worker.lastError}</Notice>}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-border pt-4 text-sm lg:grid-cols-5">
        {([
          ["Preset", `${preset.label}: ${preset.model}, ${preset.effort}`], ["Cloud worker", health], ["Last contact", timeAgo(data.worker.lastContactAt)],
          ["Scheduler", data.worker.schedulerAt ? `Checked ${timeAgo(data.worker.schedulerAt)}` : "Has not run yet"], ["Last finished article", timeAgo(data.lastSuccessAt)],
        ] as const).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="break-words">{v}</dd></div>)}
      </dl>
      {data.run?.sessionUrl && <a href={data.run.sessionUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">Watch this run on claude.ai <ExternalLink className="size-3.5" /></a>}
    </Panel>
  );
}

export function Notice({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3 rounded-lg bg-warning/10 px-3 py-2.5 text-sm"><CircleAlert aria-hidden="true" className="size-4 shrink-0 text-warning" /><p className="min-w-0 flex-1 basis-56">{children}</p>{action}</div>;
}

const list = (status: EditorialStatus) => `/admin/content-quality?status=ARCHIVED&editorial=${status}`;

function Overview({ data }: { data: StudioState }) {
  const { progress: p, campaign: c } = data;
  const [confirmAll, setConfirmAll] = useState(false);
  const add = useAction((body: AddJobs) => editorialApi.addJobs(body), () => setConfirmAll(false));
  const canStart = data.presets.find((x) => x.id === data.settings.preset)!.available && !data.run;
  const groups: [string, number, string][] = [
    ["Improved, ready to read", p.improved - p.approved, list("READY_FOR_REVIEW")], ["Approved by you", p.approved, list("APPROVED")], ["Partly improved", p.partlyImproved, list("NEEDS_ATTENTION")],
    ["Needs a technical review", p.technicalReview, list("TECHNICAL_REVIEW")], ["Needs the author", p.needsAuthor, list("AUTHOR_APPROVAL_REQUIRED")], ["Merge into another article", p.mergeCandidates, list("MERGE_SUGGESTED")],
    ["Duplicates", p.duplicates, list("DUPLICATE")], ["Not suitable for the site", p.unsuitable, list("KEEP_ARCHIVED")], ["Failed", p.failed, list("FAILED")], ["Remaining", p.remaining, list("NOT_STARTED")],
  ];
  const projection = c.projectedDays === null ? "Shown after the first full day of work"
    : c.projectedDays <= c.daysLeft ? `About ${c.projectedDays} days at the measured pace` : `About ${c.projectedDays} days at the measured pace, longer than the ${c.daysLeft} planned`;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel title="Archived articles" aside={`${num(p.total)} in total`} className="lg:col-span-2">
        <p className="mb-2 text-sm"><b className="text-2xl font-semibold tabular-nums tracking-tight">{num(p.assessed)}</b> assessed, {num(p.remaining)} to go</p>
        <Meter value={p.assessed} max={p.total} label="Archived articles assessed" />
        <ul className="mt-4 grid gap-x-8 sm:grid-cols-2">
          {groups.map(([label, n, href]) => (
            <li key={label} className="border-b border-border last:border-0 sm:[&:nth-last-child(2)]:border-0"><Link href={href} className="flex min-h-10 items-center justify-between gap-3 text-sm hover:text-primary"><span>{label}</span><span className={cn("tabular-nums", n ? "font-medium" : "text-muted-foreground")}>{num(n)}</span></Link></li>
          ))}
        </ul>
      </Panel>
      <Panel title="Add articles" aside={`${num(data.eligible)} not started`}>
        <div className="space-y-2">
          {[5, 10].map((n) => <Button key={n} variant={n === 5 ? "default" : "outline"} className="w-full" disabled={add.isPending || !data.eligible} onClick={() => add.mutate({ next: n, startNow: canStart })}>{n === 5 && <Sparkles />} Improve the next {n}</Button>)}
          {confirmAll ? (
            <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
              <p>Put all {num(data.eligible)} articles in the queue? They are worked on batch by batch while automation is on.</p>
              <div className="flex gap-2"><Button size="sm" disabled={add.isPending} onClick={() => add.mutate({ all: true })}>{add.isPending && <Loader2 className="animate-spin" />} Queue all</Button><Button size="sm" variant="ghost" onClick={() => setConfirmAll(false)}>Cancel</Button></div>
            </div>
          ) : <Button variant="ghost" className="w-full" disabled={add.isPending || !data.eligible} onClick={() => setConfirmAll(true)}>Queue all eligible</Button>}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">To pick them yourself, select articles in <Link href="/admin/content-quality?status=ARCHIVED" className="font-medium text-primary underline underline-offset-2">the list</Link>.</p>
      </Panel>
      <div className="lg:col-span-3">
        <Stats items={[
          { label: "Campaign day", value: c.startedAt ? `${c.day} of ${data.settings.campaignDays}` : "Not started", hint: c.startedAt ? `${c.daysLeft} days left` : `${data.settings.campaignDays} days planned` },
          { label: "Finished today", value: `${num(c.doneToday)} of ${num(c.dailyTarget)}`, hint: data.settings.autoTarget ? "Target follows what is left" : "Fixed daily target" },
          { label: "Average time", value: data.averageMinutes ? (data.averageMinutes < 1 ? "<1 min" : `${data.averageMinutes.toFixed(1)} min`) : "No data", hint: "Per article, measured" },
          { label: "Pace", value: c.ratePerDay ? `${Math.round(c.ratePerDay)} a day` : "No data", hint: projection },
          { label: "In the queue", value: num(data.queue.queued), hint: data.queue.failed ? `${data.queue.failed} failed` : "None failed" },
        ]} />
      </div>
    </div>
  );
}
