"use client";

import { useIsFetching, useIsMutating } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { LogoRing } from "@/components/ui/spinner";
import { onNavigationStarted } from "@/lib/nav-progress";

/** Something quicker than this needs no loader. */
const WAIT = 180;
/** Once it is on the screen it stays long enough to be read, so it never flashes. */
const STAY = 350;
/** A cancelled change of page may never report back. */
const GIVE_UP = 15_000;

// Ignore URL fragments and passive updates to an already readable page.
const place = (url: string) => {
  const u = new URL(url, window.location.href);
  return u.pathname + "?" + u.searchParams.toString();
};

function openingLabel(url: string) {
  const path = new URL(url, window.location.href).pathname;
  if (path === "/gems" || path.startsWith("/admin/rewards")) return "Loading rewards…";
  if (path === "/blogs" || path === "/adminblogs") return "Loading blogs…";
  if (/^\/(bloggerspace|admin|reviewer)\b/.test(path)) return "Loading your dashboard…";
  return "Opening page…";
}

/** Pages behind a sign-in start empty. Public pages arrive complete and load extras quietly. */
const startsEmpty = (path: string) => /^\/(bloggerspace|admin|reviewer)\//.test(path);

/** Turns a raw state into one without flicker: late to appear, steady once visible. */
function useSteady(label: string | null) {
  const [shown, setShown] = useState<{ label: string; at: number } | null>(null);
  useEffect(() => {
    if (label === (shown?.label ?? null)) return;
    const wait = !label ? Math.max(0, STAY - (Date.now() - (shown?.at ?? 0))) : shown ? 0 : WAIT;
    const timer = window.setTimeout(() => setShown(label ? { label, at: shown?.at ?? Date.now() } : null), wait);
    return () => window.clearTimeout(timer);
  }, [label, shown]);
  return shown?.label ?? null;
}

function Activity() {
  const path = usePathname();
  const page = path + "?" + useSearchParams().toString();
  const [going, setGoing] = useState<{ from: string; to: string } | null>(null);
  const [settled, setSettled] = useState("");
  const fetching = useIsFetching({ type: "active", predicate: (q) => q.state.data === undefined && q.state.fetchStatus === "fetching" });
  const saving = useIsMutating({ predicate: (m) => m.options.meta?.saving === true && m.state.status === "pending" && !m.state.isPaused }) > 0;

  useEffect(() => {
    let show = 0;
    let timeout = 0;
    const reset = () => {
      window.clearTimeout(show);
      window.clearTimeout(timeout);
      setGoing(null);
    };
    const off = onNavigationStarted((url) => {
      if (place(url) === place(page)) return reset();
      window.clearTimeout(show);
      window.clearTimeout(timeout);
      // Leave the router transition so React paints the indicator before the route resolves.
      show = window.setTimeout(() => setGoing({ from: page, to: url }), 0);
      timeout = window.setTimeout(reset, GIVE_UP);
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

  // Only the first load of a page counts. Refreshes, tabs and typing later on have their own signs.
  const loading = startsEmpty(path) && settled !== path && fetching > 0;
  useEffect(() => {
    if (!loading) return;
    const done = () => setSettled(path);
    const timer = window.setTimeout(done, GIVE_UP);
    window.addEventListener("offline", done);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("offline", done);
      done();
    };
  }, [loading, path]);

  const label = useSteady(
    going?.from === page ? openingLabel(going.to) : saving ? "Saving changes…" : loading ? openingLabel(path) : null,
  );
  if (!label) return null;
  return (
    <div className="bs-activity" role="status" aria-live="polite" aria-atomic="true">
      <div aria-hidden="true" className="nav-progress" />
      <div className="bs-activity-card">
        <LogoRing className="size-16" />
        <span>{label}</span>
      </div>
    </div>
  );
}

/** The one loader of the site. It sits in the middle, never takes clicks and never stays for good. */
export function NavProgress() {
  return <Suspense fallback={null}><Activity /></Suspense>;
}
