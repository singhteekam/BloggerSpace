"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { onNavigationStarted } from "@/lib/nav-progress";

/** Path and query, written the same way for an address and for the page on screen. */
const place = (url: string) => {
  const u = new URL(url, window.location.href);
  return decodeURI(u.pathname) + "?" + u.searchParams.toString();
};

function Bar() {
  const page = usePathname() + "?" + useSearchParams().toString();
  const [from, setFrom] = useState<string | null>(null);

  useEffect(() => {
    let show = 0;
    let giveUp = 0;
    const off = onNavigationStarted((url) => {
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
      if (place(url) === place(page)) return;
      // A page that is ready at once never shows the bar.
      show = window.setTimeout(() => setFrom(page), 150);
      // A redirect back to this page changes nothing we could watch.
      giveUp = window.setTimeout(() => setFrom(null), 15_000);
    });
    return () => {
      off();
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
      setFrom(null);
    };
  }, [page]);

  return from === page ? <div role="progressbar" aria-label="Loading the page" className="nav-progress" /> : null;
}

/** A thin line at the top while the next page is on its way. The current page stays in view. */
export function NavProgress() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
