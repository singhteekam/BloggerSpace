"use client";

import { Fragment, useEffect, useState } from "react";
import Link from "@/components/ui/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, ArrowDown, ArrowUp, Download, FileUp, MoreHorizontal, RotateCcw, ScanSearch, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { BulkDialog, type BulkRequest } from "@/components/admin/content/bulk-dialog";
import { ImportDialog } from "@/components/admin/content/import-dialog";
import { CLASSIFICATIONS, ClassificationBadge, FLAGS, issueLabel, ScoreText, STATUSES, StatusBadge } from "@/components/admin/content/labels";
import { ColumnPicker, COLUMNS, DEFAULT_COLUMNS, RANGES, RANGE_KEYS, SavedViews, type ColumnKey } from "@/components/admin/content/list-tools";
import { EDITORIAL_OPTIONS, EditorialBadge, Empty, ErrorBox, num } from "@/components/admin/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/hooks/use-debounce";
import { useStored } from "@/hooks/use-stored";
import { apiMessage, contentApi, downloadFile, type ArticleRow, type Filters, type Summary } from "@/lib/api/content";
import { formatDate } from "@/lib/utils/html";
import { cn } from "@/lib/utils/cn";
import { BlogBulkDialog, type BlogBulkRequest } from "./blog-bulk";
import { Chips, Pager, SelectionBar, useStudioNav } from "./context";
import { ImproveDialog } from "./improve-dialog";
import { fieldClass } from "./options";
import type { PanelProps } from "./studio";
import { keepWhilePaging } from "@/lib/utils/keep-while-paging";

const FILTER_KEYS = ["search", "status", "classification", "category", "tag", "author", "issue", "flag", "editorial", ...RANGE_KEYS] as const;
type FilterKey = (typeof FILTER_KEYS)[number];
const SORT_OPTIONS = [["views.desc", "Most viewed"], ["views.asc", "Least viewed"], ["priority.desc", "Priority"], ["created.desc", "Newest"], ["created.asc", "Oldest"], ["updated.desc", "Last changed"], ["editorial.desc", "Latest editorial change"], ["score.desc", "Quality score"], ["words.desc", "Longest"], ["title.asc", "Title A to Z"]];
const SIZES = [25, 50, 100];

