"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink, Loader2, Search, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Empty, ErrorBox, num, Page, Panel } from "@/components/admin/kit";
import { Chips, Pager } from "@/components/admin/editorial/context";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useDebounce } from "@/hooks/use-debounce";
import { apiMessage } from "@/lib/api/content";
import { formatTime } from "@/lib/api/editorial";
import { KIND, moderationApi, type Decision, type InboxDetail, type InboxItem, type LinkInfo, type SubmissionStatus } from "@/lib/api/moderation";
import { cn } from "@/lib/utils/cn";
import { SECTIONS, type SectionKey } from "./sections";

type Tone = NonNullable<BadgeProps["variant"]>;
const STATUS: Record<SubmissionStatus, [string, Tone]> = {
  PENDING_REVIEW: ["Waiting", "warning"], APPROVED: ["Approved", "success"], REJECTED: ["Rejected", "destructive"],
  CHANGES_REQUESTED: ["Change requested", "secondary"], HIDDEN: ["Hidden", "destructive"], WITHDRAWN: ["Withdrawn", "outline"],
};
const EVENT: Record<string, string> = {
  SUBMIT: "Sent by the author", EDIT: "Changed by the author", WITHDRAW: "Withdrawn by the author", EXISTING: "Was public before reviews started", REPORT: "Reported by a member",
  APPROVE: "Approved", REJECT: "Rejected", REQUEST_CHANGES: "Change requested", HIDE: "Hidden", RESTORE: "Shown again", DISMISS_REPORT: "Report closed",
};
const DONE: Record<Decision, string> = { approve: "Approved. It is public now.", reject: "Rejected. The author gets your reason.", changes: "The author was asked for a change.", hide: "Hidden from readers.", restore: "Readers can see it again.", dismiss: "Report closed." };

