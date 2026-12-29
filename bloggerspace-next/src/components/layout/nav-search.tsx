"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Search, X } from "lucide-react";
import { UI } from "@/lib/constants/terms";

const button = "inline-flex size-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:w-52 lg:justify-start lg:gap-2.5 lg:border lg:border-input lg:px-3 lg:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Opens a search field under the header. A plain form, so it also works while the page is still loading. */
export function NavSearch() {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);
  return (
    <>
      <button type="button" className={button} aria-label={UI.search} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X className="size-5 lg:size-4" /> : <Search className="size-5 lg:size-4" />}<span className="max-lg:hidden">{UI.search}</span></button>
      {open && (
        <div className="absolute inset-x-0 top-full border-b border-border bg-background px-4 py-4 shadow-lg shadow-black/5 sm:px-6">
          <form action="/blogs" role="search" className="mx-auto flex max-w-2xl gap-2">
            <input ref={input} name="q" type="search" required maxLength={100} aria-label={UI.search} placeholder={UI.search} className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring" />
            <button type="submit" className="h-11 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground">Search</button>
          </form>
        </div>
      )}
    </>
  );
}
