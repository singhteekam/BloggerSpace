"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { adminRewards, type RewardSettings, type SettingsPatch } from "@/lib/api/admin-rewards";
import { apiMessage } from "@/lib/api/content";
import { digitsOf, formatMoney } from "@/lib/rewards/program";
import { cn } from "@/lib/utils/cn";
import { ErrorBox } from "../kit";

export const rupees = (paise: number) => formatMoney(paise, "INR");
/** "12.50" → 1250 in the currency's smallest unit. Null when it is not an exact amount. */
export function toMinor(text: string, currency: string): number | null {
  const d = digitsOf(currency);
  const m = /^(\d{1,9})(?:\.(\d+))?$/.exec(text.trim());
  if (!m || (m[2]?.length ?? 0) > d) return null;
  return Number(m[1] + (m[2] ?? "").padEnd(d, "0"));
}
export const fromMinor = (minor: number, currency: string) => String(minor / 10 ** digitsOf(currency));

const KEY = ["admin-rewards", "settings"];
export const useRewardSettings = () => useQuery({ queryKey: KEY, queryFn: adminRewards.settings, staleTime: 60_000 });
/** Saves only the sections it is given. The version makes two admins notice each other. */
export function useSaveRewards(done?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    meta: { saving: true },
    mutationFn: (patch: SettingsPatch) => adminRewards.save(qc.getQueryData<{ settings: RewardSettings }>(KEY)?.settings.version ?? 0, patch),
    onSuccess: ({ settings }) => {
      qc.setQueryData(KEY, (old: object | undefined) => ({ ...old, settings }));
      qc.invalidateQueries({ queryKey: ["admin-rewards"], predicate: (q) => q.queryKey[1] !== "settings" });
      toast.success("Saved");
      done?.();
    },
    onError: (e) => toast.error(apiMessage(e)),
  });
}
export const setRewardSettings = (qc: ReturnType<typeof useQueryClient>, more: object) => qc.setQueryData(KEY, (old: object | undefined) => ({ ...old, ...more }));

/** The settings, or what is shown while they load. `key` restarts a form after another admin's change. */
export function WithSettings({ children }: { children: (s: RewardSettings) => React.ReactNode }) {
  const q = useRewardSettings();
  if (q.isError) return <ErrorBox message={apiMessage(q.error, "The reward settings could not be loaded.")} retry={() => q.refetch()} />;
  if (!q.data) return <div role="status" aria-busy="true" aria-label="Loading the reward settings" className="space-y-3"><Skeleton className="h-28 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>;
  return <div key={q.data.settings.version} className="space-y-5">{children(q.data.settings)}</div>;
}

export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50", on ? "bg-primary" : "bg-muted-foreground/35")}>
      <span className={cn("inline-block size-4 rounded-full bg-white transition-transform", on ? "translate-x-6" : "translate-x-1")} />
    </button>
  );
}
export function Row({ title, text, children }: { title: string; text?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <div className="min-w-0"><p className="text-sm font-medium">{title}</p>{text && <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>}</div>
      {children}
    </div>
  );
}
export function Field({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return <div className="min-w-0 space-y-1.5"><Label htmlFor={id} className="text-sm">{label}</Label>{children}{hint && <p className="text-xs leading-5 text-muted-foreground">{hint}</p>}</div>;
}
export function SaveBar({ dirty, busy, onSave, onReset }: { dirty: boolean; busy: boolean; onSave: () => void; onReset: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
      {dirty && <span className="mr-auto text-sm text-muted-foreground">Not saved yet</span>}
      <Button type="button" variant="outline" disabled={!dirty || busy} onClick={onReset}>Undo</Button>
      <Button type="button" disabled={!dirty} busy={busy} busyLabel="Saving…" onClick={onSave}>Save</Button>
    </div>
  );
}
export const selectClass = "h-10 w-full min-w-0 rounded-md border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
