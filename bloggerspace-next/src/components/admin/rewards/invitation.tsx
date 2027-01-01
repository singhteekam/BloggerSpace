"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { InviteCard } from "@/components/creator/invite-card";
import { InviteDialog } from "@/components/creator/invite-dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { adminRewards } from "@/lib/api/admin-rewards";
import { apiMessage } from "@/lib/api/content";
import type { InvitationSettings } from "@/lib/rewards/program";
import { ErrorBox, Panel, Stats, num } from "../kit";
import { Field, Row, SaveBar, setRewardSettings, Switch, useRewardSettings } from "./shared";

const NUMBERS = [
  ["delaySeconds", "Homepage: after (seconds of reading)", 30, 600], ["scrollPercent", "Homepage: and after scrolling (%)", 50, 95], ["readPercent", "Blogs: after reading (%)", 60, 100],
  ["closeDays", "Closed: wait (days)", 14, 365], ["laterDays", "“Maybe later”: wait (days)", 7, 365],
] as const;

/** The invitation to write: when it appears, what it says and how it does. */
export function InvitationTab() {
  const q = useRewardSettings();
  if (q.isError) return <ErrorBox message={apiMessage(q.error, "The invitation could not be loaded.")} retry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-72 rounded-xl" />;
  return <div className="space-y-5"><Form key={JSON.stringify(q.data.invitation)} saved={q.data.invitation} /><Creators /></div>;
}

function Form({ saved }: { saved: InvitationSettings }) {
  const qc = useQueryClient();
  const [f, setF] = useState(saved);
  const [detail, setDetail] = useState(false);
  const set = (more: Partial<InvitationSettings>) => setF((old) => ({ ...old, ...more }));
  const save = useMutation({
    meta: { saving: true },
    mutationFn: () => adminRewards.saveInvitation(f),
    onSuccess: ({ invitation }) => { setRewardSettings(qc, { invitation }); toast.success("Saved. Visitors see it within a minute."); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <Panel title="Invitation to write">
        <div className="border-b border-border pb-1"><Row title="Show the invitation" text="At most once per visit. Members who write already never see it."><Switch on={f.enabled} label="Show the invitation" onChange={(enabled) => set({ enabled })} /></Row></div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {NUMBERS.map(([k, label, min, max]) => <Field key={k} id={k} label={label} hint={`${min} to ${max}`}><Input id={k} type="number" min={min} max={max} value={f[k] || ""} onChange={(e) => set({ [k]: Number(e.target.value) })} /></Field>)}
          <Field id="ctaLabel" label="Button"><Input id="ctaLabel" maxLength={30} value={f.ctaLabel} onChange={(e) => set({ ctaLabel: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field id="title" label="Title"><Input id="title" maxLength={80} value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field></div>
          <div className="sm:col-span-2"><Field id="text" label="Text" hint="At the end of a blog the title is a question that fits its category."><Textarea id="text" rows={2} maxLength={200} value={f.text} onChange={(e) => set({ text: e.target.value })} /></Field></div>
        </div>
        <div className="mt-5"><SaveBar dirty={JSON.stringify(f) !== JSON.stringify(saved)} busy={save.isPending} onReset={() => setF(saved)} onSave={() => save.mutate()} /></div>
      </Panel>
      <Panel title="Preview">
        <InviteCard floating title={f.title} text={f.text} ctaLabel={f.ctaLabel} href="/bloggerspace/newblog" earning onStart={() => undefined} onMore={() => setDetail(true)} onLater={() => undefined} onClose={() => undefined} />
        <p className="mt-3 text-xs text-muted-foreground">“Learn more” opens the detail view.</p>
      </Panel>
      {detail && <InviteDialog title={f.title} text={f.text} ctaLabel={f.ctaLabel} href="/bloggerspace/newblog" rewardsHref="/gems" earning publishingOpen onStart={() => setDetail(false)} onLater={() => setDetail(false)} onClose={() => setDetail(false)} />}
    </div>
  );
}

function Creators() {
  const q = useQuery({ queryKey: ["admin-rewards", "creators"], queryFn: adminRewards.creators, staleTime: 300_000 });
  if (q.isError) return <ErrorBox message={apiMessage(q.error, "The figures could not be loaded.")} retry={() => q.refetch()} />;
  const d = q.data;
  const from = (name: string) => d && num(d.visits.filter((v) => v.from === name).reduce((s, v) => s + v.visits, 0));
  return (
    <Panel title="Last 30 days">
      <Stats items={[
        { label: "Opened from the homepage card", value: from("invite-home") }, { label: "Opened from a blog", value: from("invite-blog") },
        { label: "Opened from the homepage section", value: from("creator-program") }, { label: "Visits to the rewards page", value: d && num(d.rewardsPage) },
        { label: "New verified members", value: d && num(d.joined), hint: d && `${num(d.referred)} by referral, ${num(d.referralsPaid)} rewarded` }, { label: "Drafts in progress", value: d && num(d.drafts) },
        { label: "Sent for review", value: d && num(d.submitted) }, { label: "Writers published", value: d && num(d.approvedWriters) },
      ]} />
      <p className="mt-3 text-sm text-muted-foreground">{d && !d.analytics ? "Visitor analytics is off, so the first four figures stay empty. " : "The first four come from visitor analytics, which misses people who block it. "}How often the card was shown is not counted, because that would store something for every visitor.</p>
    </Panel>
  );
}
