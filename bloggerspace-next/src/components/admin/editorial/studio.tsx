"use client";

import { Activity, useState } from "react";
import dynamic from "next/dynamic";
import { Lock, LockOpen, MoreHorizontal } from "lucide-react";
import { ErrorBox, num } from "@/components/admin/kit";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import type { Live, StudioState } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { StudioNavProvider, TabLink, TABS, useLive, useStudioNav, useStudioState, type Tab } from "./context";
import { ImproveDialog } from "./improve-dialog";
import { Overview } from "./overview";
import { WorkQueue } from "./work-queue";

const wait = () => <PanelSkeleton />;
const Library = dynamic(() => import("./library").then((m) => m.Library), { loading: wait });
const ReviewCenter = dynamic(() => import("./review-center").then((m) => m.ReviewCenter), { loading: wait });
const Topics = dynamic(() => import("./topics").then((m) => m.Topics), { loading: wait });
const Planner = dynamic(() => import("./planner").then((m) => m.Planner), { loading: wait });
const AnalyticsPanel = dynamic(() => import("./analytics").then((m) => m.AnalyticsPanel), { loading: wait });
const ActivityPanel = dynamic(() => import("./activity").then((m) => m.ActivityPanel), { loading: wait });
const StudioSettingsForm = dynamic(() => import("./settings-form").then((m) => m.StudioSettingsForm), { loading: wait });
const Connections = dynamic(() => import("./connection").then((m) => m.Connections), { loading: wait });

export function PanelSkeleton() {
  return <div className="space-y-4" aria-hidden="true" aria-busy="true"><span role="status" className="sr-only">Loading</span><Skeleton className="h-36 w-full" /><Skeleton className="h-64 w-full" /></div>;
}

export type PanelProps = { query: string; live: Live; state: StudioState };
const PANELS: Record<Tab, React.ComponentType<PanelProps>> = {
  overview: Overview, queue: WorkQueue, library: Library, review: ReviewCenter, topics: Topics, planner: Planner, analytics: AnalyticsPanel, activity: ActivityPanel, settings: StudioSettingsForm, connections: Connections,
};

export const Studio = () => <StudioNavProvider><Frame /></StudioNavProvider>;

const QUICK: [Tab, string][] = [["overview", "Overview"], ["queue", "Queue"], ["library", "Blogs"], ["review", "Review"]];

