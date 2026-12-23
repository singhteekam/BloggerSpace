"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, ArrowDown, ArrowUp, Download, FileUp, Loader2, RotateCcw, ScanSearch, Search } from "lucide-react";
import { useRequireAdmin } from "@/hooks/use-require-admin";
import { useDebounce } from "@/hooks/use-debounce";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { BulkDialog, type BulkRequest } from "@/components/admin/content/bulk-dialog";
import { ImportDialog } from "@/components/admin/content/import-dialog";
import { CLASSIFICATIONS, ClassificationBadge, FLAGS, issueLabel, ScoreText, selectClass, STATUSES, StatusBadge } from "@/components/admin/content/labels";
import { apiMessage, contentApi, downloadFile, type ArticleRow, type Filters, type Summary } from "@/lib/api/content";
import { formatDate } from "@/lib/utils/html";
import { cn } from "@/lib/utils/cn";

export default function ContentQualityPage() {
  const { user, isLoading } = useRequireAdmin();
  if (isLoading) return <div className="p-6"><Skeleton className="h-96 w-full" /></div>;
  if (!user || user.role !== "Admin") return null;
  return <Suspense><Dashboard /></Suspense>;
}

const FILTER_KEYS = ["search", "status", "classification", "category", "author", "issue", "flag", "sort", "dir"] as const;
const DEFAULT_SORT = { sort: "views", dir: "desc" };

