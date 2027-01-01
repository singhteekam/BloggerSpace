"use client";

import { useEffect, useState } from "react";
import Link from "@/components/ui/link";
import { forget, forgetAll, READING_CHANGED, readings, unfinished, type Reading } from "@/lib/reading/memory";

/**
 * Blogs this browser opened before. `known`: every public blog, when the list is complete, so that a
 * blog that is no longer public disappears from here too.
 */
export function ContinueReading({ known }: { known: string[] | null }) {
  const [list, setList] = useState<Reading[]>([]);
  useEffect(() => {
    const load = () => {
      const all = readings();
      const gone = known ? all.filter((r) => !known.includes(r.slug)) : [];
      if (gone.length) return gone.forEach((r) => forget(r.slug)); // each call reports back here
      setList(all);
    };
    const first = window.setTimeout(load, 0);
    window.addEventListener(READING_CHANGED, load);
    window.addEventListener("storage", load);
    return () => { window.clearTimeout(first); window.removeEventListener(READING_CHANGED, load); window.removeEventListener("storage", load); };
  }, [known]);

  const open = list.filter(unfinished).slice(0, 3);
  const recent = list.filter((r) => !open.includes(r)).slice(0, 4);
  if (!open.length && !recent.length) return null;
  const head = "font-serif text-[1.375rem] font-semibold leading-tight tracking-[-0.015em] sm:text-[1.625rem]";
  return (
    <section aria-label="Your reading" className="mx-auto max-w-6xl px-4 pt-9 sm:px-6 sm:pt-12">
      <div className="flex items-center justify-between gap-4">
        <h2 className={head}>{open.length ? "Continue Reading" : "Recently Viewed"}</h2>
        <button type="button" onClick={forgetAll} title="Removes this list from your device" className="min-h-11 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">Clear</button>
      </div>
      {open.length > 0 && (
        <ul className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {open.map((r) => (
            <li key={r.slug} className="group relative flex flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50">
              {r.category && <p className="text-xs font-semibold text-primary">{r.category}</p>}
              <Link href={`/blogs/${r.slug}#continue`} className="mt-1 line-clamp-2 wrap-anywhere font-serif text-[1.0625rem] font-semibold leading-snug underline-offset-4 after:absolute after:inset-0 after:content-[''] group-hover:underline">{r.title}</Link>
              <span className="mt-auto flex items-center gap-3 pt-3 text-xs font-medium text-muted-foreground">
                <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{ width: `${r.percent}%` }} /></span>
                {r.percent}% read
              </span>
            </li>
          ))}
        </ul>
      )}
      {recent.length > 0 && (
        <div className={open.length ? "mt-5" : "mt-1"}>
          {open.length > 0 && <h3 className="text-sm font-semibold text-muted-foreground">Recently viewed</h3>}
          <ul className="mt-1 grid gap-x-8 sm:grid-cols-2">
            {recent.map((r) => <li key={r.slug} className="border-b border-border"><Link href={`/blogs/${r.slug}`} className="block truncate py-3 text-[0.9375rem] font-medium underline-offset-4 hover:text-primary hover:underline">{r.title}</Link></li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