export function Library({ query, state }: PanelProps) {
  const qc = useQueryClient();
  const { setQuery, go } = useStudioNav();
  const params = new URLSearchParams(query);

  // The address holds the filters, so Back from a blog returns to the same list.
  const filters: Filters = {};
  for (const k of FILTER_KEYS) if (params.get(k)) filters[k] = params.get(k)!;
  const [sort, dir] = [params.get("sort") ?? "views", params.get("dir") ?? "desc"];
  const page = Math.max(1, Number(params.get("page")) || 1);
  const limit = SIZES.includes(Number(params.get("limit"))) ? Number(params.get("limit")) : 25;
  const setParams = (next: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams(query);
    if (!("page" in next)) p.delete("page");
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, String(v)); else p.delete(k);
    setQuery(p);
  };
  const [text, setText] = useState(filters.search ?? "");
  const search = useDebounce(text.trim(), 350);
  useEffect(() => {
    if (search !== (filters.search ?? "")) setParams({ search });
    // Only typing starts a search; other filter changes must not repeat it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  const open = (q: string) => { setText(new URLSearchParams(q).get("search") ?? ""); setQuery(q); };

  const summary = useQuery({ queryKey: ["content", "summary"], queryFn: contentApi.summary, staleTime: 120_000 });
  const list = useQuery({
    queryKey: ["content", "articles", filters, sort, dir, page, limit], queryFn: ({ signal }) => contentApi.articles({ ...filters, sort, dir, page, limit }, signal),
    placeholderData: keepWhilePaging(["content", "articles", filters, sort, dir, page, limit], 5), staleTime: 30_000,
  });

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [bulk, setBulk] = useState<BulkRequest | null>(null);
  const [change, setChange] = useState<BlogBulkRequest | null>(null);
  const [importing, setImporting] = useState(false);
  const [improve, setImprove] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [columns, setColumns] = useStored<ColumnKey[]>("bs-admin-article-columns", DEFAULT_COLUMNS);
  const rows = list.data?.articles ?? [];
  const total = list.data?.total ?? 0;
  const ids = [...selected];
  const clear = () => setSelected(new Set());
  const pageSelected = rows.length > 0 && rows.every((r) => selected.has(r._id));
  const toggle = (some: string[], on: boolean) => setSelected((prev) => { const next = new Set(prev); for (const id of some) if (on) next.add(id); else next.delete(id); return next; });

  const onError = (e: unknown) => toast.error(apiMessage(e));
  const selectAll = useMutation({ mutationFn: () => contentApi.matchingIds(filters), onSuccess: (r) => setSelected(new Set(r.ids)), onError });
  const texts = useMutation({ mutationFn: () => contentApi.exportArticles(ids), onSuccess: (d) => downloadFile(`bloggerspace-texts-${d.articles.length}.json`, JSON.stringify(d, null, 2)), onError });
  const inventory = useMutation({
    mutationFn: async ({ format, only }: { format: "csv" | "json"; only?: string[] }) => downloadFile(`blog-list.${format}`, await (only ? contentApi.inventoryOf(only, format) : contentApi.inventory({ ...filters, sort, dir, format }))), onError,
  });
  const [analysed, setAnalysed] = useState(0);
  const analyse = useMutation({
    mutationFn: async () => {
      let after: string | undefined;
      let count = 0;
      setAnalysed(0);
      do { const r = await contentApi.analyse(after); count += r.analysed; setAnalysed(count); after = r.next ?? undefined; } while (after);
      await contentApi.compareAll();
      return count;
    },
    onSuccess: (n) => toast.success(`${n} blogs analysed. No blog was changed.`), onError, onSettled: () => qc.invalidateQueries({ queryKey: ["content"] }),
  });

  const c = summary.data?.cards;
  const views = [
    ["", "All", summary.data && c!.total - summary.data.privateDrafts], ["status=ARCHIVED&editorial=NOT_STARTED", "Pending", state.progress.pending], ["status=PUBLISHED", "Published", c?.published], ["status=ARCHIVED", "Archived", c?.archived],
    ["status=DRAFT", "Drafts", undefined], ["classification=IMPROVE", "Needs improvement", undefined],
    ["editorial=AUTHOR_APPROVAL_REQUIRED", "Author confirmation", undefined], ["flag=issues", "Quality audit", undefined],
    ["flag=draft", "With a draft", undefined], ["flag=overlap", "Duplicates and merges", undefined], ["editorial=TECHNICAL_REVIEW", "Technical review", state.progress.technicalReview], ["flag=ai", "AI-assisted", undefined], ["flag=priority", "Prioritised", undefined], ["flag=excluded", "Left out", state.progress.excluded], ["flag=reassess", "Judge again", state.reassess],
  ] as const;
  const plain = new URLSearchParams(Object.entries(filters) as [string, string][]).toString();
  const view = views.find(([q]) => q === plain)?.[0] ?? "-";
  const chips = (Object.entries(filters) as [FilterKey, string][]).filter(([k]) => k !== "search");
  const label = (k: FilterKey, v: string) =>
    k === "status" ? STATUSES[v as ArticleRow["statusGroup"]]?.label ?? v : k === "editorial" ? EDITORIAL_OPTIONS.find(([x]) => x === v)?.[1] ?? v : k === "classification" ? `Label: ${CLASSIFICATIONS[v as ArticleRow["classification"]]?.label ?? v}`
      : k === "flag" ? FLAGS[v] ?? v : k === "issue" ? issueLabel(v) : k === "tag" ? `#${v}` : k === "category" || k === "author" ? v : `${RANGES.find(([x]) => x === k)?.[1]} ${v}`;

  return (
    <div className="space-y-3">
      <Chips label="Quick views" value={view} onChange={open} options={views} />
      {summary.data && summary.data.unanalysed > 0 && <p className="rounded-xl bg-warning/10 px-4 py-3 text-sm">{summary.data.unanalysed} {summary.data.unanalysed === 1 ? "blog has" : "blogs have"} not been analysed yet. Choose Analyse in the menu. It reads blogs and changes none.</p>}

      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1 lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Title, slug, author or tag" aria-label="Search blogs" className="h-11 pl-9 text-sm" />
        </div>
        <Button variant="outline" className="shrink-0 px-4" onClick={() => setFiltering(true)}><SlidersHorizontal /><span className="sr-only sm:not-sr-only">Filters</span>{chips.length > 0 && <span className="tabular-nums">{chips.length}</span>}</Button>
        <select aria-label="Sort" className={cn(fieldClass, "hidden h-11 w-auto rounded-full sm:block")} value={`${sort}.${dir}`} onChange={(e) => { const [s, d] = e.target.value.split("."); setParams({ sort: s, dir: d }); }}>{SORT_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <span className="hidden lg:contents"><SavedViews query={chips.length || filters.search ? query : ""} onOpen={open} /><ColumnPicker value={columns} onChange={setColumns} /></span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="More for this list"><MoreHorizontal /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel>{num(total)} blogs in this list</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => inventory.mutate({ format: "csv" })}><Download /> Export as CSV</DropdownMenuItem>
            <DropdownMenuItem onClick={() => inventory.mutate({ format: "json" })}><Download /> Export as JSON</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={analyse.isPending} onClick={() => analyse.mutate()}><ScanSearch /> Analyse all blogs</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setImporting(true)}><FileUp /> Import drafts or labels</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {analyse.isPending && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner /> Analysing, {num(analysed)} done</p>}
      {chips.length > 0 && view === "-" && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Active filters">
          {chips.map(([k, v]) => <li key={k}><button type="button" onClick={() => setParams({ [k]: undefined })} className="inline-flex min-h-9 max-w-64 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-xs font-medium text-primary"><span className="truncate">{label(k, v)}</span><X className="size-3.5 shrink-0" /><span className="sr-only">Remove this filter</span></button></li>)}
          <li><Button variant="ghost" size="sm" onClick={() => open("")}>Clear all</Button></li>
        </ul>
      )}

      <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 text-sm">
        <label className="flex min-h-10 items-center gap-2.5"><input type="checkbox" className="size-5 accent-primary" disabled={!rows.length} checked={pageSelected} onChange={(e) => toggle(rows.map((r) => r._id), e.target.checked)} /> Select page</label>
        <span className="text-muted-foreground" role="status">{list.isPending ? "Loading" : `${num(total)} ${total === 1 ? "blog" : "blogs"}`}</span>
        {selected.size > 0 && total > rows.length && selected.size !== total && <Button variant="link" size="sm" className="h-10 px-0" onClick={() => selectAll.mutate()} busy={selectAll.isPending} busyLabel="Selecting…">Select all {num(total)} matching</Button>}
      </div>

      {list.isError && !list.data ? <ErrorBox message={apiMessage(list.error)} retry={() => list.refetch()} /> : list.isPending ? <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
        : !rows.length ? <Empty>No blog matches. Remove a filter or change the search.</Empty>
          : <List columns={columns} rows={rows} dim={list.isPlaceholderData} selected={selected} toggle={toggle} sort={sort} dir={dir} onSort={(s) => setParams({ sort: s, dir: sort === s && dir === "desc" ? "asc" : "desc" })} />}
      <Pager page={list.data?.page ?? page} pages={list.data?.pages ?? 1} total={total} onPage={(p) => { setParams({ page: p }); window.scrollTo({ top: 0 }); }} />

      <SelectionBar count={selected.size} onClear={clear}>
        <Button size="sm" className="h-10 shrink-0" onClick={() => setImprove(true)} disabled={selected.size > 2000}><Sparkles /> Improve</Button>
        <Button size="sm" className="hidden h-10 shrink-0 sm:inline-flex" variant="outline" onClick={() => setChange({ action: "APPROVE", ids })}>Approve read</Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" className="h-10 shrink-0" variant="outline"><MoreHorizontal /> Actions</Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-[70dvh] w-64 overflow-y-auto">
            <DropdownMenuLabel>Review and publish</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => setChange({ action: "REVIEW", ids })}>Mark for review</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setChange({ action: "APPROVE", ids })}>Approve the ones I have read</DropdownMenuItem>
            <DropdownMenuItem disabled={ids.length > 100} onClick={() => go("planner", `plan=${ids.join(",")}`)}>Schedule approved{ids.length > 100 && " (up to 100)"}</DropdownMenuItem>
            <DropdownMenuItem disabled={ids.length > 50} onClick={() => go("planner", `now=${ids.join(",")}`)}>Publish approved{ids.length > 50 && " (up to 50)"}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Priority and preset</DropdownMenuLabel>
            {([[1, "High priority"], [0, "Normal priority"], [-1, "Low priority"]] as const).map(([v, l]) => <DropdownMenuItem key={v} onClick={() => setChange({ action: "PRIORITY", ids, value: v, text: l })}>{l}</DropdownMenuItem>)}
            {state.presets.filter((p) => !p.billed && (p.id !== "CUSTOM" || p.connected)).map((p) => <DropdownMenuItem key={p.id} onClick={() => setChange({ action: "PRESET", ids, value: p.id, text: p.label })}>Preset: {p.label}</DropdownMenuItem>)}
            <DropdownMenuItem onClick={() => setChange({ action: "PRESET", ids, value: "", text: "the default preset" })}>Preset: as in Settings</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setChange({ action: "EXCLUDE", ids })}>Leave out of the campaign</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setChange({ action: "INCLUDE", ids })}>Take back into the campaign</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Export</DropdownMenuLabel>
            <DropdownMenuItem onClick={() => inventory.mutate({ format: "csv", only: ids })}><Download /> List as CSV</DropdownMenuItem>
            <DropdownMenuItem onClick={() => inventory.mutate({ format: "json", only: ids })}><Download /> List as JSON</DropdownMenuItem>
            <DropdownMenuItem disabled={ids.length > 50} onClick={() => texts.mutate()}><Download /> Full texts{ids.length > 50 && " (up to 50)"}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setBulk({ action: "RESTORE", ids })}><RotateCcw /> Restore from the archive</DropdownMenuItem>
            <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setBulk({ action: "ARCHIVE", ids })}><Archive /> Archive</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SelectionBar>

      <ArchiveHistory onUndo={setBulk} />
      <FilterSheet open={filtering} onClose={() => setFiltering(false)} filters={filters} sort={`${sort}.${dir}`} limit={limit} summary={summary.data} total={total} onChange={setParams} onClear={() => open("")} saved={<SavedViews query={chips.length || filters.search ? query : ""} onOpen={(q) => { open(q); setFiltering(false); }} />} />
      {bulk && <BulkDialog request={bulk} onClose={() => setBulk(null)} onDone={clear} />}
      {change && <BlogBulkDialog request={change} onClose={() => setChange(null)} onDone={clear} />}
      {improve && <ImproveDialog request={{ ids }} onClose={() => setImprove(false)} onDone={clear} />}
      {importing && <ImportDialog onClose={() => setImporting(false)} onPlan={(plan) => { setImporting(false); setBulk({ action: "ARCHIVE", plan }); }} />}
    </div>
  );
}

