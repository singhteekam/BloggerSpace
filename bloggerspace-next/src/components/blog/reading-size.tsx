"use client";

import { useEffect, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";

const key = "bs-reading-size";
const labels = ["Small", "Compact", "Default", "Large", "Extra large"];

export function ReadingSize() {
  const [size, setSize] = useState(() => {
    try {
      const saved = typeof window === "undefined" ? null : localStorage.getItem(key);
      if (saved && /^[0-4]$/.test(saved)) return Number(saved);
    } catch { /* Storage is optional. */ }
    return 2;
  });
  useEffect(() => {
    const body = document.getElementById("blog-body");
    if (!body) return;
    body.style.setProperty("--reader-step", (size - 2) / 16 + "rem");
    return () => { body.style.removeProperty("--reader-step"); };
  }, [size]);
  function choose(i: number) {
    setSize(i);
    try { localStorage.setItem(key, String(i)); } catch { /* current page only */ }
  }
  return <Popover>
    <PopoverTrigger aria-label="Reading settings" className="ml-auto h-10 rounded-full border border-border px-3.5 font-serif text-lg font-semibold hover:bg-muted">Aa</PopoverTrigger>
    <PopoverContent align="end" aria-label="Reading settings" className="w-[min(16rem,90vw)]">
      <div className="mb-3 flex items-center justify-between text-sm"><strong>Text size</strong>
        <button type="button" onClick={() => choose(2)} className="font-semibold text-primary hover:underline">Reset</button>
      </div>
      <div className="flex items-center justify-between rounded-xl bg-muted">
        <button type="button" className="grid size-11 place-items-center disabled:opacity-35" disabled={size === 0} onClick={() => choose(size - 1)} aria-label="Smaller text"><Minus className="size-4" /></button>
        <output className="text-sm">{labels[size]}</output>
        <button type="button" className="grid size-11 place-items-center disabled:opacity-35" disabled={size === 4} onClick={() => choose(size + 1)} aria-label="Larger text"><Plus className="size-4" /></button>
      </div>
    </PopoverContent>
  </Popover>;
}