function Dashboard() {
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // The address bar holds the filters, so Back from an article returns to the same list.
  const filters: Filters = { ...DEFAULT_SORT };
  for (const k of FILTER_KEYS) if (params.get(k)) filters[k] = params.get(k)!;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const setParams = useCallback((next: Partial<Filters>) => {
    const p = new URLSearchParams(params.toString());
    if (!("page" in next)) p.delete("page");
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, String(v)); else p.delete(k);
    router.replace(`${pathname}${p.size ? `?${p}` : ""}`, { scroll: false });
  }, [params, pathname, router]);

  const [text, setText] = useState(filters.search ?? "");
  const search = useDebounce(text.trim(), 350);
  useEffect(() => {
    if (search !== (params.get("search") ?? "")) setParams({ search });
    // Only typing starts a search; other filter changes must not repeat it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const summary = useQuery({ queryKey: ["content", "summary"], queryFn: contentApi.summary });
  const list = useQuery({
    queryKey: ["content", "articles", filters, page],
    queryFn: () => contentApi.articles({ ...filters, page, limit: 25 }),
    placeholderData: keepPreviousData,
  });

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulk, setBulk] = useState<BulkRequest | null>(null);
  const [importing, setImporting] = useState(false);
  const rows = list.data?.articles ?? [];
  const pageSelected = rows.length > 0 && rows.every((r) => selected.has(r._id));
  const toggle = (ids: string[], on: boolean) => setSelected((prev) => {
    const next = new Set(prev);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    return next;
  });

  const selectAll = useMutation({
    mutationFn: () => contentApi.matchingIds(filters),
    onSuccess: (r) => setSelected(new Set(r.ids)),
    onError: (e) => toast.error(apiMessage(e)),
  });
  const exportSelected = useMutation({
    mutationFn: () => contentApi.exportArticles([...selected]),
    onSuccess: (data) => downloadFile(`bloggerspace-articles-${data.articles.length}.json`, JSON.stringify(data, null, 2)),
    onError: (e) => toast.error(apiMessage(e)),
  });
  const inventory = useMutation({
    mutationFn: async (format: "csv" | "json") => downloadFile(`article-inventory.${format}`, await contentApi.inventory({ ...filters, format })),
    onError: (e) => toast.error(apiMessage(e)),
  });
  const [analysed, setAnalysed] = useState(0);
  const analyse = useMutation({
    mutationFn: async () => {
      let after: string | undefined;
      let count = 0;
      setAnalysed(0);
      do {
        const r = await contentApi.analyse(after);
        count += r.analysed;
        setAnalysed(count);
        after = r.next ?? undefined;
      } while (after);
      await contentApi.compareAll();
      return count;
    },
    onSuccess: (n) => toast.success(`${n} articles analysed. No article was changed.`),
    onError: (e) => toast.error(apiMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["content"] }),
  });

  const total = list.data?.total ?? 0;
  const pages = list.data?.pages ?? 1;
  const hasFilter = FILTER_KEYS.some((k) => k !== "sort" && k !== "dir" && params.get(k));

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight">Content quality</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Labels and scores are internal editorial opinions. They do not change what visitors see, and they are not a Google or AdSense rating.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => analyse.mutate()} disabled={analyse.isPending}>
            {analyse.isPending ? <Loader2 className="animate-spin" /> : <ScanSearch />}
            {analyse.isPending ? `Analysing… ${analysed}` : "Analyse"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setImporting(true)}><FileUp /> Import</Button>
          <Button variant="outline" size="sm" onClick={() => inventory.mutate("csv")} disabled={inventory.isPending}><Download /> CSV</Button>
          <Button variant="outline" size="sm" onClick={() => inventory.mutate("json")} disabled={inventory.isPending}><Download /> JSON</Button>
        </div>
      </header>

      {summary.isError && <ErrorBox message={apiMessage(summary.error)} retry={() => summary.refetch()} />}
      <Cards data={summary.data} apply={(f) => { setText(""); setParams({ search: "", status: "", classification: "", category: "", author: "", issue: "", flag: "", ...f }); }} />
      {summary.data && summary.data.unanalysed > 0 && (
        <p className="rounded-xl bg-warning/10 px-4 py-3 text-sm">
          {summary.data.unanalysed} articles have not been analysed yet. Press Analyse to measure them. It reads articles and changes none.
        </p>
      )}

      <section aria-label="Articles" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Title, slug or article ID" aria-label="Search articles" className="h-9 pl-9 text-sm" />
          </div>
          <Filter label="Status" value={filters.status} onChange={(status) => setParams({ status })} options={Object.entries(STATUSES).map(([v, s]) => [v, s.label])} />
          <Filter label="Label" value={filters.classification} onChange={(classification) => setParams({ classification })} options={Object.entries(CLASSIFICATIONS).map(([v, s]) => [v, s.label])} />
          <Filter label="Category" value={filters.category} onChange={(category) => setParams({ category })} options={(summary.data?.categories ?? []).filter((c) => c.name).map((c) => [c.name, `${c.name} (${c.count})`])} />
          <Filter label="Author" value={filters.author} onChange={(author) => setParams({ author })} options={(summary.data?.authors ?? []).map((c) => [c.name, `${c.name} (${c.count})`])} />
          <Filter label="Issue" value={filters.issue} onChange={(issue) => setParams({ issue })} options={(summary.data?.issues ?? []).map((i) => [i.code, `${issueLabel(i.code)} (${i.articles})`])} />
          <Filter label="Show" value={filters.flag} onChange={(flag) => setParams({ flag })} options={Object.entries(FLAGS)} />
          {hasFilter && <Button variant="ghost" size="sm" onClick={() => { setText(""); router.replace(pathname, { scroll: false }); }}>Clear</Button>}
        </div>

        <div className={cn("flex min-h-11 flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 text-sm", selected.size ? "sticky top-2 z-20 border-primary/40 bg-card shadow-md" : "border-transparent")}>
          {selected.size === 0 ? (
            <span className="text-muted-foreground" role="status">{list.isPending ? "Loading…" : `${total.toLocaleString("en-IN")} articles`}</span>
          ) : (
            <>
              <strong>{selected.size} selected</strong>
              {total > rows.length && selected.size < total && (
                <Button variant="link" size="sm" className="px-1" onClick={() => selectAll.mutate()} disabled={selectAll.isPending}>Select all {total} matching</Button>
              )}
              <span className="grow" />
              <Button variant="outline" size="sm" onClick={() => exportSelected.mutate()} disabled={exportSelected.isPending || selected.size > 50} title={selected.size > 50 ? "Export up to 50 articles at a time" : undefined}><Download /> Export for editing</Button>
              <Button variant="outline" size="sm" onClick={() => setBulk({ action: "RESTORE", ids: [...selected] })}><RotateCcw /> Restore</Button>
              <Button variant="destructive" size="sm" onClick={() => setBulk({ action: "ARCHIVE", ids: [...selected] })}><Archive /> Archive</Button>
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>Clear</Button>
            </>
          )}
        </div>

        {list.isError ? <ErrorBox message={apiMessage(list.error)} retry={() => list.refetch()} /> : list.isPending ? (
          <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
        ) : rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">No article matches these filters.</p>
        ) : (
          <Table rows={rows} dim={list.isPlaceholderData} selected={selected} pageSelected={pageSelected} toggle={toggle} sort={filters.sort!} dir={filters.dir!} onSort={(sort) => setParams({ sort, dir: filters.sort === sort && filters.dir === "desc" ? "asc" : "desc" })} onBulk={setBulk} />
        )}

        {pages > 1 && (
          <nav className="flex items-center justify-between text-sm" aria-label="Pages">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setParams({ page: page - 1 })}>Previous</Button>
            <span className="text-muted-foreground">Page {list.data?.page} of {pages}</span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setParams({ page: page + 1 })}>Next</Button>
          </nav>
        )}
      </section>

      <History onUndo={setBulk} />
      {bulk && <BulkDialog request={bulk} onClose={() => setBulk(null)} onDone={() => setSelected(new Set())} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} onPlan={(plan) => { setImporting(false); setBulk({ action: "ARCHIVE", plan }); }} />}
    </main>
  );
}

