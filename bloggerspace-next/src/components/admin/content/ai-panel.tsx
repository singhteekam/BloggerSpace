"use client";

import Link from "@/components/ui/link";
import { Calculator, CircleAlert, FlaskConical, BookOpenCheck, CircleDashed } from "lucide-react";
import { EditorialBadge, Panel } from "@/components/admin/kit";
import { studioHref } from "@/lib/api/editorial";
import type { ArticleDetail } from "@/lib/api/content";
import { readingMinutes, wordCount } from "./compare-view";
import { siteHost } from "@/lib/constants/site";

const METHOD = { RUN: [FlaskConical, "Ran it"], DOCS: [BookOpenCheck, "Read at the source"], CALCULATED: [Calculator, "Worked out again"], NOT_RUN: [CircleDashed, "Not run"] } as const;
const SUPPORT = { SUPPORTED: "Supported", UNCERTAIN: "Not confirmed", CHANGING: "May change", HIGH_STAKES: "Needs a qualified person" } as const;
const OUTCOME: Record<string, string> = {
  IMPROVED: "Claude considers this complete.", PARTIAL: "Better, but something important is still open.", TECHNICAL_REVIEW: "Someone who knows this subject has to confirm it.", AUTHOR_CONFIRMATION: "Only the author can confirm some facts.",
  MERGE: "Claude suggests moving the useful part into another blog.",
};

