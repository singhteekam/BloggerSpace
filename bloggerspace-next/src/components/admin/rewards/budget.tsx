"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import type { Budget, RewardSettings } from "@/lib/api/admin-rewards";
import { Panel } from "../kit";
import { BudgetPanel, useOverview } from "./overview";
import { Field, Row, SaveBar, Switch, toMinor, useSaveRewards } from "./shared";

const POLICIES: [Budget["policy"], string, string][] = [
  ["WARN", "Only warn me", "Everything continues."],
  ["PAUSE_GRANTS", "Stop new gem awards", "Members can still redeem the gems they have."],
  ["PAUSE_ALL", "Stop new awards and new redemptions", "Requests start again on the first day of the next month."],
];

export function BudgetTab({ s }: { s: RewardSettings }) {
  const overview = useOverview();
  const start = { rupees: s.budget.monthlyPaise ? String(s.budget.monthlyPaise / 100) : "", policy: s.budget.policy, warnAt: s.budget.warnAt.join(", ") };
  const [f, setF] = useState(start);
  const save = useSaveRewards();
  function submit() {
    const monthlyPaise = f.rupees.trim() ? toMinor(f.rupees, "INR") : 0;
    const warnAt = f.warnAt.split(",").map((x) => Number(x.trim()));
    if (monthlyPaise === null) { toast.error("Enter the budget in rupees."); return; }
    save.mutate({ budget: { monthlyPaise, policy: f.policy, warnAt } });
  }
  return (
    <>
      <BudgetPanel o={overview.data} />
      <Panel title="Pause">
        <div className="divide-y divide-border">
          <Row title="Pause new redemptions" text="Members keep their gems and see a short note. Waiting requests stay with you."><Switch on={s.redemptionsPaused} disabled={save.isPending} label="Pause new redemptions" onChange={(redemptionsPaused) => save.mutate({ redemptionsPaused })} /></Row>
          <Row title="Pause new gem awards" text="For blogs, reviews, referrals and gifts. Gems already earned never change."><Switch on={s.grantsPaused} disabled={save.isPending} label="Pause new gem awards" onChange={(grantsPaused) => save.mutate({ grantsPaused })} /></Row>
        </div>
      </Panel>
      <Panel title="Budget for gift cards">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="budget" label="Each month (₹)" hint="Empty means no budget. Counted when a member sends a request."><Input id="budget" inputMode="decimal" value={f.rupees} onChange={(e) => setF({ ...f, rupees: e.target.value })} /></Field>
          <Field id="warn-at" label="Warn me at (%)" hint="Shown on the overview."><Input id="warn-at" value={f.warnAt} onChange={(e) => setF({ ...f, warnAt: e.target.value })} /></Field>
        </div>
        <fieldset className="mt-5"><legend className="text-sm font-medium">When the budget is used up</legend>
          <div className="mt-2 grid gap-2 lg:grid-cols-3">
            {POLICIES.map(([id, title, text]) => <label key={id} className="flex cursor-pointer gap-3 rounded-xl border border-border p-3.5 text-sm has-checked:border-primary has-checked:bg-primary/[0.06]"><input type="radio" name="policy" className="mt-0.5 size-4 accent-(--primary)" checked={f.policy === id} onChange={() => setF({ ...f, policy: id })} /><span><b className="font-semibold">{title}</b><span className="block text-muted-foreground">{text}</span></span></label>)}
          </div>
        </fieldset>
        <div className="mt-5"><SaveBar dirty={JSON.stringify(f) !== JSON.stringify(start)} busy={save.isPending} onReset={() => setF(start)} onSave={submit} /></div>
      </Panel>
    </>
  );
}
