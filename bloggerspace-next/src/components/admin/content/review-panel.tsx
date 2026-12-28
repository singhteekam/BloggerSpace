"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiMessage, contentApi, type ArticleDetail, type Classification, type ReviewUpdate } from "@/lib/api/content";
import { formatDate } from "@/lib/utils/html";
import { cn } from "@/lib/utils/cn";
import { CLASSIFICATIONS, issueLabel, SOURCE_LABEL } from "./labels";

/** Label, score with reasons, notes and approval of the text that is live now. */
export function ReviewPanel({ data, onSaved }: { data: ArticleDetail; onSaved: () => void }) {
  const { review, signals, article } = data;
  const [label, setLabel] = useState<Classification>(review.classification);
  const [reason, setReason] = useState(review.reason);
  const [mergeInto, setMergeInto] = useState(review.mergeInto);
  const [scores, setScores] = useState(() =>
    Object.fromEntries(review.score.parts.map((p) => [p.key, p.source === "REVIEWER" ? { points: String(p.points), reason: p.reason } : { points: "", reason: "" }])));
  const [note, setNote] = useState("");
  const [approvalNote, setApprovalNote] = useState("");

  const save = useMutation({
    mutationFn: (body: ReviewUpdate) => contentApi.updateReview(article._id, body),
    onSuccess: () => { toast.success("Saved."); setNote(""); setApprovalNote(""); onSaved(); },
    onError: (e) => toast.error(apiMessage(e)),
  });
  const saveReview = () => save.mutate({
    classification: label, reason, mergeInto: label === "MERGE" ? mergeInto.trim() : "",
    scores: Object.fromEntries(Object.entries(scores).map(([k, s]) => [k, { points: s.points === "" ? null : Number(s.points), reason: s.reason }])),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <section className="min-w-0 space-y-6">
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Editorial label</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(CLASSIFICATIONS) as Classification[]).map((c) => (
              <label key={c} className={cn("cursor-pointer rounded-xl border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring", label === c ? "border-primary bg-primary/10" : "border-border")}>
                <input type="radio" name="label" className="sr-only" checked={label === c} onChange={() => setLabel(c)} />
                <span className="font-medium">{CLASSIFICATIONS[c].label}</span>
                <span className="block text-xs text-muted-foreground">{CLASSIFICATIONS[c].help}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{review.source ? SOURCE_LABEL[review.source] : "Not labelled yet"}{review.reviewedAt ? ` · last reviewed ${formatDate(review.reviewedAt)}` : ""}. The label does not publish or hide anything.</p>
          <div className="space-y-1.5"><Label htmlFor="reason">Reason</Label><Textarea id="reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          {label === "MERGE" && (
            <div className="space-y-1.5">
              <Label htmlFor="mergeInto">Slug of the blog that replaces it</Label>
              <Input id="mergeInto" value={mergeInto} onChange={(e) => setMergeInto(e.target.value)} placeholder={signals.similar[0]?.slug ?? "article-slug"} />
              <p className="text-xs text-muted-foreground">When this blog is archived in bulk, its address redirects there.</p>
            </div>
          )}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">
            Quality score: {review.score.total !== null ? `${review.score.total} of 100` : `${review.score.points} of ${review.score.assessed} judged, ${100 - review.score.assessed} points need review`}
          </legend>
          <p className="text-xs text-muted-foreground">Internal editorial score. It is not a Google or AdSense rating. Leave a part empty if you have not checked it.</p>
          {review.score.parts.map((p) => (
            <div key={p.key} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_5rem]">
              <Label htmlFor={`s-${p.key}`} className="self-center">{p.label} <span className="text-muted-foreground">/ {p.max}</span></Label>
              <Input id={`s-${p.key}`} type="number" min={0} max={p.max} className="h-9" value={scores[p.key].points} placeholder={p.source === "MEASURED" ? String(p.points) : "–"}
                onChange={(e) => setScores((s) => ({ ...s, [p.key]: { ...s[p.key], points: e.target.value } }))} />
              <Input aria-label={`Reason for ${p.label}`} className="h-9 text-sm sm:col-span-2" value={scores[p.key].reason} placeholder={p.source === "MEASURED" ? p.reason : "Reason"}
                onChange={(e) => setScores((s) => ({ ...s, [p.key]: { ...s[p.key], reason: e.target.value } }))} />
            </div>
          ))}
        </fieldset>
        <Button onClick={saveReview} disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />} Save label and score</Button>
      </section>

      <aside className="min-w-0 space-y-6 text-sm">
        <section className="space-y-2">
          <h3 className="font-semibold">Measured problems</h3>
          <p className="text-xs text-muted-foreground">{signals.words} words without code · {signals.codeBlocks} code samples</p>
          {signals.issues.length === 0 && <p className="text-muted-foreground">None found. That does not mean the blog is correct.</p>}
          <ul className="space-y-2">
            {signals.issues.map((i) => (
              <li key={i.code} className="break-words rounded-xl border border-border p-3"><Badge variant={i.severity === "high" ? "destructive" : "secondary"}>{issueLabel(i.code)}{i.count > 1 ? ` ×${i.count}` : ""}</Badge><p className="mt-1 text-xs text-muted-foreground">{i.detail}</p></li>
            ))}
            {signals.unavailableLinks.length > 0 && <li className="break-words rounded-xl border border-border p-3 text-xs">Links to blogs that are not public (shown as plain text): {signals.unavailableLinks.slice(0, 10).join(", ")}{signals.unavailableLinks.length > 10 ? ` and ${signals.unavailableLinks.length - 10} more` : ""}</li>}
          </ul>
        </section>
        {signals.similar.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-semibold">Similar blogs</h3>
            <ul className="space-y-1 text-xs">
              {signals.similar.map((s) => <li key={s.slug}><Link prefetch={false} href={`/admin/content-quality?search=${encodeURIComponent(s.slug)}`} className="text-primary hover:underline">{s.title}</Link> · {s.kind === "TEXT" ? `about ${Math.round(s.score * 100)}% shared text` : "same topic"}</li>)}
            </ul>
          </section>
        )}
        <section className="space-y-2">
          <h3 className="font-semibold">Notes</h3>
          <Textarea aria-label="New note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Only admins see notes. They are included when you export the article." />
          <Button size="sm" variant="outline" disabled={!note.trim() || save.isPending} onClick={() => save.mutate({ note })}>Add note</Button>
          <ul className="space-y-2">{review.notes.map((n, i) => <li key={i} className="whitespace-pre-wrap break-words rounded-xl bg-muted/50 p-3 text-xs">{n.text}<span className="mt-1 block text-muted-foreground">{n.byName} · {formatDate(n.at)}</span></li>)}</ul>
        </section>
        <section className="space-y-2 rounded-xl border border-border p-4">
          <h3 className="font-semibold">Approve the live text</h3>
          {review.approval?.current
            ? <p className="text-xs">Approved by {review.approval.by} on {formatDate(review.approval.at)}: {review.approval.note}</p>
            : <>
              <p className="text-xs text-muted-foreground">{review.approval ? "The text changed after the last approval." : "Confirm that you read this blog and it meets the standard."} The approval ends when the text changes.</p>
              <Textarea aria-label="What did you check?" rows={2} value={approvalNote} onChange={(e) => setApprovalNote(e.target.value)} placeholder="What did you check?" />
              <Button size="sm" disabled={approvalNote.trim().length < 10 || save.isPending} onClick={() => save.mutate({ approve: true, note: approvalNote })}>Approve</Button>
            </>}
        </section>
      </aside>
    </div>
  );
}
