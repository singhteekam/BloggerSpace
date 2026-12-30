"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, BookOpenCheck, CalendarDays, Files, History, LayoutDashboard, Lightbulb, ListChecks, Loader2, Plug, Settings, X, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, studioHref } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";

export const TABS = [
  ["overview", "Overview", LayoutDashboard], ["queue", "Work Queue", ListChecks], ["library", "Blog Library", Files], ["review", "Review Center", BookOpenCheck], ["topics", "New Blogs", Lightbulb],
  ["planner", "Publishing Planner", CalendarDays], ["analytics", "Analytics", BarChart3], ["activity", "Activity", History], ["settings", "Settings", Settings], ["connections", "Connections", Plug],
] as const satisfies readonly (readonly [string, string, LucideIcon])[];
export type Tab = (typeof TABS)[number][0];
const isTab = (v: string | null): v is Tab => TABS.some(([k]) => k === v);

type Nav = {
  tab: Tab;
  /** What each opened section last had in the address, so that coming back finds the same filters and page. */
  queries: Partial<Record<Tab, string>>;
  go: (tab: Tab, query?: string) => void;
  /** Changes the address of the open section. `push` adds a step for the Back button. */
  setQuery: (next: URLSearchParams | string, push?: boolean) => void;
};
const NavContext = createContext<Nav | null>(null);
export function useStudioNav(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error("Used outside the studio");
  return nav;
}

/**
 * Sections change in the browser only. `history.pushState` updates the address without asking
 * the server for the page again. That request was what made a click on a tab look like a reload.
 */
export function StudioNavProvider({ children }: { children: React.ReactNode }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const wanted = params.get("tab") === "connection" ? "connections" : params.get("tab"); // the earlier name
  const tab: Tab = isTab(wanted) ? wanted : "overview";
  const query = useMemo(() => { const p = new URLSearchParams(params.toString()); p.delete("tab"); return p.toString(); }, [params]);
  const [queries, setQueries] = useState<Partial<Record<Tab, string>>>({ [tab]: query });
  if (queries[tab] !== query) setQueries({ ...queries, [tab]: query });

  const write = useCallback((next: Tab, q: string, push: boolean) => {
    const url = next === "overview" && !q ? pathname : `${pathname}?tab=${next}${q ? `&${q}` : ""}`;
    if (url === window.location.pathname + window.location.search) return;
    window.history[push ? "pushState" : "replaceState"](null, "", url);
  }, [pathname]);

  // Each section, and each opened draft, keeps its own scroll position.
  const view = `${tab}:${new URLSearchParams(query).get("blog") ?? ""}`;
  const places = useRef<Record<string, number>>({});
  const current = useRef(view);
  useEffect(() => {
    const note = () => { places.current[current.current] = window.scrollY; };
    window.addEventListener("scroll", note, { passive: true });
    return () => window.removeEventListener("scroll", note);
  }, []);
  useLayoutEffect(() => {
    if (current.current === view) return;
    current.current = view;
    window.scrollTo(0, places.current[view] ?? 0);
  }, [view]);

  const nav = useMemo<Nav>(() => ({
    tab, queries,
    go: (next, q) => write(next, q ?? queries[next] ?? "", true),
    setQuery: (next, push = false) => write(tab, next.toString(), push),
  }), [tab, queries, write]);
  return <NavContext.Provider value={nav}>{children}</NavContext.Provider>;
}

