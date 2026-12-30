"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Circle, Copy, Lock, MoreHorizontal, Pencil, Search, SkipForward, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { AiPanel } from "@/components/admin/content/ai-panel";
import { ApproveDialog, RejectDialog } from "@/components/admin/content/approval";
import { ArticleHtml, CompareView } from "@/components/admin/content/compare-view";
import { StatusBadge } from "@/components/admin/content/labels";
import { EditorialBadge, Empty, ErrorBox, num } from "@/components/admin/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useDebounce } from "@/hooks/use-debounce";
import { useStored } from "@/hooks/use-stored";
import { apiMessage, contentApi, type ArticleDetail } from "@/lib/api/content";
import { editorialApi, timeAgo, type Decision, type ReviewGroup, type ReviewNeed } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { Chips, Pager, useAction, useStudioNav } from "./context";
import { ImproveDialog } from "./improve-dialog";
import type { PanelProps } from "./studio";
import { keepWhilePaging } from "@/lib/utils/keep-while-paging";

const GROUPS: [ReviewGroup, string, string][] = [
  ["ready", "Ready", "No draft is ready at the moment."], ["partial", "Partial", "No partially improved draft is waiting."], ["technical", "Technical", "No draft needs a technical review."],
  ["author", "Author", "No blog waits for its author."], ["overlap", "Overlaps", "No duplicate or merge candidate was found so far."], ["approved", "Approved", "No approved draft is waiting for publication."],
];
const NEEDS: [ReviewNeed | "", string][] = [["", "All"], ["questions", "Open questions"], ["evidence", "Missing evidence"], ["clear", "Nothing open"], ["priority", "High priority"], ["new", "New blogs"]];
const filterClass = "h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-none";
type Place = { blog: string; title: string; version: number; y: number };
const NO_PLACE: Place | null = null;

