"use client";

import { Spinner } from "@/components/ui/spinner";

import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Clock3, Layers, Search, X } from "lucide-react";
import { UI } from "@/lib/constants/terms";
import { suggest, type Catalogue } from "@/lib/blogs/search";
import { BlogCover } from "./blog-cover";
import { cn } from "@/lib/utils/cn";

let cached: Promise<Catalogue> | undefined;
let expires = 0;
function catalogue() {
  if (!cached || Date.now() > expires) {
    expires = Date.now() + 60000;
    cached = fetch("/api/blog-index", { credentials: "omit" }).then(async response => {
      if (!response.ok) throw new Error("Unavailable");
      return response.json() as Promise<Catalogue>;
    });
  }
  return cached;
}

const recentKey = "bs-search-v1";
function historyTerms(): string[] {
  try {
    const terms = JSON.parse(sessionStorage.getItem(recentKey) || "[]");
    return Array.isArray(terms) ? terms.filter(q => typeof q === "string").slice(0, 4) : [];
  } catch { return []; }
}
export function remember(term: string) {
  const q = term.trim();
  if (q) try {
    sessionStorage.setItem(recentKey, JSON.stringify([q, ...historyTerms().filter(t => t.toLowerCase() !== q.toLowerCase())].slice(0, 4)));
  } catch { /* Storage is optional. */ }
}
function highlight(text: string, term: string) {
  const i = text.toLowerCase().indexOf(term.toLowerCase());
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark className="rounded-sm bg-primary/15 font-bold text-inherit">{text.slice(i, i + term.length)}</mark>{text.slice(i + term.length)}</>;
}

type Props = {
  value: string; change: (q: string) => void; submit: (q: string) => void;
  inputRef?: (node: HTMLInputElement | null) => void; onClear?: () => void; onPicked?: () => void;
  nav?: boolean; categories?: string[]; tags?: string[]; titleOnly?: boolean;
};

