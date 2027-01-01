"use client";

import { useState } from "react";
import { inCountry } from "@/lib/rewards/countries";
import { gemsWorth, type RewardProgram } from "@/lib/rewards/program";

/** What a number of gems is worth, per country. Nothing is sent anywhere. */
export function RewardCalculator({ program }: { program: Pick<RewardProgram, "gemValuePaise" | "minRedeemGems" | "maxRedeemGems" | "countries" | "currencies"> }) {
  const [gems, setGems] = useState(Math.max(program.minRedeemGems, 500));
  const [code, setCode] = useState(program.countries.find((c) => c.available)?.code ?? program.countries[0].code);
  const place = program.countries.find((c) => c.code === code) ?? program.countries[0];
  const worth = gemsWorth(program, gems, place.currency);
  const top = Math.max(program.maxRedeemGems, 2000);
  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <h2 className="font-serif text-xl font-semibold">Gem calculator</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_13rem]">
        <div>
          <label htmlFor="calc-gems" className="flex justify-between text-sm font-medium">Gems <span className="tabular-nums text-primary">{gems.toLocaleString("en-IN")}</span></label>
          <input id="calc-gems" type="range" min={0} max={top} step={10} value={gems} onChange={(e) => setGems(Number(e.target.value))} className="mt-2 h-11 w-full accent-(--primary)" />
        </div>
        <div>
          <label htmlFor="calc-country" className="text-sm font-medium">Country</label>
          <select id="calc-country" value={place.code} onChange={(e) => setCode(e.target.value)} className="mt-1.5 h-11 w-full rounded-lg border border-input bg-card px-3 text-base sm:text-sm">
            {program.countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </div>
      </div>
      <p aria-live="polite" className="mt-3 font-serif text-[1.75rem] font-semibold leading-tight tabular-nums">{worth ?? "No rate saved yet"}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {!place.available ? `Gift cards are not available in ${inCountry(place.name)} yet, so this is only for orientation.` : gems < program.minRedeemGems ? `The smallest redemption is ${program.minRedeemGems.toLocaleString("en-IN")} gems.` : "An estimate. The exact price is shown before you confirm a request."}
      </p>
    </div>
  );
}