const CARDS: { key: keyof Summary["cards"]; label: string; filter?: Filters }[] = [
  { key: "total", label: "Total articles", filter: {} },
  { key: "published", label: "Published", filter: { status: "PUBLISHED" } },
  { key: "archived", label: "Archived", filter: { status: "ARCHIVED" } },
  { key: "drafts", label: "Drafts", filter: { status: "DRAFT" } },
  { key: "keep", label: "Recommended to keep", filter: { classification: "KEEP" } },
  { key: "improve", label: "Needs improvement", filter: { classification: "IMPROVE" } },
  { key: "duplicates", label: "Potential duplicates", filter: { classification: "MERGE" } },
  { key: "pendingReview", label: "Pending manual review", filter: { classification: "REVIEW" } },
  { key: "approved", label: "Editorially approved", filter: { flag: "approved" } },
  { key: "improved", label: "Improved articles", filter: { flag: "improved" } },
  { key: "openIssues", label: "Issues on public articles", filter: { flag: "issues", status: "PUBLISHED" } },
];

function Cards({ data, apply }: { data?: Summary; apply: (f: Filters) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {CARDS.map((c) => (
        <button key={c.key} type="button" onClick={() => apply(c.filter ?? {})} className="rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {data ? <span className="block text-2xl font-bold tabular-nums">{data.cards[c.key].toLocaleString("en-IN")}</span> : <Skeleton className="h-8 w-16" />}
          <span className="mt-0.5 block text-xs leading-tight text-muted-foreground">{c.label}</span>
        </button>
      ))}
    </div>
  );
}

function Filter({ label, value, onChange, options }: { label: string; value?: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value)} className={cn(selectClass, "max-w-40", value && "border-primary text-primary")}>
      <option value="">{label}: all</option>
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

type TableProps = {
  rows: ArticleRow[]; dim: boolean; selected: ReadonlySet<string>; pageSelected: boolean; toggle: (ids: string[], on: boolean) => void;
  sort: string; dir: string; onSort: (key: string) => void; onBulk: (r: BulkRequest) => void;
};

