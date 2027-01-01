"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminRewards, type Currency, type RewardSettings } from "@/lib/api/admin-rewards";
import { apiMessage } from "@/lib/api/content";
import { Panel } from "../kit";
import { Field, SaveBar, setRewardSettings, Switch, useSaveRewards } from "./shared";

const STATE = { FRESH: ["Up to date", "success"], STALE: ["Too old", "warning"], MISSING: ["No rate", "outline"] } as const;
/** Six decimals at most, without passing through a fraction. */
function toMicros(text: string) {
  const m = /^(\d{1,7})(?:\.(\d{1,6}))?$/.exec(text.trim());
  const n = m ? Number(m[1] + (m[2] ?? "").padEnd(6, "0")) : 0;
  return n > 0 ? n : null;
}

export function Rates({ s }: { s: RewardSettings }) {
  const qc = useQueryClient();
  const [days, setDays] = useState(String(s.rateMaxAgeDays));
  const save = useSaveRewards();
  const refresh = useMutation({
    meta: { saving: true },
    mutationFn: adminRewards.refreshRates,
    onSuccess: ({ settings, changed, skipped }) => {
      setRewardSettings(qc, { settings });
      qc.invalidateQueries({ queryKey: ["admin-rewards", "overview"] });
      toast.success(`${changed.length} ${changed.length === 1 ? "rate" : "rates"} updated`);
      if (skipped.length) toast.info(`Not changed: ${skipped.map((x) => `${x.code} (${x.reason.toLowerCase()})`).join(", ")}`);
    },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const put = (code: string, more: Partial<Currency>) => save.mutate({ currencies: s.currencies.map((c) => (c.code === code ? { ...c, ...more } : c)) });
  return (
    <>
      <Panel title="How many rupees one unit costs" aside={<Button type="button" size="sm" variant="outline" busy={refresh.isPending} busyLabel="Asking…" onClick={() => refresh.mutate()}><RefreshCw className="size-4" />Get current rates</Button>}>
        <p className="max-w-2xl text-sm text-muted-foreground">The button asks a free service with central bank rates (Frankfurter) once. Nothing runs on its own. A rate you type stays until you switch it back to automatic.</p>
        <ul className="mt-3 divide-y divide-border">
          {s.currencies.filter((c) => c.code !== "INR").map((c) => <RateRow key={`${c.code}-${c.rateMicros}-${c.manual}`} c={c} busy={save.isPending} put={put} />)}
        </ul>
      </Panel>
      <Panel title="Safety">
        <div className="max-w-sm"><Field id="rate-age" label="A rate can be used for (days)" hint="After that, cards in this currency are hidden until the rate is renewed."><Input id="rate-age" type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} /></Field></div>
        <div className="mt-4"><SaveBar dirty={days !== String(s.rateMaxAgeDays)} busy={save.isPending} onReset={() => setDays(String(s.rateMaxAgeDays))} onSave={() => save.mutate({ rateMaxAgeDays: Number(days) })} /></div>
      </Panel>
    </>
  );
}

function RateRow({ c, busy, put }: { c: Currency; busy: boolean; put: (code: string, more: Partial<Currency>) => void }) {
  const saved = c.rateMicros ? String(c.rateMicros / 1e6) : "";
  const [rate, setRate] = useState(saved);
  const [label, variant] = STATE[c.state];
  const micros = toMicros(rate);
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 text-sm">
      <b className="w-12 font-semibold">{c.code}</b>
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (micros) put(c.code, { rateMicros: micros, confirm: true }); }}>
        <span aria-hidden="true">₹</span><Input aria-label={`Rupees for one ${c.code}`} inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className="h-9 w-32 tabular-nums" aria-invalid={rate !== "" && !micros} />
        <Button type="submit" size="sm" variant="outline" disabled={!micros || busy}>{rate === saved && saved ? "Confirm again" : "Save"}</Button>
      </form>
      <span className="min-w-44 flex-1 text-muted-foreground">{c.source || "Nothing saved"}{c.rateAt && `, ${new Date(c.rateAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}</span>
      <Badge variant={variant}>{label}</Badge>
      <span className="flex items-center gap-2 text-muted-foreground">Automatic <Switch on={!c.manual} disabled={busy || !c.rateMicros} label={`Let the button update ${c.code}`} onChange={(on) => put(c.code, { manual: !on })} /></span>
    </li>
  );
}