/** A link to another section. Works as a normal link too, for example in a new browser tab. */
export function TabLink({ to, query, className, children, ...rest }: { to: Tab; query?: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { go, queries } = useStudioNav();
  return (
    <a {...rest} className={className} href={studioHref(to, query ?? queries[to])} onClick={(e) => { rest.onClick?.(e); if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(to, query); }}>{children}</a>
  );
}

// ── Data ─────────────────────────────────────────────────────────────────────
/**
 * One small request (1 KB). Every 30 seconds while Claude works, every two minutes while only
 * the scheduler could change something, and never on a timer while automation is off. A hidden
 * browser tab does not ask; coming back to it asks once. Each request is billed, so keep it so.
 */
export function useLive() {
  const qc = useQueryClient();
  const live = useQuery({
    queryKey: ["editorial", "live"], queryFn: ({ signal }) => editorialApi.live(signal), staleTime: 15_000, refetchOnWindowFocus: true,
    refetchInterval: (q) => (q.state.data?.run ? 30_000 : q.state.data?.state === "RUNNING" || q.state.data?.batches.some((b) => b.state === "ACTIVE") ? 120_000 : false),
  });
  // The larger figures are fetched again only when this small answer shows that something moved.
  const d = live.data;
  const mark = d ? [d.run?._id, d.run?.done, d.run?.failed, d.queue.queued, d.queue.failed, d.state, d.batches.map((b) => `${b._id}${b.state}${b.done}${b.failed}`)].join() : null;
  const seen = useRef<string | null>(null);
  useEffect(() => {
    if (mark === null) return;
    if (seen.current !== null && seen.current !== mark) {
      for (const key of ["state", "jobs", "runs", "events", "review", "analytics", "batches", "topics"]) void qc.invalidateQueries({ queryKey: ["editorial", key] });
      void qc.invalidateQueries({ queryKey: ["content", "articles"] });
    }
    seen.current = mark;
  }, [mark, qc]);
  return live;
}
export const useStudioState = () => useQuery({ queryKey: ["editorial", "state"], queryFn: ({ signal }) => editorialApi.state(signal), staleTime: 60_000 });

/** Runs one server action, reports the answer and reloads everything the queue touches. */
export function useAction<T, R extends { message: string }>(fn: (v: T) => Promise<R>, after?: (r: R) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => { toast.success(r.message); after?.(r); },
    onError: (e) => toast.error(apiMessage(e), { duration: 9000 }),
    onSettled: () => { void qc.invalidateQueries({ queryKey: ["editorial"] }); void qc.invalidateQueries({ queryKey: ["content"] }); },
  });
}

export function useNow(on: boolean, every = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [on, every]);
  return now;
}

/** Asks before typed changes are lost: on reload, on closing the tab and on links to other admin pages. */
export function useUnsaved(dirty: boolean, question = "Some settings are not saved yet. Leave without saving?") {
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.closest(".tiptap") || a.pathname === window.location.pathname) return;
      if (!window.confirm(question)) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", leave); document.removeEventListener("click", click, true); };
  }, [dirty, question]);
}

// ── Small shared pieces ──────────────────────────────────────────────────────
export function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string, number?])[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
      {options.map(([v, l, n]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9", value === v ? "border-primary bg-primary/10 font-medium text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
          {l}{n !== undefined && <span className="tabular-nums opacity-80">{n.toLocaleString("en-IN")}</span>}
        </button>
      ))}
    </div>
  );
}

/** Actions for the selected rows. Stays in reach above the bottom bar on phones. */
export function SelectionBar({ count, onClear, children }: { count: number; onClear: () => void; children: React.ReactNode }) {
  if (!count) return null;
  return (
    <div role="region" aria-label="Selected" className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-2 rounded-xl border border-primary/40 bg-card p-2 shadow-lg lg:bottom-4">
      <Button variant="ghost" size="icon" className="shrink-0" aria-label="Clear the selection" onClick={onClear}><X /></Button>
      <strong className="shrink-0 pr-1 text-sm tabular-nums" aria-live="polite">{count.toLocaleString("en-IN")}<span className="sr-only sm:not-sr-only"> selected</span></strong>
      <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto [scrollbar-width:none] sm:justify-end">{children}</div>
    </div>
  );
}

export function Pager({ page, pages, onPage, total }: { page: number; pages: number; onPage: (n: number) => void; total?: number }) {
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center justify-between gap-2 text-sm" aria-label="Pages">
      <Button variant="outline" size="sm" className="h-10" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <span className="text-center text-muted-foreground">Page {page} of {pages}{total !== undefined && <span className="hidden sm:inline">, {total.toLocaleString("en-IN")} in total</span>}</span>
      <Button variant="outline" size="sm" className="h-10" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </nav>
  );
}

/** A button that asks once more in place. */
export function SureButton({ children, sure, onSure, pending, ...props }: { sure: string; onSure: () => void; pending?: boolean } & ButtonProps) {
  const [asked, setAsked] = useState(false);
  useEffect(() => { if (!asked) return; const id = setTimeout(() => setAsked(false), 6000); return () => clearTimeout(id); }, [asked]);
  return asked
    ? <Button {...props} variant="destructive" disabled={pending} autoFocus onClick={() => { setAsked(false); onSure(); }}>{sure}</Button>
    : <Button {...props} disabled={props.disabled || pending} onClick={() => setAsked(true)}>{pending && <Loader2 className="animate-spin" />}{children}</Button>;
}