export function ReviewCenter({ query, state }: PanelProps) {
  const { setQuery } = useStudioNav();
  const params = new URLSearchParams(query);
  const blog = params.get("blog");
  const group = (GROUPS.find(([g]) => g === params.get("group"))?.[0] ?? "ready") as ReviewGroup;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const [text, setText] = useState("");
  const search = useDebounce(text.trim(), 350);
  const [need, category, sort] = [params.get("need") ?? "", params.get("category") ?? "", params.get("sort") ?? ""];
  const list = useQuery({ queryKey: ["editorial", "review", group, search, page, need, category, sort], queryFn: ({ signal }) => editorialApi.review({ group, search, page, need, category, sort }, signal), placeholderData: keepWhilePaging(["editorial", "review", group, search, page, need, category, sort], 4), staleTime: 20_000 });
  const [place] = useStored<Place | null>("bs-review-place", NO_PLACE);
  // The order is kept while reading: a decided draft leaves the list, but Next still works.
  const [trail, setTrail] = useState<string[]>([]);
  const to = (next: { blog?: string; group?: ReviewGroup; page?: number; need?: string; category?: string; sort?: string }, push = true) => {
    const p = new URLSearchParams();
    // Another group begins without the filters of the last one, except for the order.
    const kept = { need: next.group ? "" : need, category: next.group ? "" : category, sort, ...next };
    for (const k of ["need", "category", "sort"] as const) if (kept[k]) p.set(k, kept[k]);
    if ((next.group ?? group) !== "ready") p.set("group", next.group ?? group);
    if ((next.page ?? 1) > 1) p.set("page", String(next.page));
    if (next.blog) p.set("blog", next.blog);
    setQuery(p, push);
  };
  const counts = list.data?.counts;

  if (blog) {
    const order = trail.length ? trail : list.data?.ids ?? [];
    return <Reader key={blog} id={blog} order={order} open={(id) => { if (!trail.length) setTrail(order); to({ blog: id, page }, false); }} back={() => { setTrail([]); to({ page }, false); }} />;
  }
  const rows = list.data?.rows ?? [];
  const others = GROUPS.reduce((sum, [g]) => sum + (g === group || g === "approved" ? 0 : counts?.[g] ?? 0), 0);
  const resume = place && list.data?.ids.includes(place.blog) ? place : null;
  return (
    <div className="space-y-3">
      <Chips label="Groups" value={group} onChange={(g) => to({ group: g }, false)} options={GROUPS.map(([g, l]) => [g, l, counts?.[g]] as const)} />
      {resume && page === 1 && <button type="button" onClick={() => { setTrail(list.data!.ids); to({ blog: resume.blog }); }} className="flex w-full items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 px-4 py-3 text-left text-sm"><span className="min-w-0 flex-1"><span className="block text-xs text-muted-foreground">Continue where you stopped</span><span className="block break-words font-medium">{resume.title}</span></span><ChevronRight className="size-4 shrink-0 text-primary" /></button>}
      <div className="relative lg:max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input type="search" aria-label="Search drafts" value={text} onChange={(e) => { setText(e.target.value); if (page > 1) to({}, false); }} placeholder="Search drafts" className="h-11 pl-9 text-sm" /></div>
      <div className="grid grid-cols-2 gap-2 lg:max-w-2xl lg:grid-cols-3">
        <select aria-label="Order" className={cn(filterClass, "col-span-2 lg:order-last lg:col-span-1")} value={sort} onChange={(e) => to({ sort: e.target.value }, false)}><option value="">Open questions first</option><option value="topic">Grouped by subject</option></select>
        <select aria-label="What is open" className={filterClass} value={need} onChange={(e) => to({ need: e.target.value }, false)}>{NEEDS.map(([k, l]) => <option key={k} value={k}>{l}{k && list.data ? ` (${list.data.needs[k]})` : ""}</option>)}</select>
        <select aria-label="Subject" className={filterClass} value={category} onChange={(e) => to({ category: e.target.value }, false)}><option value="">Every subject</option>{(list.data?.categories ?? []).map((c) => <option key={c.name} value={c.name}>{c.name} ({c.count})</option>)}</select>
      </div>
      {list.error && !list.data ? <ErrorBox message={apiMessage(list.error)} retry={() => list.refetch()} /> : !list.data ? <div className="space-y-2" role="status" aria-busy="true" aria-label="Loading">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 w-full" />)}</div>
        : !rows.length ? <Empty>{search ? "No draft matches this search." : GROUPS.find(([g]) => g === group)![2]}{others > 0 && ` ${others} ${others === 1 ? "waits" : "wait"} in the other groups above.`}</Empty> : (
          <ul className={cn("divide-y divide-border overflow-hidden rounded-xl border border-border bg-card transition-opacity", list.isPlaceholderData && "opacity-60")}>
            {rows.map((r, i) => (
              <li key={r._id}>
                {sort === "topic" && r.category !== rows[i - 1]?.category && <h2 className="border-b border-border bg-muted px-4 py-2 text-xs font-medium">{r.category || "No category"}</h2>}
                <button type="button" onClick={() => { setTrail(list.data!.ids); to({ blog: r._id, page }); }} className="flex w-full items-start gap-3 px-4 py-3 text-left text-sm hover:bg-muted/50 focus-visible:bg-muted focus-visible:outline-none">
                  {r.readAt || r.draft === "APPROVED" ? <CheckCircle2 aria-label="Read" className="mt-0.5 size-4 shrink-0 text-success" /> : <Circle aria-label="Not read" className="mt-0.5 size-4 shrink-0 text-primary" />}
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className={cn("block break-words leading-snug", !r.readAt && "font-medium")}>{r.title}</span>
                    {r.note && <span className="line-clamp-2 break-words text-xs text-muted-foreground">{r.note}</span>}
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><EditorialBadge value={r.editorial} />{r.scheduledAt && <Badge variant="success">Scheduled</Badge>}{r.isNew && <Badge variant="outline">New blog</Badge>}{r.highStakes && <Badge variant="destructive">Needs a qualified person</Badge>}{r.questions > 0 && <Badge variant="warning">{r.questions} open {r.questions === 1 ? "point" : "points"}</Badge>}{r.evidence > 0 && <Badge variant="warning">{r.evidence} not proven</Badge>}{r.priority > 0 && <Badge variant="outline">High priority</Badge>}{r.category}, {num(r.views)} views{r.at && `, ${timeAgo(r.at)}`}</span>
                  </span>
                  <ChevronRight aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                </button>
              </li>
            ))}
          </ul>
        )}
      <Pager page={page} pages={list.data?.pages ?? 1} total={list.data?.total} onPage={(p) => to({ page: p }, false)} />
      {state.review.read > 0 && group === "ready" && <p className="text-xs text-muted-foreground">You marked {state.review.read} {state.review.read === 1 ? "draft" : "drafts"} as read. To approve several of them together, select them in the Blog Library.</p>}
    </div>
  );
}

