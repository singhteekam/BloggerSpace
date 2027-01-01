"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, AlertTriangle, CheckCircle2, ExternalLink, Gift, Mail, User as UserIcon, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Link from "@/components/ui/link";
import { LoadError, loadFailed } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { adminApi, type AdminRedemptionRequest } from "@/lib/api/admin";
import { redemptionCard, redemptionValue } from "@/lib/api/user";
import { countryName } from "@/lib/rewards/countries";
import { rewardError } from "@/lib/rewards/error";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/html";
import { num } from "../kit";
import { rupees } from "./shared";

type Filter = "PENDING" | "FLAGGED" | "FULFILLED" | "REJECTED";
const FILTERS: [Filter, string][] = [["PENDING", "Waiting"], ["FLAGGED", "Flagged"], ["FULFILLED", "Sent"], ["REJECTED", "Declined"]];

/** Every request, with the price and rate that were agreed. An admin buys and sends the card by hand. */
export function Requests({ adminId }: { adminId: string }) {
  const [filter, setFilter] = useState<Filter>("PENDING");
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-1" role="group" aria-label="Show">
        {FILTERS.map(([id, label]) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)} className="min-h-10 rounded-lg px-3.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-primary/10 aria-pressed:text-primary">{label}</button>)}
      </div>
      <RequestList key={filter} adminId={adminId} filter={filter} />
    </div>
  );
}

function RequestList({ adminId, filter }: { adminId: string; filter: Filter }) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["admin-redemptions", adminId, filter, page],
    queryFn: () => adminApi.listRedemptions(adminId, page, filter === "FLAGGED" ? "PENDING" : filter, filter === "FLAGGED").then((r) => r.data),
  });
  const { data, isLoading } = query;

  if (loadFailed(query)) return <LoadError query={query} what="the requests" />;
  if (isLoading) {
    return (
      <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
      </div>
    );
  }

  const requests = data?.requests ?? [];
  const totalPages = data?.pages ?? 1;

  if (requests.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center text-muted-foreground">
        <Gift className="size-8" />
        <p className="text-sm">No {FILTERS.find(([id]) => id === filter)![1].toLowerCase()} requests.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {requests.map((r) => <RequestCard key={r._id} adminId={adminId} req={r} />)}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
          <span className="text-xs text-muted-foreground">{page} / {totalPages}</span>
          <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}

