"use client";

import Link from "@/components/ui/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Radar } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { AdminOnly, ErrorBox, num, Page, Panel, Stats } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, formatTime } from "@/lib/api/editorial";

export default function SiteHealthPage() {
  return <AdminOnly><SiteHealth /></AdminOnly>;
}

const mark = (ok: boolean) => (ok ? <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />);

function SiteHealth() {
  const { data, error, refetch } = useQuery({ queryKey: ["editorial", "health"], queryFn: editorialApi.siteHealth });
  const live = useMutation({ mutationFn: editorialApi.liveHealth, onError: (e) => toast.error(apiMessage(e)) });
  return (
    <Page title="SEO and site health" intro="Counted from the stored blogs, or read from the live site when you ask. Search rankings and traffic from Google are not shown, because Search Console is not connected."
      actions={<Button size="sm" disabled={live.isPending} onClick={() => live.mutate()}>{live.isPending ? <Spinner /> : <Radar />} {live.isPending ? "Reading the site" : "Check the live site"}</Button>}>
      {live.data && (
        <Panel title="Live site" aside={`${live.data.site}, ${formatTime(live.data.checkedAt)}`}>
          <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">{live.data.checks.map((c) => <li key={c.label} className="flex gap-2.5 text-sm">{mark(c.ok)}<span className="min-w-0 break-words">{c.label}<span className="block text-xs text-muted-foreground">{!c.ok && "Problem: "}{c.detail}</span></span></li>)}</ul>
        </Panel>
      )}
      {error ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : !data ? <Skeleton className="h-96 w-full" /> : (
        <>
          <Stats items={[
            { label: "Public blogs", value: num(data.publicArticles) }, { label: "Categories in use", value: num(data.categories.length) }, { label: "Redirects working", value: `${data.redirects.working} of ${data.redirects.total}` },
            { label: "Checks without findings", value: `${data.checks.filter((c) => !c.items.length).length} of ${data.checks.length}` }, { label: "Public, not analysed", value: num(data.unanalysed) },
          ]} />
          <Panel title="Stored blogs">
            <ul className="divide-y divide-border">
              {data.checks.map((c) => (
                <li key={c.key} className="py-1 text-sm">
                  {!c.items.length ? <p className="flex gap-2.5 py-2">{mark(true)}{c.label}<span className="ml-auto text-muted-foreground">None</span></p> : (
                    <details><summary className="flex cursor-pointer gap-2.5 rounded-md py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{mark(false)}{c.label}<span className="ml-auto font-medium tabular-nums">{c.items.length}</span></summary>
                      <ul className="space-y-2 pb-3 pl-6.5">{c.items.map((i, n) => <li key={i._id + n} className="break-words">{/^[0-9a-f]{24}$/.test(i._id) ? <Link href={`/admin/content-quality/${i._id}`} className="hover:text-primary hover:underline">{i.title}</Link> : <Link href={`/admin/content-quality?search=${encodeURIComponent(i.slug)}`} className="hover:text-primary hover:underline">{i.title}</Link>}{i.detail && <span className="block text-xs text-muted-foreground">{i.detail}</span>}</li>)}</ul>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Panel title="Public blogs by category"><ul className="divide-y divide-border">{data.categories.map((c) => <li key={c.name}><Link href={`/admin/content-quality?status=PUBLISHED&category=${encodeURIComponent(c.name)}`} className="flex justify-between py-2 text-sm hover:text-primary"><span>{c.name || "No category"}</span><span className="tabular-nums">{c.count}</span></Link></li>)}</ul></Panel>
            <Panel title="Categories without a public blog" aside={num(data.emptyCategories.length)}><p className="text-sm leading-7 text-muted-foreground">{data.emptyCategories.join(", ") || "None"}</p><p className="mt-3 text-xs text-muted-foreground">They appear nowhere on the public site.</p></Panel>
          </div>
        </>
      )}
    </Page>
  );
}
