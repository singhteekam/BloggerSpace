"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "@/components/ui/link";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { apiMessage } from "@/lib/api/content";
import { KIND, submissionsApi, type MySubmission, type SubmissionStatus } from "@/lib/api/moderation";
import { htmlToPlain, textToHtml } from "@/lib/utils/plain-html";

const Editor = dynamic(() => import("@/components/editor/tiptap-editor").then((m) => m.TipTapEditor), { ssr: false, loading: () => <Skeleton className="h-60 w-full" /> });

const STATUS: Record<SubmissionStatus, [string, NonNullable<BadgeProps["variant"]>]> = {
  PENDING_REVIEW: ["Waiting for review", "warning"], APPROVED: ["Public", "success"], REJECTED: ["Not accepted", "destructive"],
  CHANGES_REQUESTED: ["Change needed", "warning"], HIDDEN: ["Hidden by an admin", "destructive"], WITHDRAWN: ["Withdrawn", "secondary"],
};
const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const plain = (s: MySubmission) => (s.text ? (s.kind === "post" || s.kind === "reply" ? htmlToPlain(s.text.content) : s.text.content) : "");

export function MySubmissions() {
  const { user, isLoading } = useRequireAuth();
  const wanted = useSearchParams().get("edit");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<string | null>(wanted);
  const list = useQuery({ queryKey: ["my-submissions", page], queryFn: () => submissionsApi.mine(page), enabled: !!user, placeholderData: keepPreviousData });
  if (!isLoading && !user) return null;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">My submissions</h1>
      <p className="mt-2 text-sm text-muted-foreground">Your discussions, replies, comments and site review. An admin reads each one before others can see it. Your blogs are under <Link href="/bloggerspace/myblogs" className="text-primary underline underline-offset-4">My blogs</Link>.</p>
      <div className="mt-6 space-y-3">
        {list.error ? (
          <div role="alert" className="rounded-xl bg-destructive/10 p-4 text-sm text-destructive">{apiMessage(list.error)} <button type="button" className="underline" onClick={() => list.refetch()}>Try again</button></div>
        ) : !list.data ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)
          : !list.data.items.length ? <p className="rounded-xl border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">You have not sent anything yet.</p>
            : list.data.items.map((s) => <Row key={s.id} s={s} editing={editing === s.id} setEditing={(on) => setEditing(on ? s.id : null)} />)}
      </div>
      {list.data && list.data.pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between text-sm">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-muted-foreground">Page {page} of {list.data.pages}</span>
          <Button variant="outline" disabled={page >= list.data.pages} onClick={() => setPage(page + 1)}>Next</Button>
        </nav>
      )}
    </main>
  );
}

function Row({ s, editing, setEditing }: { s: MySubmission; editing: boolean; setEditing: (on: boolean) => void }) {
  const qc = useQueryClient();
  const [label, tone] = STATUS[s.status];
  const waitingEdit = s.isPublic && s.status !== "APPROVED";
  const withdraw = useMutation({
    mutationFn: () => submissionsApi.withdraw(s.id, s.revision),
    onSuccess: () => toast.success(s.isPublic ? "Your change was withdrawn. The approved text stays." : "Withdrawn."),
    onError: (e) => toast.error(apiMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["my-submissions"] }),
  });
  const title = s.kind === "post" ? s.text?.title ?? s.where?.title : s.where?.title;
  return (
    <article className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><Badge variant={tone}>{label}</Badge><span>{KIND[s.kind]}</span><time dateTime={s.updatedAt}>{when.format(new Date(s.updatedAt))}</time></div>
      {title && <h2 className="mt-2 break-words text-sm font-medium">{s.isPublic && s.where?.path ? <Link href={s.where.path} prefetch={false} className="hover:text-primary hover:underline">{title}</Link> : title}</h2>}
      {!editing && s.text && <p className="mt-1 line-clamp-4 whitespace-pre-line break-words text-sm text-muted-foreground">{plain(s)}</p>}
      {waitingEdit && <p className="mt-2 text-sm">Readers still see the last approved text.</p>}
      {s.note && s.status !== "APPROVED" && <p className="mt-2 break-words rounded-lg bg-muted px-3 py-2 text-sm"><span className="font-medium">Admin:</span> {s.note}</p>}
      {editing && s.text && s.status !== "HIDDEN" ? <Edit s={s} close={() => setEditing(false)} /> : s.status !== "HIDDEN" && s.text && (
        <div className="mt-3 flex gap-2">
          <Button variant="outline" className="h-10" onClick={() => setEditing(true)}>Edit</Button>
          {["PENDING_REVIEW", "CHANGES_REQUESTED", "REJECTED"].includes(s.status) && <Button variant="ghost" className="h-10" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>Withdraw</Button>}
        </div>
      )}
    </article>
  );
}

function Edit({ s, close }: { s: MySubmission; close: () => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState(s.text?.title ?? "");
  const [content, setContent] = useState(() => (s.kind === "post" ? s.text!.content : plain(s)));
  const [rating, setRating] = useState(s.text?.rating ?? 5);
  const save = useMutation({
    mutationFn: () => submissionsApi.edit(s.id, { revision: s.revision, content: s.kind === "reply" ? textToHtml(content) : content, ...(s.kind === "post" ? { title, category: s.text?.category } : {}), ...(s.kind === "review" ? { rating } : {}) }),
    onSuccess: (r) => { toast.success(r.message ?? "Received."); close(); },
    onError: (e) => toast.error(apiMessage(e), { duration: 8000 }),
    onSettled: () => qc.invalidateQueries({ queryKey: ["my-submissions"] }),
  });
  return (
    <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      {s.kind === "post" && <div className="space-y-1.5"><Label htmlFor={`t${s.id}`}>Title</Label><Input id={`t${s.id}`} value={title} onChange={(e) => setTitle(e.target.value)} required minLength={5} maxLength={180} className="text-base sm:text-sm" /></div>}
      {s.kind === "review" && (
        <div className="space-y-1.5"><Label htmlFor={`r${s.id}`}>Rating</Label><select id={`r${s.id}`} value={rating} onChange={(e) => setRating(Number(e.target.value))} className="h-10 rounded-lg border border-input bg-card px-3 text-base sm:text-sm">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} of 5</option>)}</select></div>
      )}
      {s.kind === "post" ? <Editor content={content} onChange={setContent} minHeight="220px" /> : <Textarea aria-label="Text" rows={5} required value={content} onChange={(e) => setContent(e.target.value)} className="text-base sm:text-sm" />}
      <p className="text-xs text-muted-foreground">{s.isPublic ? "The approved text stays public until an admin accepts this change." : "An admin reads it again before others can see it."}</p>
      <div className="flex gap-2"><Button type="submit" className="h-10" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" />}Send for review</Button><Button type="button" variant="outline" className="h-10" onClick={close}>Cancel</Button></div>
    </form>
  );
}
