"use client";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Options, Preset, PresetId, StudioState } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";

export const fieldClass = "h-11 w-full rounded-lg border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Choice({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <label className="block space-y-1.5 text-sm font-medium">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(fieldClass, "font-normal")}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
}
export function Check({ label, checked, onChange }: { label: React.ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex min-h-10 items-center gap-2.5 text-sm"><input type="checkbox" className="size-5 shrink-0 accent-primary" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;
}

/** Model and effort belong to the cloud task, so they are chosen together. */
export function PresetPicker({ presets, value, onChange }: { presets: Preset[]; value: PresetId; onChange: (v: PresetId) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Model and effort</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {presets.filter((p) => p.id !== "CUSTOM" || p.connected).map((p) => (
          <label key={p.id} className={cn("flex cursor-pointer gap-3 rounded-lg border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", value === p.id ? "border-primary bg-primary/5" : "border-border", p.billed && "cursor-not-allowed opacity-60")}>
            <input type="radio" name="preset" className="mt-0.5 size-4 shrink-0 accent-primary" checked={value === p.id} disabled={p.billed} onChange={() => onChange(p.id)} />
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">{p.label}{!p.connected && <Badge variant="warning" className="px-1.5 py-0 text-[11px]">Not connected</Badge>}{p.billed && <Badge variant="destructive" className="px-1.5 py-0 text-[11px]">Billed separately, blocked</Badge>}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{p.model}{p.effort && `, ${p.effort} effort`}. {p.use}.</span>
              <span className="block text-xs text-muted-foreground">Plan usage: {p.workload.toLowerCase()}{p.averageMinutes ? `. About ${Math.max(1, Math.round(p.averageMinutes))} min a blog so far` : ""}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Every preset uses your Claude plan. None needs extra billing; when the plan limit is reached, work waits.</p>
    </fieldset>
  );
}

export function OptionFields({ options, choices, onChange }: { options: Options; choices: StudioState["choices"]; onChange: (o: Options) => void }) {
  const set = (key: string, value: string | number | boolean) => onChange({ ...options, [key]: value });
  const labels = { style: "Writing style", language: "Language", length: "Length", audience: "Audience", visual: "Visuals" } as const;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => <Choice key={k} label={labels[k]} value={String(options[k])} options={Object.entries(choices[k])} onChange={(v) => set(k, v)} />)}
        {options.length === "CUSTOM" && <label className="block space-y-1.5 text-sm font-medium">Target words<Input type="number" min={200} max={5000} value={Number(options.lengthTarget ?? 1000)} onChange={(e) => set("lengthTarget", Number(e.target.value))} className="h-10 rounded-lg" /></label>}
      </div>
      <div className="grid gap-x-4 sm:grid-cols-2">{Object.entries(choices.flags).map(([k, l]) => <Check key={k} label={l} checked={Boolean(options[k])} onChange={(v) => set(k, v)} />)}</div>
      <div className="space-y-1.5">
        <Label htmlFor="ownerNote">Extra instructions</Label>
        <Textarea id="ownerNote" rows={3} maxLength={1500} value={String(options.note ?? "")} onChange={(e) => set("note", e.target.value)} placeholder="For example: add prices in rupees and say when they were checked." />
        <p className="text-xs text-muted-foreground">They change how a blog is written. They cannot give Claude more access.</p>
      </div>
    </div>
  );
}
