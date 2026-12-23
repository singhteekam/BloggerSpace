"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { num } from "@/components/admin/kit";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, type BlogBulk, type BlogBulkAction } from "@/lib/api/editorial";
import { ApprovalFields, useApproval } from "@/components/admin/content/approval";

export type BlogBulkRequest = { action: BlogBulkAction; ids: string[]; value?: string | number; text?: string };
const TITLE: Record<BlogBulkAction, [title: string, help: string]> = {
  PRIORITY: ["Change the priority", "Blogs with a high priority are improved first."],
  PRESET: ["Assign a preset", "Used when automation reaches these blogs, and for those already waiting."],
  EXCLUDE: ["Leave out of the campaign", "Automation skips these blogs. You can still send them yourself."],
  INCLUDE: ["Take back into the campaign", "Automation may work on these blogs again."],
  REVIEW: ["Mark for review", "Moves their waiting drafts to Ready for review."],
  APPROVE: ["Approve the drafts you have read", "Only drafts that you opened and marked as read can be approved together. Approving publishes nothing."],
};

/** Shows how many blogs change, and which are left out and why, before anything is saved. */
export function BlogBulkDialog({ request, onClose, onDone }: { request: BlogBulkRequest; onClose: () => void; onDone: () => void }) {
  const qc = useQueryClient();
  const { action, ids, value } = request;
  const [title, help] = TITLE[action];
  const approval = useApproval();
  const body: BlogBulk = { action, ids, value };
  const preview = useQuery({ queryKey: ["editorial", "bulk-preview", body], queryFn: () => editorialApi.bulkPreview(body), staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
  const p = preview.data;
  const apply = useMutation({
    mutationFn: () => editorialApi.bulkApply({ ...body, ...(action === "APPROVE" ? { checklist: approval.ticked, note: approval.note } : {}) }, p!.changes),
    onSuccess: (r) => { toast[r.failed.length ? "warning" : "success"](r.message, r.failed.length ? { description: r.failed.map((f) => `${f.title}: ${f.why}`).join("\n"), duration: 15000 } : undefined); onDone(); onClose(); },
    onError: (e) => { toast.error(apiMessage(e)); void preview.refetch(); },
    onSettled: () => { void qc.invalidateQueries({ queryKey: ["editorial"], predicate: (q) => q.queryKey[1] !== "bulk-preview" }); void qc.invalidateQueries({ queryKey: ["content"] }); },
  });
  const ready = action !== "APPROVE" || approval.ready(p?.checklist);
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !apply.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{title}{request.text && `: ${request.text}`}</DialogTitle><DialogDescription>{help}</DialogDescription></DialogHeader>
        {preview.error ? <p role="alert" className="text-sm text-destructive">{apiMessage(preview.error)}</p> : !p ? <Skeleton className="h-32 w-full" /> : (
          <div className="space-y-4 text-sm">
            <p><b className="font-semibold">{num(p.changes)} of {num(ids.length)}</b> selected {ids.length === 1 ? "blog" : "blogs"} will change.{ids.length > p.changes + p.skippedTotal && ` ${num(ids.length - p.changes - p.skippedTotal)} do not exist any more.`}</p>
            {p.changes > 0 && <details className="rounded-lg border border-border px-3 py-2"><summary className="cursor-pointer font-medium">Which ones</summary><ul className="mt-2 max-h-48 space-y-1 overflow-y-auto break-words text-xs">{p.sample.map((t, i) => <li key={i}>{t}</li>)}{p.changes > p.sample.length && <li className="text-muted-foreground">and {num(p.changes - p.sample.length)} more</li>}</ul></details>}
            {p.skippedTotal > 0 && <details className="rounded-lg border border-border px-3 py-2"><summary className="cursor-pointer font-medium">{num(p.skippedTotal)} left out</summary><ul className="mt-2 max-h-48 space-y-1 overflow-y-auto break-words text-xs">{p.skipped.map((s) => <li key={s.slug}>{s.title} <span className="text-muted-foreground">({s.why.toLowerCase()})</span></li>)}</ul></details>}
            {action === "APPROVE" && p.changes > 0 && p.checklist && <ApprovalFields checklist={p.checklist} approval={approval} />}
          </div>
        )}
        <DialogFooter><Button variant="ghost" disabled={apply.isPending} onClick={onClose}>Cancel</Button><Button disabled={!p?.changes || !ready || apply.isPending || preview.isFetching} onClick={() => apply.mutate()}>{apply.isPending && <Loader2 className="animate-spin" />} {action === "APPROVE" ? "Approve" : "Change"} {p ? num(p.changes) : ""}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
