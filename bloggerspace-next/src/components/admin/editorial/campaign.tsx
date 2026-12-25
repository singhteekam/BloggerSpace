"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CircleAlert, Loader2, Plus, X } from "lucide-react";
import { num } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/hooks/use-debounce";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, type CampaignInput, type CampaignPreview, type StudioState } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { TabLink, useAction } from "./context";
import { blogs } from "./batches";

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FOUR = ["06:00", "10:00", "14:00", "18:00"];
export type Schedule = { campaignDays: number; slots: string[]; weekdays: number[]; dailyCap: number };
export const indianToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10); // the campaign counts Indian days
const dayName = (iso: string) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

const pill = (on: boolean) => cn("inline-flex h-11 min-w-11 items-center justify-center rounded-lg border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-primary bg-primary/10 font-medium text-primary" : "border-border bg-card text-muted-foreground");
const isValid = (v: Schedule) => v.campaignDays >= 1 && v.campaignDays <= 365 && v.dailyCap >= 1 && v.dailyCap <= 200 && v.slots.length > 0 && v.slots.every(Boolean) && v.weekdays.length > 0;

export function ScheduleFields({ value: v, onChange }: { value: Schedule; onChange: (v: Partial<Schedule>) => void }) {
  const [own, setOwn] = useState(![15, 30].includes(v.campaignDays));
  const slot = (i: number, t: string) => onChange({ slots: v.slots.map((x, k) => (k === i ? t : x)) });
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Length</legend>
        <div className="flex flex-wrap items-center gap-2">
          {[15, 30].map((n) => <button key={n} type="button" aria-pressed={!own && v.campaignDays === n} className={pill(!own && v.campaignDays === n)} onClick={() => { setOwn(false); onChange({ campaignDays: n }); }}>{n} days</button>)}
          <button type="button" aria-pressed={own} className={pill(own)} onClick={() => setOwn(true)}>Other</button>
          {own && <Input type="number" inputMode="numeric" aria-label="Campaign length in days" min={1} max={365} value={v.campaignDays || ""} onChange={(e) => onChange({ campaignDays: Number(e.target.value) })} className="h-11 w-24 rounded-lg" />}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Start times, Indian time</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {v.slots.map((t, i) => (
            <span key={i} className="flex items-center rounded-lg border border-input bg-card focus-within:ring-2 focus-within:ring-ring">
              <input type="time" aria-label={`Start time ${i + 1}`} value={t} onChange={(e) => slot(i, e.target.value)} className="h-11 min-w-0 flex-1 rounded-lg bg-transparent pl-3 text-sm focus-visible:outline-none" />
              {v.slots.length > 1 && <button type="button" aria-label={`Remove ${t}`} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onChange({ slots: v.slots.filter((_, k) => k !== i) })}><X className="size-4" /></button>}
            </span>
          ))}
          {v.slots.length < 12 && <Button type="button" variant="outline" onClick={() => onChange({ slots: [...v.slots, "12:00"] })}><Plus /> Add a time</Button>}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 text-sm"><button type="button" className="min-h-10 font-medium text-primary underline underline-offset-2" onClick={() => onChange({ slots: FOUR })}>Four times a day</button><button type="button" className="min-h-10 font-medium text-primary underline underline-offset-2" onClick={() => onChange({ slots: v.slots.slice(0, 1) })}>Once a day</button></div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Days</legend>
        <div className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => { const on = v.weekdays.includes(d); return <button key={d} type="button" aria-pressed={on} className={cn(pill(on), "min-w-0 px-0")} onClick={() => onChange({ weekdays: on ? v.weekdays.filter((x) => x !== d) : [...v.weekdays, d].sort() })}>{WEEK[d]}</button>; })}
        </div>
      </fieldset>
      <label className="block space-y-1.5 text-sm font-medium">Most blogs a day<Input type="number" inputMode="numeric" min={1} max={200} value={v.dailyCap || ""} onChange={(e) => onChange({ dailyCap: Number(e.target.value) })} className="h-11 rounded-lg" /><span className="block text-xs font-normal text-muted-foreground">Never passed, also not to catch up. New blogs have the same limit of their own.</span></label>
    </div>
  );
}

/** Asks the server for the calendar these values would give. Nothing is stored. */
export function useCampaignPreview(schedule: Schedule, more: CampaignInput = {}) {
  const body = useDebounce(JSON.stringify({ ...schedule, ...more }), 450);
  const parsed = JSON.parse(body) as CampaignInput & Schedule;
  return useQuery({ queryKey: ["campaign-preview", body], queryFn: ({ signal }) => editorialApi.campaignPreview(parsed, signal), enabled: isValid(parsed), staleTime: 30_000, gcTime: 60_000, placeholderData: keepPreviousData, refetchOnWindowFocus: false, retry: false });
}

