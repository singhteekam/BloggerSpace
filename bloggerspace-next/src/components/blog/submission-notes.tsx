import Link from "@/components/ui/link";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { AiUse, SubmissionNotes } from "@/types/blog";

export const EMPTY_NOTES: SubmissionNotes = { contribution: "", notes: "", experience: "", sources: "", verified: "", aiUse: "" };
export const AI_USE: [Exclude<AiUse, "">, string, string][] = [
  ["NONE", "No", "I wrote it without an AI tool."],
  ["LANGUAGE", "Only for the language", "Grammar, translation or tidying up my own text."],
  ["RESEARCH", "For research or checking", "It helped me find, explain or test something. I checked the result."],
  ["DRAFTING", "It wrote part of the text", "I added my own material and checked every part."],
];

/** What is missing before a blog can be sent, or null. The server checks the same. */
export function notesProblem(n: SubmissionNotes): string | null {
  if (n.contribution.trim().length < 20) return "Tell the reviewers what you added yourself (at least 20 characters).";
  if (!n.aiUse) return "Say whether you used an AI tool.";
  if (n.verified.trim().length < 10) return "Tell the reviewers what you checked yourself.";
  return null;
}

function Box({ id, label, hint, value, onChange, max, rows = 3, disabled }: { id: string; label: string; hint: string; value: string; onChange: (v: string) => void; max: number; rows?: number; disabled?: boolean }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>
      <Textarea id={id} aria-describedby={`${id}-hint`} rows={rows} maxLength={max} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="min-h-20 text-base sm:text-sm" />
    </div>
  );
}

/** The author's answers for the reviewers. Only reviewers and admins can read them. */
export function SubmissionNotesFields({ value, onChange, disabled }: { value: SubmissionNotes; onChange: (v: SubmissionNotes) => void; disabled?: boolean }) {
  const set = (key: keyof SubmissionNotes) => (v: string) => onChange({ ...value, [key]: v });
  return (
    <section aria-labelledby="notes-title" className="space-y-5 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div>
        <h2 id="notes-title" className="text-base font-semibold">For the reviewers</h2>
        <p className="mt-1 text-sm text-muted-foreground">Only reviewers and admins see these answers. You can save a draft without them.</p>
      </div>
      <Box id="contribution" label="What did you add yourself?" hint="For example a problem you solved, code you ran, a comparison or a place you know." value={value.contribution} onChange={set("contribution")} max={1500} disabled={disabled} />
      <fieldset disabled={disabled} className="space-y-2">
        <legend className="text-sm font-medium">Did you use an AI tool?</legend>
        <p className="text-xs text-muted-foreground">Using one is allowed. If it did more than the language, readers see a short note. <Link href="/guidelines#ai-policy" target="_blank" className="text-primary underline underline-offset-4">AI policy</Link></p>
        <div className="grid gap-2 sm:grid-cols-2">
          {AI_USE.map(([v, label, hint]) => (
            <label key={v} className="flex cursor-pointer gap-3 rounded-lg border border-border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5">
              <input type="radio" name="aiUse" value={v} checked={value.aiUse === v} onChange={() => onChange({ ...value, aiUse: v })} className="mt-0.5 size-4 shrink-0 accent-primary" />
              <span><span className="font-medium">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <Box id="verified" label="What did you check yourself?" hint="For example: ran the code on Node 22, compared the dates with the official page." value={value.verified} onChange={set("verified")} max={1000} rows={2} disabled={disabled} />
      <details className="group rounded-lg border border-border" open={!!(value.sources || value.experience || value.notes) || undefined}>
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Sources, experience and notes (optional)</summary>
        <div className="space-y-5 border-t border-border p-4">
          <Box id="sources" label="Sources" hint="Links to documentation or other pages you used, one per line." value={value.sources} onChange={set("sources")} max={2000} disabled={disabled} />
          <Box id="experience" label="Your experience with the subject" hint="Only what is true. It helps the reviewer, it is not required." value={value.experience} onChange={set("experience")} max={1000} rows={2} disabled={disabled} />
          <Box id="notes" label="Anything else for the reviewers" hint="Rough notes, open questions, parts you are unsure about." value={value.notes} onChange={set("notes")} max={3000} disabled={disabled} />
        </div>
      </details>
    </section>
  );
}

const SHOWN: [keyof SubmissionNotes, string][] = [["contribution", "Added by the author"], ["verified", "Checked by the author"], ["sources", "Sources"], ["experience", "Experience"], ["notes", "Notes"]];

/** The same answers, for reviewers and admins. Links are shown as plain text on purpose. */
export function SubmissionNotesView({ notes }: { notes?: Partial<SubmissionNotes> | null }) {
  const ai = AI_USE.find(([v]) => v === notes?.aiUse)?.[1];
  const rows = SHOWN.filter(([k]) => notes?.[k]);
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-5 text-sm">
      <h2 className="font-medium">From the author</h2>
      {!ai && !rows.length ? <p className="text-muted-foreground">The author did not answer the questions for reviewers.</p> : (
        <dl className="space-y-3">
          {ai && <div><dt className="text-xs text-muted-foreground">AI tool used</dt><dd>{ai}</dd></div>}
          {rows.map(([k, label]) => <div key={k}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="whitespace-pre-line break-words">{notes![k]}</dd></div>)}
        </dl>
      )}
    </section>
  );
}
