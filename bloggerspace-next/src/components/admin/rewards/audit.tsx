"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { adminRewards } from "@/lib/api/admin-rewards";
import { apiMessage } from "@/lib/api/content";
import { Empty, ErrorBox, Panel } from "../kit";

const KIND: Record<string, string> = { SETTINGS: "Settings", RATES: "Rates", INVITATIONS: "Invitation", FULFILLED: "Card sent", REJECTED: "Declined" };

export function AuditLog() {
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ["admin-rewards", "audit", page], queryFn: () => adminRewards.audit(page) });
  if (q.isError) return <ErrorBox message={apiMessage(q.error, "The log could not be loaded.")} retry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-64 rounded-xl" />;
  if (!q.data.total) return <Empty>Nothing has been changed yet. Setting changes and decisions appear here.</Empty>;
  return (
    <Panel title="Who changed what">
      <ul className="divide-y divide-border">
        {q.data.items.map((e) => (
          <li key={e.id} className="py-3 text-sm">
            <p className="flex flex-wrap items-center gap-2"><Badge variant={e.kind === "REJECTED" ? "destructive" : e.kind === "FULFILLED" ? "success" : "secondary"}>{KIND[e.kind] ?? e.kind}</Badge><span className="text-muted-foreground">{e.by} · {new Date(e.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })}</span></p>
            <p className="mt-1.5 wrap-anywhere">{e.text}</p>
          </li>
        ))}
      </ul>
      {q.data.pages > 1 && <div className="mt-4 flex items-center justify-between text-sm"><Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Button>Page {page} of {q.data.pages}<Button type="button" size="sm" variant="outline" disabled={page >= q.data.pages} onClick={() => setPage(page + 1)}>Older</Button></div>}
    </Panel>
  );
}
