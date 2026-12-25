"use client";

import { useState } from "react";
import { Loader2, Save, Trash2 } from "lucide-react";
import { Panel } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { editorialApi, type StudioSettings } from "@/lib/api/editorial";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { Calendar, ScheduleFields, scheduleOf, useCampaignPreview } from "./campaign";
import { TabLink, useAction, useUnsaved } from "./context";
import { Check, Choice, OptionFields, PresetPicker } from "./options";
import type { PanelProps } from "./studio";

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
  const preview = useCampaignPreview(scheduleOf(s));

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Campaign and schedule" className="space-y-4">
          <p className="text-sm text-muted-foreground">{data.campaign.startedAt ? "The campaign runs with these values. Changes count from the next start time." : <>Nothing starts by saving. The campaign begins only with Start on the <TabLink to="overview" className="font-medium text-primary underline underline-offset-2">Overview</TabLink>.</>}</p>
          <ScheduleFields value={scheduleOf(s)} onChange={set} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Choice label="Blogs per cloud run" value={String(s.batchSize)} onChange={(v) => set({ batchSize: Number(v) })} options={[1, 2, 3, 4, 5].map((n) => [String(n), n === 5 ? "Up to 5 (usual)" : `Up to ${n}`])} />
            <div><Choice label="Order" value={s.order} onChange={(v) => set({ order: v as StudioSettings["order"] })} options={[["VIEWS", "Most viewed first"], ["NEWEST", "Newest first"], ["IMPROVE_FIRST", "Marked Improve, then most viewed"]]} /></div>
          </div>
          <div>
            <Check label="Look at likely duplicates first, so no usage goes into blogs that should be merged" checked={s.duplicatesFirst} onChange={(duplicatesFirst) => set({ duplicatesFirst })} />
          </div>
          <div className="border-t border-border pt-4"><h3 className="mb-2 text-sm font-medium">{data.campaign.startedAt ? "What is still to come" : "How it would run if it started now"}</h3>{preview.error ? <p role="alert" className="text-sm text-destructive">{apiMessage(preview.error)}</p> : !preview.data ? <Skeleton className="h-40 w-full" /> : <Calendar preview={preview.data} />}</div>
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
