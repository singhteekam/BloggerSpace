"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Empty, ErrorBox, num, Page, Stats } from "@/components/admin/kit";
import { Chips, Pager } from "@/components/admin/editorial/context";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { formatTime } from "@/lib/api/editorial";
import { moderationApi, type MailRow } from "@/lib/api/moderation";
import { keepWhilePaging } from "@/lib/utils/keep-while-paging";

const TYPE: Record<string, string> = {
  review: "To the admin: new text to review", report: "To the admin: something was reported", receipt: "To the author: text received", approved: "To the author: approved", restored: "To the author: visible again",
  rejected: "To the author: rejected", changes: "To the author: change requested", hidden: "To the author: hidden", activity: "To a member: new answer",
};
const STATE: Record<MailRow["state"], [string, NonNullable<BadgeProps["variant"]>]> = { QUEUED: ["Waiting", "secondary"], WORKING: ["Sending", "default"], SENT: ["Sent", "success"], SKIPPED: ["Not needed", "outline"], FAILED: ["Failed", "destructive"] };

export function EmailActivity() {
  const qc = useQueryClient();
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const mail = useQuery({ queryKey: ["moderation", "mail", state, page], queryFn: () => moderationApi.mail({ state: state || undefined, page }), placeholderData: keepWhilePaging(["moderation", "mail", state, page], 3), staleTime: 15_000 });
  const retry = useMutation({ mutationFn: moderationApi.retryMail, onSuccess: () => toast.success("It will be sent within ten minutes."), onError: (e) => toast.error(apiMessage(e)), onSettled: () => qc.invalidateQueries({ queryKey: ["moderation"] }) });
  const d = mail.data;
  return (
    <Page title="Email activity" intro="Emails about reviews, decisions and answers. They are sent every ten minutes. Addresses and texts are not kept here.">
      <Stats items={[{ label: "Waiting", value: d && num(d.queued) }, { label: "Failed", value: d && num(d.failed) }, { label: "Mail service", value: d && <span className="text-lg">{d.configured ? "Ready" : "Not set up"}</span> }]} />
      <Chips label="Show" value={state} onChange={(v) => { setState(v); setPage(1); }} options={[["", "All"], ["FAILED", "Failed"], ["QUEUED", "Waiting"], ["SENT", "Sent"], ["SKIPPED", "Not needed"]]} />
      {mail.error && !d ? <ErrorBox message={apiMessage(mail.error)} retry={() => mail.refetch()} /> : !d ? <Skeleton className="h-64 w-full" /> : !d.items.length ? <Empty>No email here.</Empty> : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {d.items.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-sm">
              <Badge variant={STATE[m.state][1]}>{STATE[m.state][0]}</Badge>
              <span className="min-w-0 flex-1 basis-52">{TYPE[m.type] ?? m.type}{m.error && <span className="block text-xs text-muted-foreground">{m.error}, {m.attempts} {m.attempts === 1 ? "try" : "tries"}</span>}</span>
              <time className="text-xs text-muted-foreground" dateTime={m.createdAt}>{formatTime(m.doneAt ?? m.createdAt)}</time>
              {m.state === "FAILED" && <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate(m.id)}>Send again</Button>}
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} pages={d?.pages ?? 1} total={d?.total} onPage={setPage} />
    </Page>
  );
}
