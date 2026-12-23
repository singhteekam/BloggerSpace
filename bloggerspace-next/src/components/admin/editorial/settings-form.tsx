"use client";

import { useState } from "react";
import { Loader2, Save, Trash2 } from "lucide-react";
import { Panel } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { editorialApi, type StudioSettings, type StudioState } from "@/lib/api/editorial";
import { Check, Choice, OptionFields, PresetPicker } from "./options";
import { useAction } from "./studio";

const ZONES = ["Asia/Kolkata", "UTC", "Europe/London", "America/New_York", "Asia/Dubai", "Asia/Singapore"];
const hour = (h: number) => `${String(h).padStart(2, "0")}:00`;

export function StudioSettingsForm({ data }: { data: StudioState }) {
  // Only what was changed here is sent, so a refresh in the background never overwrites typing.
  const [edits, setEdits] = useState<Partial<StudioSettings>>({});
  const [name, setName] = useState("");
  const s = { ...data.settings, ...edits };
  const set = (e: Partial<StudioSettings>) => setEdits((prev) => ({ ...prev, ...e }));
  const save = useAction(() => editorialApi.saveSettings(edits), () => setEdits({}));
  const savePreset = useAction(() => editorialApi.savePreset({ name, preset: s.preset, options: s.options }), () => setName(""));
  const remove = useAction(editorialApi.deletePreset);
  const dirty = Object.keys(edits).length > 0;
  const number = (label: string, key: "batchSize" | "dailyTarget" | "campaignDays", min: number, max: number) => (
    <label className="block space-y-1.5 text-sm font-medium">{label}<Input type="number" inputMode="numeric" min={min} max={max} value={s[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} className="h-10 rounded-lg" /></label>
  );

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Schedule" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {number("Articles per run", "batchSize", 1, 10)}
            {number("Campaign length in days", "campaignDays", 1, 365)}
            <Choice label="Start with" value={s.order} onChange={(v) => set({ order: v as StudioSettings["order"] })} options={[["VIEWS", "Most viewed"], ["NEWEST", "Newest"], ["IMPROVE_FIRST", "Marked Improve, then most viewed"]]} />
            <Choice label="Time zone" value={s.timezone} onChange={(timezone) => set({ timezone })} options={[...new Set([...ZONES, s.timezone])].map((z) => [z, z])} />
            <Choice label="Work from" value={String(s.hours.from)} onChange={(v) => set({ hours: { ...s.hours, from: Number(v) } })} options={Array.from({ length: 24 }, (_, h) => [String(h), hour(h)])} />
            <Choice label="Work until" value={String(s.hours.to)} onChange={(v) => set({ hours: { ...s.hours, to: Number(v) } })} options={Array.from({ length: 25 }, (_, h) => [String(h), hour(h)])} />
          </div>
          <Check label="Work on weekends" checked={s.weekends} onChange={(weekends) => set({ weekends })} />
          <Check label={`Set the daily target from what is left (now ${data.campaign.dailyTarget})`} checked={s.autoTarget} onChange={(autoTarget) => set({ autoTarget })} />
          {!s.autoTarget && number("Articles a day", "dailyTarget", 1, 300)}
          <p className="text-xs text-muted-foreground">The target is a ceiling, not a promise: your Claude plan limit can stop work earlier. Automation ends by itself when no archived article is left.</p>
        </Panel>
        <Panel title="Default writing settings" className="space-y-5">
          {data.settings.savedPresets.length > 0 && (
            <ul className="space-y-1">
              {data.settings.savedPresets.map((p) => (
                <li key={p.id} className="flex items-center gap-2 text-sm"><Button type="button" size="sm" variant="outline" className="min-w-0 flex-1 justify-start" onClick={() => set({ preset: p.preset, options: p.options })}><span className="truncate">Use {p.name}</span></Button><Button type="button" size="icon" variant="ghost" aria-label={`Delete preset ${p.name}`} onClick={() => remove.mutate(p.id)}><Trash2 /></Button></li>
              ))}
            </ul>
          )}
          <PresetPicker presets={data.presets} value={s.preset} onChange={(preset) => set({ preset })} />
          <OptionFields options={s.options} choices={data.choices} onChange={(options) => set({ options })} />
          <div className="flex gap-2 border-t border-border pt-4">
            <Input aria-label="Name for these writing settings" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Name, for example Interview answers" className="h-9 rounded-lg" />
            <Button type="button" size="sm" variant="outline" disabled={!name.trim() || savePreset.isPending} onClick={() => savePreset.mutate(undefined)}>Save as preset</Button>
          </div>
        </Panel>
      </div>
      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:px-0">
        {dirty && <span className="text-sm text-muted-foreground">Not saved yet</span>}
        {dirty && <Button type="button" variant="ghost" size="sm" onClick={() => setEdits({})}>Discard</Button>}
        <Button size="sm" disabled={!dirty || save.isPending}>{save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save settings</Button>
      </div>
    </form>
  );
}
