"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Archive, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiMessage, contentApi, downloadFile, type ArchivePlan, type BulkPreview, type BulkProgress } from "@/lib/api/content";

export type BulkRequest = { action: "ARCHIVE" | "RESTORE"; ids?: string[]; undoOf?: string; plan?: ArchivePlan; reason?: string };

/** Reason → preview of every effect → typed confirmation → progress. Nothing changes before the confirmation. */
export function BulkDialog({ request, onClose, onDone }: { request: BulkRequest; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const isArchive = request.action === "ARCHIVE";
  const [reason, setReason] = useState(request.reason ?? "");
  const [preview, setPreview] = useState<BulkPreview | null>(null);
  const [typed, setTyped] = useState("");
  const [progress, setProgress] = useState<BulkProgress | null>(null);

  const doPreview = useMutation({
    mutationFn: () => contentApi.bulkPreview({ ...request, reason }),
    onSuccess: (p) => { setPreview(p); setTyped(""); },
  });
  const apply = useMutation({
    mutationFn: async () => {
      if (!preview) return;
      let p: BulkProgress;
      do {
        p = await contentApi.bulkApply(preview.bulkId, preview.report.selected);
        setProgress(p);
      } while (p.left > 0);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["content"] }),
    onSuccess: onDone,
  });

  const finished = progress !== null && progress.left === 0;
  const error = doPreview.error ?? apply.error;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !apply.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isArchive ? "Archive articles" : "Restore articles"}</DialogTitle>
          <DialogDescription>
            {isArchive
              ? "Archived articles disappear from the public site. Text, author, comments, views and gems are kept. No email is sent, and you can restore them at any time."
              : "Restored articles become public again with their earlier status."}
          </DialogDescription>
        </DialogHeader>

        {request.plan && !preview && (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">The plan archives {request.plan.archive.length} articles and keeps {request.plan.keep.length} public. It is refused if it no longer matches the site.</p>
        )}
        {!preview && (
          <div className="space-y-1.5">
            <Label htmlFor="bulkReason">Reason (kept in the history of each article)</Label>
            <Input id="bulkReason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={isArchive ? "For example: overlaps the closures guide" : "For example: archived by mistake"} />
          </div>
        )}
        {preview && !finished && <Report preview={preview} />}
        {preview && !progress && (
          <div className="space-y-1.5">
            <Label htmlFor="bulkConfirm">Type <strong>{preview.report.selected}</strong> to confirm</Label>
            <Input id="bulkConfirm" inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
          </div>
        )}
        {progress && (
          <div className="space-y-2 text-sm" role="status">
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary transition-all" style={{ width: `${((progress.total - progress.left) / progress.total) * 100}%` }} />
            </div>
            <p>{progress.done} of {progress.total} {isArchive ? "archived" : "restored"}{finished ? "." : "…"}</p>
            {progress.failed.length > 0 && (
              <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs">
                {progress.failed.map((f) => <li key={f.slug}><strong>{f.slug}</strong>: {f.error}</li>)}
              </ul>
            )}
          </div>
        )}
        {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{apiMessage(error)}{progress && !finished ? " Press the button again to continue where it stopped." : ""}</p>}

        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={apply.isPending}>{finished ? "Close" : "Cancel"}</Button>
          {!preview && (
            <Button size="sm" onClick={() => doPreview.mutate()} disabled={reason.trim().length < 3 || doPreview.isPending}>
              {doPreview.isPending && <Loader2 className="animate-spin" />} Preview the effects
            </Button>
          )}
          {preview && !finished && (
            <Button size="sm" variant={isArchive ? "destructive" : "default"} onClick={() => apply.mutate()} disabled={typed.trim() !== String(preview.report.selected) || apply.isPending}>
              {apply.isPending ? <Loader2 className="animate-spin" /> : isArchive ? <Archive /> : <RotateCcw />}
              {isArchive ? "Archive" : "Restore"} {preview.report.selected}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Report({ preview }: { preview: BulkPreview }) {
  const r = preview.report;
  const facts = [
    [preview.action === "ARCHIVE" ? "To archive" : "To restore", r.selected],
    ["Public after", r.publicAfter],
    ["Need another look", r.needsReview.total],
    ["Links removed", r.brokenLinks.links],
  ] as const;
  return (
    <div className="space-y-4 text-sm">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {preview.skipped > 0 && <p className="text-muted-foreground">{preview.skipped} selected {preview.skipped === 1 ? "article is" : "articles are"} left out because the status does not fit.</p>}
      {r.unanalysedRemaining > 0 && <Warn>{r.unanalysedRemaining} remaining articles were never analysed, so links in them are not counted. Run the analysis first.</Warn>}
      {r.publicAfter < 20 && <Warn>Only {r.publicAfter} articles would stay public.</Warn>}
      {r.emptyCategories.length > 0 && <Warn>These categories disappear: {r.emptyCategories.join(", ")}.</Warn>}
      {r.emptyProfiles.length > 0 && <Warn>These authors have no public article left, so their profiles are not indexed: {r.emptyProfiles.join(", ")}.</Warn>}

      <Section title={`Need another look (${r.needsReview.total})`} show={r.needsReview.total > 0}>
        {r.needsReview.sample.map((a) => <li key={a._id}>{a.title} <span className="text-muted-foreground">· {a.classification.toLowerCase()} · {a.views} views</span></li>)}
        {r.needsReview.total > r.needsReview.sample.length && <li className="text-muted-foreground">and {r.needsReview.total - r.needsReview.sample.length} more</li>}
      </Section>
      <Section title={`Articles that lose links (${r.brokenLinks.articles})`} show={r.brokenLinks.articles > 0}>
        {r.brokenLinks.sample.map((a) => <li key={a.slug}>{a.title} <span className="text-muted-foreground">· {a.broken} of {a.total} links become plain text</span></li>)}
      </Section>
      <Section title={`Redirects (${r.redirects.length})`} show={r.redirects.length > 0}>
        {r.redirects.slice(0, 50).map((x) => <li key={x.from}>/blogs/{x.from} → /blogs/{x.to}</li>)}
      </Section>
      <Section title={`Categories (${r.categories.length})`} show={r.categories.length > 0}>
        {r.categories.map((c) => <li key={c.name}>{c.name || "No category"}: {c.before} → {c.after}</li>)}
      </Section>
      <Section title="Pages and sitemap" show>
        {r.navigation.map((n) => <li key={n.page}>{n.page}: {n.before} → {n.after}</li>)}
        <li>Articles in the sitemap: {r.sitemap.before} → {r.sitemap.after}</li>
        <li>Views on the selected articles so far: {r.views.selected.toLocaleString("en-IN")} of {r.views.total.toLocaleString("en-IN")}</li>
      </Section>
      <Button variant="outline" size="sm" onClick={() => downloadFile(`bulk-preview-${preview.bulkId}.json`, JSON.stringify(preview, null, 2))}>Download this preview</Button>
    </div>
  );
}

function Warn({ children }: { children: React.ReactNode }) {
  return <p className="flex gap-2 rounded-lg bg-warning/10 px-3 py-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" /><span>{children}</span></p>;
}
function Section({ title, show, children }: { title: string; show: boolean; children: React.ReactNode }) {
  if (!show) return null;
  return (
    <details className="rounded-xl border border-border px-3 py-2">
      <summary className="cursor-pointer font-medium">{title}</summary>
      <ul className="mt-2 max-h-52 space-y-1 overflow-y-auto break-words text-xs">{children}</ul>
    </details>
  );
}
