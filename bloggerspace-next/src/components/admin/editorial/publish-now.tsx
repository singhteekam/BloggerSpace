"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Loader2, Lock, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { Empty, ErrorBox, Meter, Panel } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, type PublishPreview, type PublishRecord } from "@/lib/api/editorial";
import { formatDate } from "@/lib/utils/html";
import { SureButton } from "./context";

const useDone = () => { const qc = useQueryClient(); return () => { void qc.invalidateQueries({ queryKey: ["editorial"] }); void qc.invalidateQueries({ queryKey: ["content"] }); }; };

/** Checks the chosen blogs again, shows every effect, and publishes only after a typed number. */
export function PublishNow({ ids, locked, onClose }: { ids: string[]; locked: boolean; onClose: () => void }) {
  const refresh = useDone();
  const { data, error, refetch } = useQuery({ queryKey: ["editorial", "publish"], queryFn: editorialApi.publishList });
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<PublishPreview | null>(null);
  const list = (data?.candidates ?? []).filter((c) => ids.includes(c.blog));
  const check = useMutation({ mutationFn: () => editorialApi.publishPreview(list.map((c) => c.blog), reason), onSuccess: setPreview, onError: (e) => toast.error(apiMessage(e)) });
  return (
    <div className="space-y-4">
      <Button variant="ghost" className="-ml-3 px-3" onClick={onClose}><ArrowLeft /> Planner</Button>
      {locked && <p className="flex items-center gap-2.5 rounded-xl bg-muted px-4 py-3 text-sm"><Lock aria-hidden="true" className="size-4 shrink-0" /> Publishing is locked. You can check these blogs here, but not publish them.</p>}
      {error ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : !data ? <Skeleton className="h-48 w-full" /> : !list.length ? <Empty>None of these blogs has an approved draft. Read and approve them in the Review Center first.</Empty> : preview ? <Confirm preview={preview} locked={locked} back={() => setPreview(null)} done={() => { refresh(); onClose(); }} /> : (
        <Panel title={`Publish ${list.length} now`} aside={ids.length > list.length ? `${ids.length - list.length} left out: no approved draft` : undefined}>
          <ul className="divide-y divide-border">{list.map((c) => <li key={c.blog} className="py-2.5 text-sm first:pt-0"><p className="break-words font-medium">{c.title}</p><p className="break-words text-xs text-muted-foreground">{c.author}, /blogs/{c.slug}</p></li>)}</ul>
          <form className="mt-3 grid gap-3 border-t border-border pt-4 sm:flex sm:items-end" onSubmit={(e) => { e.preventDefault(); check.mutate(); }}>
            <label className="block flex-1 space-y-1.5 text-sm font-medium sm:max-w-80">Reason, kept in the history<Input value={reason} onChange={(e) => setReason(e.target.value)} className="h-11 rounded-lg" placeholder="For example: January, part 1" /></label>
            <Button disabled={reason.trim().length < 3 || check.isPending}>{check.isPending && <Loader2 className="animate-spin" />} Check before publishing</Button>
          </form>
        </Panel>
      )}
    </div>
  );
}

function Confirm({ preview: p, locked, back, done }: { preview: PublishPreview; locked: boolean; back: () => void; done: () => void }) {
  const [typed, setTyped] = useState("");
  const [progress, setProgress] = useState(0);
  const apply = useMutation({
    mutationFn: async () => { let r; do { r = await editorialApi.publishApply(p.batchId!, p.ready); setProgress(r.done + r.failed.length); } while (r.left > 0); return r; },
    onSuccess: (r) => { toast[r.failed.length ? "warning" : "success"](`${r.done} published.`, r.failed.length ? { description: r.failed.map((f) => `${f.slug}: ${f.error}`).join("\n"), duration: 15000 } : undefined); done(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <div className="space-y-4">
      <Panel title={`${p.ready} ready, ${p.blocked} held back`} aside={`Public blogs: ${p.publicBefore} now, ${p.publicAfter} afterwards`}>
        <ul className="divide-y divide-border">
          {p.items.map((i) => (
            <li key={i.blog} className="space-y-1 py-3 text-sm first:pt-0">
              <p className="break-words font-medium">{i.title}</p>
              <p className="break-words text-xs text-muted-foreground">{i.url}, {i.author}, {i.words} words{i.oldTitle !== i.title ? `, was: ${i.oldTitle}` : ""}</p>
              {i.errors.map((e) => <p key={e} className="break-words text-destructive">Held back: {e}</p>)}
              {i.warnings.map((w) => <p key={w} className="break-words text-warning">Check: {w}</p>)}
            </li>
          ))}
        </ul>
      </Panel>
      {apply.isPending && <Meter value={progress} max={p.ready} label="Published" />}
      <form className="grid gap-3 sm:flex sm:items-end" onSubmit={(e) => { e.preventDefault(); apply.mutate(); }}>
        {p.ready > 0 && !locked && <label className="block space-y-1.5 text-sm font-medium">Type {p.ready} to make {p.ready === 1 ? "this blog" : "these blogs"} public<Input inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className="h-11 rounded-lg sm:w-40" /></label>}
        {p.ready > 0 && !locked && <Button disabled={typed !== String(p.ready) || apply.isPending}>{apply.isPending ? <Loader2 className="animate-spin" /> : <Send />} Publish {p.ready}</Button>}
        <Button type="button" variant="ghost" disabled={apply.isPending} onClick={back}>Back</Button>
      </form>
    </div>
  );
}

export function PublishHistory() {
  const { data, error, refetch } = useQuery({ queryKey: ["editorial", "publish"], queryFn: editorialApi.publishList });
  return (
    <Panel title="Published batches">
      {error ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : !data ? <Skeleton className="h-24 w-full" /> : !data.history.length ? <p className="text-sm text-muted-foreground">No batch has been published yet. Each one can be undone here.</p> : <ul className="-my-1 divide-y divide-border">{data.history.map((h) => <Batch key={h._id} item={h} />)}</ul>}
    </Panel>
  );
}
function Batch({ item: h }: { item: PublishRecord }) {
  const refresh = useDone();
  const undo = useMutation({
    mutationFn: async () => { let r; do { r = await editorialApi.publishUndo(h._id); } while (r.left > 0 && !r.failed.length); return r; },
    onSuccess: (r) => { toast[r.failed.length ? "warning" : "success"](r.failed.length ? r.failed.map((f) => `${f.slug}: ${f.error}`).join("\n") : `${r.undone} taken back.`); refresh(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 text-sm">
      <div className="min-w-0 flex-1 basis-48"><p className="break-words font-medium">{h.reason}</p><p className="text-xs text-muted-foreground">{formatDate(h.createdAt)}, {h.done} public of {h.total}{h.undone ? `, ${h.undone} taken back` : ""}{h.failed.length ? `, ${h.failed.length} failed` : ""}{h.state === "RUNNING" ? ", not finished" : ""}</p></div>
      {h.done > 0 && <SureButton size="sm" className="h-10" variant="outline" sure={`Take ${h.done} back`} pending={undo.isPending} onSure={() => undo.mutate()}><RotateCcw /> Undo</SureButton>}
    </li>
  );
}
