"use client";

import { use, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, ExternalLink, Loader2, RotateCcw, Save, Upload } from "lucide-react";
import { useRequireAdmin } from "@/hooks/use-require-admin";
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
  const { user, isLoading } = useRequireAdmin();
  if (isLoading) return <div className="p-6"><Skeleton className="h-96 w-full" /></div>;
  if (!user || user.role !== "Admin") return null;
  return <Workspace id={id} />;
}

function Workspace({ id }: { id: string }) {
  const qc = useQueryClient();
  // No refetch on focus: it would replace the text while an editor is typing.
  const { data, error, isPending, refetch } = useQuery({ queryKey: ["content", "article", id], queryFn: () => contentApi.detail(id), refetchOnWindowFocus: false, staleTime: Infinity });
  const [tab, setTab] = useState("preview");
  const [bulk, setBulk] = useState<BulkRequest | null>(null);
  const reload = () => qc.invalidateQueries({ queryKey: ["content"] });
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
  const isPublic = article.status === "PUBLISHED" || article.status === "ADMIN_PUBLISHED";
  const isArchived = article.status === "ARCHIVED";

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <header className="space-y-3">
        <Link href="/admin/content-quality" onClick={(e) => { if (window.history.length > 1) { e.preventDefault(); window.history.back(); } }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Articles</Link>
        <h1 className="break-words font-serif text-2xl font-semibold leading-tight tracking-tight">{article.title}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant={isPublic ? "success" : "secondary"}>{article.status.replace(/_/g, " ").toLowerCase()}</Badge>
          <ClassificationBadge value={review.classification} />
          {draft && <Badge>{draft.state === "APPROVED" ? "Draft approved" : "Draft waiting"}</Badge>}
          <span>{article.category} · {article.author?.fullName ?? "BloggerSpace"} · {formatDate(article.createdAt)} · {article.views} views</span>
        </div>
        {isArchived && article.archive && <p className="rounded-xl bg-muted px-4 py-2 text-sm">Archived{article.archive.archivedAt ? ` on ${formatDate(article.archive.archivedAt)}` : ""}: {article.archive.reason}{article.archive.redirectTo ? `. Redirects to /blogs/${article.archive.redirectTo}` : ""}</p>}
        <div className="flex flex-wrap gap-2">
          {isPublic && <Button asChild variant="outline" size="sm"><a href={`/blogs/${encodeURIComponent(article.slug)}`} target="_blank" rel="noreferrer"><ExternalLink /> Public page</a></Button>}
          <Button variant="outline" size="sm" onClick={() => exportOne.mutate()} disabled={exportOne.isPending}>Export for editing</Button>
          {isPublic && <Button variant="outline" size="sm" onClick={() => setBulk({ action: "ARCHIVE", ids: [id] })}>Archive</Button>}
          {isArchived && <Button variant="outline" size="sm" onClick={() => setBulk({ action: "RESTORE", ids: [id] })}>Restore</Button>}
        </div>
      </header>

      {article.sharesAddressWith && isPublic && <SharedAddress id={id} slug={article.slug} other={article.sharesAddressWith} onDone={reload} />}
      {draft && <DraftBar key={draft._id} data={data} onDone={reload} onCompare={() => setTab("compare")} />}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="max-w-full justify-start overflow-x-auto">
          <TabsTrigger value="preview">Live text</TabsTrigger>
          <TabsTrigger value="compare" disabled={!draft}>Compare</TabsTrigger>
          <TabsTrigger value="edit">{draft ? "Edit draft" : "Edit"}</TabsTrigger>
          <TabsTrigger value="review">Review</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="preview"><div className="mx-auto max-w-3xl rounded-2xl border border-border bg-card px-4 pb-6 sm:px-8"><ArticleHtml html={article.previewHtml} /></div></TabsContent>
        <TabsContent value="compare">{draft && <CompareView before={article.previewHtml} after={draft.html} beforeLabel="Live now" afterLabel={`Draft, version ${draft.version}`} />}</TabsContent>
        {/* Stays mounted, so looking at another tab does not lose typed text. */}
        <TabsContent value="edit" forceMount className="data-[state=inactive]:hidden">
          <Editor key={`${data.latestVersion}-${article.contentHash}`} data={data} onSaved={async () => { await reload(); setTab("compare"); window.scrollTo({ top: 0 }); }} />
        </TabsContent>
        <TabsContent value="review"><ReviewPanel key={`${review.reviewedAt}-${article.contentHash}`} data={data} onSaved={reload} /></TabsContent>
        <TabsContent value="history"><History data={data} onDone={reload} /></TabsContent>
      </Tabs>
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
    <form className="space-y-2 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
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
  const [open, setOpen] = useState<"approve" | "publish" | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const done = (m: { message: string }) => { toast.success(m.message); setOpen(null); onDone(); };
  const onError = (e: unknown) => toast.error(apiMessage(e));
  const approve = useMutation({ mutationFn: () => contentApi.approve(draft._id, { checklist: ticked, note }), onSuccess: done, onError });
  const publish = useMutation({ mutationFn: () => contentApi.publish(draft._id, isArchived), onSuccess: done, onError });
  const discard = useMutation({ mutationFn: () => contentApi.discardDraft(draft._id), onSuccess: done, onError });
  const busy = approve.isPending || publish.isPending || discard.isPending;
  const items = Object.entries(data.checklist);

  return (
    <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-sm">
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-medium">Version {draft.version} · {draft.source === "IMPORT" ? "imported" : "edited here"} by {draft.createdBy}{draft.aiAssisted ? " · AI tools used" : ""}</p>
        <p className="break-words text-xs text-muted-foreground">
          {draft.stale ? "The live article changed after this draft was written. Compare, then save the draft again." : draft.state === "APPROVED" ? `Approved: ${draft.approval?.note}` : draft.note || "Compare it with the live text, then approve it. Visitors do not see it yet."}
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={onCompare}>Compare</Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => discard.mutate()}>Set aside</Button>
      {draft.state === "DRAFT"
        ? <Button size="sm" disabled={busy || draft.stale} onClick={() => setOpen("approve")}><CheckCircle2 /> Approve</Button>
        : <Button size="sm" disabled={busy || draft.stale} onClick={() => setOpen("publish")}><Upload /> Publish</Button>}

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
const SOURCE: Record<RevisionMeta["source"], string> = { ORIGINAL: "original text", EXTERNAL_EDIT: "edited on another screen", EDITOR: "edited here", IMPORT: "imported", ROLLBACK: "brought back" };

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
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card text-sm">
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
