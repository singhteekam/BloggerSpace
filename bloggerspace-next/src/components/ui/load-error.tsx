"use client";

import { RotateCw, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

type Query = { data: unknown; isError: boolean; fetchStatus: "fetching" | "paused" | "idle"; refetch: () => unknown };

/** Nothing to show: the request failed, or it waits for the connection. Neither means "empty". */
export const loadFailed = (query: Pick<Query, "data" | "isError" | "fetchStatus">) =>
  query.data === undefined && (query.isError || query.fetchStatus === "paused");

export function LoadError({ query, what, className }: { query: Query; what: string; className?: string }) {
  const offline = query.fetchStatus === "paused";
  return (
    <div role="alert" className={cn("rounded-xl border border-border bg-card px-4 py-8 text-center", className)}>
      {offline && <WifiOff aria-hidden="true" className="mx-auto mb-2 size-5 text-muted-foreground" />}
      <p className="text-sm font-medium">{offline ? "You are offline" : `Could not load ${what}`}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        {offline ? "It loads by itself when the connection returns." : "Check your connection and try again."}
      </p>
      {!offline && (
        <Button size="sm" variant="outline" className="mt-4" onClick={() => void query.refetch()}>
          <RotateCw /> Retry
        </Button>
      )}
    </div>
  );
}

/** For pages that fetch by hand: without the blog there is no empty editor to type over it. */
export function PageLoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <LoadError query={{ data: undefined, isError: true, fetchStatus: "idle", refetch: onRetry }} what={what} />
    </main>
  );
}
