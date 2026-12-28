"use client";

import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import { api } from "@/lib/api/client";

export function VisitorBadge() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    // One request per session: counting the visit also returns the total.
    const key = "bs_visitor_total";
    const known = Number(sessionStorage.getItem(key));
    if (known) { queueMicrotask(() => setCount(known)); return; }
    api
      .post<{ count: number }>("/api/users/addvisitor")
      .then((res) => { sessionStorage.setItem(key, String(res.data.count)); setCount(res.data.count); })
      .catch(() => {});
  }, []);

  if (count === null) return null;

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-1 text-xs text-muted-foreground">
      <Eye className="size-3" />
      {count.toLocaleString()} visitors
    </span>
  );
}
