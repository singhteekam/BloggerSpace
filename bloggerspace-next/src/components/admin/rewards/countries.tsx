"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CountrySelect } from "@/components/rewards/country-select";
import type { Country, Currency, RewardSettings } from "@/lib/api/admin-rewards";
import { countryName } from "@/lib/rewards/countries";
import { toast } from "sonner";
import { Panel } from "../kit";
import { Field, fromMinor, SaveBar, Switch, toMinor, useSaveRewards } from "./shared";

export function Countries({ s }: { s: RewardSettings }) {
  const [rows, setRows] = useState<Country[]>(s.countries);
  const [days, setDays] = useState(String(s.countryChangeFlagDays));
  const [add, setAdd] = useState({ code: "", currency: "" });
  const save = useSaveRewards();
  const change = (code: string, more: Partial<Country>) => setRows((r) => r.map((c) => (c.code === code ? { ...c, ...more } : c)));
  const ready = (code: string) => s.cards.some((c) => c.enabled && c.countries.includes(code));
  const dirty = JSON.stringify(rows) !== JSON.stringify(s.countries) || days !== String(s.countryChangeFlagDays);
  return (
    <>
      <Panel title="Countries" aside={`${rows.filter((c) => c.enabled).length} on`}>
        <ul className="divide-y divide-border">
          {rows.map((c) => (
            <li key={c.code} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
              <span className="min-w-40 flex-1"><b className="font-semibold">{c.name}</b> <span className="text-muted-foreground">{c.code}</span>{!ready(c.code) && <span className="block text-xs text-muted-foreground">Needs an active gift card first</span>}</span>
              <label className="flex items-center gap-2 text-muted-foreground">Currency <Input value={c.currency} maxLength={3} onChange={(e) => change(c.code, { currency: e.target.value.toUpperCase() })} className="h-9 w-20 uppercase" /></label>
              <Switch on={c.enabled} disabled={!c.enabled && !ready(c.code)} label={`Rewards in ${c.name}`} onChange={(enabled) => change(c.code, { enabled })} />
              <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${c.name}`} disabled={s.cards.some((x) => x.countries.includes(c.code))} title={s.cards.some((x) => x.countries.includes(c.code)) ? "A gift card uses this country" : undefined} onClick={() => setRows((r) => r.filter((x) => x.code !== c.code))}><Trash2 className="size-4" /></Button>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-border pt-4">
          <div className="min-w-48 flex-1"><Field id="new-country" label="Add a country"><CountrySelect id="new-country" empty="Choose a country" value={add.code} onChange={(code) => setAdd((a) => ({ ...a, code }))} className="h-10" /></Field></div>
          <div className="w-28"><Field id="new-currency" label="Currency"><Input id="new-currency" value={add.currency} maxLength={3} placeholder="EUR" onChange={(e) => setAdd((a) => ({ ...a, currency: e.target.value.toUpperCase() }))} /></Field></div>
          <Button type="button" variant="outline" disabled={!add.code || add.currency.length !== 3 || rows.some((c) => c.code === add.code)} onClick={() => { setRows((r) => [...r, { code: add.code, name: countryName(add.code), currency: add.currency, enabled: false }]); setAdd({ code: "", currency: "" }); }}><Plus className="size-4" />Add</Button>
        </div>
      </Panel>
      <Panel title="Changed countries">
        <div className="max-w-sm"><Field id="change-days" label="Flag a request when the country changed in the last (days)" hint="0 switches this off. A flag does not stop a request; it asks you to look closer."><Input id="change-days" type="number" min={0} max={365} value={days} onChange={(e) => setDays(e.target.value)} /></Field></div>
      </Panel>
      <SaveBar dirty={dirty} busy={save.isPending} onReset={() => { setRows(s.countries); setDays(String(s.countryChangeFlagDays)); }} onSave={() => save.mutate({ countries: rows, countryChangeFlagDays: Number(days) })} />
      <Limits s={s} />
    </>
  );
}

function Limits({ s }: { s: RewardSettings }) {
  const start = Object.fromEntries(s.currencies.map((c) => [c.code, { min: c.minMinor ? fromMinor(c.minMinor, c.code) : "", max: c.maxMinor ? fromMinor(c.maxMinor, c.code) : "" }]));
  const [form, setForm] = useState(start);
  const save = useSaveRewards();
  const set = (code: string, k: "min" | "max", v: string) => setForm((f) => ({ ...f, [code]: { ...f[code], [k]: v } }));
  function submit() {
    const next: Currency[] = [];
    for (const c of s.currencies) {
      const minMinor = form[c.code].min ? toMinor(form[c.code].min, c.code) : 0, maxMinor = form[c.code].max ? toMinor(form[c.code].max, c.code) : 0;
      if (minMinor === null || maxMinor === null) { toast.error(`${c.code}: enter an amount such as 10 or 12.50.`); return; }
      next.push({ ...c, minMinor, maxMinor });
    }
    save.mutate({ currencies: next });
  }
  return (
    <Panel title="Smallest and largest reward per currency" aside="Optional">
      <p className="text-sm text-muted-foreground">Empty means the general limits in gems ({s.minRedeemGems} to {s.maxRedeemGems}) apply. An amount here replaces them for that currency.</p>
      <ul className="mt-3 divide-y divide-border">
        {s.currencies.map((c) => (
          <li key={c.code} className="flex flex-wrap items-center gap-3 py-2.5 text-sm"><b className="w-12 font-semibold">{c.code}</b>
            <Input aria-label={`Smallest reward in ${c.code}`} inputMode="decimal" placeholder="Smallest" value={form[c.code].min} onChange={(e) => set(c.code, "min", e.target.value)} className="h-9 w-28" />
            <Input aria-label={`Largest reward in ${c.code}`} inputMode="decimal" placeholder="Largest" value={form[c.code].max} onChange={(e) => set(c.code, "max", e.target.value)} className="h-9 w-28" />
          </li>
        ))}
      </ul>
      <SaveBar dirty={JSON.stringify(form) !== JSON.stringify(start)} busy={save.isPending} onReset={() => setForm(start)} onSave={submit} />
    </Panel>
  );
}

