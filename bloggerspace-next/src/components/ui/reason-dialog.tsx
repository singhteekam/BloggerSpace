"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { apiMessage } from "@/lib/api/content";

export type ReasonRequest = { title: string; hint: string; action: string; danger?: boolean; done: string; run: (reason: string) => Promise<unknown> };

/** Asks for a short reason before something is reported, hidden or refused. */
export function ReasonDialog({ request, onClose }: { request: ReasonRequest | null; onClose: () => void }) {
  return (
    <Dialog open={!!request} onOpenChange={(o) => !o && onClose()}>
      {request && <DialogContent className="w-[calc(100%-2rem)] max-w-md"><Form key={request.title} request={request} onClose={onClose} /></DialogContent>}
    </Dialog>
  );
}

function Form({ request, onClose }: { request: ReasonRequest; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await request.run(reason.trim());
      toast.success(request.done);
      onClose();
    } catch (err) {
      toast.error(apiMessage(err), { duration: 8000 });
      setBusy(false);
    }
  };
  return (
    <form onSubmit={send} className="space-y-4">
      <DialogTitle className="pr-8 text-lg font-semibold">{request.title}</DialogTitle>
      <DialogDescription className="text-sm text-muted-foreground">{request.hint}</DialogDescription>
      <Textarea aria-label="Reason" autoFocus required minLength={5} maxLength={300} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="text-base sm:text-sm" />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" variant={request.danger ? "destructive" : "default"} disabled={busy || reason.trim().length < 5}>{busy && <Loader2 className="animate-spin" />}{request.action}</Button>
      </div>
    </form>
  );
}
