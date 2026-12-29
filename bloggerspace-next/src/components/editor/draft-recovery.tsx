"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type Props = { guard: { recovery: { savedAt: number; outdated: boolean } | null; restore: () => void; discard: () => void } };

/** Asks before anything is replaced. Without an answer nothing is lost: the copy stays on the device. */
export function DraftRecovery({ guard }: Props) {
  const r = guard.recovery;
  if (!r) return null;
  const when = new Date(r.savedAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <Dialog open>
      <DialogContent hideClose onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => e.preventDefault()}>
        <DialogTitle className="font-serif text-xl font-semibold">Unsaved writing found</DialogTitle>
        <DialogDescription className="text-sm leading-6 text-muted-foreground">
          This device has a copy from {when} that was never saved.
          {r.outdated && <strong className="mt-2 block font-medium text-foreground">The saved blog has changed since then. If you restore the copy and save it, it replaces the newer text.</strong>}
        </DialogDescription>
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="outline" size="sm" onClick={guard.discard}>Discard the copy</Button>
          <Button size="sm" onClick={guard.restore}>Restore it</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
