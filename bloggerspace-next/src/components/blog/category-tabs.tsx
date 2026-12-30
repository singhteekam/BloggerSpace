"use client";

import { Close as PopoverClose } from "@radix-ui/react-popover";
import { Check, ChevronDown, LayoutGrid, Tag } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils/cn";

type Props = {
  kind: "categories" | "tags";
  options: string[];
  selected: string[];
  change: (next: string[]) => void;
  apply: () => void;
};

/** The enclosing search form submits both sets together, including multi-select. */
export function CategoryFilter({ kind, options, selected, change, apply }: Props) {
  if (!options.length && !selected.length) return null;
  const Icon = kind === "categories" ? LayoutGrid : Tag;
  const prefix = kind === "tags" ? "#" : "";
  const label = selected.length === 0 ? "All " + kind
    : selected.length === 1 ? prefix + selected[0] : selected.length + " " + kind;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Filter by ${kind}, ${label}`}
          className={cn(
            "flex h-11 min-w-0 items-center gap-2 rounded-xl border border-input bg-background px-3 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
            selected.length > 0 && "border-primary bg-primary/5 text-primary",
          )}
        >
          <Icon className="size-4 shrink-0 max-[400px]:hidden" />
          <span className="truncate">{selected.length === 0 ? <><span className="max-[360px]:hidden">All </span><span className="max-[360px]:capitalize">{kind}</span></> : label}</span>
          <ChevronDown className="ml-auto size-4 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-1.5" align="start" collisionPadding={12} aria-label={`Choose ${kind}`}>
        <button type="button" onClick={() => change([])}
          className="w-full rounded-md px-3 py-2.5 text-left text-sm font-semibold text-primary hover:bg-muted">
          All {kind}
        </button>
        <div className="max-h-[min(40dvh,17rem)] overflow-y-auto overscroll-contain border-t">
          {[...new Set([...options, ...selected])].map((item) => {
            const active = selected.includes(item);
            return (
              <button key={item} type="button" aria-pressed={active}
                onClick={() => change(active ? selected.filter((v) => v !== item) : [...selected, item])}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted">
                <span className={cn("grid size-4 shrink-0 place-items-center rounded-sm border border-input", active && "border-primary bg-primary text-primary-foreground")}>
                  {active && <Check className="size-3" />}
                </span>
                <span className="wrap-anywhere">{prefix}{item}</span>
              </button>
            );
          })}
        </div>
        <PopoverClose type="button" onClick={apply} className="mt-1 min-h-10 w-full rounded-lg bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          Apply filters
        </PopoverClose>
      </PopoverContent>
    </Popover>
  );
}