function RequestCard({ adminId, req }: { adminId: string; req: AdminRedemptionRequest }) {
  const user = typeof req.userId === "object" ? req.userId : null;
  const value = redemptionValue(req);
  const methodLabel = redemptionCard(req);
  const snap = req.snapshot;
  const changes = (user?.rewardCountryHistory ?? []).filter((h) => h.from);

  // How old the account was when the request was made, useful next to a flag.
  const accountAgeDays = user?.createdAt
    ? Math.floor((new Date(req.createdAt).getTime() - new Date(user.createdAt).getTime()) / (24 * 60 * 60 * 1000))
    : null;

  return (
    <div className={cn("rounded-xl border bg-card p-4 sm:p-5", req.isFlagged && req.status === "PENDING" ? "border-warning/50" : "border-border")}>
      {/* Top row: amount + status */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-lg font-semibold">{num(req.gemsAmount)} gems</span>
            <span className="text-muted-foreground">→</span>
            <span className="text-lg font-semibold text-primary">{value}</span>
            <Badge variant="secondary" className="gap-1 text-[10px]">
              <Gift className="size-2.5" />{methodLabel}
            </Badge>
            <StatusBadge status={req.status} />
            {req.isFlagged && req.status === "PENDING" && (
              <Badge variant="outline" className="gap-1 border-amber-300 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="size-3" />Flagged
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Requested {formatDate(req.createdAt)}
            {snap && ` · ${snap.countryName} · ${snap.gemValuePaise} paise per gem`}
            {snap && snap.currency !== "INR" && ` · 1 ${snap.currency} = ₹${snap.rateMicros / 1e6} · ${rupees(snap.basePaise)}${snap.feeMinor ? " with fee" : ""}`}
          </p>
        </div>
      </div>

      {/* User info */}
      {user && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5">
            <UserIcon className="size-3" />
            <Link href={`/admin/manage/team/${user._id}`} className="font-semibold hover:text-primary">
              {user.fullName}
            </Link>
            <span className="text-muted-foreground">@{user.userName}</span>
          </span>
          <span className="flex items-center gap-1 text-muted-foreground">
            <Mail className="size-3" />{req.recipientEmail}
          </span>
          <span className="text-muted-foreground">Balance: {user.gems} gems</span>
          {accountAgeDays !== null && (
            <span className="text-muted-foreground">
              Account was {Math.max(0, accountAgeDays)} {accountAgeDays === 1 ? "day" : "days"} old
            </span>
          )}
          {(user.rewardCountry || changes.length > 0) && (
            <span className="text-muted-foreground">
              Country: {user.rewardCountry ? countryName(user.rewardCountry) : "not set"}
              {changes.length > 0 && ` (changed ${changes.length === 1 ? "once" : `${changes.length} times`}, last on ${formatDate(changes[changes.length - 1].at)})`}
            </span>
          )}
          <Link
            href={`/admin/manage/team/${user._id}`}
            className="ml-auto flex items-center gap-0.5 text-primary hover:underline"
          >
            View profile<ExternalLink className="size-2.5" />
          </Link>
        </div>
      )}

      {/* Flag reason */}
      {req.isFlagged && req.flagReason && req.status === "PENDING" && (
        <p className="mt-2 flex items-start gap-1 text-xs text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 size-3 shrink-0" />
          <span><b>Flag:</b> {req.flagReason}</span>
        </p>
      )}

      {/* Outcome notes */}
      {req.status === "FULFILLED" && (
        <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs dark:border-emerald-900/40 dark:bg-emerald-900/10">
          <p className="font-medium text-emerald-700 dark:text-emerald-400">
            Fulfilled {req.fulfilledAt ? formatDate(req.fulfilledAt) : ""}
            {req.fulfilledBy && typeof req.fulfilledBy === "object" && ` by ${req.fulfilledBy.fullName ?? req.fulfilledBy.email}`}
          </p>
          {req.fulfillmentNote && <p className="mt-1 italic text-muted-foreground">&ldquo;{req.fulfillmentNote}&rdquo;</p>}
        </div>
      )}
      {req.status === "REJECTED" && (
        <div className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs">
          <p className="font-medium text-destructive">
            Rejected {req.rejectedAt ? formatDate(req.rejectedAt) : ""}
            {req.rejectedBy && typeof req.rejectedBy === "object" && ` by ${req.rejectedBy.fullName ?? req.rejectedBy.email}`}
          </p>
          {req.rejectionReason && <p className="mt-1 italic text-muted-foreground">&ldquo;{req.rejectionReason}&rdquo;</p>}
          <p className="mt-1 text-muted-foreground">Gems refunded to user&apos;s balance.</p>
        </div>
      )}

      {/* Actions for PENDING */}
      {req.status === "PENDING" && (
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <RejectButton adminId={adminId} requestId={req._id} />
          <FulfillButton
            adminId={adminId}
            requestId={req._id}
            amount={req.gemsAmount}
            value={value}
            flag={req.isFlagged ? req.flagReason || "No reason recorded" : ""}
            email={req.recipientEmail}
            methodLabel={methodLabel}
          />
        </div>
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: AdminRedemptionRequest["status"] }) {
  const map = {
    PENDING:   { v: "secondary" as const, label: "Pending" },
    FULFILLED: { v: "default" as const,   label: "Fulfilled" },
    REJECTED:  { v: "destructive" as const, label: "Rejected" },
  };
  return <Badge variant={map[status].v} className="text-[10px]">{map[status].label}</Badge>;
}

// ─── Fulfill action ──────────────────────────────────────────────────────────
function FulfillButton({
  adminId, requestId, amount, value, flag, email, methodLabel,
}: { adminId: string; requestId: string; amount: number; value: string; flag: string; email: string; methodLabel: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [checked, setChecked] = useState(false);

  const mutation = useMutation({
    mutationFn: () => adminApi.fulfillRedemption(adminId, requestId, { note: note.trim(), ...(flag ? { checked } : {}) }),
    onSuccess: () => {
      toast.success("Marked as fulfilled. Confirmation email sent to user.");
      setOpen(false);
      setNote("");
      qc.invalidateQueries({ queryKey: ["admin-redemptions"] });
      qc.invalidateQueries({ queryKey: ["admin-rewards"] });
    },
    onError: (err) =>
      toast.error(rewardError(err, "This could not be saved. Please try again.")),
  });

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button size="sm" className="gap-1.5">
          <CheckCircle2 className="size-3.5" />Mark fulfilled
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-5 shadow-xl">
          <Dialog.Title className="font-serif text-base font-semibold">Mark as fulfilled?</Dialog.Title>
          <Dialog.Description className="mt-1 text-xs text-muted-foreground">
            Confirm that you&apos;ve sent the {value} <b>{methodLabel}</b> to <b>{email}</b>. The user will receive a confirmation email.
          </Dialog.Description>
          <div className="mt-4 space-y-1.5">
            <label htmlFor={`note-${requestId}`} className="text-sm font-medium">Message to the member (optional)</label>
            <textarea
              id={`note-${requestId}`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: sent today, please check your spam folder too"
              maxLength={500}
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <p className="text-xs leading-5 text-muted-foreground">The member receives this text by email and sees it in the wallet. Do not write the card code here.</p>
          </div>
          {flag && (
            <label className="mt-4 flex cursor-pointer gap-3 rounded-lg border border-warning/30 bg-warning/10 p-3 text-sm">
              <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-(--primary)" />
              <span><b className="font-semibold">I have checked this account.</b><span className="block">{flag}</span></span>
            </label>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="outline" size="sm" disabled={mutation.isPending}>Cancel</Button>
            </Dialog.Close>
            <Button size="sm" className="gap-1.5" onClick={() => mutation.mutate()} disabled={Boolean(flag) && !checked} busy={mutation.isPending} busyLabel="Confirming…">
              <CheckCircle2 className="size-3.5" />
              Confirm, {amount} gems sent
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ─── Reject action ───────────────────────────────────────────────────────────
function RejectButton({ adminId, requestId }: { adminId: string; requestId: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  const mutation = useMutation({
    mutationFn: () => adminApi.rejectRedemption(adminId, requestId, { reason: reason.trim() }),
    onSuccess: () => {
      toast.success("Request rejected. Gems refunded.");
      setOpen(false);
      setReason("");
      qc.invalidateQueries({ queryKey: ["admin-redemptions"] });
      qc.invalidateQueries({ queryKey: ["admin-rewards"] });
    },
    onError: (err) =>
      toast.error(rewardError(err, "This could not be saved. Please try again.")),
  });

  const tooShort = reason.trim().length < 5;

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button size="sm" variant="outline" className="gap-1.5">
          <XCircle className="size-3.5" />Reject
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-5 shadow-xl">
          <Dialog.Title className="font-serif text-base font-semibold">Reject this request?</Dialog.Title>
          <Dialog.Description className="mt-1 text-xs text-muted-foreground">
            Gems will be refunded to the user&apos;s balance and they&apos;ll receive an email with your reason.
          </Dialog.Description>
          <div className="mt-4 space-y-1.5">
            <label htmlFor={`reason-${requestId}`} className="text-sm font-medium">Reason, shown to the member</label>
            <textarea
              id={`reason-${requestId}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Suspicious activity detected on the account"
              maxLength={500}
              rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            {tooShort && (
              <p className="flex items-center gap-1 text-[11px] text-destructive">
                <AlertCircle className="size-2.5" />Please provide at least 5 characters of context.
              </p>
            )}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="outline" size="sm" disabled={mutation.isPending}>Cancel</Button>
            </Dialog.Close>
            <Button
              size="sm"
              variant="destructive"
              className="gap-1.5"
              disabled={mutation.isPending || tooShort}
              onClick={() => mutation.mutate()}
 busy={mutation.isPending} busyLabel="Rejecting…">
              <XCircle className="size-3.5" />
              Reject &amp; refund
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
