"use client";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { referrals, type Referral } from "@/lib/api/referrals";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiMessage } from "@/lib/api/content";
import { formatDate } from "@/lib/utils/html";
import Link from "@/components/ui/link";
import { LoadError } from "@/components/ui/load-error";
import { Panel, Empty } from "./kit";

export function ReferralQueue({ admin }: { admin: string }) {
  const [page, go] = useState(1),
    [state, filter] = useState("pending");
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ["referrals", admin, state, page],
    queryFn: () => referrals.list(state, page),
    staleTime: 60000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const { data } = query;
  const change = useMutation({
    mutationFn: ({ id, amount }: { id: string; amount?: number }) =>
      referrals.decide(id, amount ? "award" : "decline", amount),
    onSuccess: () => {
      toast.success("Decision recorded");
      if (data?.items.length === 1 && page > 1) go(page - 1);
      for (const key of ["referrals", "admin-gems-transactions", "user-gems-history", "member-referrals"])
        cache.invalidateQueries({ queryKey: [key] });
    },
    onError: (e) => toast.error(apiMessage(e)),
  });
  function decide(r: Referral, amount?: number) {
    if (amount !== undefined && (!Number.isSafeInteger(amount) || amount <= 0)) return;
    if (
      window.confirm(
        amount
          ? "Award " + amount + " gems to @" + r.from + "? This credits their balance immediately."
          : "Decline this referral? This decision is final.",
      )
    )
      change.mutate({ id: r.id, amount });
  }
  return (
    <Panel
      title="Writer referrals"
      aside={
        <Link href="/admin/rewards?tab=history" className="text-primary underline">
          Gems ledger
        </Link>
      }
    >
      <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
        Read the published blog and check that the two accounts belong to different people. Award only once. A
        credited reward cannot be undone from this screen.
      </p>
      <div className="mb-4 flex flex-wrap gap-1">
        {["pending", "awarded", "declined"].map((v) => (
          <button
            key={v}
            className="rounded-lg px-3 py-2 text-sm font-semibold capitalize aria-pressed:bg-primary/10 aria-pressed:text-primary"
            aria-pressed={state === v}
            onClick={() => {
              filter(v);
              go(1);
            }}
          >
            {v}
          </button>
        ))}
      </div>
      {query.isError ? (
        <LoadError query={query} what="referrals" />
      ) : !data ? (
        <p role="status">Loading referrals…</p>
      ) : (
        <>
          {!data.total && <Empty>No {state} invitations.</Empty>}
          <ul className="divide-y divide-border">
            {data.items.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 py-4 text-sm">
                <div className="min-w-0 flex-1 basis-60 wrap-anywhere">
                  <b>
                    {r.from ? "@" + r.from : "Unavailable member"} invited{" "}
                    {r.to ? "@" + r.to : "an unavailable member"}
                  </b>
                  <p className="my-1 text-xs text-muted-foreground">
                    {formatDate(r.date)} · {r.amount ? r.amount + " gems" : state}
                  </p>
                  {r.blog ? (
                    <Link
                      href={"/blogs/" + encodeURIComponent(r.blog.slug)}
                      prefetch={false}
                      className="text-primary underline"
                    >
                      {r.blog.title}
                    </Link>
                  ) : (
                    state === "pending" && <p>Waiting for a public blog</p>
                  )}
                </div>
                {state === "pending" && (
                  <div className="flex flex-wrap items-center gap-2">
                    {r.from && r.to && r.blog && (
                      <form
                        className="flex flex-wrap gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          decide(r, Number(new FormData(e.currentTarget).get("amount")));
                        }}
                      >
                        <Input
                          aria-label={"Gems for " + r.from}
                          className="w-24"
                          type="number"
                          name="amount"
                          required
                          min={data.min}
                          max={data.max}
                          placeholder={data.min + "–" + data.max}
                        />
                        <Button disabled={change.isPending}>Award gems</Button>
                      </form>
                    )}
                    <Button variant="outline" disabled={change.isPending} onClick={() => decide(r)}>
                      Decline
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {data.pages > 1 && (
            <div className="flex items-center gap-3">
              <Button size="sm" disabled={page === 1} onClick={() => go(page - 1)}>
                Previous
              </Button>
              {page}/{data.pages}
              <Button size="sm" disabled={page >= data.pages} onClick={() => go(page + 1)}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
