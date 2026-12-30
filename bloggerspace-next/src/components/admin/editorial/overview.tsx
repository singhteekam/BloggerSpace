"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, CircleAlert, CircleDashed } from "lucide-react";
import { Bars, Meter, num, Panel } from "@/components/admin/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError, loadFailed } from "@/components/ui/load-error";
import { editorialApi, formatDay, formatTime, timeAgo, type EditorialStatus } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { TabLink, type Tab } from "./context";
import { RunCard } from "./run-card";
import type { PanelProps } from "./studio";

const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
const archived = (s: EditorialStatus) => `status=ARCHIVED&editorial=${s}`;

export function Overview({ live, state }: PanelProps) {
  const { progress: p, review: r, campaign: c } = state;
  const drafts = r.toRead + r.read + r.approved + r.scheduled + r.published;
  const states = ([
    ["Pending", p.pending, "NOT_STARTED"], ["Queued", p.queued, "QUEUED"], ["Processing", p.processing, "IN_PROGRESS"], ["Need a fact check", p.improvedOpen, "AI_IMPROVED"], ["Ready for review", p.readyForReview, "READY_FOR_REVIEW"], ["Partially improved", p.partlyImproved, "NEEDS_ATTENTION"],
    ["Needs technical review", p.technicalReview, "TECHNICAL_REVIEW"], ["Needs author confirmation", p.needsAuthor, "AUTHOR_APPROVAL_REQUIRED"], ["Approved", p.approved, "APPROVED"], ["Merge candidates", p.mergeCandidates, "MERGE_SUGGESTED"], ["Duplicates", p.duplicates, "DUPLICATE"], ["Not suitable", p.unsuitable, "KEEP_ARCHIVED"], ["Failed", p.failed, "FAILED"],
  ] as [string, number, EditorialStatus][]).map(([label, n, s]) => ({ label, n, query: archived(s) })).concat({ label: "Left out by you", n: p.excluded, query: "flag=excluded" });
  const todo = ([["Drafts to read", r.toRead, "review", ""], ["Drafts read, not decided", r.read, "review", ""], ["Approved, without a date", r.approved, "planner", "view=approved"], ["Planned", r.scheduled, "planner", ""], ["Failed jobs", live.queue.failed, "queue", "state=FAILED"], ["Judge the subject again", state.reassess, "library", "flag=reassess"]] as [string, number, Tab, string][]).filter(([, n]) => n > 0);
  const none = states.filter((s) => !s.n);
  const decided = r.approved + r.scheduled + r.published;
  const trend = useQuery({ queryKey: ["editorial", "analytics", 14], queryFn: ({ signal }) => editorialApi.analytics(14, signal), staleTime: 120_000 });

  return (
    <div className="grid items-start gap-4 lg:grid-cols-3">
      <div className="lg:col-span-2"><RunCard live={live} state={state} /></div>
      <Panel title="Next for you">
        {!todo.length ? <p className="text-sm text-muted-foreground">Nothing is waiting for you. Finished drafts appear here.</p> : <ul className="-my-1 divide-y divide-border">
          {todo.map(([label, n, to, q]) => (
            <li key={label}><TabLink to={to} query={q} className="flex min-h-11 items-center gap-3 text-sm hover:text-primary"><span className="flex-1">{label}</span><b className="tabular-nums">{num(n)}</b><ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" /></TabLink></li>
          ))}
        </ul>}
      </Panel>

      <Panel title="Progress" aside={`${num(state.publicBlogs)} public, ${num(p.total)} archived`} className="lg:col-span-2">
        {/* Four separate stages. Each has its own base, so none counts the work of another. */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:gap-x-8">
          <Stage label="Assessed" value={p.assessed} max={p.total} text={`${num(p.assessed)} of ${num(p.total)} archived blogs`} percent />
          <Stage label="Drafts written" value={drafts} max={Math.max(p.assessed, drafts)} text={drafts ? `${num(drafts)} ${drafts === 1 ? "draft" : "drafts"}, the others needed none` : "No draft yet"} />
          <Stage label="Read and decided by you" value={decided} max={drafts} text={drafts ? `${num(decided)} of ${num(drafts)} approved` : "Nothing to read yet"} />
          <Stage label="Published" value={r.published} max={decided} text={decided ? `${num(r.published)} of ${num(decided)} approved` : "Nothing approved yet"} />
        </div>
        <StateList items={states.filter((s) => s.n)} className="mt-4 border-t border-border pt-2" />
        {none.length > 0 && <details className="pt-1 text-sm"><summary className="min-h-10 cursor-pointer py-2.5 text-muted-foreground">{none.length} more states, all at 0</summary><StateList items={none} /></details>}
      </Panel>

      <div className="space-y-4">
        <Panel title="Campaign" aside={<TabLink to="settings" className="font-medium text-primary hover:underline">Change</TabLink>}>
          <Facts items={[
            ["Day", c.startedAt ? (c.day ? `${c.day} of ${state.settings.campaignDays}` : `Begins ${formatDay(c.startedAt)}`) : "Not started"], ["Started", c.startedAt ? formatDay(c.startedAt) : "Only when you start it"], ["Target date", c.endsAt ? formatDay(c.endsAt) : `${state.settings.campaignDays} days after the start`],
            ["Today's target", c.startedAt ? `${num(c.doneToday)} of ${num(c.dailyTarget)} done` : `About ${num(c.dailyTarget)} if it started now`], ["Next time", live.next.slotAt ? formatTime(live.next.slotAt) : "None"],
            ["Start times", state.settings.slots.join(", ")], ["Left", `${num(c.remaining)} ${c.remaining === 1 ? "blog" : "blogs"}`], ["Measured speed", c.ratePerDay ? `${Math.round(c.ratePerDay)} a day` : "No full day yet"],
            ["Expected end", c.estimatedAt ? formatDay(c.estimatedAt) : "After the first full day"], ["Possible without a plan limit", c.ceiling ? `Up to ${num(c.ceiling)} a day` : "Not measured yet"],
          ]} />
          <p className="mt-3 text-xs text-muted-foreground"><b className="font-medium text-foreground">Limited by:</b> {c.bottleneck}</p>
        </Panel>
        <Health live={live} state={state} />
      </div>

      <Panel title="Blogs finished, last 14 days" aside="The line is that day's target" className="lg:col-span-3">
        {loadFailed(trend) ? <LoadError query={trend} what="the chart" /> : !trend.data ? <Skeleton className="h-36 w-full" /> : <Bars data={trend.data.days.map((d) => ({ label: day(d.day), value: d.done, target: d.target }))} unit="blogs" empty="No blog has been finished in this period." />}
      </Panel>
    </div>
  );
}

function StateList({ items, className }: { items: { label: string; n: number; query: string }[]; className?: string }) {
  return (
    <ul className={cn("grid gap-x-8 sm:grid-cols-2", className)}>
      {items.map((s) => <li key={s.label}><TabLink to="library" query={s.query} className="flex min-h-10 items-center justify-between gap-3 border-b border-border/60 text-sm hover:text-primary"><span>{s.label}</span><span className={s.n ? "font-medium tabular-nums" : "tabular-nums text-muted-foreground"}>{num(s.n)}</span></TabLink></li>)}
    </ul>
  );
}

function Stage({ label, value, max, text, percent }: { label: string; value: number; max: number; text: string; percent?: boolean }) {
  return (
    <div className="space-y-1.5">
      <p className="flex items-baseline justify-between gap-2 text-sm"><span className="font-medium">{label}</span>{percent && max > 0 && <span className="tabular-nums text-muted-foreground">{(Math.floor((value / max) * 1000) / 10).toLocaleString("en-IN")}%</span>}</p>
      <Meter value={value} max={max} label={label} />
      <p className="text-xs text-muted-foreground">{text}</p>
    </div>
  );
}

export function Facts({ items }: { items: (readonly [string, React.ReactNode])[] }) {
  return <dl className="space-y-2 text-sm">{items.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-4"><dt className="shrink-0 text-muted-foreground">{k}</dt><dd className="min-w-0 break-words text-right">{v}</dd></div>)}</dl>;
}

function Health({ live, state }: Pick<PanelProps, "live" | "state">) {
  const preset = state.presets.find((p) => p.id === (live.run?.preset ?? state.settings.preset))!;
  const minutes = live.schedulerAt ? (+new Date(live.now) - +new Date(live.schedulerAt)) / 60_000 : null;
  const rows: [string, boolean | null, string][] = [
    ["Scheduler", minutes === null ? null : minutes < 25, minutes === null ? "Has not run yet" : `Checked ${timeAgo(live.schedulerAt)}`],
    ["Connection", !preset.connected ? false : preset.lastContactAt ? true : null, !preset.connected ? `${preset.label} is not connected` : preset.lastContactAt ? `Claude last reached the site ${timeAgo(preset.lastContactAt)}` : "Key saved, contact not proven yet"],
    ["Automation", live.state === "RUNNING" ? true : null, live.state === "RUNNING" ? (live.next.startsAt ? `On, next start about ${formatTime(live.next.startsAt)}` : "On") : "Off"],
  ];
  return (
    <Panel title="System" aside={<TabLink to="connections" className="font-medium text-primary hover:underline">Check</TabLink>}>
      <ul className="space-y-2.5 text-sm">
        {rows.map(([label, ok, text]) => { const Icon = ok ? CheckCircle2 : ok === false ? CircleAlert : CircleDashed; return <li key={label} className="flex gap-2.5"><Icon aria-hidden="true" className={`mt-0.5 size-4 shrink-0 ${ok ? "text-success" : ok === false ? "text-warning" : "text-muted-foreground"}`} /><span className="min-w-0"><span className="font-medium">{label}</span><span className="block text-muted-foreground">{text}</span></span></li>; })}
      </ul>
      <div className="mt-3 border-t border-border pt-3"><Facts items={[
        ["Model", `${preset.model}, ${preset.effort || "default"} effort`], ["Last finished run", formatTime(state.lastGoodRunAt)], ["Last contact", timeAgo(live.lastContactAt)],
        ["Claude plan usage", <a key="u" className="font-medium text-primary underline underline-offset-2" href="https://claude.ai/settings/usage" target="_blank" rel="noreferrer">Unavailable here, see claude.ai</a>],
      ]} /></div>
      <p className="mt-2 text-xs text-muted-foreground">Model and effort are fixed in your cloud task. This page shows what was set for it and cannot check it itself.</p>
    </Panel>
  );
}
