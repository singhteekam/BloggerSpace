"use client";

import { use } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { AdminOnly, Bars, EditorialBadge, ErrorBox, num, Page, Panel, Stats } from "@/components/admin/kit";
import { StatusBadge } from "@/components/admin/content/labels";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { editorialApi } from "@/lib/api/editorial";
import { formatDate } from "@/lib/utils/html";

export default function AuthorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AdminOnly><Author id={id} /></AdminOnly>;
}

/** Fills the months without an article, so that gaps are visible. */
function everyMonth(months: { month: string; count: number }[]) {
  if (!months.length) return [];
  const count = new Map(months.map((m) => [m.month, m.count]));
  const out = [];
  for (let [y, m] = months[0].month.split("-").map(Number); ; m === 12 ? (y++, m = 1) : m++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ label: key, value: count.get(key) ?? 0 });
    if (key >= months[months.length - 1].month) return out;
  }
}

function Author({ id }: { id: string }) {
  const { data: a, error, refetch } = useQuery({ queryKey: ["editorial", "author", id], queryFn: () => editorialApi.author(id) });
  if (error) return <Page title="Author"><ErrorBox message={apiMessage(error)} retry={() => refetch()} /></Page>;
  if (!a) return <Page title="Author"><Skeleton className="h-96 w-full" /></Page>;
  return (
    <Page title={a.name} intro={[a.userName && `@${a.userName}`, a.role, a.joined && `joined ${formatDate(a.joined)}`, a.bio].filter(Boolean).join(" · ")} actions={a.userName && a.public > 0 && <Button asChild variant="outline" size="sm"><a href={`/user/${encodeURIComponent(a.userName)}`} target="_blank" rel="noreferrer"><ExternalLink /> Public profile</a></Button>}>
      <Stats items={[
        { label: "Public", value: num(a.public) }, { label: "Archived", value: num(a.archived) }, { label: "Private drafts", value: num(a.drafts) },
        { label: "Views", value: num(a.views) }, { label: "Likes", value: num(a.likes) }, { label: "Comments", value: num(a.comments) },
      ]} />
      {a.pending.length > 0 && <Panel title="Waiting for this author"><ul className="space-y-3">{a.pending.map((p) => <li key={p._id} className="text-sm"><Link href={`/admin/content-quality/${p._id}`} className="font-medium hover:text-primary hover:underline">{p.title}</Link><p className="break-words text-muted-foreground">{p.note}</p></li>)}</ul></Panel>}
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Panel title="Articles" aside={a.articles > a.articlesList.length ? <Link className="text-primary hover:underline" href={`/admin/content-quality?author=${encodeURIComponent(a.name)}`}>All {num(a.articles)}</Link> : `${a.articles} in total`} className="lg:col-span-2">
          <ul className="divide-y divide-border">
            {a.articlesList.slice(0, 40).map((r) => (
              <li key={r._id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5 text-sm"><Link href={`/admin/content-quality/${r._id}`} className="min-w-0 flex-1 basis-56 break-words hover:text-primary hover:underline">{r.title}</Link><StatusBadge value={r.statusGroup} />{r.editorial !== "NOT_STARTED" && <EditorialBadge value={r.editorial} />}<span className="w-20 text-right text-xs tabular-nums text-muted-foreground">{num(r.views)} views</span></li>
            ))}
          </ul>
        </Panel>
        <div className="space-y-4">
          <Panel title="Articles by month"><Bars data={everyMonth(a.months)} unit="articles" empty="No article yet." /></Panel>
          {a.history.length > 0 && <Panel title="Latest versions"><ul className="space-y-3 text-sm">{a.history.slice(0, 12).map((h) => <li key={h._id}><Link href={`/admin/content-quality/${h.blog}`} className="break-words hover:text-primary hover:underline">{h.title}</Link><span className="block text-xs text-muted-foreground">Version {h.version}, {h.state.toLowerCase()}, {formatDate(h.createdAt)}</span></li>)}</ul></Panel>}
        </div>
      </div>
    </Page>
  );
}
