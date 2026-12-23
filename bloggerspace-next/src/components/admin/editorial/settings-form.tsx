"use client";

import { useState } from "react";
import { Loader2, Save, Trash2 } from "lucide-react";
import { num, Panel } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { editorialApi, type StudioSettings } from "@/lib/api/editorial";
import { TabLink, useAction, useUnsaved } from "./context";
import { Check, Choice, OptionFields, PresetPicker } from "./options";
import type { PanelProps } from "./studio";

const ZONES = ["Asia/Kolkata", "UTC", "Europe/London", "America/New_York", "Asia/Dubai", "Asia/Singapore"];
const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function StudioSettingsForm({ state: data }: PanelProps) {
  // Only what was changed here is sent, so a refresh in the background never overwrites typing.
  const [edits, setEdits] = useState<Partial<StudioSettings>>({});
  const [name, setName] = useState("");
  const s = { ...data.settings, ...edits };
  const set = (e: Partial<StudioSettings>) => setEdits((prev) => ({ ...prev, ...e }));
  const save = useAction(() => editorialApi.saveSettings(edits), () => setEdits({}));
  const savePreset = useAction(() => editorialApi.savePreset({ name, preset: s.preset, options: s.options }), () => setName(""));
  const remove = useAction(editorialApi.deletePreset);
  const dirty = Object.keys(edits).length > 0;
  useUnsaved(dirty);
  const number = (label: string, key: "batchSize" | "dailyTarget" | "campaignDays", min: number, max: number) => (
    <label className="block space-y-1.5 text-sm font-medium">{label}<Input type="number" inputMode="numeric" required min={min} max={max} value={s[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} className="h-11 rounded-lg" /></label>
  );
  const perDay = s.autoTarget ? Math.ceil(data.campaign.remaining / Math.max(1, data.campaign.startedAt && s.campaignDays === data.settings.campaignDays ? data.campaign.daysLeft : s.campaignDays)) : s.dailyTarget;

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Campaign and schedule" className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {number("Campaign days", "campaignDays", 1, 365)}
            {number("Blogs per run", "batchSize", 1, 10)}
            <Choice label="Work from" value={String(s.hours.from)} onChange={(v) => set({ hours: { ...s.hours, from: Number(v) } })} options={Array.from({ length: 24 }, (_, h) => [String(h), hour(h)])} />
            <Choice label="Work until" value={String(s.hours.to)} onChange={(v) => set({ hours: { ...s.hours, to: Number(v) } })} options={Array.from({ length: 25 }, (_, h) => [String(h), hour(h)])} />
            <div className="col-span-2 sm:col-span-1"><Choice label="Order" value={s.order} onChange={(v) => set({ order: v as StudioSettings["order"] })} options={[["VIEWS", "Most viewed first"], ["NEWEST", "Newest first"], ["IMPROVE_FIRST", "Marked Improve, then most viewed"]]} /></div>
            <div className="col-span-2 sm:col-span-1"><Choice label="Time zone" value={s.timezone} onChange={(timezone) => set({ timezone })} options={[...new Set([...ZONES, s.timezone])].map((z) => [z, z])} /></div>
          </div>
          <div>
            <Check label="Look at likely duplicates first, so no usage goes into blogs that should be merged" checked={s.duplicatesFirst} onChange={(duplicatesFirst) => set({ duplicatesFirst })} />
            <Check label="Work on weekends" checked={s.weekends} onChange={(weekends) => set({ weekends })} />
            <Check label="Calculate the daily target from what is left" checked={s.autoTarget} onChange={(autoTarget) => set({ autoTarget })} />
          </div>
          {!s.autoTarget && number("Blogs a day", "dailyTarget", 1, 300)}
          <p className="rounded-lg bg-muted px-3 py-2.5 text-sm">{num(data.campaign.remaining)} blogs are left. That needs about {num(perDay)} a day{data.campaign.ceiling ? `, and up to ${num(data.campaign.ceiling)} a day fit into your working hours at the measured speed` : ""}. {!data.campaign.startedAt && <>The campaign starts only when you press Start on the <TabLink to="overview" className="font-medium text-primary underline underline-offset-2">Overview</TabLink>.</>}</p>
        </Panel>
        <Panel title="How Claude writes" className="space-y-5">
          {data.settings.savedPresets.length > 0 && (
            <ul className="space-y-1">
              {data.settings.savedPresets.map((p) => (
                <li key={p.id} className="flex items-center gap-2 text-sm"><Button type="button" variant="outline" className="min-w-0 flex-1 justify-start" onClick={() => set({ preset: p.preset, options: p.options })}><span className="truncate">Use {p.name}</span></Button><Button type="button" size="icon" variant="ghost" aria-label={`Delete preset ${p.name}`} onClick={() => remove.mutate(p.id)}><Trash2 /></Button></li>
              ))}
            </ul>
          )}
          <PresetPicker presets={data.presets} value={s.preset} onChange={(preset) => set({ preset })} />
          <OptionFields options={s.options} choices={data.choices} onChange={(options) => set({ options })} />
          <div className="flex gap-2 border-t border-border pt-4">
            <Input aria-label="Name for these writing settings" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Name these settings" className="h-10 min-w-0 rounded-lg" />
            <Button type="button" size="sm" className="h-10" variant="outline" disabled={!name.trim() || savePreset.isPending} onClick={() => savePreset.mutate(undefined)}>Save as preset</Button>
          </div>
        </Panel>
      </div>
      {dirty && (
        <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-end gap-2 rounded-xl border border-primary/40 bg-card p-2 shadow-lg lg:bottom-4">
          <span className="mr-auto pl-2 text-sm" role="status">Not saved yet</span>
          <Button type="button" variant="ghost" onClick={() => setEdits({})}>Discard</Button>
          <Button disabled={save.isPending}>{save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save</Button>
        </div>
      )}
    </form>
  );
}