/** What Claude changed, how it checked the draft and what is still open. Reported by the worker, so a reader still has to verify it. */
export function AiPanel({ data }: { data: ArticleDetail }) {
  const { draft, review, article } = data;
  const ai = draft?.ai;
  const e = review.editorial;
  const merge = ai?.mergeWith || e.mergeWith;
  if (!ai && (e.status === "NOT_STARTED" || (!e.note && !merge))) return null;
  const list = (title: string, items?: string[]) => items && items.length > 0 && (
    <div><h3 className="text-sm font-medium">{title}</h3><ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm marker:text-muted-foreground">{items.map((x) => <li key={x} className="break-words">{x}</li>)}</ul></div>
  );
  const wide = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches; // phones start with the summary
  const before = wordCount(article.previewHtml);
  const after = draft ? wordCount(draft.html) : 0;

  return (
    <Panel title={ai ? "What Claude did" : "Editorial note"} aside={<EditorialBadge value={e.status} />}>
      <div className="space-y-5">
        {(draft?.note || e.note) && <p className="max-w-3xl break-words text-sm">{ai ? draft!.note || e.note : e.note}</p>}
        {merge && <p className="text-sm">Stronger blog: <Link className="break-all font-medium text-primary underline underline-offset-2" href={studioHref("library", `search=${encodeURIComponent(merge)}`)}>{merge}</Link></p>}
        {ai && draft && (
          <>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:flex sm:flex-wrap sm:gap-x-8">
              {([
                ["Words", `${before.toLocaleString("en-IN")} → ${after.toLocaleString("en-IN")}`], ["Reading time", `${readingMinutes(article.previewHtml)} → ${readingMinutes(draft.html)} min`],
                ["Set for this task", `${ai.aiModel}${ai.effort ? `, ${ai.effort} effort` : ""}`], ["Model named by Claude", ai.reportedModel || "Not reported"], ["Result", OUTCOME[ai.outcome] ?? ai.outcome],
              ] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="tabular-nums">{v}</dd></div>)}
            </dl>
            {[...ai.concerns, ...ai.warnings, ...ai.authorQuestions].length > 0 && (
              <div className="space-y-3 rounded-lg bg-warning/10 p-3"><p className="flex items-center gap-2 text-sm font-medium"><CircleAlert aria-hidden="true" className="size-4 text-warning" /> Look at this before you approve</p>{list("Still uncertain", ai.concerns)}{list("Automatic checks", ai.warnings)}{list("Questions for the author", ai.authorQuestions)}</div>
            )}
            {ai.humanNeeded && <div><h3 className="text-sm font-medium">What only a person can add</h3><p className="mt-1.5 max-w-3xl break-words text-sm">{ai.humanNeeded}</p></div>}
            {list("Left out from the original", ai.leftOut)}
            {ai.usedNotes && <p className="rounded-lg bg-muted px-3 py-2.5 text-sm">Personal parts of this text come from your notes or answers. Check that they still say what you meant.</p>}
            {(ai.visuals ?? []).length > 0 && <div><h3 className="text-sm font-medium">Pictures drawn from data</h3><ul className="mt-1.5 space-y-1.5 text-sm">{ai.visuals!.map((v) => <li key={v.id} className="break-words">{v.title || v.id}<span className="block text-muted-foreground">{v.shown ? `In the draft. Compare it with the text.${v.problems.length ? ` ${v.problems.join(" ")}` : ""}` : `Left out: ${v.problems.join(" ")}`}</span></li>)}</ul></div>}
            <details className="group" open={wide}><summary className="cursor-pointer text-sm font-medium text-primary">{[[ai.changes.length, "change"], [ai.checks.length, "check"], [ai.claims?.length ?? 0, "claim"], [ai.sources.length, "reference"]].map(([n, w]) => `${n} ${w}${n === 1 ? "" : "s"}`).join(", ")}</summary>
            <div className="mt-4 grid gap-5 lg:grid-cols-2">
              {ai.changes.length > 0 && <div><h3 className="text-sm font-medium">Changes and reasons</h3><ul className="mt-1.5 space-y-2 text-sm">{ai.changes.map((c) => <li key={c.what} className="break-words">{c.what}<span className="block text-muted-foreground">{c.why}</span></li>)}</ul></div>}
              {ai.checks.length > 0 && <div><h3 className="text-sm font-medium">Code and facts checked</h3><ul className="mt-1.5 space-y-2 text-sm">{ai.checks.map((c, i) => { const [Icon, label] = METHOD[c.method] ?? METHOD.NOT_RUN; return <li key={i} className="flex gap-2"><Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 break-words">{c.what}<span className="block text-muted-foreground">{label}{c.result && `: ${c.result}`}</span></span></li>; })}</ul></div>}
              {(ai.claims ?? []).length > 0 && <div><h3 className="text-sm font-medium">Claims and what supports them</h3><ul className="mt-1.5 space-y-2 text-sm">{ai.claims!.map((c, i) => <li key={i} className="break-words">{c.claim}<span className="block text-muted-foreground"><span className={c.status === "SUPPORTED" ? "" : "font-medium text-foreground"}>{SUPPORT[c.status]}</span>{c.support && <>: {/^https?:/.test(c.support) ? <a href={c.support} target="_blank" rel="noreferrer nofollow" className="break-all text-primary underline underline-offset-2">{c.support}</a> : c.support}</>}</span></li>)}</ul></div>}
              {ai.quality.length > 0 && <div><h3 className="text-sm font-medium">Observations</h3><dl className="mt-1.5 space-y-2 text-sm">{ai.quality.map((q) => <div key={q.aspect}><dt>{q.aspect}</dt><dd className="break-words text-muted-foreground">{q.note}</dd></div>)}</dl></div>}
              {ai.sources.length > 0 && <div><h3 className="text-sm font-medium">References</h3><ul className="mt-1.5 space-y-1 text-sm">{ai.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer nofollow" className="break-words text-primary underline underline-offset-2">{s.title || s.url}</a>{s.date && <span className="text-muted-foreground"> ({s.date})</span>}</li>)}</ul></div>}
              {(ai.seoTitle || ai.metaDescription) && (
                <div><h3 className="text-sm font-medium">Search preview</h3>
                  <div className="mt-1.5 max-w-xl rounded-lg border border-border p-3"><p className="break-all text-xs text-muted-foreground">{siteHost} › blogs › {article.slug}</p><p className="mt-0.5 text-lg leading-snug text-info">{ai.seoTitle || draft.title}</p><p className="mt-0.5 text-sm text-muted-foreground">{ai.metaDescription}</p></div>
                  <p className="mt-1.5 text-xs text-muted-foreground">Suggested title {ai.seoTitle.length} and description {ai.metaDescription.length} characters. The site builds its own from the blog today, so these are for your own use.</p>
                </div>
              )}
              {list("Suggested internal links", ai.internalLinks)}
            </div></details>
          </>
        )}
      </div>
    </Panel>
  );
}
