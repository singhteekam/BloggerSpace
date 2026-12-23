"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiMessage, contentApi } from "@/lib/api/content";

/** What a person confirms before a draft counts as approved. The server checks the same list. */
export function useApproval() {
  const [ticked, setTicked] = useState<string[]>([]);
  const [note, setNote] = useState("");
  return { ticked, note, setTicked, setNote, ready: (list?: Record<string, string>) => Boolean(list) && Object.keys(list!).every((k) => ticked.includes(k)) && note.trim().length >= 10 };
}

export function ApprovalFields({ checklist, approval: a }: { checklist: Record<string, string>; approval: ReturnType<typeof useApproval> }) {
  return (
    <div className="space-y-3">
      <div>{Object.entries(checklist).map(([key, label]) => (
        <label key={key} className="flex min-h-10 items-center gap-3 text-sm"><input type="checkbox" className="size-5 shrink-0 accent-primary" checked={a.ticked.includes(key)} onChange={(e) => a.setTicked(e.target.checked ? [...a.ticked, key] : a.ticked.filter((k) => k !== key))} />{label}</label>
      ))}</div>
      <div className="space-y-1.5"><Label htmlFor="approveNote">What did you check?</Label><Textarea id="approveNote" rows={3} value={a.note} onChange={(e) => a.setNote(e.target.value)} placeholder="For example: ran both samples on Node 22 and opened every link." /></div>
    </div>
  );
}

type Props = { draft: { _id: string; version: number }; onClose: () => void; onDone: () => void };
export function ApproveDialog({ draft, checklist, onClose, onDone }: Props & { checklist: Record<string, string> }) {
  const approval = useApproval();
  const approve = useMutation({
    mutationFn: () => contentApi.approve(draft._id, { checklist: approval.ticked, note: approval.note }),
    onSuccess: (m) => { toast.success(m.message); onDone(); onClose(); }, onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>Approve version {draft.version}</DialogTitle><DialogDescription>Approving does not publish. Confirm only what you checked yourself.</DialogDescription></DialogHeader>
        <ApprovalFields checklist={checklist} approval={approval} />
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={approve.isPending || !approval.ready(checklist)} onClick={() => approve.mutate()}>{approve.isPending && <Loader2 className="animate-spin" />} Approve</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RejectDialog({ draft, onClose, onDone }: Props) {
  const [note, setNote] = useState("");
  const discard = useMutation({
    mutationFn: () => contentApi.discardDraft(draft._id, note),
    onSuccess: (m) => { toast.success(m.message); onDone(); onClose(); }, onError: (e) => toast.error(apiMessage(e)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Reject version {draft.version}?</DialogTitle><DialogDescription>The draft is set aside and stays in the history. The blog does not change.</DialogDescription></DialogHeader>
        <div className="space-y-1.5"><Label htmlFor="rejectNote">Reason (optional)</Label><Textarea id="rejectNote" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: the example does not match the question." /></div>
        <DialogFooter><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="destructive" disabled={discard.isPending} onClick={() => discard.mutate()}>{discard.isPending && <Loader2 className="animate-spin" />} Reject draft</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
