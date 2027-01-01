"use client";

import { useSyncExternalStore } from "react";
import { allCountries } from "@/lib/rewards/countries";
import { cn } from "@/lib/utils/cn";

type Props = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "onChange"> & { value: string; onChange: (code: string) => void; empty?: string };

const never = () => () => {};

/** The browser's own list: searchable by typing, and a full-height list on phones. */
export function CountrySelect({ value, onChange, empty = "Choose your country", className, ...props }: Props) {
  // The server may spell a name differently from this browser, so the list is made here only.
  const ready = useSyncExternalStore(never, () => true, () => false);
  return (
    <select {...props} value={value} onChange={(e) => onChange(e.target.value)} className={cn("h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm", className)}>
      <option value="">{empty}</option>
      {ready && allCountries().map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
    </select>
  );
}