function Frame() {
  const { tab, queries, setQuery } = useStudioNav();
  const live = useLive();
  const state = useStudioState();
  const [, label] = TABS.find(([k]) => k === tab)!;
  const params = new URLSearchParams(queries[tab]);
  const reading = tab === "review" && params.has("blog"); // the draft gets the whole screen
  // A link can bring blogs along, for example ?add=<id>,<id>.
  const linked = (params.get("add") ?? "").split(",").filter((x) => /^[0-9a-f]{24}$/.test(x)).slice(0, 50);
  const error = (!live.data && live.error) || (!state.data && state.error);

  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 px-4 pb-24 pt-4 sm:px-6 lg:space-y-5 lg:pb-10 lg:pt-6">
      {!reading && (
        <header className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 truncate text-xl font-semibold tracking-tight sm:text-2xl">{label}</h1>
          {live.data && <StatusLine live={live.data} />}
        </header>
      )}
      <nav aria-label="Studio sections" className="hidden flex-wrap gap-1 border-b border-border pb-3 lg:flex">
        {TABS.map(([k, l]) => (
          <TabLink key={k} to={k} aria-current={k === tab ? "page" : undefined} className={cn("inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", k === tab ? "bg-primary/12 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
            {l}<Count tab={k} live={live.data} state={state.data} />
          </TabLink>
        ))}
      </nav>

      {error ? <ErrorBox message={apiMessage(error)} retry={() => { void live.refetch(); void state.refetch(); }} /> : !live.data || !state.data ? <PanelSkeleton /> : (
        // Opened sections stay in the page, so filters, typed text and answers survive. While
        // hidden, React stops their effects, and with them every background request.
        TABS.map(([k]) => {
          if (queries[k] === undefined) return null;
          const Panel = PANELS[k];
          return <Activity key={k} mode={k === tab ? "visible" : "hidden"}><Panel query={queries[k]!} live={live.data} state={state.data} /></Activity>;
        })
      )}

      {!reading && <BottomBar tab={tab} live={live.data} state={state.data} />}
      {linked.length > 0 && state.data && <ImproveDialog request={{ ids: linked }} onClose={() => { params.delete("add"); setQuery(params); }} />}
    </main>
  );
}

function StatusLine({ live }: { live: Live }) {
  const [dot, text] = live.run ? ["bg-success animate-pulse motion-reduce:animate-none", live.run.contact === "MADE" ? "Working" : "Starting"]
    : live.status === "WAITING" ? ["bg-warning", "Waiting"] : live.state === "RUNNING" ? ["bg-success", "Automation on"] : ["bg-muted-foreground/50", live.state === "COMPLETED" ? "Finished" : "Automation off"];
  const { locked } = live.publishing;
  return (
    <p className="flex shrink-0 items-center gap-3 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5"><span aria-hidden="true" className={cn("size-2 rounded-full", dot)} />{text}</span>
      <TabLink to="planner" className="-my-3 -mr-2 flex min-h-11 min-w-10 items-center justify-center gap-1 px-2 hover:text-foreground" aria-label={locked ? "Publishing is locked" : "Publishing is unlocked"}>
        {locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5 text-warning" />}<span className="hidden sm:inline">{locked ? "Publishing locked" : "Publishing unlocked"}</span>
      </TabLink>
    </p>
  );
}

function Count({ tab, live, state, className }: { tab: Tab; live?: Live; state?: StudioState; className?: string }) {
  const n = tab === "queue" ? live?.queue.queued : tab === "review" ? state && state.review.toRead + state.review.read : 0;
  return n ? <span className={cn("rounded-full bg-primary/12 px-1.5 text-[11px] font-medium tabular-nums text-primary", className)}>{num(n)}</span> : null;
}

function BottomBar({ tab, live, state }: { tab: Tab; live?: Live; state?: StudioState }) {
  const [open, setOpen] = useState(false);
  const quick = QUICK.some(([k]) => k === tab);
  const item = (on: boolean) => cn("relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", on ? "font-medium text-primary" : "text-muted-foreground");
  return (
    <nav aria-label="Studio" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
      {QUICK.map(([k, l]) => {
        const Icon = TABS.find(([x]) => x === k)![2];
        return <TabLink key={k} to={k} aria-current={k === tab ? "page" : undefined} className={item(k === tab)}><Icon className="size-5" aria-hidden="true" />{l}<Count tab={k} live={live} state={state} className="absolute left-1/2 top-1.5 ml-2" /></TabLink>;
      })}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className={item(!quick)}><MoreHorizontal className="size-5" aria-hidden="true" />More</SheetTrigger>
        <SheetContent side="bottom" className="rounded-t-2xl p-3 pb-[max(1rem,env(safe-area-inset-bottom))]" aria-describedby={undefined}>
          <SheetTitle className="px-3 py-2 text-base">More sections</SheetTitle>
          <ul>
            {TABS.filter(([k]) => !QUICK.some(([q]) => q === k)).map(([k, l, Icon]) => (
              <li key={k}><TabLink to={k} onClick={() => setOpen(false)} aria-current={k === tab ? "page" : undefined} className={cn("flex min-h-12 items-center gap-3 rounded-lg px-3 text-sm", k === tab ? "bg-primary/12 font-medium text-primary" : "hover:bg-muted")}><Icon className="size-5" aria-hidden="true" />{l}</TabLink></li>
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </nav>
  );
}
