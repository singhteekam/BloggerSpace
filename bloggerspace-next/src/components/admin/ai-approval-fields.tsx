import { Sparkles } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils/cn";

/** Must match MIN_NOTE_LENGTH in server/utils/blogLifecycle.js, which enforces it. */
export const MIN_APPROVAL_NOTE = 10;

export const isApprovalNoteReady = (note: string) => note.trim().length >= MIN_APPROVAL_NOTE;

/**
 * AI declaration + the editor's approval note. AI content cannot be published
 * without a note saying what was checked. The server is the real gate.
 */
export function AiApprovalFields({
  aiUsed,
  onAiUsedChange,
  recorded,
  note,
  onNoteChange,
}: {
  aiUsed: boolean;
  onAiUsedChange: (value: boolean) => void;
  /** AI use is already stored on the article; it cannot be unticked. */
  recorded: boolean;
  note: string;
  onNoteChange: (value: string) => void;
}) {
  const missing = MIN_APPROVAL_NOTE - note.trim().length;
  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/30 p-4">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={aiUsed || recorded}
          disabled={recorded}
          onChange={(e) => onAiUsedChange(e.target.checked)}
        />
        <span>
          <span className="flex items-center gap-1.5 font-medium">
            <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
            AI tools were used for this article
          </span>
          <span className="text-xs text-muted-foreground">Readers see a short disclosure on the article.</span>
        </span>
      </label>
      {(aiUsed || recorded) && (
        <div className="space-y-1.5">
          <Label htmlFor="approvalNote">What did you check before approving? *</Label>
          <Textarea
            id="approvalNote"
            rows={3}
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="For example: ran the code samples, corrected the version numbers, rewrote the introduction."
          />
          <p className={cn("text-xs", missing > 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
            {missing > 0
              ? `Required to publish: at least ${missing} more character${missing === 1 ? "" : "s"}.`
              : "Stored with the article as the editorial approval. Not shown to readers."}
          </p>
        </div>
      )}
    </div>
  );
}
