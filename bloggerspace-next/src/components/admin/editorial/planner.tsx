"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus, ChevronLeft, ChevronRight, CircleAlert, Lock, LockOpen, MoreHorizontal, Send } from "lucide-react";
import { Empty, ErrorBox, num, Panel } from "@/components/admin/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, type ApprovedBlog, type Planner as PlannerData, type Slot } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { Chips, SelectionBar, SureButton, TabLink, useAction, useStudioNav } from "./context";
import { fieldClass } from "./options";
import { PlanBuilder } from "./plan-builder";
import { PublishHistory, PublishNow } from "./publish-now";
import { PanelSkeleton, type PanelProps } from "./studio";

// The calendar always shows Indian time, whatever the phone is set to.
const ZONE = "Asia/Kolkata";
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" });
export const dayOf = (at: string | number) => isoDay.format(new Date(at));
export const timeOf = (at: string | number) => clock.format(new Date(at));
export const instant = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`).toISOString();
const utc = (day: string) => new Date(`${day}T00:00:00Z`);
export const shift = (day: string, n: number) => new Date(+utc(day) + n * 86_400_000).toISOString().slice(0, 10);
const named = (o: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat("en-IN", { ...o, timeZone: "UTC" }); return (day: string) => f.format(utc(day)); };
export const longDay = named({ weekday: "short", day: "numeric", month: "short" });
const monthName = named({ month: "long", year: "numeric" });
const weekStart = (day: string) => shift(day, -((utc(day).getUTCDay() + 6) % 7)); // Monday

type View = "calendar" | "approved" | "history";
type Span = "month" | "week" | "day";

export function Planner({ query }: PanelProps) {
  const { setQuery, go } = useStudioNav();
  const params = new URLSearchParams(query);
  const picked = (key: string) => (params.get(key) ?? "").split(",").filter((x) => /^[0-9a-f]{24}$/.test(x));
  const view = (["calendar", "approved", "history"].includes(params.get("view") ?? "") ? params.get("view") : "calendar") as View;
  const { data, error, refetch } = useQuery({ queryKey: ["editorial", "planner"], queryFn: ({ signal }) => editorialApi.planner(signal), staleTime: 30_000 });
  const mode = params.has("plan") ? "plan" : params.has("now") ? "now" : null;
  if (error && !data) return <ErrorBox message={apiMessage(error)} retry={() => refetch()} />;
  if (!data) return <PanelSkeleton />;
  const close = () => setQuery("");
  if (mode === "plan") return <PlanBuilder data={data} ids={picked("plan")} onClose={close} />;
  if (mode === "now") return <PublishNow ids={picked("now")} locked={data.settings.locked} onClose={close} />;

  return (
    <div className="space-y-4">
      <LockCard data={data} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Chips label="Planner view" value={view} onChange={(v) => setQuery(v === "calendar" ? "" : `view=${v}`)} options={[["calendar", "Calendar", data.slots.length], ["approved", "Not planned", data.unscheduled.length], ["history", "History"]]} />
        <Button className="w-full sm:w-auto" disabled={!data.unscheduled.length} onClick={() => go("planner", "plan=")}><CalendarPlus /> Generate publishing plan</Button>
      </div>
      {view === "calendar" ? <Calendar data={data} /> : view === "approved" ? <Approved data={data} /> : <History data={data} />}
    </div>
  );
}

function LockCard({ data: { settings: s, publicBlogs } }: { data: PlannerData }) {
  const [unlocking, setUnlocking] = useState(false);
  const [typed, setTyped] = useState("");
  const lock = useAction((locked: boolean) => editorialApi.setLock(locked, locked ? undefined : "UNLOCK"), () => { setUnlocking(false); setTyped(""); });
  const auto = useAction(editorialApi.setPublishing);
  return (
    <Panel className={cn("flex flex-wrap items-center gap-x-4 gap-y-3", !s.locked && "border-warning/50")}>
      {s.locked ? <Lock aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" /> : <LockOpen aria-hidden="true" className="size-5 shrink-0 text-warning" />}
      <div className="min-w-0 flex-1 basis-60 text-sm">
        <p className="font-semibold">{s.locked ? "Publishing is locked" : s.automation ? "Publishing automation is on" : "Publishing is unlocked"}</p>
        <p className="text-muted-foreground">{s.locked ? `Nothing new can become public, from any admin page. ${num(publicBlogs)} public blogs stay as they are. You can plan already.` : s.automation ? "Planned blogs go public at their time. Only versions you approved are published." : "You can publish by hand. Planned blogs wait until you switch automation on."}</p>
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto">
        {!s.locked && (s.automation ? <Button variant="outline" disabled={auto.isPending} onClick={() => auto.mutate(false)}>Pause publishing</Button> : <SureButton variant="outline" sure="Yes, publish by plan" pending={auto.isPending} onSure={() => auto.mutate(true)}>Switch automation on</SureButton>)}
        {s.locked ? <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setUnlocking(true)}><LockOpen /> Unlock…</Button> : <Button disabled={lock.isPending} onClick={() => lock.mutate(true)}><Lock /> Lock publishing</Button>}
      </div>
      <Dialog open={unlocking} onOpenChange={setUnlocking}>
        <DialogContent>
          <DialogHeader><DialogTitle>Unlock publishing?</DialogTitle><DialogDescription>The lock protects the site while the AdSense review is pending. Unlocking publishes nothing by itself. Approved blogs can then be published, by hand or by a plan you switch on.</DialogDescription></DialogHeader>
          <label className="block space-y-1.5 text-sm font-medium">Type UNLOCK to confirm<Input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" autoComplete="off" className="h-11 rounded-lg" /></label>
          <DialogFooter><Button variant="ghost" onClick={() => setUnlocking(false)}>Keep locked</Button><Button disabled={typed.trim().toUpperCase() !== "UNLOCK" || lock.isPending} onClick={() => lock.mutate(false)}>Unlock publishing</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function Calendar({ data }: { data: PlannerData }) {
  const [span, setSpan] = useState<Span>("month");
  const [day, setDay] = useState(data.today);
  const [filter, setFilter] = useState({ category: "", author: "" });
  const [moving, setMoving] = useState<Slot | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const drop = useAction(editorialApi.movePlan);
  const s = data.settings;
  const slots = data.slots.filter((x) => (!filter.category || x.category === filter.category) && (!filter.author || x.author === filter.author));
  const byDay = useMemo(() => { const m = new Map<string, Slot[]>(); for (const x of slots) m.set(dayOf(x.at), [...(m.get(dayOf(x.at)) ?? []), x]); return m; }, [slots]);
  const missed = data.slots.filter((x) => x.missed);
  const names = (k: "category" | "author") => [...new Set(data.slots.map((x) => x[k]).filter(Boolean))].sort();
  const first = `${day.slice(0, 7)}-01`;
  const step = (n: number) => setDay(span === "day" ? shift(day, n) : span === "week" ? shift(day, 7 * n) : (() => { const d = utc(first); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); })());
  const title = span === "month" ? monthName(day) : span === "week" ? `${longDay(weekStart(day))} to ${longDay(shift(weekStart(day), 6))}` : longDay(day);
  const last = new Date(Date.UTC(utc(first).getUTCFullYear(), utc(first).getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
  const cells = Array.from({ length: Math.ceil((+utc(shift(weekStart(last), 7)) - +utc(weekStart(first))) / 86_400_000) }, (_, i) => shift(weekStart(first), i));
  const listed = span === "week" ? Array.from({ length: 7 }, (_, i) => shift(weekStart(day), i)) : [day];
  // Dragging is a shortcut for a mouse. "Move" in the menu of each entry does the same.
  const onDrop = (target: string, id: string) => { setOver(null); const slot = data.slots.find((x) => x._id === id); if (slot && dayOf(slot.at) !== target) drop.mutate({ ids: [id], at: instant(target, timeOf(slot.at)) }); };

  return (
    <div className="space-y-4">
      {missed.length > 0 && <p role="alert" className="flex gap-2.5 rounded-xl bg-warning/10 px-4 py-3 text-sm"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" /><span>{missed.length} planned {missed.length === 1 ? "blog has" : "blogs have"} missed the time by more than 12 hours and {missed.length === 1 ? "is" : "are"} not published any more by itself. Move or remove {missed.length === 1 ? "it" : "them"}: {missed.slice(0, 3).map((x) => x.title).join(", ")}.</span></p>}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 basis-full items-center gap-1 sm:flex-1 sm:basis-auto"><Button variant="ghost" size="icon" className="size-11" aria-label="Earlier" onClick={() => step(-1)}><ChevronLeft /></Button><h2 className="min-w-0 flex-1 text-center text-sm font-semibold sm:flex-none sm:px-2" aria-live="polite">{title}</h2><Button variant="ghost" size="icon" className="size-11" aria-label="Later" onClick={() => step(1)}><ChevronRight /></Button>{day !== data.today && <Button variant="ghost" size="sm" className="h-10 px-3" onClick={() => setDay(data.today)}>Today</Button>}</div>
        <Chips label="Calendar range" value={span} onChange={setSpan} options={[["month", "Month"], ["week", "Week"], ["day", "Day"]]} />
        {data.slots.length > 0 && <div className="flex min-w-0 gap-2 max-sm:w-full">{(["category", "author"] as const).map((k) => names(k).length > 1 && <select key={k} aria-label={`Filter by ${k}`} value={filter[k]} onChange={(e) => setFilter({ ...filter, [k]: e.target.value })} className={cn(fieldClass, "h-10 w-auto min-w-0 flex-1 basis-0 rounded-full sm:max-w-44 sm:flex-none sm:basis-auto")}><option value="">All {k === "category" ? "categories" : "authors"}</option>{names(k).map((n) => <option key={n}>{n}</option>)}</select>)}</div>}
      </div>

      <div className={cn("grid items-start gap-4", span === "month" && "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]")}>
        {span === "month" && (
          <div className="overflow-hidden rounded-xl border border-border bg-card" role="group" aria-label={`Days of ${title}`}>
            <div aria-hidden="true" className="grid grid-cols-7 border-b border-border text-center text-xs text-muted-foreground">{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d} className="py-2">{d}</span>)}</div>
            <div className="grid grid-cols-7 gap-px bg-border">
              {cells.map((d) => {
                const list = byDay.get(d) ?? [];
                const outside = d.slice(0, 7) !== day.slice(0, 7);
                return (
                  <button key={d} type="button" aria-pressed={d === day} aria-label={`${longDay(d)}, ${list.length} planned`} onClick={() => setDay(d)}
                    onDragOver={(e) => { if (d >= data.today) { e.preventDefault(); setOver(d); } }} onDragLeave={() => setOver(null)} onDrop={(e) => { e.preventDefault(); onDrop(d, e.dataTransfer.getData("text/plain")); }}
                    className={cn("flex h-14 flex-col items-center gap-1 bg-card pt-1.5 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:h-20 sm:items-start sm:px-2", outside && "text-muted-foreground/60", d === day ? "bg-primary/12 font-semibold" : "hover:bg-muted", over === d && "ring-2 ring-inset ring-primary")}>
                    <span className={cn(d === data.today && "flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground")}>{Number(d.slice(8))}</span>
                    {list.length > 0 && <span className="rounded-full bg-primary/15 px-1.5 text-[11px] font-medium text-primary">{list.length}<span className="hidden sm:inline"> of {s.maxPerDay}</span></span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="min-w-0 space-y-3">
          {listed.map((d) => {
            const list = byDay.get(d) ?? [];
            const room = s.maxPerDay - (data.slots.filter((x) => dayOf(x.at) === d).length);
            if (span === "week" && !list.length && d < data.today) return null;
            return (
              <Panel key={d} title={longDay(d)} aside={list.length || d >= data.today ? `${list.length} planned${d >= data.today ? `, ${room > 0 ? `room for ${room}` : "full"}` : ""}` : undefined}>
                {!list.length ? <p className="text-sm text-muted-foreground">{!data.slots.length && d === data.today ? data.unscheduled.length ? "Nothing is planned yet. Generate a plan from your approved blogs." : "Nothing is planned. Approve a draft in the Review Center first." : "Nothing planned."}</p> : (
                  <ul className="-my-1 divide-y divide-border">{list.map((x) => <Entry key={x._id} slot={x} onMove={() => setMoving(x)} onDay={() => setSpan("month")} />)}</ul>
                )}
              </Panel>
            );
          })}
        </div>
      </div>
      {moving && <MoveDialog slot={moving} today={data.today} onClose={() => setMoving(null)} />}
    </div>
  );
}

function Entry({ slot: x, onMove, onDay }: { slot: Slot; onMove: () => void; onDay: () => void }) {
  const cancel = useAction(editorialApi.cancelPlan);
  const move = useAction(editorialApi.movePlan);
  const { go } = useStudioNav();
  return (
    <li draggable={x.state === "SCHEDULED"} onDragStart={(e) => { e.dataTransfer.setData("text/plain", x._id); onDay(); }} className="flex items-start gap-3 py-2.5 text-sm lg:cursor-grab">
      <span className="w-11 shrink-0 pt-px font-medium tabular-nums">{timeOf(x.at)}</span>
      <span className="min-w-0 flex-1"><span className="block break-words leading-snug">{x.title}</span><span className="text-xs text-muted-foreground">{x.category}, {x.author}</span>{x.missed && <Badge variant="warning" className="ml-2">Missed</Badge>}</span>
      {x.state === "SCHEDULED" && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="-my-1 size-10 shrink-0" aria-label={`Change ${x.title}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onClick={onMove}>Move to another time</DropdownMenuItem>
            <DropdownMenuItem onClick={() => move.mutate({ plan: x.plan, days: 1 })}>Move the whole plan a day later</DropdownMenuItem>
            <DropdownMenuItem onClick={() => go("review", `blog=${x.blog}`)}>Read the draft</DropdownMenuItem>
            <DropdownMenuItem onClick={() => go("planner", `now=${x.blog}`)}>Publish now</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => cancel.mutate({ ids: [x._id] })}>Take out of the plan</DropdownMenuItem>
            <DropdownMenuItem onClick={() => { if (window.confirm("Take every blog of this plan out? The drafts stay approved.")) cancel.mutate({ plan: x.plan }); }}>Take the whole plan out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </li>
  );
}

