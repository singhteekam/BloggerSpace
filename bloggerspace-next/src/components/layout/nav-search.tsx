"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search, X } from "lucide-react";
import { UI } from "@/lib/constants/terms";
import { cn } from "@/lib/utils/cn";

/** One field at every width. On /blogs the listing owns search and filters. */
export function NavSearch() {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const focusInput = useCallback((node: HTMLInputElement | null) => {
    if (open) node?.focus();
  }, [open]);
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  return (
    <div
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) close();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="inline-flex size-10 items-center justify-center rounded-lg hover:bg-muted lg:hidden"
        aria-label={open ? "Close search" : UI.search}
        aria-controls="site-search"
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        {open ? <X className="size-5" /> : <Search className="size-5" />}
      </button>
      <form
        id="site-search"
        role="search"
        action="/blogs"
        className={cn(
          "max-lg:absolute max-lg:inset-x-0 max-lg:top-full max-lg:border-b max-lg:bg-background max-lg:p-4 max-lg:shadow-md",
          !open && "max-lg:hidden",
        )}
        onSubmit={(event) => {
          event.preventDefault();
          const q = String(new FormData(event.currentTarget).get("q") ?? "").trim();
          if (!q) return;
          setOpen(false);
          router.push("/blogs?" + new URLSearchParams({ q }));
        }}
      >
        <div className="mx-auto flex max-w-xl items-center rounded-full border border-border bg-muted pl-4 text-muted-foreground focus-within:ring-2 focus-within:ring-ring lg:w-48 xl:w-56">
          <Search aria-hidden="true" className="mr-2 size-4 shrink-0" />
          <input
            ref={focusInput}
            name="q" type="search" enterKeyHint="search" required maxLength={100}
            placeholder={UI.search} aria-label={UI.search}
            className="h-11 min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground lg:h-10 lg:text-sm"
          />
          <button type="submit" onMouseDown={(event) => event.preventDefault()} aria-label="Submit search" className="grid size-10 place-items-center rounded-full text-primary hover:bg-primary/10"><ArrowRight className="size-4" /></button>
        </div>
      </form>
    </div>
  );
}
