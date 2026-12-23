"use client";

import { use, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, Loader2, RotateCcw, Save, Sparkles, Upload, X } from "lucide-react";
import { AdminOnly, EditorialBadge } from "@/components/admin/kit";
import { AiPanel } from "@/components/admin/content/ai-panel";
import { ImproveDialog, type ImproveRequest } from "@/components/admin/editorial/improve-dialog";
import { editorialApi } from "@/lib/api/editorial";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { BulkDialog, type BulkRequest } from "@/components/admin/content/bulk-dialog";
import { ArticleHtml, CompareView } from "@/components/admin/content/compare-view";
import { ClassificationBadge } from "@/components/admin/content/labels";
import { ReviewPanel } from "@/components/admin/content/review-panel";
import { apiMessage, contentApi, downloadFile, type ArticleDetail, type RevisionMeta } from "@/lib/api/content";
import { formatDate } from "@/lib/utils/html";

const TipTapEditor = dynamic(() => import("@/components/editor/tiptap-editor").then((m) => m.TipTapEditor), {
  ssr: false,
  loading: () => <Skeleton className="h-96 w-full" />,
});

export default function ContentArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AdminOnly><Workspace key={id} id={id} /></AdminOnly>;
}

function Workspace({ id }: { id: string }) {
  const qc = useQueryClient();
  // No refetch on focus: it would replace the text while an editor is typing.
  const { data, error, isPending, refetch } = useQuery({ queryKey: ["content", "article", id], queryFn: () => contentApi.detail(id), refetchOnWindowFocus: false, staleTime: Infinity });
  const [chosenTab, setTab] = useState<string | null>(null);
  const [improve, setImprove] = useState<ImproveRequest | null>(null);
  // Next and previous go through the drafts that wait for a person.
  const waiting = useQuery({ queryKey: ["content", "waiting"], queryFn: () => contentApi.matchingIds({ flag: "draft" }) });
  const [bulk, setBulk] = useState<BulkRequest | null>(null);
  const reload = () => qc.invalidateQueries({ queryKey: ["content"] });
  const keepArchived = useMutation({
    mutationFn: () => editorialApi.setStatus(id, "KEEP_ARCHIVED", "Decided by an admin"),
    onSuccess: (m) => { toast.success(m.message); reload(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  // A passage selected in the article becomes the thing to improve.
  const openImprove = () => {
    const passage = window.getSelection()?.toString().trim() ?? "";
    setImprove(passage.length >= 20 ? { ids: [id], action: "PARAGRAPH", paragraph: passage.slice(0, 4000) } : { ids: [id] });
  };
  const exportOne = useMutation({
    mutationFn: () => contentApi.exportArticles([id]),
    onSuccess: (d) => downloadFile(`${data?.article.slug.slice(0, 60)}.json`, JSON.stringify(d, null, 2)),
    onError: (e) => toast.error(apiMessage(e)),
  });

  if (isPending) return <div className="space-y-3 p-6"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-96 w-full" /></div>;
  if (error || !data) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-6 py-16 text-center">
        <p role="alert">{apiMessage(error, "This article could not be loaded.")}</p>
        <Button onClick={() => refetch()}>Try again</Button>
      </main>
    );
  }
  const { article, draft, review } = data;
  const tab = chosenTab ?? (draft ? "compare" : "preview");
  const ids = waiting.data?.ids ?? [];
  const at = ids.indexOf(id);
  const inQueue = review.editorial.status === "QUEUED" || review.editorial.status === "IN_PROGRESS";
  const isPublic = article.status === "PUBLISHED" || article.status === "ADMIN_PUBLISHED";
  const isArchived = article.status === "ARCHIVED";

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 px-4 pb-32 pt-6 sm:px-6 lg:pb-8">
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-3">
        <Link href="/admin/content-quality" onClick={(e) => { if (window.history.length > 1) { e.preventDefault(); window.history.back(); } }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Articles</Link>
          {ids.length > 0 && (
            <nav aria-label="Drafts waiting" className="flex items-center gap-1 text-sm text-muted-foreground">
              <span className="tabular-nums">{at >= 0 ? `Draft ${at + 1} of ${ids.length}` : `${ids.length} drafts waiting`}</span>
              {([["Previous draft", ids[at - 1], ChevronLeft], ["Next draft", ids[at + 1], ChevronRight]] as const).map(([label, to, Icon]) => to
                ? <Button key={label} asChild variant="ghost" size="icon"><Link href={`/admin/content-quality/${to}`} replace aria-label={label}><Icon /></Link></Button>
                : <Button key={label} variant="ghost" size="icon" disabled aria-label={label}><Icon /></Button>)}
            </nav>
          )}
        </div>
        <h1 className="break-words text-xl font-semibold leading-snug tracking-tight sm:text-2xl">{article.title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant={isPublic ? "success" : "secondary"}>{article.status.replace(/_/g, " ").toLowerCase()}</Badge>
          {!(isPublic && review.editorial.status === "NOT_STARTED") && <EditorialBadge value={review.editorial.status} />}
          <ClassificationBadge value={review.classification} />
          {draft && <Badge>{draft.state === "APPROVED" ? "Draft approved" : "Draft waiting"}</Badge>}
          <span>{article.category} · {article.author?.fullName ?? "BloggerSpace"} · {formatDate(article.createdAt)} · {article.views} views</span>
        </div>
        {isArchived && article.archive && <p className="rounded-xl bg-muted px-4 py-2 text-sm">Archived{article.archive.archivedAt ? ` on ${formatDate(article.archive.archivedAt)}` : ""}: {article.archive.reason}{article.archive.redirectTo ? `. Redirects to /blogs/${article.archive.redirectTo}` : ""}</p>}
        {draft && draft.title !== article.title && <p className="break-words text-sm"><span className="text-muted-foreground">New title:</span> {draft.title}</p>}
        <div className="flex flex-wrap gap-2">
          {/* onPointerDown keeps the selected passage from being cleared by the click. */}
          <Button size="sm" disabled={inQueue || draft?.state === "APPROVED"} onPointerDown={(e) => e.preventDefault()} onClick={openImprove} title="Select a passage first to improve only that"><Sparkles /> {inQueue ? "In the queue" : "Improve with Claude"}</Button>
          {isArchived && review.editorial.status !== "KEEP_ARCHIVED" && !inQueue && !draft && <Button variant="outline" size="sm" disabled={keepArchived.isPending} onClick={() => keepArchived.mutate()}><Archive /> Keep archived</Button>}
          {isPublic && <Button asChild variant="outline" size="sm"><a href={`/blogs/${encodeURIComponent(article.slug)}`} target="_blank" rel="noreferrer"><ExternalLink /> Public page</a></Button>}
          <Button variant="outline" size="sm" onClick={() => exportOne.mutate()} disabled={exportOne.isPending}>Export</Button>
          {isPublic && <Button variant="outline" size="sm" onClick={() => setBulk({ action: "ARCHIVE", ids: [id] })}>Archive</Button>}
          {isArchived && <Button variant="outline" size="sm" onClick={() => setBulk({ action: "RESTORE", ids: [id] })}>Restore</Button>}
        </div>
      </header>

      {article.sharesAddressWith && isPublic && <SharedAddress id={id} slug={article.slug} other={article.sharesAddressWith} onDone={reload} />}
      <AiPanel data={data} />
      {draft && <DraftBar key={draft._id} data={data} onDone={reload} onCompare={() => setTab("compare")} />}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="max-w-full justify-start overflow-x-auto">
          <TabsTrigger value="preview">{isPublic ? "Live text" : "Stored text"}</TabsTrigger>
          <TabsTrigger value="compare" disabled={!draft}>Compare</TabsTrigger>
          <TabsTrigger value="edit">{draft ? "Edit draft" : "Edit"}</TabsTrigger>
          <TabsTrigger value="review">Review</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="preview"><div className="mx-auto max-w-3xl rounded-xl border border-border bg-card px-4 pb-6 sm:px-8"><ArticleHtml html={article.previewHtml} /></div></TabsContent>
        <TabsContent value="compare">{draft && <CompareView before={article.previewHtml} after={draft.html} beforeLabel="Original" afterLabel="Improved" />}</TabsContent>
        {/* Stays mounted, so looking at another tab does not lose typed text. */}
        <TabsContent value="edit" forceMount className="data-[state=inactive]:hidden">
          <Editor key={`${data.latestVersion}-${article.contentHash}`} data={data} onSaved={async () => { await reload(); setTab("compare"); window.scrollTo({ top: 0 }); }} />
        </TabsContent>
        <TabsContent value="review"><ReviewPanel key={`${review.reviewedAt}-${article.contentHash}`} data={data} onSaved={reload} /></TabsContent>
        <TabsContent value="history"><History data={data} onDone={reload} /></TabsContent>
      </Tabs>
      {improve && <ImproveDialog request={improve} onClose={() => setImprove(null)} onDone={reload} />}
      {bulk && <BulkDialog request={bulk} onClose={() => setBulk(null)} onDone={reload} />}
    </main>
  );
}

function SharedAddress({ id, slug, other, onDone }: { id: string; slug: string; other: string; onDone: () => void }) {
  const [value, setValue] = useState("");
  const save = useMutation({
    mutationFn: () => contentApi.separateAddress(id, value.trim()),
    onSuccess: (m) => { toast.success(m.message); onDone(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <form className="space-y-2 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <p>This article has the same address as “{other}” (/blogs/{slug}), so visitors can open only one of them. Give this one its own address. Nothing else changes.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor="newAddress">/blogs/</Label>
        <Input id="newAddress" value={value} onChange={(e) => setValue(e.target.value)} placeholder="a-clear-address" className="h-9 w-full max-w-sm" />
        <Button size="sm" disabled={!value.trim() || save.isPending}>Save address</Button>
      </div>
    </form>
  );
}

function DraftBar({ data, onDone, onCompare }: { data: ArticleDetail; onDone: () => void; onCompare: () => void }) {
  const draft = data.draft!;
  const isArchived = data.article.status === "ARCHIVED";
  const [open, setOpen] = useState<"approve" | "publish" | "reject" | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const done = (m: { message: string }) => { toast.success(m.message); setOpen(null); onDone(); };
  const onError = (e: unknown) => toast.error(apiMessage(e));
  const approve = useMutation({ mutationFn: () => contentApi.approve(draft._id, { checklist: ticked, note }), onSuccess: done, onError });
  const publish = useMutation({ mutationFn: () => contentApi.publish(draft._id, isArchived), onSuccess: done, onError });
  const discard = useMutation({ mutationFn: () => contentApi.discardDraft(draft._id, note), onSuccess: done, onError });
  const busy = approve.isPending || publish.isPending || discard.isPending;
  const items = Object.entries(data.checklist);

  return (
    <section aria-label="Draft" className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap items-center gap-2 border-t border-primary/30 bg-card px-4 py-3 text-sm shadow-[0_-4px_16px_rgb(0_0_0/0.06)] sm:gap-3 lg:sticky lg:bottom-auto lg:top-16 lg:rounded-xl lg:border lg:shadow-sm">
      <div className="min-w-0 flex-1 basis-full sm:basis-60">
        <p className="truncate font-medium">Version {draft.version} · {SOURCE[draft.source]}{draft.source !== "AI_WORKER" && ` by ${draft.createdBy}`}{draft.aiAssisted ? " · AI tools used" : ""}</p>
        <p className={`break-words text-xs text-muted-foreground ${draft.stale ? "" : "hidden sm:line-clamp-2"}`}>
          {draft.stale ? "The live article changed after this draft was written. Compare, then save the draft again." : draft.state === "APPROVED" ? `Approved: ${draft.approval?.note}` : "Private. Approving does not publish it."}
        </p>
      </div>
      <Button size="sm" variant="outline" className="hidden sm:inline-flex" onClick={onCompare}>Compare</Button>
      <Button size="sm" variant="outline" className="flex-1 sm:flex-none" disabled={busy} onClick={() => setOpen("reject")}><X /> Reject</Button>
      {draft.state === "DRAFT"
        ? <Button size="sm" className="flex-1 sm:flex-none" disabled={busy || draft.stale} onClick={() => setOpen("approve")}><CheckCircle2 /> Approve</Button>
        : <Button size="sm" className="flex-1 sm:flex-none" disabled={busy || draft.stale} onClick={() => setOpen("publish")}><Upload /> Publish</Button>}

      <Dialog open={open === "approve"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Approve version {draft.version}</DialogTitle><DialogDescription>Approving does not publish. Confirm only what you checked yourself.</DialogDescription></DialogHeader>
          <div className="space-y-2">
            {items.map(([key, label]) => (
              <label key={key} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={ticked.includes(key)} onChange={(e) => setTicked((t) => (e.target.checked ? [...t, key] : t.filter((k) => k !== key)))} />{label}</label>
            ))}
          </div>
          <div className="space-y-1.5"><Label htmlFor="approveNote">What did you check?</Label><Textarea id="approveNote" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: ran both samples on Node 22 and opened every link." /></div>
          <DialogFooter><Button variant="ghost" size="sm" onClick={() => setOpen(null)}>Cancel</Button><Button size="sm" disabled={busy || ticked.length < items.length || note.trim().length < 10} onClick={() => approve.mutate()}>{approve.isPending && <Loader2 className="animate-spin" />} Approve</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={open === "reject"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Reject version {draft.version}?</DialogTitle><DialogDescription>The draft is set aside and stays in the history. The article does not change.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="rejectNote">Reason (optional)</Label><Textarea id="rejectNote" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: the example does not match the question." /></div>
          <DialogFooter><Button variant="ghost" size="sm" onClick={() => setOpen(null)}>Cancel</Button><Button variant="destructive" size="sm" disabled={busy} onClick={() => discard.mutate()}>{discard.isPending && <Loader2 className="animate-spin" />} Reject draft</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={open === "publish"} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isArchived ? "Restore with the new text?" : "Publish version " + draft.version + "?"}</DialogTitle>
            <DialogDescription>
              {isArchived ? "This article is archived. It becomes public again with the approved text." : "The approved text replaces what visitors see now."} The address, author, comments, views and gems stay the same, and the current text stays in the history.{draft.aiAssisted ? " Readers will see the note that AI tools were used." : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter><Button variant="ghost" size="sm" onClick={() => setOpen(null)}>Cancel</Button><Button size="sm" disabled={busy} onClick={() => publish.mutate()}>{publish.isPending && <Loader2 className="animate-spin" />} {isArchived ? "Restore and publish" : "Publish"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Editor({ data, onSaved }: { data: ArticleDetail; onSaved: () => void }) {
  const { article, draft } = data;
  const [title, setTitle] = useState(draft?.title ?? article.title);
  const [category, setCategory] = useState(draft?.category ?? article.category);
  const [tags, setTags] = useState((draft?.tags ?? article.tags).join(", "));
  const [html, setHtml] = useState(draft?.html ?? article.previewHtml);
  const [note, setNote] = useState("");
  const [ai, setAi] = useState(draft?.aiAssisted ?? Boolean(article.contentOrigin));
  const recorded = Boolean(draft?.aiAssisted || article.contentOrigin);
  const [mode, setMode] = useState<"rich" | "html">("rich");
  const [dirty, setDirty] = useState(false);
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setDirty(true); };

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = useMutation({
    mutationFn: () => contentApi.saveDraft(article._id, {
      title, category, tags: tags.split(",").map((t) => t.trim()).filter(Boolean), html, note, aiAssisted: ai, baseHash: article.contentHash, latestVersion: data.latestVersion,
    }),
    onSuccess: (r) => {
      setDirty(false);
      toast.success(r.message, r.warnings.length ? { description: r.warnings.join(" · "), duration: 12_000 } : undefined);
      onSaved();
    },
    onError: (e) => toast.error(apiMessage(e), { duration: 10_000 }),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Saving creates a new draft version. The live article does not change.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="title">Title</Label><Input id="title" value={title} onChange={(e) => change(setTitle)(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="category">Category</Label><Input id="category" value={category} onChange={(e) => change(setCategory)(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="tags">Tags, separated by commas</Label><Input id="tags" value={tags} onChange={(e) => change(setTags)(e.target.value)} /></div>
      </div>
      <div className="flex gap-2">
        <Button size="sm" variant={mode === "rich" ? "secondary" : "ghost"} aria-pressed={mode === "rich"} onClick={() => setMode("rich")}>Rich text</Button>
        <Button size="sm" variant={mode === "html" ? "secondary" : "ghost"} aria-pressed={mode === "html"} onClick={() => setMode("html")}>HTML</Button>
      </div>
      {mode === "rich"
        ? <TipTapEditor content={html} onChange={change(setHtml)} />
        : <Textarea aria-label="Article HTML" className="min-h-[60vh] font-mono text-xs" spellCheck={false} value={html} onChange={(e) => change(setHtml)(e.target.value)} />}
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={ai} disabled={recorded} onChange={(e) => change(setAi)(e.target.checked)} />AI tools helped with this text. Readers see a short note when it is published.</label>
      <div className="space-y-1.5"><Label htmlFor="note">What changed? (optional)</Label><Input id="note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
      <Button onClick={() => save.mutate()} disabled={save.isPending || !dirty}>{save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save draft</Button>
    </div>
  );
}

const STATE: Record<RevisionMeta["state"], string> = { DRAFT: "Draft", APPROVED: "Approved draft", PUBLISHED: "Published", SUPERSEDED: "Replaced draft", SNAPSHOT: "Stored copy" };
const SOURCE: Record<RevisionMeta["source"], string> = { ORIGINAL: "original text", EXTERNAL_EDIT: "edited on another screen", EDITOR: "edited here", IMPORT: "imported", ROLLBACK: "brought back", AI_WORKER: "written by Claude" };

function History({ data, onDone }: { data: ArticleDetail; onDone: () => void }) {
  const [view, setView] = useState<string | null>(null);
  const [target, setTarget] = useState<RevisionMeta | null>(null);
  const [note, setNote] = useState("");
  const shown = useQuery({ queryKey: ["content", "revision", view], queryFn: () => contentApi.revision(view!), enabled: view !== null, staleTime: Infinity });
  const rollback = useMutation({
    mutationFn: () => contentApi.rollback(target!._id, note),
    onSuccess: (m) => { toast.success(m.message); setTarget(null); setNote(""); onDone(); },
    onError: (e) => toast.error(apiMessage(e)),
  });

  if (!data.revisions.length) return <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">No versions yet. The original text is stored as version 1 when you save the first draft.</p>;
  return (
    <div className="space-y-4">
      <ul className="divide-y divide-border rounded-xl border border-border bg-card text-sm">
        {data.revisions.map((r) => (
          <li key={r._id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-medium">Version {r.version} <span className="font-normal text-muted-foreground">· {STATE[r.state]}, {SOURCE[r.source]}</span> {r.isLive && <Badge variant="success">Live</Badge>}</p>
              <p className="break-words text-xs text-muted-foreground">{r.createdBy} · {formatDate(r.createdAt)}{r.note ? ` · ${r.note}` : ""}{r.approval ? ` · approved by ${r.approval.by}: ${r.approval.note}` : ""}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setView(view === r._id ? null : r._id)}>{view === r._id ? "Close" : "Compare with live"}</Button>
            {!r.isLive && ["SNAPSHOT", "PUBLISHED"].includes(r.state) && <Button size="sm" variant="outline" onClick={() => setTarget(r)}><RotateCcw /> Bring back</Button>}
          </li>
        ))}
      </ul>
      {view && (shown.data
        ? <CompareView before={shown.data.html} after={data.article.previewHtml} beforeLabel={`Version ${shown.data.version}`} afterLabel="Live now" />
        : shown.isError ? <p role="alert" className="text-sm text-destructive">{apiMessage(shown.error)}</p> : <Skeleton className="h-64 w-full" />)}
      <Dialog open={target !== null} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Bring back version {target?.version}?</DialogTitle><DialogDescription>{data.article.status === "ARCHIVED" ? "The article stays archived with this text." : "Visitors see this text right away."} The current text stays in the history. A waiting draft is set aside.</DialogDescription></DialogHeader>
          <div className="space-y-1.5"><Label htmlFor="rollbackNote">Why?</Label><Input id="rollbackNote" value={note} onChange={(e) => setNote(e.target.value)} placeholder="At least 10 characters" /></div>
          <DialogFooter><Button variant="ghost" size="sm" onClick={() => setTarget(null)}>Cancel</Button><Button size="sm" disabled={note.trim().length < 10 || rollback.isPending} onClick={() => rollback.mutate()}>{rollback.isPending && <Loader2 className="animate-spin" />} Bring back</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
