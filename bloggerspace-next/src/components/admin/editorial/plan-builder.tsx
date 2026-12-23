"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowDown, ArrowLeft, ArrowUp, CalendarCheck, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { num, Panel } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, type PlanConfig, type PlanItem, type Planner, type Proposal } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { useAction, useUnsaved } from "./context";
import { Check } from "./options";
import { BlogFacts, dayOf, instant, longDay, timeOf } from "./planner";

const DAYS: [number, string][] = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]];
const byTime = (a: PlanItem, b: PlanItem) => +new Date(a.at) - +new Date(b.at);

/** Rules, then a proposal that can be changed, then one confirmation. Nothing is stored before that. */
export function PlanBuilder({ data, ids, onClose }: { data: Planner; ids: string[]; onClose: () => void }) {
  const free = ids.length ? data.unscheduled.filter((x) => ids.includes(x.blog)).length : data.unscheduled.length;
  const [c, setConfig] = useState<PlanConfig>(() => { const { perDay, maxPerDay, times, weekdays, minGap, spreadCategories, spreadAuthors } = data.settings; return { perDay, maxPerDay, times, weekdays, minGap, spreadCategories, spreadAuthors }; });
  const [startDate, setStart] = useState(() => { const d = new Date(`${data.today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); });
  const [count, setCount] = useState(free);
  const [plan, setPlan] = useState<Proposal | null>(null);
  const [items, setItems] = useState<PlanItem[]>([]);
  useUnsaved(items.length > 0);
  const set = (p: Partial<PlanConfig>) => { setConfig({ ...c, ...p }); setPlan(null); setItems([]); };
  const propose = useMutation({ mutationFn: () => editorialApi.propose({ ...c, startDate, count, ids: ids.length ? ids : undefined }), onSuccess: (p) => { setPlan(p); setItems(p.items); }, onError: (e) => toast.error(apiMessage(e)) });
  const remember = useAction(() => editorialApi.savePlanner(c));
  const confirm = useAction(() => editorialApi.confirmPlan(items.map((i) => ({ blog: i.blog, at: i.at }))), () => { setItems([]); onClose(); });
  const number = (label: string, value: number, min: number, max: number, on: (n: number) => void) => <label className="block space-y-1.5 text-sm font-medium">{label}<Input type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => on(Number(e.target.value))} className="h-11 rounded-lg" /></label>;
  // Changing the order swaps the blogs. The times stay where they are.
  const swap = (i: number, j: number) => setItems((l) => { const n = [...l]; [n[i], n[j]] = [{ ...l[j], at: l[i].at }, { ...l[i], at: l[j].at }]; return n; });
  const setAt = (blog: string, day: string, time: string) => { if (day && time) setItems((l) => l.map((x) => (x.blog === blog ? { ...x, at: instant(day, time) } : x)).sort(byTime)); };
  const days = new Set(items.map((i) => dayOf(i.at)));
  const crowded = [...days].filter((d) => items.filter((i) => dayOf(i.at) === d).length > c.maxPerDay);

  return (
    <div className="space-y-4">
      <Button variant="ghost" className="-ml-3 px-3" onClick={() => { if (!items.length || window.confirm("Leave without saving this plan?")) onClose(); }}><ArrowLeft /> Planner</Button>
      <Panel title="Rules for the plan" aside={`${num(free)} approved ${free === 1 ? "blog" : "blogs"} without a date`} className="space-y-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <label className="col-span-2 block space-y-1.5 text-sm font-medium sm:col-span-1">First day<Input type="date" min={data.today} value={startDate} onChange={(e) => { setStart(e.target.value); setPlan(null); }} className="h-11 rounded-lg" /></label>
          <div className="col-span-2 sm:col-span-1">{number("Blogs to plan", count, 1, Math.max(1, free), (n) => { setCount(n); setPlan(null); })}</div>
          {number("Blogs a day", c.perDay, 1, 24, (perDay) => set({ perDay, maxPerDay: Math.max(perDay, c.maxPerDay) }))}
          {number("At most a day", c.maxPerDay, 1, 24, (maxPerDay) => set({ maxPerDay }))}
        </div>
        <fieldset><legend className="mb-1.5 text-sm font-medium">Times in India</legend>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            {c.times.map((t, i) => <span key={i} className="flex min-w-0 items-center rounded-lg border border-input bg-card"><input type="time" aria-label={`Time ${i + 1}`} value={t} onChange={(e) => e.target.value && set({ times: c.times.map((x, j) => (j === i ? e.target.value : x)) })} className="h-11 min-w-0 max-sm:[&::-webkit-calendar-picker-indicator]:hidden flex-1 rounded-lg bg-transparent px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" /><button type="button" disabled={c.times.length === 1} aria-label={`Remove ${t}`} onClick={() => set({ times: c.times.filter((_, j) => j !== i) })} className="flex h-11 w-9 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40"><X className="size-4" /></button></span>)}
            <Button type="button" variant="outline" className="h-11" disabled={c.times.length >= 24} onClick={() => set({ times: [...c.times, "12:00"] })}>Add time</Button>
          </div>
          {new Set(c.times).size < Math.min(c.perDay, c.maxPerDay) && <p className="mt-1.5 text-xs text-warning">Only {new Set(c.times).size} different times for {c.perDay} blogs a day. Add times to reach that number.</p>}
        </fieldset>
        <fieldset><legend className="mb-1.5 text-sm font-medium">Days</legend>
          <div className="flex flex-wrap gap-1.5">{DAYS.map(([d, l]) => { const on = c.weekdays.includes(d); return <button key={d} type="button" aria-pressed={on} onClick={() => (on && c.weekdays.length === 1 ? null : set({ weekdays: on ? c.weekdays.filter((x) => x !== d) : [...c.weekdays, d] }))} className={cn("h-10 min-w-12 rounded-full border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-primary bg-primary/10 font-medium text-primary" : "border-border text-muted-foreground")}>{l}</button>; })}</div>
        </fieldset>
        <div className="grid items-end gap-3 sm:grid-cols-3">{number("Minutes between two", c.minGap, 0, 720, (minGap) => set({ minGap }))}<Check label="Mix categories within a day" checked={c.spreadCategories} onChange={(spreadCategories) => set({ spreadCategories })} /><Check label="Mix authors within a day" checked={c.spreadAuthors} onChange={(spreadAuthors) => set({ spreadAuthors })} /></div>
        <div className="grid gap-2 sm:flex"><Button disabled={!free || !startDate || propose.isPending} onClick={() => propose.mutate()}>{propose.isPending && <Loader2 className="animate-spin" />} {plan ? "Generate again" : "Generate plan"}</Button><Button variant="ghost" disabled={remember.isPending} onClick={() => remember.mutate(undefined)}>Keep these rules for next time</Button></div>
      </Panel>

      {plan && (
        <Panel title="Proposal" aside="Not saved yet">
          <p className="text-sm">{items.length ? <><b className="font-semibold">{num(items.length)} {items.length === 1 ? "blog" : "blogs"} on {days.size} {days.size === 1 ? "day" : "days"}</b>, {days.size === 1 ? longDay(dayOf(items[0].at)) : `from ${longDay(dayOf(items[0].at))} to ${longDay(dayOf(items[items.length - 1].at))}`}. Blogs on a similar topic are kept apart.</> : "Nothing is left in this plan."}{plan.unplaced > 0 && ` ${plan.unplaced} found no place with these rules.`}</p>
          {crowded.length > 0 && <p className="mt-2 text-sm text-warning">More than {c.maxPerDay} on {crowded.map(longDay).join(", ")}. The surplus would wait and could be missed.</p>}
          <ol className="mt-3 divide-y divide-border border-t border-border">
            {items.map((x, i) => {
              const [d, t] = [dayOf(x.at), timeOf(x.at)];
              return (
                <li key={x.blog} className="py-3 text-sm">
                  {(i === 0 || dayOf(items[i - 1].at) !== d) && <h3 className="mb-2 text-xs font-semibold text-muted-foreground">{longDay(d)}</h3>}
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                    <div className="min-w-0 flex-1 basis-64"><p className="break-words font-medium leading-snug">{x.title}</p><BlogFacts blog={x} /></div>
                    <div className="flex items-center gap-1 max-sm:w-full">
                      <Input type="date" aria-label={`Day for ${x.title}`} min={data.today} value={d} onChange={(e) => setAt(x.blog, e.target.value, t)} className="h-10 w-36 rounded-lg px-2 text-sm max-sm:w-auto max-sm:min-w-0 max-sm:flex-1" /><Input type="time" aria-label={`Time for ${x.title}`} value={t} onChange={(e) => setAt(x.blog, d, e.target.value)} className="h-10 w-24 rounded-lg px-2 text-sm" />
                      <Button variant="ghost" size="icon" className="max-sm:hidden" disabled={i === 0} aria-label={`Move ${x.title} up`} onClick={() => swap(i - 1, i)}><ArrowUp /></Button><Button variant="ghost" size="icon" disabled={i === items.length - 1} aria-label={`Move ${x.title} down`} onClick={() => swap(i, i + 1)}><ArrowDown /></Button>
                      <Button variant="ghost" size="icon" aria-label={`Leave out ${x.title}`} onClick={() => setItems(items.filter((y) => y !== x))}><X /></Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          {items.length > 0 && (
            <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2 shadow-lg lg:bottom-4">
              <p className="min-w-0 flex-1 basis-48 px-1 text-xs text-muted-foreground">{data.settings.locked ? "Publishing is locked, so this plan publishes nothing until you unlock it and switch automation on." : data.settings.automation ? "Automation is on: these blogs go public at their times." : "Nothing goes out until you switch publishing automation on."}</p>
              <Button className="w-full sm:w-auto" disabled={confirm.isPending} onClick={() => confirm.mutate(undefined)}>{confirm.isPending ? <Loader2 className="animate-spin" /> : <CalendarCheck />} Confirm plan for {num(items.length)}</Button>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
