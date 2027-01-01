"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { adminConfigApi, type AdminConfigDoc } from "@/lib/api/admin";
import { apiMessage } from "@/lib/api/content";
import { Panel } from "../kit";
import { Field, rupees, SaveBar } from "./shared";

const FIELDS = {
  "Value and redemption": [
    ["gemValuePaise", "Value of one gem (paise)", 1], ["redemptionCooldownDays", "Days between two redemptions", 0],
    ["minRedeemGems", "Smallest redemption (gems)", 1], ["maxRedeemGems", "Largest redemption (gems)", 1],
    ["newAccountFlagDays", "Flag accounts younger than (days)", 0],
  ],
  "Gems for one published blog": [["perBlogAuthorGemsCap", "Most for the writer", 0], ["perBlogReviewerGemsCap", "Most for each reviewer", 0]],
  "Gifts and referral rewards": [
    ["minGrantGems", "Least at once", 1], ["maxGrantGems", "Most at once", 1], ["grantReverseWindowHours", "Can be taken back for (hours)", 0],
  ],
} as const;
type Key = (typeof FIELDS)[keyof typeof FIELDS][number][0];
const KEYS = Object.values(FIELDS).flatMap((rows) => rows.map((r) => r[0] as Key));
const toForm = (c: AdminConfigDoc) => Object.fromEntries(KEYS.map((k) => [k, String(c[k] ?? "")])) as Record<Key, string>;

export function GemsConfig({ adminId }: { adminId: string }) {
  const q = useQuery({ queryKey: ["admin-config", adminId], queryFn: () => adminConfigApi.get(adminId).then((r) => r.data) });
  if (q.isError) return <LoadError query={q} what="the gem settings" />;
  if (!q.data) return <Skeleton className="h-72 rounded-xl" />;
  return <Form key={q.data.updatedAt} adminId={adminId} saved={toForm(q.data)} />;
}

function Form({ adminId, saved }: { adminId: string; saved: Record<Key, string> }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(saved);
  const changed = KEYS.filter((k) => form[k] !== saved[k]);
  const save = useMutation({
    meta: { saving: true },
    mutationFn: () => {
      const bad = changed.find((k) => !/^\d{1,8}$/.test(form[k].trim()));
      if (bad) throw new Error("Use whole numbers only.");
      return adminConfigApi.update(adminId, Object.fromEntries(changed.map((k) => [k, Number(form[k])]))).then((r) => r.data);
    },
    onSuccess: (next) => { qc.setQueryData(["admin-config", adminId], next); qc.invalidateQueries({ queryKey: ["admin-rewards"] }); toast.success("Saved"); },
    onError: (e) => toast.error(apiMessage(e, e instanceof Error ? e.message : undefined)),
  });
  const value = Number(form.gemValuePaise) || 0;
  const hint = (k: Key) =>
    k === "gemValuePaise" ? `100 paise = ₹1. Members' balances are worth ${rupees(value)} per gem. Requests already made keep their value.`
    : k === "minRedeemGems" || k === "maxRedeemGems" ? rupees((Number(form[k]) || 0) * value) : undefined;
  return (
    <div className="space-y-5">
      {Object.entries(FIELDS).map(([title, rows]) => (
        <Panel key={title} title={title}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map(([k, label, min]) => <Field key={k} id={k} label={label} hint={hint(k)}><Input id={k} type="number" inputMode="numeric" min={min} step={1} value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} /></Field>)}
          </div>
        </Panel>
      ))}
      <SaveBar dirty={changed.length > 0} busy={save.isPending} onSave={() => save.mutate()} onReset={() => setForm(saved)} />
    </div>
  );
}
