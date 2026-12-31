"use client";

import { useIsFetching } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { onNavigationStarted } from "@/lib/nav-progress";

// Ignore URL fragments, prefetches and passive updates to an already readable blog.
const place = (url: string) => {
  const u = new URL(url, window.location.href);
  return u.pathname + "?" + u.searchParams.toString();
};
const quiet = new Set(["likeStatus", "savedSlugs", "public-profile-home"]);

function Activity() {
  const path = usePathname();
  const page = path + "?" + useSearchParams().toString();
  const [from, setFrom] = useState<string | null>(null);
  const waiting = useIsFetching({
    type: "active",
    predicate: (q) => q.state.data === undefined && !quiet.has(String(q.queryKey[0])) &&
      !(path.startsWith("/blogs/") && q.queryKey[0] === "userinfo"),
  });

  useEffect(() => {
    let show = 0;
    let timeout = 0;
    const reset = () => {
      window.clearTimeout(show);
      window.clearTimeout(timeout);
      setFrom(null);
    };
    const off = onNavigationStarted((url) => {
      if (place(url) === place(page)) return reset();
      window.clearTimeout(show);
      window.clearTimeout(timeout);
      // Leave the router transition so React paints the indicator before the route resolves.
      show = window.setTimeout(() => setFrom(page), 0);
      // A canceled transition or redirect back to the same URL may never commit.
      timeout = window.setTimeout(reset, 15000);
    });
    window.addEventListener("pageshow", reset);
    window.addEventListener("offline", reset);
    return () => {
      off();
      window.removeEventListener("pageshow", reset);
      window.removeEventListener("offline", reset);
      reset();
    };
  }, [page]);

  const navigating = from === page;
  if (!navigating && !waiting) return null;
  return (
    <div className="bs-activity" role="status" aria-live="polite" aria-atomic="true">
      <div aria-hidden="true" className="nav-progress" />
      <div className="bs-activity-pill">
        <span className="relative grid size-10 shrink-0 place-items-center text-primary" aria-hidden="true">
          <Spinner size="lg" className="absolute" />
          <span className="font-serif text-[11px] font-bold tracking-tight">BS</span>
        </span>
        <span>{navigating ? "Opening page…" : "Loading data…"}</span>
      </div>
    </div>
  );
}

export function NavProgress() {
  return <Suspense fallback={null}><Activity /></Suspense>;
}