export function SearchField({ value, change, submit, inputRef, onClear, onPicked, nav, categories = [], tags = [], titleOnly = false }: Props) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement | null>(null);
  const bindInput = useCallback((node: HTMLInputElement | null) => {
    input.current = node;
    inputRef?.(node);
  }, [inputRef]);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState<Catalogue | null>();
  const [recent, setRecent] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const q = value.trim();
  const show = (term: string) => {
    setActive(-1);
    setOpen(true);
    setRecent(historyTerms());
    if (term.trim()) catalogue().then(setIndex, () => setIndex(null));
  };
  const close = () => { setOpen(false); setActive(-1); };
  const go = (url: string) => { remember(q); close(); onPicked?.(); router.push(url); };
  const options: { label: ReactNode; pick: () => void; footer?: boolean }[] = [];
  let note = "";
  if (open && !q) {
    for (const term of recent) options.push({
      label: <><Clock3 className="size-4 shrink-0 text-muted-foreground" /><span className="truncate">{term}</span></>,
      pick: () => { change(term); show(term); },
    });
    if (recent.length) options.push({ label: "Clear recent searches", footer: true, pick: () => {
      try { sessionStorage.removeItem(recentKey); } catch { /* optional */ }
      setRecent([]); close();
    } });
  } else if (open) {
    const result = index && suggest(index.rows, q, categories, tags, titleOnly);
    const count = result?.hits.length ?? 0;
    const category = result?.category;
    if (category) options.push({
      label: <><Layers className="size-4" /><span className="font-semibold">{highlight(category, q)}</span><span className="ml-auto text-xs text-muted-foreground">Category</span></>,
      pick: () => go("/blogs?" + new URLSearchParams({ category })),
    });
    for (const blog of result?.hits.slice(0, 5) ?? []) options.push({
      label: <>
        <BlogCover blog={blog} className="h-10 w-14 shrink-0 rounded-md" />
        <span className="min-w-0">
          <span className="block truncate text-xs font-medium text-primary">{highlight(blog.category, q)}</span>
          <span className="line-clamp-2 wrap-anywhere font-medium leading-snug">{highlight(blog.title, q)}</span>
        </span>
      </>,
      pick: () => go("/blogs/" + encodeURIComponent(blog.slug)),
    });
    if (index === undefined) note = "Finding blogs…";
    else if (index === null || index.truncated) note = count ? "" : "Search all blogs for more results.";
    else if (!count) note = "No matches. Try a different title, category or tag.";
    const label = count && !index?.truncated ? `View all ${count} matching ${count === 1 ? "blog" : "blogs"}` : "Search all blogs";
    options.push({ footer: true, label: <>{label}<ArrowRight className="ml-auto size-4" /></>, pick: () => { close(); submit(q); } });
  }
  const visible = open && options.length > 0;
  return (
    <div className={cn("relative flex min-w-0 items-center border border-input focus-within:ring-2 focus-within:ring-ring",
      nav ? "mx-auto h-11 max-w-xl rounded-full bg-muted pl-4 lg:h-10 lg:w-48 xl:w-56" : "h-11 rounded-xl bg-background px-3.5 max-md:col-span-2")}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}>
      <Search aria-hidden className="mr-2 size-4 shrink-0 text-muted-foreground" />
      <input name="q" type="search" role="combobox" aria-autocomplete="list" aria-controls={visible ? id : undefined}
        aria-expanded={visible} aria-activedescendant={visible && options[active] ? id + active : undefined}
        aria-label={UI.search} placeholder={nav ? UI.search : "Title, category or tag"}
        autoComplete="off" enterKeyHint="search" maxLength={100} required={nav}
        ref={bindInput}
        onFocus={() => show(value)} onClick={() => { if (!open) show(value); }}
        value={value} onChange={e => { change(e.target.value); if (!open || !index) show(e.target.value); setActive(-1); }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && visible) { e.preventDefault(); e.stopPropagation(); close(); }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!visible) return show(value);
            const next = e.key === "ArrowDown" ? (active + 1) % options.length : (active <= 0 ? options.length : active) - 1;
            setActive(next);
            document.getElementById(id + next)?.scrollIntoView({ block: "nearest" });
          }
          if (e.key === "Enter") {
            if (visible && options[active]) { e.preventDefault(); options[active].pick(); }
            else close();
          }
        }}
        className={cn("h-full min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden", nav && "lg:text-sm")} />
      {value && <button type="button" aria-label="Clear search" className={cn("grid size-9 shrink-0 place-items-center text-muted-foreground hover:text-foreground", !nav && "-mr-3")}
        onMouseDown={e => e.preventDefault()} onClick={() => { change(""); input.current?.focus(); show(""); onClear?.(); }}><X className="size-4" /></button>}
      {nav && <button type="submit" aria-label="Submit search" className="grid size-10 shrink-0 place-items-center rounded-full text-primary hover:bg-primary/10"><ArrowRight className="size-4" /></button>}
      {visible && <div className={cn("absolute top-full z-[60] mt-2 max-h-[min(55dvh,30rem)] overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card text-left text-sm text-foreground shadow-xl",
        nav ? "inset-x-0 lg:left-auto lg:w-[25rem]" : "inset-x-0")} onMouseDown={e => e.preventDefault()}>
        {note && <p role="status" className="flex items-center gap-2 px-4 py-3 text-muted-foreground">{index === undefined && <Spinner className="text-primary" />}{note}</p>}
        <ul id={id} role="listbox" aria-label={q ? "Matching blogs" : "Recent searches"}>
          {options.map((option, i) => <li key={i} id={id + i} role="option" aria-selected={active === i}
            className={cn("flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-muted aria-selected:bg-primary/10", option.footer && "sticky bottom-0 border-t border-border bg-card font-semibold text-primary")}
            onClick={option.pick}>{option.label}</li>)}
        </ul>
      </div>}
    </div>
  );
}
