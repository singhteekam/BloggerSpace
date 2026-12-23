"use client";

import { useState } from "react";
import { BookmarkPlus, Columns3, SlidersHorizontal, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useStored } from "@/hooks/use-stored";
import type { Filters } from "@/lib/api/content";

export const COLUMNS = [["editorial", "Editorial"], ["label", "Label"], ["score", "Score"], ["words", "Words"], ["views", "Views"], ["issues", "Issues"], ["action", "Suggested action"], ["created", "Published"], ["reviewed", "Reviewed"]] as const;
export type ColumnKey = (typeof COLUMNS)[number][0];
export const DEFAULT_COLUMNS: ColumnKey[] = ["editorial", "label", "words", "views", "issues", "created"];

export function ColumnPicker({ value, onChange }: { value: ColumnKey[]; onChange: (v: ColumnKey[]) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="ghost" size="sm" className="hidden px-3 lg:inline-flex"><Columns3 /> Columns</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-52 space-y-1 p-3">
        {COLUMNS.map(([k, l]) => <label key={k} className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" className="size-4 accent-primary" checked={value.includes(k)} onChange={(e) => onChange(e.target.checked ? COLUMNS.map(([c]) => c).filter((c) => c === k || value.includes(c)) : value.filter((c) => c !== k))} />{l}</label>)}
      </PopoverContent>
    </Popover>
  );
}

const RANGES = [["wordsMin", "Words from", "number"], ["wordsMax", "Words to", "number"], ["viewsMin", "Views from", "number"], ["viewsMax", "Views to", "number"], ["since", "Published from", "date"], ["until", "Published to", "date"]] as const;
export const RANGE_KEYS = RANGES.map(([k]) => k);

export function MoreFilters({ filters, onApply }: { filters: Filters; onApply: (f: Partial<Filters>) => void }) {
  const [open, setOpen] = useState(false);
  const active = RANGE_KEYS.filter((k) => filters[k]).length;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button variant={active ? "secondary" : "ghost"} size="sm" className="px-3"><SlidersHorizontal /> Words, views, date{active ? ` (${active})` : ""}</Button></PopoverTrigger>
      <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))] p-4">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); onApply(Object.fromEntries(RANGE_KEYS.map((k) => [k, String(d.get(k) ?? "")]))); setOpen(false); }}>
          <div className="grid grid-cols-2 gap-3">{RANGES.map(([k, l, type]) => <label key={k} className="space-y-1 text-xs font-medium">{l}<Input name={k} type={type} min={type === "number" ? 0 : undefined} defaultValue={filters[k] ?? ""} className="h-9 rounded-lg px-2 text-sm" /></label>)}</div>
          <Button size="sm" className="w-full">Apply</Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

const NO_VIEWS: View[] = [];
type View = { name: string; query: string };
/** Filter combinations under a name, for example "Archived React articles". */
export function SavedViews({ query, onOpen }: { query: string; onOpen: (query: string) => void }) {
  const [views, save] = useStored<View[]>("bs-admin-article-views", NO_VIEWS);
  const [name, setName] = useState("");
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="ghost" size="sm" className="px-3"><BookmarkPlus /> Saved filters{views.length ? ` (${views.length})` : ""}</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-[min(18rem,calc(100vw-2rem))] space-y-3 p-3">
        {views.length > 0 && <ul>{views.map((v) => <li key={v.name} className="flex items-center"><button type="button" onClick={() => onOpen(v.query)} className="min-w-0 flex-1 truncate rounded-md px-2 py-2 text-left text-sm hover:bg-muted">{v.name}</button><Button variant="ghost" size="icon" className="size-8" aria-label={`Delete ${v.name}`} onClick={() => save(views.filter((x) => x !== v))}><X /></Button></li>)}</ul>}
        {query ? (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const n = name.trim(); if (!n) return; save([...views.filter((v) => v.name !== n), { name: n, query }]); setName(""); toast.success("Saved in this browser."); }}>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Name these filters" aria-label="Name these filters" className="h-9 rounded-lg px-2 text-sm" /><Button size="sm" disabled={!name.trim()}>Save</Button>
          </form>
        ) : <p className="px-2 text-xs text-muted-foreground">Choose filters first, then save them here.</p>}
      </PopoverContent>
    </Popover>
  );
}
