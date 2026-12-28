"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { useQuery } from "@tanstack/react-query";
import { AdminOnly, Empty, ErrorBox, num, Page } from "@/components/admin/kit";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { editorialApi } from "@/lib/api/editorial";
import { formatDate } from "@/lib/utils/html";

export default function AuthorsPage() {
  return <AdminOnly><Authors /></AdminOnly>;
}

function Authors() {
  const { data, error, refetch } = useQuery({ queryKey: ["editorial", "authors"], queryFn: editorialApi.authors });
  const [q, setQ] = useState("");
  const rows = (data ?? []).filter((a) => `${a.name} ${a.userName}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Page title="Authors" intro="Everyone with at least one submitted blog. Views, likes and comments are totals over all of their blogs." actions={<Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an author" aria-label="Find an author" className="h-9 w-full sm:w-56" />}>
      {error ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : !data ? <Skeleton className="h-96 w-full" /> : !rows.length ? <Empty>No author matches.</Empty> : (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <table className="w-full text-sm max-md:block">
            <thead className="border-b border-border bg-muted/50 text-xs text-muted-foreground max-md:sr-only"><tr>{["Author", "Public", "Archived", "Drafts", "Views", "Likes", "Comments", "Latest blog"].map((h, i) => <th key={h} scope="col" className={`px-4 py-2.5 font-medium ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-border max-md:block">
              {rows.map((a) => (
                <tr key={a.id} className="relative hover:bg-muted/50 max-md:grid max-md:grid-cols-3 max-md:gap-x-3 max-md:gap-y-2 max-md:p-4">
                  <th scope="row" className="px-4 py-3 text-left font-normal max-md:col-span-3 max-md:p-0"><Link href={`/admin/authors/${a.id}`} className="font-medium after:absolute after:inset-0">{a.name}</Link>{a.userName && <span className="ml-2 text-xs text-muted-foreground">@{a.userName}</span>}{a.awaitingAuthor > 0 && <Badge variant="warning" className="ml-2">{a.awaitingAuthor} to confirm</Badge>}</th>
                  {([["Public", num(a.public)], ["Archived", num(a.archived)], ["Drafts", num(a.drafts)], ["Views", num(a.views)], ["Likes", num(a.likes)], ["Comments", num(a.comments)], ["Latest", formatDate(a.latest)]] as const).map(([label, v]) => <td key={label} className="whitespace-nowrap px-4 py-3 text-right tabular-nums max-md:p-0 max-md:text-left"><span className="block text-xs text-muted-foreground md:hidden">{label}</span>{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Page>
  );
}
