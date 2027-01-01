"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { GiftCard, RewardSettings } from "@/lib/api/admin-rewards";
import { formatMoney } from "@/lib/rewards/program";
import { Panel } from "../kit";
import { Field, fromMinor, Row, Switch, toMinor, useSaveRewards } from "./shared";

export function GiftCards({ s }: { s: RewardSettings }) {
  const [editing, setEditing] = useState<GiftCard | "new" | null>(null);
  const save = useSaveRewards(() => setEditing(null));
  const place = (code: string) => s.countries.find((c) => c.code === code)?.name ?? code;
  return (
    <>
      <Panel title="Gift cards" aside={<Button type="button" size="sm" variant="outline" onClick={() => setEditing("new")}><Plus className="size-4" />Add a card</Button>}>
        <p className="max-w-2xl text-sm text-muted-foreground">You buy and send every card yourself. Switch a card on only after you have checked that you can buy it and that it works for an account in that country.</p>
        <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {s.cards.map((c) => (
            <li key={c.id} className="flex flex-col rounded-xl border border-border p-4 text-sm">
              <p className="flex items-start justify-between gap-3"><b className="font-semibold">{c.name}</b><Badge variant={c.enabled ? "success" : "outline"}>{c.enabled ? "On" : c.verified ? "Off" : "Not checked"}</Badge></p>
              <p className="mt-1 text-muted-foreground">{c.countries.map(place).join(", ")} · {c.currency}</p>
              <p className="mt-2 flex-1">{c.denominations.length ? c.denominations.map((d) => formatMoney(d, c.currency)).join(", ") : "Any amount within the gem limits"}{c.feeMinor > 0 && ` · fee ${formatMoney(c.feeMinor, c.currency)}`}</p>
              <Button type="button" size="sm" variant="outline" className="mt-4" aria-label={`Edit ${c.name}`} onClick={() => setEditing(c)}>Edit</Button>
            </li>
          ))}
        </ul>
      </Panel>
      {editing && <CardDialog key={editing === "new" ? "new" : editing.id} s={s} card={editing === "new" ? null : editing} busy={save.isPending} onClose={() => setEditing(null)} onSave={(cards) => save.mutate({ cards })} />}
    </>
  );
}

function CardDialog({ s, card, busy, onClose, onSave }: { s: RewardSettings; card: GiftCard | null; busy: boolean; onClose: () => void; onSave: (cards: GiftCard[]) => void }) {
  const [f, setF] = useState({
    id: card?.id ?? "", name: card?.name ?? "", countries: card?.countries ?? [], currency: card?.currency ?? "INR", enabled: card?.enabled ?? false, verified: card?.verified ?? false,
    amounts: card?.denominations.map((d) => fromMinor(d, card.currency)).join(", ") ?? "", fee: card?.feeMinor ? fromMinor(card.feeMinor, card.currency) : "",
  });
  const set = (more: Partial<typeof f>) => setF((old) => ({ ...old, ...more }));
  function submit() {
    if (!/^[A-Z]{3}$/.test(f.currency)) { toast.error("Use a three-letter currency code."); return; }
    const denominations = f.amounts.split(",").map((x) => x.trim()).filter(Boolean).map((x) => toMinor(x, f.currency));
    const feeMinor = f.fee.trim() ? toMinor(f.fee, f.currency) : 0;
    if (denominations.includes(null) || feeMinor === null) { toast.error("Write amounts such as 10, 25.50, separated by commas."); return; }
    const next: GiftCard = { id: card?.id ?? f.id.trim(), name: f.name, countries: f.countries, currency: f.currency, denominations: denominations as number[], feeMinor, verified: f.verified, enabled: f.enabled && f.verified };
    onSave(card ? s.cards.map((c) => (c.id === card.id ? next : c)) : [...s.cards, next]);
  }
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <div><DialogTitle>{card ? card.name : "Add a gift card"}</DialogTitle><DialogDescription className="mt-1">Members see this card only while it and its country are on and the rate is up to date.</DialogDescription></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="card-name" label="Name"><Input id="card-name" value={f.name} maxLength={60} onChange={(e) => set({ name: e.target.value, ...(card ? {} : { id: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 40) }) })} /></Field>
          <Field id="card-currency" label="Currency of the card"><Input id="card-currency" value={f.currency} maxLength={3} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} /></Field>
          <Field id="card-amounts" label="Amounts" hint={f.currency === "INR" ? "Empty lets members choose any number of gems." : "For example 10, 25"}><Input id="card-amounts" value={f.amounts} onChange={(e) => set({ amounts: e.target.value })} /></Field>
          <Field id="card-fee" label="Fee per card" hint="Added to the price in gems."><Input id="card-fee" inputMode="decimal" value={f.fee} onChange={(e) => set({ fee: e.target.value })} /></Field>
        </div>
        <fieldset><legend className="text-sm font-medium">Works in</legend>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{s.countries.map((c) => <label key={c.code} className="flex min-h-8 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-(--primary)" checked={f.countries.includes(c.code)} onChange={(e) => set({ countries: e.target.checked ? [...f.countries, c.code] : f.countries.filter((x) => x !== c.code) })} />{c.name}</label>)}</div>
        </fieldset>
        <div className="divide-y divide-border border-y border-border">
          <Row title="I have checked this card" text="I can buy it, send it by email, and it works in the countries above."><Switch on={f.verified} label="I have checked this card" onChange={(verified) => set({ verified, ...(verified ? {} : { enabled: false }) })} /></Row>
          <Row title="Members can choose it"><Switch on={f.enabled} disabled={!f.verified} label="Members can choose it" onChange={(enabled) => set({ enabled })} /></Row>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {card && !card.enabled && <Button type="button" variant="ghost" className="mr-auto text-destructive" disabled={busy} onClick={() => { if (window.confirm(`Remove ${card.name} from the list? Old requests keep their details.`)) onSave(s.cards.filter((c) => c.id !== card.id)); }}>Remove</Button>}
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="button" busy={busy} busyLabel="Saving…" disabled={!f.name.trim() || !f.countries.length} onClick={submit}>Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
