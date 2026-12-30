"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileUp, XCircle } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiMessage, contentApi, type ArchivePlan, type ImportPayload, type ImportReport, type LabelReport } from "@/lib/api/content";

type Loaded = { kind: "articles"; payload: ImportPayload } | { kind: "labels"; labels: unknown[] };

/** Accepts the exported JSON, Markdown files with front matter, a label file or an archive plan. Always checks before it saves. */
export function ImportDialog({ onClose, onPlan }: { onClose: () => void; onPlan: (plan: ArchivePlan) => void }) {
  const qc = useQueryClient();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [names, setNames] = useState("");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [labels, setLabels] = useState<(LabelReport & { saved: boolean }) | null>(null);

  const run = useMutation({
    mutationFn: async ({ input, save }: { input: Loaded; save: boolean }) => {
      if (input.kind === "labels") setLabels({ ...(await contentApi.importLabels(input.labels, !save)), saved: save });
      else setReport(await contentApi.importArticles(input.payload, !save));
      if (save) await qc.invalidateQueries({ queryKey: ["content"] });
    },
  });
  const read = useMutation({
    mutationFn: (files: File[]) => readFiles(files),
    onSuccess: (input) => {
      if (input.kind === "plan") return onPlan(input.plan);
      setLoaded(input);
      run.mutate({ input, save: false });
    },
  });

  const saved = report?.dryRun === false || labels?.saved;
  const ready = report?.ready ?? labels?.accepted ?? 0;
  const error = read.error ?? run.error;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import drafts or labels</DialogTitle>
          <DialogDescription>
            Choose the JSON file you exported and edited, one or more Markdown files, a label file, or an archive plan. Files are checked first. Blogs are saved as drafts and never published. A plan opens the archive preview.
          </DialogDescription>
        </DialogHeader>
        {!saved && (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground hover:bg-muted/50 focus-within:ring-2 focus-within:ring-ring">
            <FileUp className="size-6" aria-hidden="true" />
            <span>{names || "Choose .json or .md files"}</span>
            <input
              type="file" multiple accept=".json,.md,.markdown,application/json,text/markdown" className="sr-only"
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = ""; // choosing the same corrected file again must work
                if (!files.length) return;
                setNames(files.map((f) => f.name).join(", ").slice(0, 120));
                setReport(null); setLabels(null); run.reset();
                read.mutate(files);
              }}
            />
          </label>
        )}
        {(read.isPending || run.isPending) && <p className="flex items-center gap-2 text-sm" role="status"><Spinner /> Working…</p>}
        {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{apiMessage(error, error instanceof Error ? error.message : undefined)}</p>}

        {labels && (
          <div className="space-y-2 text-sm">
            <p>{labels.saved ? "Saved" : "Ready"}: {labels.accepted} labels ({Object.entries(labels.counts).map(([k, n]) => `${k.toLowerCase()} ${n}`).join(", ") || "none"}). Labels do not change what visitors see.</p>
            {labels.skippedTotal > 0 && (
              <details className="rounded-xl border border-border px-3 py-2">
                <summary className="cursor-pointer">{labels.skippedTotal} skipped</summary>
                <ul className="mt-2 max-h-40 overflow-y-auto text-xs">{labels.skipped.map((s, i) => <li key={i}>{s.slug}: {s.why}</li>)}</ul>
              </details>
            )}
          </div>
        )}
        {report && (
          <ul className="space-y-2">
            {report.results.map((r, i) => (
              <li key={`${r.slug}-${i}`} className="rounded-xl border border-border p-3 text-sm">
                <p className="flex items-start gap-2 font-medium">
                  {r.errors.length ? <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="Rejected" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-label="Ready" />}
                  <span className="min-w-0 break-words">
                    {r.saved && r.blogRef ? <Link href={`/admin/content-quality/${r.blogRef}`} className="text-primary underline-offset-4 hover:underline">{r.title}</Link> : r.title || r.slug || r.file}
                    <span className="block text-xs font-normal text-muted-foreground">{r.isNew ? "New blog" : "Draft of an existing blog"}{r.words ? ` · ${r.words} words · ${r.codeBlocks} code samples` : ""}{r.saved ? ` · saved as version ${r.version}` : ""}</span>
                  </span>
                </p>
                {r.errors.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-9 text-xs text-destructive">{r.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
                {r.warnings.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-9 text-xs text-muted-foreground">{r.warnings.map((e) => <li key={e}>{e}</li>)}</ul>}
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="ghost" size="sm" onClick={onClose}>{saved ? "Close" : "Cancel"}</Button>
          {loaded && !saved && ready > 0 && (
            <Button size="sm" disabled={run.isPending} onClick={() => run.mutate({ input: loaded, save: true })}>
              {loaded.kind === "labels" ? `Save ${ready} labels` : `Save ${ready} draft${ready === 1 ? "" : "s"}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

async function readFiles(files: File[]): Promise<Loaded | { kind: "plan"; plan: ArchivePlan }> {
  const payload: Required<ImportPayload> = { articles: [], files: [] };
  let labels: unknown[] | null = null;
  for (const file of files) {
    const text = await file.text();
    if (/\.(md|markdown)$/i.test(file.name)) { payload.files.push({ name: file.name, text }); continue; }
    let json: { articles?: unknown[]; labels?: unknown[] } & Partial<ArchivePlan>;
    try { json = JSON.parse(text); } catch { throw new Error(`${file.name} is not valid JSON.`); }
    if (Array.isArray(json.archive) && Array.isArray(json.keep)) {
      if (files.length > 1) throw new Error("Open an archive plan on its own.");
      return { kind: "plan", plan: { archive: json.archive, keep: json.keep } };
    }
    if (Array.isArray(json.labels)) labels = [...(labels ?? []), ...json.labels];
    else if (Array.isArray(json.articles)) payload.articles.push(...json.articles);
    else throw new Error(`${file.name} holds no blogs, labels or archive plan.`);
  }
  if (labels) {
    if (payload.articles.length || payload.files.length) throw new Error("Import labels and blogs separately.");
    return { kind: "labels", labels };
  }
  return { kind: "articles", payload };
}
