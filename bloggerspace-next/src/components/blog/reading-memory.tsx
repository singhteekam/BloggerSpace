"use client";

import { ArrowDown, X } from "lucide-react";
import { useEffect, useState } from "react";
import { readings, remember, unfinished, type Reading } from "@/lib/reading/memory";

const TOP = 96; // below the sticky header
const body = () => document.getElementById("blog-body");

/** Back to the same section. If the blog was changed since, to the same share of the text. */
function restore(saved: Reading) {
  const text = body();
  if (!text) return;
  const box = text.getBoundingClientRect();
  const start = box.top + window.scrollY;
  const mark = saved.heading ? document.getElementById(saved.heading) : null;
  const same = mark && text.contains(mark) && (!saved.headingText || mark.textContent === saved.headingText);
  const top = same
    ? mark.getBoundingClientRect().top + window.scrollY + (saved.offset ?? 0) * box.height
    : start + (saved.percent / 100) * box.height - window.innerHeight;
  window.scrollTo({ top: Math.max(0, top - TOP), behavior: "instant" });
}

/** Remembers the place in this blog on this device and offers it at the next visit. */
export function ReadingMemory({ slug, title, category }: { slug: string; title: string; category: string }) {
  const [offer, setOffer] = useState<Reading | null>(null);

  useEffect(() => {
    const saved = readings().find((r) => r.slug === slug);
    const wanted = window.location.hash === "#continue";
    let farthest = 0;
    let timer = 0;
    const frame = requestAnimationFrame(() => {
      if (saved && unfinished(saved)) {
        if (wanted) restore(saved);
        else if (!window.location.hash && window.scrollY < 200) setOffer(saved);
      }
      if (wanted) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    });

    const save = () => {
      window.clearTimeout(timer);
      timer = 0;
      const text = body();
      if (!text) return;
      const box = text.getBoundingClientRect();
      if (box.height < 1) return;
      const percent = Math.round(Math.min(100, Math.max(0, ((window.innerHeight - box.top) / box.height) * 100)));
      // A look at the title is no reading, and the first screen of a short blog does not count as progress.
      if (window.scrollY < 150) return;
      farthest = Math.max(farthest, percent);
      let heading: Element | undefined;
      for (const h of text.querySelectorAll("h2[id], h3[id]")) {
        if (h.getBoundingClientRect().top > TOP + 8) break;
        heading = h;
      }
      remember({
        slug, title, category, at: Date.now(),
        // Finished stays finished, also when somebody scrolls back up to check something.
        percent: farthest >= 93 ? 100 : percent,
        ...(heading ? { heading: heading.id, headingText: (heading.textContent ?? "").slice(0, 160), offset: (TOP - heading.getBoundingClientRect().top) / box.height } : {}),
      });
    };
    // At most one local write every two seconds while scrolling.
    const later = () => { timer ||= window.setTimeout(save, 2000); };
    const leaving = () => { if (timer) save(); };
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("pagehide", leaving);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      window.removeEventListener("scroll", later);
      window.removeEventListener("pagehide", leaving);
    };
  }, [slug, title, category]);

  // The offer leaves by itself as soon as the reader has decided to start from the top.
  useEffect(() => {
    if (!offer) return;
    const gone = () => { if (window.scrollY > 500) setOffer(null); };
    window.addEventListener("scroll", gone, { passive: true });
    return () => window.removeEventListener("scroll", gone);
  }, [offer]);

  if (!offer) return null;
  return (
    <div className="invite-in fixed inset-x-0 bottom-3 z-40 mx-auto flex w-max max-w-[calc(100vw-8.5rem)] items-center rounded-full border border-primary/30 bg-card shadow-lg sm:bottom-5">
      <button type="button" onClick={() => { restore(offer); setOffer(null); }} className="flex min-h-11 min-w-0 items-center gap-2 rounded-full pl-4 pr-1 text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowDown aria-hidden="true" className="size-4 shrink-0" />
        <span className="truncate">Resume at {offer.percent}%</span>
      </button>
      <button type="button" aria-label="Start from the beginning" onClick={() => setOffer(null)} className="grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" /></button>
    </div>
  );
}
