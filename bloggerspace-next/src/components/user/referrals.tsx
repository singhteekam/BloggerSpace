"use client";
import { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Users, Share2, ArrowRight, Gift } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/auth-context";
import { Button } from "@/components/ui/button";
import Link from "@/components/ui/link";
import { Input } from "@/components/ui/input";
import { referrals, type Rewards } from "@/lib/api/referrals";
import { apiMessage } from "@/lib/api/content";
import { formatDate } from "@/lib/utils/html";
import { LoadError } from "@/components/ui/load-error";

import { useRouter } from "next/navigation";
import { pendingInvite, rememberInvite as remember, validInvite } from "@/lib/auth/invitation";
const stateLabels = {
  pending: "Waiting for a published blog",
  review: "Awaiting admin review",
  awarded: "Awarded",
  declined: "Not eligible · declined by admin",
};
export function Referrals() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const [code, setCode] = useState("");
  useEffect(() => {
    const load = () => {
      if (isLoading) return;
      const raw = location.hash.startsWith("#invite-") ? location.hash.slice(8).toLowerCase() : "";
      const linked = validInvite(raw) ? raw : "";
      if (linked && !user) {
        router.replace("/signup#ref=" + linked);
        return;
      }
      setCode(linked || pendingInvite());
      if (linked || location.hash === "#refer") document.getElementById("refer")?.scrollIntoView();
    };
    queueMicrotask(load);
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, [router, user, isLoading]);
  return (
    <section id="refer" className="mb-8 scroll-mt-24 overflow-hidden rounded-2xl border border-primary/25 bg-card">
      <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[1fr_1.3fr]">
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-bold tracking-wide text-primary">
            <Users className="size-4" />
            WRITER INVITATIONS
          </div>
          <h2 className="font-serif text-2xl font-semibold">Refer &amp; Earn</h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
            Know someone with a story to tell? Invite a new writer. When their first blog goes live, an admin can
            award you gems.
          </p>
          <ol className="mt-5 space-y-3 text-sm">
            {[
              "Share your personal invite link.",
              "They sign up, verify and accept within 7 days, before publishing.",
              "We check their published work and review your referral.",
            ].map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            One invitation per new account. Rewards are discretionary. No gems for clicks, ad views, signups alone
            or inviting yourself.
          </p>
        </div>
        <div className="min-w-0 rounded-xl bg-muted/60 p-4 sm:p-5">
          {isLoading ? (
            <p role="status">Opening rewards…</p>
          ) : !user ? (
            <div className="flex h-full flex-col items-start justify-center gap-3">
              <Gift className="size-7 text-primary" />
              <h3 className="font-semibold">
                {code ? "You’ve been invited to write" : "Invite your first writer"}
              </h3>
              <p className="text-sm leading-6">
                {code
                  ? "Create your account, then come back here to accept. Your invite code is saved in this tab when you continue."
                  : "Sign in to get a shareable link and check referral rewards."}
              </p>
              {code && <code className="break-all text-xs">{code}</code>}
              <div className="flex flex-wrap gap-2">
                <Button asChild>
                  <Link href="/signup" onClick={() => remember(code)}>
                    Create account <ArrowRight />
                  </Link>
                </Button>
                <Button variant="outline" asChild>
                  <Link href="/login" onClick={() => remember(code)}>
                    Sign in
                  </Link>
                </Button>
              </div>
            </div>
          ) : user.role === "Admin" ? (
            <Button asChild>
              <Link href="/admin/rewards?tab=referrals">Review referrals</Link>
            </Button>
          ) : (
            <Member key={user._id} id={user._id} code={code} setCode={setCode} />
          )}
        </div>
      </div>
    </section>
  );
}
function Member({ id, code, setCode }: { id: string; code: string; setCode: (v: string) => void }) {
  const [page, go] = useState(1);
  const qc = useQueryClient(),
    cache = ["member-referrals", id],
    queryKey = [...cache, page];
  const query = useQuery({
    queryKey,
    queryFn: () => referrals.mine(page),
    staleTime: 300000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const issue = useMutation({
    mutationFn: referrals.link,
    onSuccess: ({ code, alias }) => {
      qc.setQueriesData<Rewards>({ queryKey: cache }, (old) => old && { ...old, code, alias });
    },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const clear = () => {
    setCode("");
    remember("");
    if (location.hash.startsWith("#invite-")) history.replaceState(history.state, "", "#refer");
  };
  const claim = useMutation({
    mutationFn: referrals.claim,
    onSuccess: () => {
      clear();
      toast.success("Invitation accepted");
      qc.setQueriesData<Rewards>(
        { queryKey: cache },
        (old) => old && { ...old, claimed: true, eligibility: "claimed", canClaim: false },
      );
    },
  });
  if (query.isError) return <LoadError query={query} what="your referrals" />;
  const data = query.data;
  if (!data) return <p role="status">Loading referrals…</p>;
  const url = data.alias ? location.origin + "/signup#ref=" + data.alias : "";
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Select and copy the link below.");
    }
  }
  return (
    <div className="space-y-4 text-sm">
      {data.canClaim && (
        <details open={!!code} className="rounded-lg border border-border bg-card p-3">
          <summary className="cursor-pointer font-semibold">Have an invite code?</summary>
          <p className="my-2 text-xs leading-5">
            Only accept a code from the person who invited you. They’ll see the date and status, without your name.
            This choice is final.
          </p>
          <Input
            aria-label="Invite code"
            value={code}
            onChange={(e) => {
              claim.reset();
              setCode(e.target.value.trim().toLowerCase());
            }}
            autoComplete="off"
            maxLength={25}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            <Button disabled={!validInvite(code) || claim.isPending} onClick={() => claim.mutate(code)}>
              Accept invite
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                claim.reset();
                clear();
              }}
            >
              Clear
            </Button>
          </div>
          {claim.isError && (
            <p role="alert" className="text-destructive">
              {apiMessage(claim.error)}
            </p>
          )}
        </details>
      )}
      {!data.canClaim && (
        <div role="status" className="rounded-lg border bg-card p-3 text-sm">
          <p className="font-semibold">
            {data.eligibility === "claimed" ? "Invitation accepted" : "Not eligible to accept an invitation"}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {data.eligibility === "claimed"
              ? "Only one invitation is allowed per account."
              : data.eligibility === "declined"
                ? "Admin declined this referral. A second invitation cannot be accepted."
                : data.eligibility === "published"
                  ? "You already have a published or archived blog."
                  : "The 7-day signup window has closed."}{" "}
            You can still invite other writers.
          </p>
          {code && (
            <button className="mt-1 underline" onClick={clear}>
              Clear code
            </button>
          )}
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-2">
        <b>{data.total} accepted</b>
        <Link href="/bloggerspace/profile#balance" className="font-medium text-primary underline">
          {data.balance} gems in wallet
        </Link>
      </div>
      {url ? (
        <div className="space-y-2">
          <div className="rounded-lg border bg-card px-3 py-2">
            <p className="text-xs text-muted-foreground">Your invite code</p>
            <p className="mb-2 break-all font-semibold text-primary">{data.alias}</p>
            <textarea
              readOnly
              value={url}
              aria-label="Personal invite link"
              rows={2}
              className="block w-full resize-none break-all bg-transparent text-xs leading-5 focus-visible:outline-primary"
              onFocus={(e) => e.target.select()}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={copy}>
              <Copy />
              Copy link
            </Button>
            {typeof navigator.share === "function" && (
              <Button
                variant="outline"
                onClick={() => navigator.share({ title: "Write on BloggerSpace", url }).catch(() => {})}
              >
                <Share2 />
                Share
              </Button>
            )}
          </div>
        </div>
      ) : (
        <Button onClick={() => issue.mutate()} disabled={issue.isPending}>
          {data.code ? "Get my shorter invite link" : "Create my invite link"}
        </Button>
      )}
      <h3 className="border-t border-border pt-3 font-semibold">Referral activity</h3>
      {!data.total ? (
        <p className="text-muted-foreground">Your first accepted invitation will appear here.</p>
      ) : (
        <ul className="divide-y divide-border">
          {data.items.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
              <span>{formatDate(r.date)}</span>
              <span>
                {stateLabels[r.state]}
                {r.amount > 0 ? " · +" + r.amount + " gems" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {data.pages > 1 && (
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page === 1} onClick={() => go(page - 1)}>
            Previous
          </Button>
          {page}/{data.pages}
          <Button variant="outline" size="sm" disabled={page >= data.pages} onClick={() => go(page + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