export function Inbox({ section: initial }: { section: SectionKey }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const scope = params.get("inbox") || initial;
  const section = Object.hasOwn(SECTIONS, scope) ? scope as SectionKey : "all";
  const { kind, view: fixed } = SECTIONS[section];
  const status = params.get("view") || "waiting";
  const view = fixed || (["edits","decided","hidden","all"].includes(status) ? status : "waiting");
  const page = Math.max(1, Number(params.get("page")) || 1);
  const item = params.get("item");
  const [typed, setTyped] = useState(params.get("q") ?? "");
  const q = useDebounce(typed.trim(), 400);
  const listAt = useRef(0);

  // The address changes in the browser only, so the page is not requested again.
  const go = useCallback((change: Record<string, string | null>, push = false) => {
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(change)) { if (v) p.set(k, v); else p.delete(k); }
    window.history[push ? "pushState" : "replaceState"](null, "", p.size ? `${pathname}?${p}` : pathname);
  }, [pathname]);
  useEffect(() => { if (q !== (params.get("q") ?? "")) go({ q, page: null, item: null }); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = useQuery({ queryKey: ["moderation", "counts"], queryFn: moderationApi.counts, staleTime: 30_000 });
  const list = useQuery({ queryKey: ["moderation", "list", section, view, q, page], queryFn: ({ signal }) => moderationApi.list({ view, kind: kind || undefined, q: q || undefined, page }, signal), staleTime: 15_000, refetchOnWindowFocus: false });
  const rows = useMemo(() => list.data?.items ?? [], [list.data]);

  const open = (id: string) => { if (!item) listAt.current = window.scrollY; go({ item: id }, !item); if (window.innerWidth < 1024) window.scrollTo(0, 0); };
  const close = () => { go({ item: null }); requestAnimationFrame(() => window.scrollTo(0, listAt.current)); };
  // After a decision the next waiting text opens by itself.
  const next = (from: string) => { const i = rows.findIndex((r) => r.id === from); const to = rows[i + 1] ?? rows[i - 1]; if (to && to.id !== from) open(to.id); else close(); };

  const c = counts.data;
  const filters = [
    ["all","All submissions"], ["community","Discussions"], ["comments","Comments & replies"],
    ["reviews","Website reviews"], ["reported","Reported"], ["links","Suspicious links"],
  ] as const;
  const hints: Record<SectionKey, string> = {
    all: "Each submission appears once. A flag on a row is a reason to check it.",
    community: "Discussion posts and their replies.",
    comments: "Comments and replies on blogs.",
    reviews: "Feedback about BloggerSpace. Use All site reviews to manage existing ratings.",
    reported: "Open member reports across all submission types.",
    links: "Waiting submissions with flagged links. These also appear under their content type.",
  };
  const n = (v?: number) => (section === "all" ? v : undefined);
  return (
    <Page title="Review inbox" intro={c?.oldest && section === "all" && !item ? `${num(c.waiting)} waiting. The oldest came in on ${formatTime(c.oldest)}.` : undefined} actions={section === "reviews" ? <Button asChild variant="outline" size="sm"><Link href="/admin/reviews" prefetch={false}>All site reviews</Link></Button> : section === "community" ? <Button asChild variant="outline" size="sm"><Link href="/admin/manage/community" prefetch={false}>All discussions</Link></Button> : undefined}>
      <div className={cn("space-y-3", item && "hidden lg:block")}>
        <div className="flex flex-wrap gap-1 border-b border-border pb-2" role="group" aria-label="Inbox filters">
          {filters.map(([key, name]) => {
            const count = key === "links" ? c?.links : key === "reported" ? c?.reported : undefined;
            return <button type="button" key={key} aria-pressed={key === section}
              onClick={() => go({ inbox: key, view: null, item: null, page: null }, true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:text-primary">
              {name}{!!count && <span className="rounded bg-muted px-1.5 text-xs tabular-nums">{count}</span>}
            </button>;
          })}
        </div>
        <p className="text-sm text-muted-foreground">{hints[section]}</p>
        {!fixed && <Chips label="Show" value={view} onChange={(v) => go({ view: v === "waiting" ? null : v, page: null, item: null })} options={[["waiting", "Waiting", n(c?.waiting)], ["edits", "Changed texts", n(c?.edits)], ["decided", "Decided"], ["hidden", "Hidden", n(c?.hidden)], ["all", "All"]]} />}
        <div className="relative max-w-md"><Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input type="search" aria-label="Search text, title or member" placeholder="Search text, title or member" value={typed} onChange={(e) => setTyped(e.target.value)} className="h-11 pl-9 text-base sm:h-10 sm:text-sm" /></div>
      </div>
      {section === "links" && !item && <Scan />}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <section aria-label="Texts" className={cn("min-w-0 space-y-3", item && "hidden lg:block")}>
          {list.error && !list.data ? <ErrorBox message={apiMessage(list.error)} retry={() => list.refetch()} /> : !list.data ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)
            : !rows.length ? <Empty>{q ? "Nothing matches your search." : view === "waiting" ? "Nothing is waiting for a decision." : "Nothing here."}</Empty>
              : <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">{rows.map((r) => <Row key={r.id} r={r} active={r.id === item} onOpen={() => open(r.id)} />)}</ul>}
          <Pager page={page} pages={list.data?.pages ?? 1} total={list.data?.total} onPage={(p) => { go({ page: p > 1 ? String(p) : null, item: null }); window.scrollTo(0, 0); }} />
        </section>
        {item ? <Detail key={item} id={item} onBack={close} onNext={() => next(item)} /> : <p className="hidden rounded-xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground lg:block">Choose a text on the left.</p>}
      </div>
    </Page>
  );
}

function Row({ r, active, onOpen }: { r: InboxItem; active: boolean; onOpen: () => void }) {
  const [label, tone] = STATUS[r.status];
  return (
    <li>
      <button type="button" onClick={onOpen} aria-current={active || undefined} className={cn("block w-full px-4 py-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", active ? "bg-primary/10" : "hover:bg-muted")}>
        <span className="flex flex-wrap items-center gap-1.5"><Badge variant={tone}>{r.isEdit ? "Changed text" : label}</Badge>{r.reported && <Badge variant="destructive">Reported</Badge>}{r.risky && <Badge variant="warning">Check links</Badge>}</span>
        <span className="mt-1.5 line-clamp-2 break-words font-medium">{r.title || KIND[r.kind]}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{KIND[r.kind]} by {r.author.userName ? `@${r.author.userName}` : r.author.fullName}, {formatTime(r.at)}</span>
      </button>
    </li>
  );
}

function Detail({ id, onBack, onNext }: { id: string; onBack: () => void; onNext: () => void }) {
  const qc = useQueryClient();
  const d = useQuery({ queryKey: ["moderation", "item", id], queryFn: ({ signal }) => moderationApi.detail(id, signal), staleTime: 5_000 });
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const ready = !!d.data;
  useEffect(() => { if (ready) titleRef.current?.focus({ preventScroll: true }); }, [ready]);

  const decide = useMutation({
    mutationFn: (action: Decision) => moderationApi.decide(id, { action, revision: d.data!.revision, note: note.trim() }),
    onSuccess: (_r, action) => { toast.success(DONE[action]); if (action === "dismiss" && d.data!.status === "PENDING_REVIEW") setNote(""); else onNext(); },
    onError: (e) => setProblem(apiMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ["moderation"] }),
  });
  const act = (action: Decision) => {
    setProblem("");
    if (["reject", "changes", "hide"].includes(action) && note.trim().length < 5) { setProblem("Write a short reason first. The author reads it."); noteRef.current?.focus(); return; }
    decide.mutate(action);
  };

  if (d.error && !d.data) return <ErrorBox message={apiMessage(d.error)} retry={() => d.refetch()} />;
  if (!d.data) return <Skeleton className="h-96 w-full" />;
  const s = d.data;
  const waiting = s.status === "PENDING_REVIEW";
  const [label, tone] = STATUS[s.status];
  const button = (action: Decision, text: string, variant: "default" | "outline" | "destructive" = "outline") => <Button key={action} variant={variant} className="h-11 flex-1 sm:h-10 sm:flex-none" disabled={decide.isPending} onClick={() => act(action)}>{decide.isPending && decide.variables === action && <Loader2 className="animate-spin" />}{text}</Button>;

  return (
    <section aria-label="Text and decision" className="min-w-0 space-y-4">
      <Button variant="ghost" className="-ml-2 h-11 lg:hidden" onClick={onBack}><ArrowLeft />Back to the list</Button>
      <Panel className="space-y-4">
        <header>
          <div className="flex flex-wrap items-center gap-1.5"><Badge variant={tone}>{label}</Badge>{s.isPublic && waiting && <Badge variant="secondary">Changes a public text</Badge>}{s.reported && <Badge variant="destructive">Reported</Badge>}<span className="text-xs text-muted-foreground">Version {s.revision}, {formatTime(s.updatedAt)} IST</span></div>
          <h2 ref={titleRef} tabIndex={-1} className="mt-2 break-words text-lg font-semibold outline-none">{KIND[s.kind]}{s.where?.title && <span className="font-normal text-muted-foreground"> {s.kind === "post" ? "" : "on "}{s.where.title}</span>}</h2>
          {s.where?.path && <a href={s.where.path} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm text-primary hover:underline">Open the public page<ExternalLink className="size-3.5" /></a>}
        </header>
        {!s.parentOpen && <Warn>The blog, discussion or comment this belongs to is not public. It cannot be approved now.</Warn>}
        {s.author.status !== "ACTIVE" && <Warn>The author&apos;s account is not active. Nothing from it can be published.</Warn>}
        {s.reports.length > 0 && <div className="space-y-1 rounded-lg bg-destructive/10 p-3 text-sm"><p className="font-medium">{s.reports.length === 1 ? "1 report" : `${s.reports.length} reports`}</p><ul className="space-y-1">{s.reports.map((r, i) => <li key={i} className="break-words">{r.reason} <span className="text-xs text-muted-foreground">{formatTime(r.at)}</span></li>)}</ul></div>}
        {s.parent && <blockquote className="border-l-2 border-border pl-3 text-sm text-muted-foreground"><span className="block text-xs">Answers this comment</span><span className="whitespace-pre-line break-words">{s.parent}</span></blockquote>}
        <div className={cn("grid gap-3", s.proposed && s.current && "xl:grid-cols-2")}>
          {s.current && <TextBox title={s.status === "HIDDEN" ? "Hidden text" : "Public now"} t={s.current} muted={!!s.proposed} />}
          {s.proposed && <TextBox title={s.current ? "New text" : "Text"} t={s.proposed} />}
          {!s.current && !s.proposed && <p className="text-sm text-muted-foreground">The author withdrew this text. Earlier versions are in the history.</p>}
        </div>
        <Links links={s.links} />
      </Panel>

      <Panel title="Decision" className="space-y-3">
        <div><label htmlFor="note" className="text-sm font-medium">Reason for the author</label><p id="note-hint" className="text-xs text-muted-foreground">Needed to reject, hide or ask for a change.</p>
          <Textarea id="note" ref={noteRef} aria-describedby="note-hint" maxLength={500} rows={2} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1.5 min-h-20 text-base sm:text-sm" /></div>
        {problem && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{problem}</p>}
        <div className="flex flex-wrap gap-2">
          {waiting && <>{button("approve", "Approve", "default")}{button("changes", "Ask for a change")}{button("reject", "Reject")}</>}
          {s.isPublic && button("hide", "Hide public text", "destructive")}
          {s.status === "HIDDEN" && button("restore", "Show again", "default")}
          {s.reported && button("dismiss", "Close the report")}
          <Button variant="ghost" className="h-11 sm:ml-auto sm:h-10" onClick={onNext}>Next</Button>
        </div>
      </Panel>

      <Panel title="Author">
        <p className="text-sm"><span className="font-medium">{s.author.fullName}</span>{s.author.userName && <span className="text-muted-foreground"> @{s.author.userName}</span>}{s.author.isVerified === false && <span className="text-muted-foreground">, email not verified</span>}{s.author.joinedAt && <span className="text-muted-foreground">, joined {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(s.author.joinedAt))}</span>}</p>
        <p className="mt-1 text-sm text-muted-foreground">{num(s.author.history.approved)} approved, {num(s.author.history.rejected)} rejected, {num(s.author.history.hidden)} hidden, {num(s.author.history.waiting)} waiting</p>
        {s.author.id && <Link href={`/admin/manage/team/${s.author.id}`} prefetch={false} className="mt-2 inline-block text-sm text-primary hover:underline">Open the member</Link>}
      </Panel>
      <History events={s.history} />
    </section>
  );
}

const Warn = ({ children }: { children: React.ReactNode }) => <p className="flex gap-2 rounded-lg bg-warning/15 px-3 py-2 text-sm"><TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />{children}</p>;

function TextBox({ title, t, muted }: { title: string; t: NonNullable<InboxDetail["current"]>; muted?: boolean }) {
  return (
    <div className={cn("min-w-0 rounded-lg border border-border p-3 text-sm", muted && "bg-muted/50")}>
      <p className="mb-1.5 text-xs font-medium text-muted-foreground">{title}</p>
      {t.title && <p className="mb-1 break-words font-medium">{t.title}{t.category && <span className="font-normal text-muted-foreground"> in {t.category}</span>}</p>}
      {t.rating !== undefined && <p className="mb-1 font-medium">{t.rating} of 5 stars</p>}
      <p className="max-h-[28rem] overflow-y-auto whitespace-pre-line break-words">{t.content}</p>
      {!!t.pictures && <p className="mt-2 text-xs text-muted-foreground">With {t.pictures} {t.pictures === 1 ? "picture" : "pictures"}. Pictures are not loaded here.</p>}
    </div>
  );
}

/** Addresses are plain text on purpose: a click here must never open a submitted link. */
function Links({ links }: { links: LinkInfo[] }) {
  if (!links.length) return null;
  return (
    <div className="text-sm"><h3 className="text-xs font-medium text-muted-foreground">Links in this text, not clickable</h3>
      <ul className="mt-1.5 space-y-2">{links.map((l) => <li key={l.href} className="min-w-0"><code className="break-all text-xs">{l.href}</code>{l.label && l.label !== l.href && <span className="block break-words text-xs text-muted-foreground">Shown as: {l.label}</span>}{!!l.flags?.length && <span className="mt-1 flex flex-wrap gap-1">{l.flags.map((f) => <Badge key={f} variant="warning">{f}</Badge>)}</span>}</li>)}</ul>
    </div>
  );
}

function History({ events }: { events: InboxDetail["history"] }) {
  return (
    <details className="rounded-xl border border-border bg-card">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold sm:px-5">History and earlier versions</summary>
      <ol className="divide-y divide-border border-t border-border px-4 text-sm sm:px-5">
        {events.map((e, i) => (
          <li key={i} className="py-3"><p>{EVENT[e.action] ?? e.action}, version {e.revision}<span className="text-xs text-muted-foreground"> {formatTime(e.at)}</span></p>{e.note && <p className="mt-0.5 break-words text-muted-foreground">{e.note}</p>}
            {e.text && <details className="mt-1"><summary className="cursor-pointer text-xs text-primary">Text of this version</summary><p className="mt-1 whitespace-pre-line break-words text-muted-foreground">{[e.text.title, e.text.content].filter(Boolean).join("\n\n")}</p></details>}</li>
        ))}
      </ol>
    </details>
  );
}

function Scan() {
  const scan = useMutation({ mutationFn: moderationApi.scan, onError: (e) => toast.error(apiMessage(e)) });
  const r = scan.data;
  return (
    <Panel className="space-y-3">
      <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 basis-60 text-sm">Check what is already public<span className="block text-xs text-muted-foreground">Looks for outside links and spam words in discussions, comments and profiles. It opens no link and changes nothing.</span></p><Button variant="outline" disabled={scan.isPending} onClick={() => scan.mutate()}>{scan.isPending && <Loader2 className="animate-spin" />}Check now</Button></div>
      {r && (!r.found.length ? <p className="text-sm text-muted-foreground">Nothing found in {num(r.checked.posts)} discussions, the comments of {num(r.checked.blogs)} blogs and {num(r.checked.profiles)} profiles.</p>
        : <ul className="divide-y divide-border">{r.found.map((f, i) => <li key={i} className="space-y-1.5 py-3 text-sm"><p className="break-words font-medium">{f.title} <span className="font-normal text-muted-foreground">{f.kind === "profile" ? "Profile" : KIND[f.kind]}</span></p>{!!f.words?.length && <p className="text-xs text-muted-foreground">Words about: {f.words.join(", ")}</p>}<Links links={f.links} /></li>)}</ul>)}
    </Panel>
  );
}
