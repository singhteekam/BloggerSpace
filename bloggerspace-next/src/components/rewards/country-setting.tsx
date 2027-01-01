"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { rewardError } from "@/lib/rewards/error";
import { redemptionApi } from "@/lib/api/user";
import { countryName, suggestedCountry } from "@/lib/rewards/countries";
import { CountrySelect } from "./country-select";

/** The country for gift cards. A suggestion is only filled in; the member always saves it. */
export function CountrySetting({ saved, id = "reward-country", onDone }: { saved: string; id?: string; onDone?: () => void }) {
  const qc = useQueryClient();
  const [choice, setChoice] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState("");
  useEffect(() => {
    if (saved) return;
    const timer = window.setTimeout(() => setSuggestion(suggestedCountry()), 0);
    return () => window.clearTimeout(timer);
  }, [saved]);
  const value = choice ?? (saved || suggestion);
  const save = useMutation({
    meta: { saving: true },
    mutationFn: () => redemptionApi.setCountry(value),
    onSuccess: () => {
      toast.success(`Country saved: ${countryName(value)}`);
      setChoice(null);
      qc.invalidateQueries({ queryKey: ["redemption-history"] });
      qc.invalidateQueries({ queryKey: ["userinfo"] });
      onDone?.();
    },
    onError: (e) => toast.error(rewardError(e, "Your country could not be saved.")),
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (value && value !== saved) save.mutate(); else onDone?.(); }}>
      <label htmlFor={id} className="text-sm font-medium">Country for gift cards</label>
      <div className="mt-1.5 flex gap-2">
        <CountrySelect id={id} value={value} onChange={setChoice} />
        <Button type="submit" className="shrink-0" disabled={!value || (value === saved && !onDone)} busy={save.isPending} busyLabel="Saving…">{saved ? "Save" : "Confirm"}</Button>
      </div>
      <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
        {!saved && suggestion && choice === null ? "Suggested by your browser settings. Please check it. " : ""}
        Gift cards usually work in one country only. A change shortly before a request is checked by an admin.
      </p>
    </form>
  );
}
