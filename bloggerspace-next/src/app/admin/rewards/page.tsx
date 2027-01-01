"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { AdminOnly, Page } from "@/components/admin/kit";
import { ReferralQueue } from "@/components/admin/referral-queue";
import { AuditLog } from "@/components/admin/rewards/audit";
import { BudgetTab } from "@/components/admin/rewards/budget";
import { GiftCards } from "@/components/admin/rewards/cards";
import { Countries } from "@/components/admin/rewards/countries";
import { GemsConfig } from "@/components/admin/rewards/gems-config";
import { GemsLedger } from "@/components/admin/rewards/ledger";
import { Overview } from "@/components/admin/rewards/overview";
import { Rates } from "@/components/admin/rewards/rates";
import { Requests } from "@/components/admin/rewards/requests";
import { WithSettings } from "@/components/admin/rewards/shared";
import { useAuth } from "@/contexts/auth-context";

const TABS = [
  ["overview", "Overview"], ["requests", "Redemption requests"], ["referrals", "Referral rewards"], ["gems", "Gems configuration"], ["cards", "Gift cards"],
  ["countries", "Countries & currencies"], ["rates", "Exchange rates"], ["budget", "Monthly budget"], ["history", "Reward history"], ["audit", "Audit log"],
] as const;
type Tab = (typeof TABS)[number][0];

export default function RewardsPage() {
  return <AdminOnly><Suspense fallback={null}><Workspace /></Suspense></AdminOnly>;
}

function Workspace() {
  const admin = useAuth().user!._id;
  const wanted = useSearchParams().get("tab");
  const tab: Tab = TABS.find(([id]) => id === wanted)?.[0] ?? "overview";
  const bar = useRef<HTMLDivElement>(null);
  // On a phone the chosen tab can sit outside the visible part of the row.
  useEffect(() => { const on = bar.current?.querySelector<HTMLElement>("[aria-current]"); if (on && bar.current) bar.current.scrollLeft = on.offsetLeft - 24; }, [tab]);
  // Changed in the browser only, so a tab does not ask the website for the page again.
  const open = (id: Tab) => { if (id !== tab) window.history.pushState(null, "", id === "overview" ? "/admin/rewards" : `/admin/rewards?tab=${id}`); };
  return (
    <Page title="Rewards" intro="Gems, gift cards and what they cost. Every card is checked and sent by you.">
      <nav aria-label="Rewards" ref={bar} className="relative -mx-4 flex overflow-x-auto border-b border-border px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => open(id)} className="-mb-px min-h-11 shrink-0 border-b-2 border-transparent px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-[current=page]:border-primary aria-[current=page]:text-foreground">{label}</button>
        ))}
      </nav>
      {tab === "overview" && <Overview />}
      {tab === "requests" && <Requests adminId={admin} />}
      {tab === "referrals" && <ReferralQueue admin={admin} />}
      {tab === "gems" && <GemsConfig adminId={admin} />}
      {tab === "history" && <GemsLedger adminId={admin} />}
      {tab === "audit" && <AuditLog />}
      {tab === "cards" && <WithSettings>{(s) => <GiftCards s={s} />}</WithSettings>}
      {tab === "countries" && <WithSettings>{(s) => <Countries s={s} />}</WithSettings>}
      {tab === "rates" && <WithSettings>{(s) => <Rates s={s} />}</WithSettings>}
      {tab === "budget" && <WithSettings>{(s) => <BudgetTab s={s} />}</WithSettings>}
    </Page>
  );
}