export function Calendar({ preview: p }: { preview: CampaignPreview }) {
  const days = p.days.filter((d) => d.count);
  return (
    <div className="space-y-3 text-sm">
      <p>{p.planned ? <><b className="font-semibold">{blogs(p.planned)}</b> on {num(days.length)} days, from {dayName(days[0].day)} to {dayName(days[days.length - 1].day)}. {num(Math.max(...days.map((d) => d.count)))} a day at most.</> : "No blog would be planned with these values."}{p.inBatches > 0 && ` ${blogs(p.inBatches)} more ${p.inBatches === 1 ? "is" : "are"} in an open batch already.`}</p>
      {p.warnings.map((w) => <p key={w} role="alert" className="flex gap-2 rounded-lg bg-warning/10 p-3"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" /><span>{w}</span></p>)}
      {days.length > 0 && (
        <div className="max-h-64 overflow-auto rounded-lg border border-border" tabIndex={0} role="region" aria-label="Calendar">
          <table className="w-full text-xs"><thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="px-3 py-2 font-medium">Day</th><th className="px-3 py-2 text-right font-medium">Blogs</th><th className="px-3 py-2 font-medium">At which time</th></tr></thead>
            <tbody>{days.map((d) => <tr key={d.day} className="border-t border-border"><td className="whitespace-nowrap px-3 py-2">{dayName(d.day)}</td><td className="px-3 py-2 text-right font-medium tabular-nums">{d.count}</td><td className="px-3 py-2 text-muted-foreground">{d.slots.filter((x) => x.count).map((x) => <span key={x.time} className="mr-2.5 inline-block whitespace-nowrap tabular-nums">{x.time} <b className="font-medium text-foreground">{x.count}</b></span>)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted-foreground">What is left is spread again each day, so pauses, manual work and missed times need no correction. {p.minutesPerBlog ? `Measured so far: ${Math.max(1, Math.round(p.minutesPerBlog))} min a blog.` : "The time per blog is not measured yet."}</p>
    </div>
  );
}

export const scheduleOf = (s: StudioState["settings"]): Schedule => ({ campaignDays: s.campaignDays, slots: s.slots, weekdays: s.weekdays, dailyCap: s.dailyCap });

/** The only place that starts the campaign clock. */
export function StartDialog({ state, onClose }: { state: StudioState; onClose: () => void }) {
  const [today] = useState(indianToday);
  const [startDate, setDate] = useState(today);
  const [at, setAt] = useState<"NOW" | "SLOT">("SLOT");
  const [schedule, setSchedule] = useState(() => scheduleOf(state.settings));
  const later = startDate > today;
  const timing = later ? "SLOT" : at;
  const preview = useCampaignPreview(schedule, { startDate, at: timing });
  const p = preview.data;
  const start = useAction(() => editorialApi.control("start", { ...schedule, startDate, at: timing, restart: true }), onClose);
  const preset = state.presets.find((x) => x.id === state.settings.preset)!;
  const first = p?.days.find((d) => d.count);
  const portion = first?.slots.find((x) => x.count);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-xl overflow-y-auto p-5 sm:p-6">
        <DialogHeader><DialogTitle>Start the improvement campaign?</DialogTitle><DialogDescription>Claude then works through the archived blogs until you pause it. It writes private drafts only and publishes nothing.</DialogDescription></DialogHeader>
        <ScheduleFields value={schedule} onChange={(v) => setSchedule((x) => ({ ...x, ...v }))} />
        <label className="block space-y-1.5 text-sm font-medium">First day<Input type="date" min={today} value={startDate} onChange={(e) => setDate(e.target.value)} className="h-11 rounded-lg" /></label>
        {!later && (
          <fieldset><legend className="mb-2 text-sm font-medium">First blogs</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {([["SLOT", "At the next start time", "Nothing runs before that."], ["NOW", "Start now", "One portion right away, within ten minutes."]] as const).map(([k, l, h]) => <label key={k} className={cn("flex cursor-pointer gap-3 rounded-lg border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", at === k ? "border-primary bg-primary/5" : "border-border")}><input type="radio" name="at" className="mt-0.5 size-4 accent-primary" checked={at === k} onChange={() => setAt(k)} /><span><span className="font-medium">{l}</span><span className="block text-xs text-muted-foreground">{h}</span></span></label>)}
            </div>
          </fieldset>
        )}
        {preview.error ? <p role="alert" className="text-sm text-destructive">{apiMessage(preview.error)}</p> : !p ? <Skeleton className="h-48 w-full" /> : <div className={cn("transition-opacity", preview.isFetching && "opacity-60")}><Calendar preview={p} /></div>}
        <div className="rounded-lg bg-muted p-3 text-sm"><p>{portion && first ? `First portion: ${blogs(portion.count)}, ${portion.time === "now" ? "within ten minutes" : `${dayName(first.day)} at ${portion.time}`}.` : "No first portion yet."} {preset.label}: {preset.model}, {preset.effort} effort.</p><p className="mt-1 text-xs text-muted-foreground">Your Claude plan limit can stop work earlier. It then waits and goes on by itself. No extra usage is bought. The model is chosen in <TabLink to="settings" onClick={onClose} className="font-medium text-primary underline underline-offset-2">Settings</TabLink>.</p></div>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Not yet</Button><Button disabled={start.isPending || !startDate || !p?.planned || preview.isFetching || !isValid(schedule)} onClick={() => start.mutate(undefined)}>{start.isPending && <Loader2 className="animate-spin" />} Start campaign</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