type Ask = "approve" | "approveNext" | "reject" | "improve" | Decision;
const DECIDE: Partial<Record<Decision, [title: string, help: string]>> = {
  TECHNICAL: ["Needs a technical review", "For facts or code that someone with experience has to confirm."], AUTHOR: ["Needs the author's confirmation", "Write what the author has to confirm. No message is sent."],
  DUPLICATE: ["Mark as a duplicate", "Name the stronger blog. Nothing is redirected or deleted."], MERGE: ["Recommend a merge", "Name the blog that should take over the useful part."],
  UNSUITABLE: ["Keep archived", "This blog will not be improved or published."],
};

/** One draft at a time: summary first, then the text, with the actions always in reach. */
function Reader({ id, order, open, back }: { id: string; order: string[]; open: (id: string) => void; back: () => void }) {
  const qc = useQueryClient();
  const { data, error, refetch } = useQuery({ queryKey: ["content", "article", id], queryFn: () => contentApi.detail(id), staleTime: 60_000, refetchOnWindowFocus: false });
  const [ask, setAsk] = useState<Ask | null>(null);
  const [place, setPlace] = useStored<Place | null>("bs-review-place", NO_PLACE);
  const at = order.indexOf(id);
  const next = order[at + 1];
  const previous = at > 0 ? order[at - 1] : undefined;
  const draft = data?.draft ?? null;
  const read = useAction((on: boolean) => editorialApi.markRead(draft!._id, on));
  const settle = () => { void qc.invalidateQueries({ queryKey: ["editorial"] }); void qc.invalidateQueries({ queryKey: ["content"] }); };
  const forward = () => { if (next) open(next); else { toast.info("That was the last one in this list."); back(); } };

  // Remembers how far this draft was read, also after the browser was closed.
  const start = useRef(place);
  const [version, title] = [draft?.version, data?.article.title];
  useEffect(() => {
    if (version === undefined || !title) return;
    const s = start.current;
    if (s?.blog === id && s.version === version && window.scrollY < 40) window.scrollTo(0, s.y);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const note = () => { clearTimeout(timer); timer = setTimeout(() => setPlace({ blog: id, title, version, y: Math.round(window.scrollY) }), 400); };
    note();
    window.addEventListener("scroll", note, { passive: true });
    return () => { clearTimeout(timer); window.removeEventListener("scroll", note); };
  }, [id, version, title, setPlace]);

  const step = (label: string, to: string | undefined, Icon: typeof ChevronLeft) => <Button variant="ghost" size="icon" className="size-11" disabled={!to} aria-label={label} onClick={() => to && open(to)}><Icon /></Button>;
  const locked = draft?.state === "APPROVED";
  const inQueue = data && ["QUEUED", "IN_PROGRESS"].includes(data.review.editorial.status);

  return (
    <div className="space-y-4 pb-20">
      <div className="sticky top-14 z-20 -mx-4 flex items-center gap-1 border-b border-border bg-background/95 px-2 backdrop-blur sm:mx-0 sm:px-0">
        <Button variant="ghost" className="px-3" onClick={back}><ArrowLeft /> Drafts</Button>
        <span className="flex-1 text-center text-sm tabular-nums text-muted-foreground">{at >= 0 && `${at + 1} of ${order.length}`}</span>
        {step("Previous draft", previous, ChevronLeft)}{step("Next draft", next, ChevronRight)}
      </div>
      {error ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : !data ? <div className="space-y-3"><Skeleton className="h-8 w-3/4" /><Skeleton className="h-40 w-full" /><Skeleton className="h-96 w-full" /></div> : (
        <>
          <header className="space-y-2">
            <h1 className="break-words text-xl font-semibold leading-snug tracking-tight sm:text-2xl">{draft?.title ?? data.article.title}</h1>
            {draft && draft.title !== data.article.title && <p className="break-words text-sm text-muted-foreground">Was: {data.article.title}</p>}
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><StatusBadge value={data.article.status === "ARCHIVED" ? "ARCHIVED" : ["PUBLISHED", "ADMIN_PUBLISHED"].includes(data.article.status) ? "PUBLISHED" : "DRAFT"} /><EditorialBadge value={data.review.editorial.status} />{draft?.readAt && draft.state === "DRAFT" && <Badge variant="outline">Read by you</Badge>}{data.article.category}, {data.article.author?.fullName ?? "BloggerSpace"}, {num(data.article.views)} views</p>
            <p className="break-all text-xs text-muted-foreground">/blogs/{data.article.slug} <span className="whitespace-nowrap">(stays the same)</span></p>
          </header>
          {draft?.stale && <p role="alert" className="rounded-xl bg-warning/10 px-4 py-3 text-sm">The stored blog changed after this draft was written, so it cannot be approved. Ask for a new improvement, or edit and save it again.</p>}
          <AiPanel data={data} />
          {draft ? <CompareView before={data.article.previewHtml} after={draft.html} beforeLabel="Original" afterLabel="Improved" tools={<CopyButtons draft={draft} />} />
            : <div className="mx-auto max-w-3xl rounded-xl border border-border bg-card px-4 pb-6 sm:px-8"><ArticleHtml html={data.article.previewHtml} /></div>}

          <div role="region" aria-label="Decision" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-4px_16px_rgb(0_0_0/0.06)] lg:sticky lg:inset-x-auto lg:bottom-4 lg:rounded-xl lg:border lg:shadow-lg">
            <div className="flex items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="size-11 shrink-0" aria-label="More decisions"><MoreHorizontal /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="start" side="top" className="w-64">
                  <DropdownMenuItem disabled={inQueue || locked} onClick={() => setAsk("improve")}><Sparkles /> Ask for another improvement</DropdownMenuItem>
                  <DropdownMenuItem asChild><Link href={`/admin/content-quality/${id}?tab=edit`}><Pencil /> Edit by hand</Link></DropdownMenuItem>
                  {draft && <DropdownMenuItem onClick={() => setAsk("reject")} className="text-destructive focus:text-destructive"><X /> Reject this draft</DropdownMenuItem>}
                  <DropdownMenuSeparator />
                  {(Object.keys(DECIDE) as Decision[]).map((d) => <DropdownMenuItem key={d} disabled={inQueue} onClick={() => setAsk(d)}>{DECIDE[d]![0]}</DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
              {draft && !locked && <Button variant="outline" className="shrink-0 px-3 sm:px-5" aria-pressed={Boolean(draft.readAt)} disabled={read.isPending} onClick={() => read.mutate(!draft.readAt)}>{draft.readAt ? <CheckCircle2 className="text-success" /> : <Circle />} Read</Button>}
              <Button variant="ghost" className="px-3 lg:ml-auto" onClick={forward}><SkipForward /> <span className={cn(draft && !locked && "sr-only sm:not-sr-only")}>{draft && !locked ? "Skip" : "Next"}</span></Button>
              {locked ? <p className="ml-auto flex items-center gap-1.5 text-sm text-success"><CheckCircle2 className="size-4" /> Approved, not public</p> : draft ? (
                <>
                  <Button variant="outline" className="hidden sm:inline-flex" disabled={draft.stale || inQueue} onClick={() => setAsk("approve")}>Approve</Button>
                  <Button className="min-w-0 flex-1 px-3 lg:flex-none lg:px-5" disabled={draft.stale || inQueue} onClick={() => setAsk("approveNext")}><CheckCircle2 /> <span>Approve<span className="hidden min-[380px]:inline"> and next</span></span></Button>
                </>
              ) : <p className="ml-auto flex items-center gap-1.5 text-sm text-muted-foreground"><Lock className="size-4" /> No draft to approve</p>}
            </div>
          </div>
          {(ask === "approve" || ask === "approveNext") && draft && <ApproveDialog draft={draft} checklist={data.checklist} onClose={() => setAsk(null)} onDone={() => { settle(); if (ask === "approveNext") forward(); }} />}
          {ask === "reject" && draft && <RejectDialog draft={draft} onClose={() => setAsk(null)} onDone={() => { settle(); forward(); }} />}
          {ask === "improve" && <ImproveDialog request={{ ids: [id] }} onClose={() => setAsk(null)} onDone={settle} />}
          {ask && ask in DECIDE && <DecideDialog data={data} decision={ask as Decision} onClose={() => setAsk(null)} onDone={forward} />}
        </>
      )}
    </div>
  );
}

function CopyButtons({ draft }: { draft: NonNullable<ArticleDetail["draft"]> }) {
  const copy = async (what: string, plain: string, html?: string) => {
    try {
      if (html && "ClipboardItem" in window) await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([plain], { type: "text/plain" }), "text/html": new Blob([html], { type: "text/html" }) })]);
      else await navigator.clipboard.writeText(plain);
      toast.success(`${what} copied.`);
    } catch { toast.error("The browser did not allow copying."); }
  };
  return (
    <>
      <Button size="sm" variant="ghost" className="h-10 px-3" onClick={() => { const box = document.createElement("div"); box.innerHTML = draft.html; box.style.cssText = "position:fixed;left:-9999px"; document.body.append(box); const plain = box.innerText; box.remove(); void copy("Improved text", plain, draft.html); }}><Copy /> Copy text</Button>
      <Button size="sm" variant="ghost" className="h-10 px-3" onClick={() => copy("HTML", draft.html)}>Copy HTML</Button>
    </>
  );
}