function MoveDialog({ slot, today, onClose }: { slot: Slot; today: string; onClose: () => void }) {
  const [day, setDay] = useState(dayOf(slot.at) < today ? today : dayOf(slot.at));
  const [time, setTime] = useState(timeOf(slot.at));
  const move = useAction(editorialApi.movePlan, onClose);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Move to another time</DialogTitle><DialogDescription className="break-words">{slot.title}</DialogDescription></DialogHeader>
        <div className="grid grid-cols-2 gap-3"><label className="space-y-1.5 text-sm font-medium">Day<Input type="date" min={today} value={day} onChange={(e) => setDay(e.target.value)} className="h-11 rounded-lg" /></label><label className="space-y-1.5 text-sm font-medium">Time in India<Input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="h-11 rounded-lg" /></label></div>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={!day || !time || move.isPending} onClick={() => move.mutate({ ids: [slot._id], at: instant(day, time) })}>Move</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Approved({ data }: { data: PlannerData }) {
  const { go } = useStudioNav();
  const [picked, setPicked] = useState<string[]>([]);
  const list = data.unscheduled;
  if (!list.length) return <Empty>No approved blog waits for a date. Approve drafts in the <TabLink to="review" className="font-medium text-primary underline underline-offset-2">Review Center</TabLink>.</Empty>;
  return (
    <div className="space-y-3">
      <label className="flex min-h-10 items-center gap-2.5 text-sm"><input type="checkbox" className="size-5 accent-primary" checked={picked.length === list.length} onChange={(e) => setPicked(e.target.checked ? list.map((x) => x.blog) : [])} /> Select all {num(list.length)}</label>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {list.map((x) => (
          <li key={x.blog} className={cn("flex items-start gap-3 px-3 py-3 text-sm sm:px-4", picked.includes(x.blog) && "bg-primary/5")}>
            <label className="-m-2 p-2 pt-2.5"><input type="checkbox" className="size-5 accent-primary" aria-label={`Select ${x.title}`} checked={picked.includes(x.blog)} onChange={(e) => setPicked(e.target.checked ? [...picked, x.blog] : picked.filter((b) => b !== x.blog))} /></label>
            <div className="min-w-0 flex-1"><TabLink to="review" query={`blog=${x.blog}`} className="break-words font-medium leading-snug hover:text-primary hover:underline">{x.title}</TabLink><BlogFacts blog={x} /></div>
          </li>
        ))}
      </ul>
      <SelectionBar count={picked.length} onClear={() => setPicked([])}>
        <Button size="sm" className="h-10 shrink-0" disabled={picked.length > 100} onClick={() => go("planner", `plan=${picked.length === list.length ? "" : picked.join(",")}`)}><CalendarPlus /> Plan</Button>
        <Button size="sm" className="h-10 shrink-0" variant="outline" disabled={picked.length > 50} onClick={() => go("planner", `now=${picked.join(",")}`)}><Send /> Publish now</Button>
      </SelectionBar>
    </div>
  );
}

export function BlogFacts({ blog: x }: { blog: ApprovedBlog }) {
  return <p className="mt-0.5 break-words text-xs text-muted-foreground">{x.category}, {x.author}, version {x.version}. Address /blogs/{x.slug} stays.{x.redirectTo && ` Its redirect to /blogs/${x.redirectTo} ends once it is public.`}</p>;
}

function History({ data }: { data: PlannerData }) {
  const LABEL = { PUBLISHED: ["Published", "success"], FAILED: ["Not published", "destructive"], CANCELLED: ["Taken out", "outline"] } as const;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Planned blogs that are settled">
        {!data.history.length ? <p className="text-sm text-muted-foreground">No plan entry has been settled yet.</p> : (
          <ul className="-my-1 divide-y divide-border">{data.history.map((x) => { const [label, tone] = LABEL[x.state as keyof typeof LABEL] ?? [x.state, "outline"]; return <li key={x._id} className="space-y-1 py-2.5 text-sm"><span className="block break-words">{x.title}</span><span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Badge variant={tone}>{label}</Badge>{x.finishedAt && `${longDay(dayOf(x.finishedAt))}, ${timeOf(x.finishedAt)}`}</span>{x.error && <span className="block break-words text-xs text-muted-foreground">{x.error}</span>}</li>; })}</ul>
        )}
      </Panel>
      <PublishHistory />
    </div>
  );
}