function Table({ rows, dim, selected, pageSelected, toggle, sort, dir, onSort, onBulk }: TableProps) {
  const head = (label: string, key?: string, className?: string) => (
    <th scope="col" className={cn("px-3 py-2 text-left font-medium", className)} aria-sort={key && sort === key ? (dir === "asc" ? "ascending" : "descending") : undefined}>
      {key ? (
        <button type="button" onClick={() => onSort(key)} className="inline-flex items-center gap-1 hover:text-foreground">
          {label}{sort === key && (dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
        </button>
      ) : label}
    </th>
  );
  const box = (r: ArticleRow) => <input type="checkbox" className="size-4 accent-primary" aria-label={`Select ${r.title}`} checked={selected.has(r._id)} onChange={(e) => toggle([r._id], e.target.checked)} />;
  const action = (r: ArticleRow) =>
    r.statusGroup === "PUBLISHED" ? <Button variant="ghost" size="icon" className="size-8" title="Archive" aria-label={`Archive ${r.title}`} onClick={() => onBulk({ action: "ARCHIVE", ids: [r._id] })}><Archive /></Button>
      : r.statusGroup === "ARCHIVED" ? <Button variant="ghost" size="icon" className="size-8" title="Restore" aria-label={`Restore ${r.title}`} onClick={() => onBulk({ action: "RESTORE", ids: [r._id] })}><RotateCcw /></Button> : null;
  const title = (r: ArticleRow) => <Link href={`/admin/content-quality/${r._id}`} className="font-medium text-foreground hover:text-primary hover:underline">{r.title}</Link>;
  const issues = (r: ArticleRow) => (
    <span className="flex flex-wrap gap-1">
      {r.issues.slice(0, 3).map((i) => <Badge key={i.code} variant={i.severity === "high" ? "destructive" : "secondary"} title={i.detail} className="text-[10px]">{issueLabel(i.code)}</Badge>)}
      {r.issues.length > 3 && <span className="text-xs text-muted-foreground" title={r.issues.map((i) => issueLabel(i.code)).join(", ")}>+{r.issues.length - 3}</span>}
      {!r.analyzedAt && <span className="text-xs text-muted-foreground">Not analysed</span>}
    </span>
  );
  const similar = (r: ArticleRow) => r.similar[0] && (
    <span className="mt-1 block text-xs text-muted-foreground" title={r.similar.map((s) => `${s.title} (${Math.round(s.score * 100)}%)`).join("\n")}>
      {r.similar[0].kind === "TEXT" ? "Shares text with" : "Same topic as"} {r.similar[0].title.slice(0, 48)}
    </span>
  );
  const extra = (r: ArticleRow) => (
    <>
      {r.draft && <Badge className="text-[10px]">{r.draft === "APPROVED" ? "Draft approved" : "Draft waiting"}</Badge>}
      {r.approved && <Badge variant="success" className="text-[10px]">Approved</Badge>}
      {r.contentOrigin && <Badge variant="outline" className="text-[10px]">{r.contentOrigin === "AI_GENERATED" ? "AI generated" : "AI assisted"}</Badge>}
    </>
  );

  return (
    <div className={cn("transition-opacity", dim && "opacity-60")}>
      {/* Desktop */}
      <div className="hidden overflow-x-auto rounded-2xl border border-border bg-card lg:block">
        <table className="w-full min-w-[1080px] text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="w-10 px-3 py-2"><input type="checkbox" className="size-4 accent-primary" aria-label="Select this page" checked={pageSelected} onChange={(e) => toggle(rows.map((r) => r._id), e.target.checked)} /></th>
              {head("Article", "title", "w-[30%]")}{head("Status")}{head("Label")}{head("Score", "score")}{head("Words", "words")}{head("Views", "views")}
              {head("Issues", "issues")}{head("Action")}{head("Published", "created")}{head("Reviewed", "reviewed")}<th className="w-10"><span className="sr-only">Archive or restore</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r._id} className={cn("align-top", selected.has(r._id) && "bg-primary/5")}>
                <td className="px-3 py-3">{box(r)}</td>
                <td className="px-3 py-3">{title(r)}<span className="mt-0.5 block text-xs text-muted-foreground">{r.category || "No category"} · {r.author}</span>{similar(r)}</td>
                <td className="px-3 py-3"><span className="flex flex-col items-start gap-1"><StatusBadge value={r.statusGroup} />{extra(r)}</span></td>
                <td className="px-3 py-3"><ClassificationBadge value={r.classification} /></td>
                <td className="px-3 py-3"><ScoreText row={r} /></td>
                <td className="px-3 py-3 tabular-nums">{r.words ?? "–"}</td>
                <td className="px-3 py-3 tabular-nums">{r.views.toLocaleString("en-IN")}</td>
                <td className="px-3 py-3">{issues(r)}</td>
                <td className="px-3 py-3 text-xs" title={r.classificationReason}>{r.recommendedAction}</td>
                <td className="whitespace-nowrap px-3 py-3 text-xs">{formatDate(r.createdAt)}</td>
                <td className="whitespace-nowrap px-3 py-3 text-xs">{r.reviewedAt ? formatDate(r.reviewedAt) : <span className="text-muted-foreground">Never</span>}</td>
                <td className="px-1 py-2">{action(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone and tablet */}
      <label className="mb-2 flex items-center gap-2 text-sm lg:hidden"><input type="checkbox" className="size-4 accent-primary" checked={pageSelected} onChange={(e) => toggle(rows.map((r) => r._id), e.target.checked)} /> Select this page</label>
      <ul className="grid gap-3 md:grid-cols-2 lg:hidden">
        {rows.map((r) => (
          <li key={r._id} className={cn("flex gap-3 rounded-2xl border border-border bg-card p-4", selected.has(r._id) && "border-primary/50 bg-primary/5")}>
            <span className="pt-0.5">{box(r)}</span>
            <div className="min-w-0 flex-1 space-y-2 text-sm">
              <p className="break-words">{title(r)}<span className="mt-0.5 block text-xs text-muted-foreground">{r.category || "No category"} · {r.author} · {formatDate(r.createdAt)}</span></p>
              <p className="flex flex-wrap gap-1.5"><StatusBadge value={r.statusGroup} /><ClassificationBadge value={r.classification} />{extra(r)}</p>
              <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <div className="flex gap-1"><dt>Score</dt><dd><ScoreText row={r} /></dd></div>
                <div className="flex gap-1"><dt>Words</dt><dd>{r.words ?? "–"}</dd></div>
                <div className="flex gap-1"><dt>Views</dt><dd>{r.views}</dd></div>
              </dl>
              {issues(r)}{similar(r)}
              <p className="text-xs">{r.recommendedAction}</p>
            </div>
            {action(r)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function History({ onUndo }: { onUndo: (r: BulkRequest) => void }) {
  const { data } = useQuery({ queryKey: ["content", "bulk"], queryFn: contentApi.bulkHistory });
  if (!data?.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold">Recent archive and restore actions</h2>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card text-sm">
        {data.map((b) => (
          <li key={b._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
            <span className="font-medium">{b.action === "ARCHIVE" ? "Archived" : "Restored"} {b.done} of {b.total}</span>
            <span className="min-w-0 flex-1 break-words text-muted-foreground">{b.reason} · {formatDate(b.createdAt)}{b.failed ? ` · ${b.failed} failed` : ""}{b.state === "RUNNING" ? " · not finished" : ""}</span>
            {b.done > 0 && <Button variant="outline" size="sm" onClick={() => onUndo({ action: b.action === "ARCHIVE" ? "RESTORE" : "ARCHIVE", undoOf: b._id, reason: `Undo: ${b.reason}` })}><RotateCcw /> Undo</Button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ErrorBox({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
      {message}<Button variant="outline" size="sm" onClick={retry}>Try again</Button>
    </div>
  );
}
