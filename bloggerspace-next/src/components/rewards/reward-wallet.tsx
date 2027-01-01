"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Gem, Gift, Globe2, Pencil, XCircle } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import Link from "@/components/ui/link";
import { LoadError, loadFailed } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { redemptionApi, redemptionCard, redemptionValue, userApi, type RedemptionRequestRecord } from "@/lib/api/user";
import { countryName, inCountry } from "@/lib/rewards/countries";
import { cardsIn, formatMoney, gemsWorth, smallestReward, type RewardCard } from "@/lib/rewards/program";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/html";
import { CountrySetting } from "./country-setting";

const RedeemDialog = dynamic(() => import("./redeem-dialog").then((m) => m.RedeemDialog), { ssr: false });
const num = (n: number) => n.toLocaleString("en-IN");

/** Balance, gift cards and requests of the signed-in member. Used on the profile and on /gems. */
export function RewardWallet({ className }: { className?: string }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [card, setCard] = useState<RewardCard | null>(null);
  const wallet = useQuery({ queryKey: ["redemption-history"], queryFn: () => redemptionApi.listMine(1).then((r) => r.data) });
  const info = useQuery({ queryKey: ["userinfo"], queryFn: () => userApi.getInfo().then((r) => r.data) });

  if (loadFailed(wallet) || loadFailed(info)) return <section id="balance" className={className}><LoadError query={loadFailed(wallet) ? wallet : info} what="your rewards" /></section>;
  if (!wallet.data || !info.data) {
    return (
      <section id="balance" role="status" aria-busy="true" aria-label="Loading your rewards" className={cn("space-y-3 rounded-2xl border border-border p-5", className)}>
        <Skeleton className="h-14 w-48" /><Skeleton className="h-2.5" /><Skeleton className="h-32 rounded-xl" />
      </section>
    );
  }

  const { program, country, requests, total, pendingCount, cooldownDaysLeft } = wallet.data;
  const gems = Math.max(0, info.data.gems ?? 0);
  const place = program.countries.find((c) => c.code === country);
  const cards = country ? cardsIn(program, country) : [];
  const currency = place?.currency ?? "INR";
  const worth = gemsWorth(program, gems, currency);
  const rate = program.currencies.find((c) => c.code === currency);
  const first = country ? smallestReward(program, country) : null;
  const missing = first === null ? 0 : Math.max(0, first - gems);

  const reason = program.redemptionsPaused ? "New redemptions are paused for now. Your gems stay in your balance."
    : pendingCount > 0 ? "Your last request is still being checked. You can make a new one after that."
    : cooldownDaysLeft > 0 ? `You can make the next request in ${cooldownDaysLeft} ${cooldownDaysLeft === 1 ? "day" : "days"}.` : "";

  return (
    <section id="balance" aria-label="Your rewards" className={cn("scroll-mt-24 overflow-hidden rounded-2xl border border-border bg-card", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 bg-primary/[0.07] p-5 sm:p-6">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Available gems</p>
          <p className="mt-1 flex items-center gap-2.5 font-serif text-[2.5rem] font-semibold leading-none tabular-nums text-primary"><Gem aria-hidden="true" className="size-7" />{num(gems)}</p>
          {worth && country && <p className="mt-2 text-sm text-muted-foreground">About <b className="font-semibold text-foreground">{worth}</b>{currency !== "INR" && ", estimated"}</p>}
        </div>
        {country && !editing && (
          <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border bg-card px-4 text-sm font-medium transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Globe2 aria-hidden="true" className="size-4 text-primary" />{place?.name ?? countryName(country)}{place && ` · ${place.currency}`}<Pencil aria-hidden="true" className="size-3.5 text-muted-foreground" /><span className="sr-only">Change country</span>
          </button>
        )}
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        {(!country || editing) && <div className="max-w-md"><CountrySetting saved={country} onDone={country ? () => setEditing(false) : undefined} /></div>}

        {country && !cards.length && (
          <div className="rounded-xl bg-muted p-4 text-[0.9375rem] leading-6">
            <p className="font-semibold">Gift cards are not available in {inCountry(place?.name ?? countryName(country))} yet</p>
            <p className="mt-1 text-muted-foreground">You can keep writing and earning gems. They stay in your balance, and you can use them once a card opens for your country. We cannot promise a date.</p>
          </div>
        )}

        {first !== null && (
          <div>
            <div className="flex justify-between gap-4 text-sm">
              <span className="font-medium">{missing ? `${num(missing)} gems to your first reward` : "You have enough for a reward"}</span>
              <span className="tabular-nums text-muted-foreground">{num(Math.min(gems, first))} / {num(first)}</span>
            </div>
            <div role="progressbar" aria-label="Progress to the smallest reward" aria-valuemin={0} aria-valuemax={first} aria-valuenow={Math.min(gems, first)} className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (gems / first) * 100)}%` }} />
            </div>
          </div>
        )}

        {cards.length > 0 && (
          <div>
            {reason && <p role="status" className="mb-3 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-sm">{reason}</p>}
            <ul className="grid gap-3 sm:grid-cols-2">
              {cards.map((c) => {
                const from = c.freeAmount ? program.minRedeemGems : Math.min(...c.options.map((o) => o.gems));
                return (
                  <li key={c.id} className="flex flex-col rounded-xl border border-border p-4">
                    <span className="flex items-center gap-3">
                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent/25 text-foreground"><Gift aria-hidden="true" className="size-5" /></span>
                      <span className="min-w-0"><b className="block wrap-anywhere font-semibold leading-snug">{c.name}</b><span className="text-sm text-muted-foreground">from {num(from)} gems</span></span>
                    </span>
                    {!c.freeAmount && <span className="mt-3 flex flex-wrap gap-1.5">{c.options.map((o) => <span key={o.minor} className={cn("rounded-full border px-2.5 py-0.5 text-xs font-medium", o.gems <= gems ? "border-primary/40 text-primary" : "border-border text-muted-foreground")}>{o.label}</span>)}</span>}
                    <Button type="button" size="sm" variant={gems >= from && !reason ? "default" : "outline"} className="mt-4 min-h-10" disabled={gems < from || Boolean(reason)} onClick={() => setCard(c)}>
                      {gems < from ? `${num(from - gems)} gems to go` : "Redeem"}
                    </Button>
                  </li>
                );
              })}
            </ul>
            {currency !== "INR" && rate && (
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                1 {currency} = ₹{(rate.rateMicros / 1e6).toFixed(2)}{rate.rateAt && `, saved on ${new Date(rate.rateAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`}. The amount you confirm is fixed for that request.
              </p>
            )}
          </div>
        )}

        <div>
          <h3 className="text-sm font-semibold">Your requests</h3>
          {requests.length === 0
            ? <p className="mt-1.5 text-sm text-muted-foreground">Nothing requested yet. <Link href="/gems#how" className="text-primary underline underline-offset-4">How rewards work</Link></p>
            : <ul className="mt-1 divide-y divide-border">{requests.map((r) => <Request key={r._id} r={r} />)}</ul>}
          {total > requests.length && <p className="mt-2 text-xs text-muted-foreground">The {requests.length} newest of {total} requests.</p>}
        </div>
      </div>

      {card && country && (
        <RedeemDialog
          key={`${card.id}-${program.version}`} card={card} program={program} country={country} gems={gems}
          onClose={() => setCard(null)}
          onChanged={() => { qc.invalidateQueries({ queryKey: ["redemption-history"] }); qc.invalidateQueries({ queryKey: ["userinfo"] }); qc.invalidateQueries({ queryKey: ["user-gems-history"] }); }}
        />
      )}
    </section>
  );
}

const STATUS = {
  PENDING: { Icon: Clock, label: "Being checked", tone: "text-warning" },
  FULFILLED: { Icon: CheckCircle2, label: "Sent", tone: "text-success" },
  REJECTED: { Icon: XCircle, label: "Declined, gems returned", tone: "text-destructive" },
} as const;

function Request({ r }: { r: RedemptionRequestRecord }) {
  const { Icon, label, tone } = STATUS[r.status];
  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-medium">{redemptionValue(r)} · {redemptionCard(r)}</span>
        <span className={cn("inline-flex items-center gap-1.5 font-medium", tone)}><Icon aria-hidden="true" className="size-4 self-center" />{label}</span>
      </div>
      <p className="mt-0.5 text-muted-foreground">
        {num(r.gemsAmount)} gems · {formatDate(r.createdAt)} · to <span className="break-all">{r.recipientEmail}</span>
        {r.snapshot && r.snapshot.currency !== "INR" && ` · at ₹${(r.snapshot.rateMicros / 1e6).toFixed(2)} (${formatMoney(r.snapshot.basePaise, "INR")})`}
      </p>
      {r.status === "REJECTED" && r.rejectionReason && <p className="mt-1 wrap-anywhere"><b className="font-semibold">Reason:</b> {r.rejectionReason}</p>}
      {r.status === "FULFILLED" && r.fulfillmentNote && <p className="mt-1 wrap-anywhere text-muted-foreground">“{r.fulfillmentNote}”</p>}
    </li>
  );
}
