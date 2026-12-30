"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { SearchField, remember } from "@/components/blog/search-field";
import { UI } from "@/lib/constants/terms";
import { cn } from "@/lib/utils/cn";

/** One field at every width. On /blogs the listing owns search and filters. */
export function NavSearch() {
  const [value, change] = useState("");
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
  const submit = (term: string) => {
    const q = term.trim();
    if (!q) return;
    remember(q);
    setOpen(false);
    router.push("/blogs?" + new URLSearchParams({ q }));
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
          submit(value);
        }}
      >
        <SearchField key={String(open)} nav inputRef={focusInput} value={value} change={change} submit={submit} onPicked={() => setOpen(false)} />
      </form>
    </div>
  );
}