function DecideDialog({ data, decision, onClose, onDone }: { data: ArticleDetail; decision: Decision; onClose: () => void; onDone: () => void }) {
  const [title, help] = DECIDE[decision]!;
  const other = decision === "DUPLICATE" || decision === "MERGE";
  const known = [...new Set([data.draft?.ai?.mergeWith, data.review.editorial.mergeWith, data.review.mergeInto, ...data.signals.similar.map((s) => s.slug)].filter((x): x is string => Boolean(x)))];
  const [mergeWith, setMerge] = useState(known[0] ?? "");
  const [note, setNote] = useState("");
  const save = useAction(() => editorialApi.decide(data.article._id, { decision, note, ...(other ? { mergeWith: mergeWith.trim() } : {}) }), () => { onClose(); onDone(); });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{help}</DialogDescription></DialogHeader>
        {other && <label className="block space-y-1.5 text-sm font-medium">Address of the stronger blog<Input list="stronger" value={mergeWith} onChange={(e) => setMerge(e.target.value)} placeholder="blog-slug" autoComplete="off" className="h-11 rounded-lg" /><datalist id="stronger">{known.map((s) => <option key={s} value={s} />)}</datalist></label>}
        <label className="block space-y-1.5 text-sm font-medium">Note{decision !== "AUTHOR" && " (optional)"}<Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        {data.draft?.state === "APPROVED" && <p className="text-sm">The approval of this draft is taken back.</p>}
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={save.isPending || (other && !mergeWith.trim()) || (decision === "AUTHOR" && note.trim().length < 5)} onClick={() => save.mutate(undefined)}>Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