function FilterSheet({ open, onClose, filters, sort, limit, summary, total, onChange, onClear, saved }: {
  open: boolean; onClose: () => void; filters: Filters; sort: string; limit: number; summary?: Summary; total: number; onChange: (f: Record<string, string | number | undefined>) => void; onClear: () => void; saved: React.ReactNode;
}) {
  const pick = (label: string, key: FilterKey, options: [string, string][]) => (
    <label className="block space-y-1.5 text-sm font-medium">{label}
      <select value={filters[key] ?? ""} onChange={(e) => onChange({ [key]: e.target.value })} className={cn(fieldClass, "h-11 font-normal", filters[key] && "border-primary")}><option value="">All</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
  const counted = (list?: { name: string; count: number }[]) => (list ?? []).filter((x) => x.name).map((x) => [x.name, `${x.name} (${x.count})`] as [string, string]);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-md">
        <div className="border-b border-border px-4 py-3"><SheetTitle className="text-base">Filters</SheetTitle><SheetDescription className="sr-only">The list changes right away.</SheetDescription></div>
        <div className="grid flex-1 content-start gap-3 overflow-y-auto p-4 sm:grid-cols-2">
          {pick("Publication status", "status", Object.entries(STATUSES).map(([v, s]) => [v, s.label]))}
          {pick("Editorial status", "editorial", EDITORIAL_OPTIONS)}
          {pick("Category", "category", counted(summary?.categories))}
          {pick("Tag", "tag", counted(summary?.tags))}
          {pick("Author", "author", counted(summary?.authors))}
          {pick("Show only", "flag", Object.entries(FLAGS))}
          {pick("Quality label", "classification", Object.entries(CLASSIFICATIONS).map(([v, s]) => [v, `${s.label}: ${s.help.toLowerCase()}`]))}
          {pick("Measured issue", "issue", (summary?.issues ?? []).map((i) => [i.code, `${issueLabel(i.code)} (${i.articles})`]))}
          <form key={RANGE_KEYS.map((k) => filters[k]).join()} className="grid grid-cols-2 gap-3 sm:col-span-2" onSubmit={(e) => { e.preventDefault(); const d = new FormData(e.currentTarget); onChange(Object.fromEntries(RANGE_KEYS.map((k) => [k, String(d.get(k) ?? "")]))); }}>
            {RANGES.map(([k, l, type]) => <label key={k} className="space-y-1.5 text-sm font-medium">{l}<Input name={k} type={type} min={type === "number" ? 0 : undefined} defaultValue={filters[k] ?? ""} className="h-11 rounded-lg px-3 text-sm" /></label>)}
            <Button variant="outline" size="sm" className="col-span-2 h-10">Apply numbers and dates</Button>
          </form>
          <label className="block space-y-1.5 text-sm font-medium sm:hidden">Sort<select value={sort} onChange={(e) => { const [s, d] = e.target.value.split("."); onChange({ sort: s, dir: d }); }} className={cn(fieldClass, "h-11 font-normal")}>{SORT_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="block space-y-1.5 text-sm font-medium">Blogs per page<select value={limit} onChange={(e) => onChange({ limit: e.target.value })} className={cn(fieldClass, "h-11 font-normal")}>{SIZES.map((n) => <option key={n}>{n}</option>)}</select></label>
          <div className="lg:hidden">{saved}</div>
        </div>
        <div className="flex gap-2 border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"><Button variant="ghost" onClick={onClear}>Clear all</Button><Button className="flex-1" onClick={onClose}>Show {num(total)} blogs</Button></div>
      </SheetContent>
    </Sheet>
  );
}

/** A public blog nobody has sent to Claude has no editorial state worth showing. */
const idle = (r: ArticleRow) => r.statusGroup === "PUBLISHED" && r.editorial === "NOT_STARTED";
const SORTABLE: Partial<Record<ColumnKey, string>> = { score: "score", words: "words", views: "views", issues: "issues", created: "created", reviewed: "reviewed" };

type ListProps = { columns: ColumnKey[]; rows: ArticleRow[]; dim: boolean; selected: ReadonlySet<string>; toggle: (ids: string[], on: boolean) => void; sort: string; dir: string; onSort: (key: string) => void };
function List({ columns, rows, dim, selected, toggle, sort, dir, onSort }: ListProps) {
  const head = (label: string, key?: string, className?: string) => (
    <th scope="col" className={cn("px-3 py-2 text-left font-medium", className)} aria-sort={key && sort === key ? (dir === "asc" ? "ascending" : "descending") : undefined}>
      {key ? <button type="button" onClick={() => onSort(key)} className="inline-flex items-center gap-1 hover:text-foreground">{label}{sort === key && (dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}</button> : label}
    </th>
  );
  const box = (r: ArticleRow) => <input type="checkbox" className="size-5 accent-primary" aria-label={`Select ${r.title}`} checked={selected.has(r._id)} onChange={(e) => toggle([r._id], e.target.checked)} />;
  const title = (r: ArticleRow) => <Link prefetch={false} href={`/admin/content-quality/${r._id}`} className="break-words font-medium leading-snug text-foreground hover:text-primary hover:underline">{r.title}</Link>;
  const similar = (r: ArticleRow) => r.similar[0] && <span className="mt-1 block text-xs text-muted-foreground" title={r.similar.map((s) => `${s.title} (${Math.round(s.score * 100)}%)`).join("\n")}>{r.similar[0].kind === "TEXT" ? "Shares text with" : "Same topic as"} {r.similar[0].title.slice(0, 48)}</span>;
  const extra = (r: ArticleRow) => (
    <>
      {r.draft === "DRAFT" && <Badge className="whitespace-nowrap text-[10px]">{r.readAt ? "Draft read" : "Draft waiting"}</Badge>}
      {r.scheduledAt ? <Badge variant="success" className="whitespace-nowrap text-[10px]">Scheduled</Badge> : r.draft === "APPROVED" && <Badge variant="success" className="whitespace-nowrap text-[10px]">Draft approved</Badge>}
      {r.priority !== 0 && <Badge variant="outline" className="whitespace-nowrap text-[10px]">{r.priority > 0 ? "High priority" : "Low priority"}</Badge>}
      {r.excluded && <Badge variant="outline" className="whitespace-nowrap text-[10px]">Left out</Badge>}
      {r.contentOrigin && <Badge variant="outline" className="whitespace-nowrap text-[10px]">{r.contentOrigin === "AI_GENERATED" ? "AI generated" : "AI-assisted"}</Badge>}
    </>
  );
  const small = (text: React.ReactNode) => <span className="whitespace-nowrap text-xs">{text}</span>;
  const cell: Record<ColumnKey, (r: ArticleRow) => React.ReactNode> = {
    editorial: (r) => idle(r) ? <span className="text-muted-foreground">–</span> : <span title={r.editorialNote || undefined}><EditorialBadge value={r.editorial} /></span>,
    label: (r) => <ClassificationBadge value={r.classification} />, score: (r) => <ScoreText row={r} />,
    words: (r) => <span className="tabular-nums">{r.words ?? "–"}</span>, views: (r) => <span className="tabular-nums">{num(r.views)}</span>,
    issues: (r) => (
      <span className="flex flex-wrap gap-1">
        {r.issues.slice(0, 3).map((i) => <Badge key={i.code} variant={i.severity === "high" ? "destructive" : "secondary"} title={i.detail} className="whitespace-nowrap text-[10px]">{issueLabel(i.code)}</Badge>)}
        {r.issues.length > 3 && <span className="text-xs text-muted-foreground" title={r.issues.map((i) => issueLabel(i.code)).join(", ")}>+{r.issues.length - 3}</span>}
        {!r.analyzedAt && <span className="text-xs text-muted-foreground">Not analysed</span>}
      </span>
    ),
    action: (r) => <span className="text-xs" title={r.classificationReason}>{r.recommendedAction}</span>,
    created: (r) => small(formatDate(r.createdAt)), reviewed: (r) => small(r.reviewedAt ? formatDate(r.reviewedAt) : <span className="text-muted-foreground">Never</span>),
  };
  const shown = COLUMNS.filter(([k]) => columns.includes(k));

  return (
    <div className={cn("transition-opacity", dim && "opacity-60")}>
      <div className="hidden overflow-x-auto rounded-xl border border-border bg-card lg:block">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground"><tr><th scope="col" className="w-10 px-3 py-2"><span className="sr-only">Select</span></th>{head("Blog", "title", "w-[36%]")}{head("Status")}{shown.map(([k, l]) => <Fragment key={k}>{head(l, SORTABLE[k])}</Fragment>)}</tr></thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r._id} className={cn("align-top", selected.has(r._id) && "bg-primary/5")}>
                <td className="px-3 py-3">{box(r)}</td>
                <td className="px-3 py-3">{title(r)}<span className="mt-0.5 block text-xs text-muted-foreground">{r.category || "No category"}, {r.author}</span>{similar(r)}</td>
                <td className="px-3 py-3"><span className="flex flex-col items-start gap-1"><StatusBadge value={r.statusGroup} />{extra(r)}</span></td>
                {shown.map(([k]) => <td key={k} className="px-3 py-3">{cell[k](r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card lg:hidden">
        {rows.map((r) => (
          <li key={r._id} className={cn("flex gap-3 px-3 py-3 text-sm", selected.has(r._id) && "bg-primary/5")}>
            <label className="-m-2 self-start p-2 pt-2.5">{box(r)}</label>
            <div className="min-w-0 flex-1 space-y-1.5">
              {title(r)}
              <p className="break-words text-xs text-muted-foreground">{r.category || "No category"}, {r.author}, {num(r.views)} views, {r.words ?? 0} words</p>
              <p className="flex flex-wrap gap-1"><StatusBadge value={r.statusGroup} />{!idle(r) && <EditorialBadge value={r.editorial} />}{extra(r)}</p>
              {similar(r)}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ArchiveHistory({ onUndo }: { onUndo: (r: BulkRequest) => void }) {
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ["content", "bulk"], queryFn: contentApi.bulkHistory, enabled: open, staleTime: 60_000 });
  return (
    <details className="rounded-xl border border-border bg-card text-sm" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="min-h-11 cursor-pointer px-4 py-3 font-medium">Archive history and undo</summary>
      {isLoading ? <Skeleton className="m-4 h-12" /> : !data?.length ? <p className="px-4 pb-4 text-muted-foreground">Nothing yet.</p> : (
        <ul className="divide-y divide-border border-t border-border">
          {data.map((b) => (
            <li key={b._id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
              <span className="font-medium">{b.action === "ARCHIVE" ? "Archived" : "Restored"} {b.done} of {b.total}</span>
              <span className="min-w-0 flex-1 basis-48 break-words text-muted-foreground">{b.reason}, {formatDate(b.createdAt)}{b.failed ? `, ${b.failed} failed` : ""}{b.state === "RUNNING" ? ", not finished" : ""}</span>
              {b.done > 0 && <Button variant="outline" size="sm" className="h-10" onClick={() => onUndo({ action: b.action === "ARCHIVE" ? "RESTORE" : "ARCHIVE", undoOf: b._id, reason: `Undo: ${b.reason}` })}><RotateCcw /> Undo</Button>}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
