"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { AdminOnly, Empty, ErrorBox, Meter, Page, Panel } from "@/components/admin/kit";
import { StatusBadge } from "@/components/admin/content/labels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, type PublishPreview, type PublishRecord } from "@/lib/api/editorial";
import { formatDate } from "@/lib/utils/html";

export default function PublishPage() {
  return <AdminOnly><Publish /></AdminOnly>;
}

function Publish() {
  const qc = useQueryClient();
  const { data, error, refetch } = useQuery({ queryKey: ["editorial", "publish"], queryFn: editorialApi.publishList });
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<PublishPreview | null>(null);
  const check = useMutation({ mutationFn: () => editorialApi.publishPreview(selected, reason), onSuccess: setPreview, onError: (e) => toast.error(apiMessage(e)) });
  const done = () => { setPreview(null); setSelected([]); setReason(""); qc.invalidateQueries({ queryKey: ["editorial"] }); qc.invalidateQueries({ queryKey: ["content"] }); };
  const list = data?.candidates ?? [];

  return (
    <Page title="Publish drafts" intro="Puts several approved drafts on the site at once. Nothing else in this panel, and no AdSense decision, can start it.">
      {error ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : !data ? <Skeleton className="h-64 w-full" /> : preview ? <Confirm preview={preview} back={() => setPreview(null)} done={done} /> : !list.length ? (
        <Empty>No approved draft is waiting. Read a draft in <Link href="/admin/content-quality?flag=draft" className="font-medium text-primary underline underline-offset-2">Articles</Link> and approve it first.</Empty>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); check.mutate(); }}>
          <div className="flex items-center justify-between text-sm"><label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-primary" checked={selected.length === Math.min(list.length, data.maxBatch)} onChange={(e) => setSelected(e.target.checked ? list.slice(0, data.maxBatch).map((c) => c.blog) : [])} /> Select all</label><span className="text-muted-foreground">{selected.length} of {list.length} selected</span></div>
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {list.map((c) => (
              <li key={c.blog} className="flex items-start gap-3 px-4 py-3 text-sm">
                <input type="checkbox" className="mt-1 size-4 accent-primary" aria-label={`Select ${c.title}`} checked={selected.includes(c.blog)} disabled={!selected.includes(c.blog) && selected.length >= data.maxBatch} onChange={(e) => setSelected(e.target.checked ? [...selected, c.blog] : selected.filter((x) => x !== c.blog))} />
                <div className="min-w-0 flex-1"><Link href={`/admin/content-quality/${c.blog}`} className="break-words font-medium hover:text-primary hover:underline">{c.title}</Link><p className="mt-0.5 break-words text-xs text-muted-foreground">{c.author} · /blogs/{c.slug}{c.approvedAt ? ` · approved ${formatDate(c.approvedAt)}` : ""}</p><p className="mt-1 break-words text-xs">{c.note}</p></div>
                <StatusBadge value={c.statusGroup} />
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-end gap-3"><div className="w-full space-y-1.5 sm:w-80"><Label htmlFor="reason">Reason</Label><Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} className="h-10 rounded-lg" placeholder="For example: January articles, part 1" /></div><Button size="sm" className="h-10" disabled={!selected.length || reason.trim().length < 3 || check.isPending}>{check.isPending && <Loader2 className="animate-spin" />} Check {selected.length || ""} before publishing</Button></div>
        </form>
      )}
      {data && data.history.length > 0 && !preview && <Panel title="Earlier publications"><ul className="divide-y divide-border">{data.history.map((h) => <History key={h._id} item={h} done={done} />)}</ul></Panel>}
    </Page>
  );
}

function Confirm({ preview: p, back, done }: { preview: PublishPreview; back: () => void; done: () => void }) {
  const [typed, setTyped] = useState("");
  const [progress, setProgress] = useState(0);
  const apply = useMutation({
    mutationFn: async () => { let r; do { r = await editorialApi.publishApply(p.batchId!, p.ready); setProgress(r.done + r.failed.length); } while (r.left > 0); return r; },
    onSuccess: (r) => { toast[r.failed.length ? "warning" : "success"](`${r.done} published.`, r.failed.length ? { description: r.failed.map((f) => `${f.slug}: ${f.error}`).join("\n"), duration: 15000 } : undefined); done(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <div className="space-y-4">
      <Panel title={`${p.ready} ready, ${p.blocked} held back`} aside={`Public articles: ${p.publicBefore} now, ${p.publicAfter} afterwards`}>
        <ul className="divide-y divide-border">
          {p.items.map((i) => (
            <li key={i.blog} className="space-y-1 py-3 text-sm first:pt-0">
              <p className="break-words font-medium">{i.title}</p>
              <p className="break-words text-xs text-muted-foreground">{i.url} · {i.author} · {i.words} words{i.oldTitle !== i.title ? ` · was: ${i.oldTitle}` : ""}</p>
              {i.errors.map((e) => <p key={e} className="text-destructive">Held back: {e}</p>)}
              {i.warnings.map((w) => <p key={w} className="text-warning">Check: {w}</p>)}
            </li>
          ))}
        </ul>
      </Panel>
      {apply.isPending && <Meter value={progress} max={p.ready} label="Published" />}
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); apply.mutate(); }}>
        {p.ready > 0 && <div className="space-y-1.5"><Label htmlFor="confirm">Type {p.ready} to make {p.ready === 1 ? "this article" : "these articles"} public</Label><Input id="confirm" inputMode="numeric" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} className="h-10 w-32 rounded-lg" /></div>}
        <Button type="button" variant="ghost" size="sm" className="h-10" disabled={apply.isPending} onClick={back}>Back</Button>
        {p.ready > 0 && <Button size="sm" className="h-10" disabled={typed !== String(p.ready) || apply.isPending}>{apply.isPending ? <Loader2 className="animate-spin" /> : <Send />} Publish {p.ready}</Button>}
      </form>
    </div>
  );
}

function History({ item: h, done }: { item: PublishRecord; done: () => void }) {
  const [sure, setSure] = useState(false);
  const undo = useMutation({
    mutationFn: async () => { let r; do { r = await editorialApi.publishUndo(h._id); } while (r.left > 0 && !r.failed.length); return r; },
    onSuccess: (r) => { toast[r.failed.length ? "warning" : "success"](r.failed.length ? r.failed.map((f) => `${f.slug}: ${f.error}`).join("\n") : `${r.undone} taken back.`); done(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 text-sm first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-56"><p className="break-words font-medium">{h.reason}</p><p className="text-xs text-muted-foreground">{formatDate(h.createdAt)} · {h.done} public of {h.total}{h.undone ? `, ${h.undone} taken back` : ""}{h.failed.length ? `, ${h.failed.length} failed` : ""}{h.state === "RUNNING" ? ", not finished" : ""}</p></div>
      {h.done > 0 && (sure ? <><Button size="sm" variant="destructive" disabled={undo.isPending} onClick={() => undo.mutate()}>{undo.isPending && <Loader2 className="animate-spin" />} Take {h.done} back</Button><Button size="sm" variant="ghost" onClick={() => setSure(false)}>Cancel</Button></> : <Button size="sm" variant="outline" onClick={() => setSure(true)}><RotateCcw /> Undo</Button>)}
    </li>
  );
}
