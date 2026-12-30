"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { CircleAlert, ImagePlus, Lightbulb, NotebookPen, Pencil, Search, Sparkles, Star, X } from "lucide-react";
import { Empty, ErrorBox, num, Panel } from "@/components/admin/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { apiMessage } from "@/lib/api/content";
import { editorialApi, formatDay, formatTime, type PresetId, type StudioState, type Topic, type TopicBrief, type TopicChoices, type TopicGroup } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";
import { Chips, Pager, SureButton, TabLink, useAction, useStudioNav } from "./context";
import { Check, Choice } from "./options";
import type { PanelProps } from "./studio";
import { keepWhilePaging } from "@/lib/utils/keep-while-paging";

type Mode = "OWN" | "NOTES" | "SEARCH";
const GROUPS: [TopicGroup, string, string][] = [
  ["shortlist", "Shortlist", "Nothing on your shortlist. Enter a topic, or look for ideas."], ["new", "New ideas", "No new ideas. Use Discover ideas to look for some."], ["working", "In progress", "Claude is not working on a new blog."],
  ["drafted", "Drafted", "No draft of a new blog yet."], ["closed", "Closed", "Nothing was put aside."],
];
const MODES: [Mode, string, string, typeof Search][] = [
  ["OWN", "My own topic", "You know what it should be about", Lightbulb], ["SEARCH", "Discover ideas", "Claude looks for 5 to 10 topics", Search], ["NOTES", "From my notes", "Start from what you lived or know", NotebookPen],
];

/** New blogs, apart from the improvement of existing ones. Choosing a topic never publishes anything. */
export function Topics({ query, live, state }: PanelProps) {
  const { setQuery } = useStudioNav();
  const params = new URLSearchParams(query);
  const group = GROUPS.find(([g]) => g === params.get("group"))?.[0] ?? "shortlist";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const to = (g: TopicGroup, p = 1) => setQuery(new URLSearchParams({ ...(g !== "shortlist" ? { group: g } : {}), ...(p > 1 ? { page: String(p) } : {}) }));
  const [mode, setMode] = useState<Mode | null>(null);
  const [edit, setEdit] = useState<Topic | null>(null);
  const [write, setWrite] = useState<Topic | null>(null);
  const busy = live.batches.some((b) => b.kind === "TOPICS") || live.run !== null;
  const { data, error, refetch, isPlaceholderData } = useQuery({ queryKey: ["editorial", "topics", group, page], queryFn: ({ signal }) => editorialApi.topics({ group, page }, signal), placeholderData: keepWhilePaging(["editorial", "topics", group, page], 3), staleTime: 15_000, refetchInterval: (q) => (busy && q.state.data?.counts.working ? 60_000 : false) });
  const cancel = useAction((id: string) => editorialApi.updateJob(id, { action: "cancel" }));
  const search = data?.searches[0];

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-3">
        {MODES.map(([k, label, help, Icon]) => <button key={k} type="button" onClick={() => setMode(k)} className="flex min-h-14 items-center gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left text-sm hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><Icon aria-hidden="true" className="size-5 shrink-0 text-primary" /><span className="min-w-0"><span className="block font-medium">{label}</span><span className="block text-xs text-muted-foreground">{help}</span></span></button>)}
      </div>
      {search && ["QUEUED", "WORKING", "FAILED"].includes(search.state) && (
        <Panel className="flex items-center gap-3 text-sm" >
          <div className="min-w-0 flex-1" role="status"><p className="break-words font-medium">{search.title}</p><p className="text-muted-foreground">{search.state === "FAILED" ? `The search did not work. ${search.note}` : search.state === "WORKING" ? `Claude is searching${search.job?.stage ? `: ${search.job.stage.toLowerCase()}` : ""}.` : `Waiting for its turn, since ${formatTime(search.createdAt)}.`}</p></div>
          {search.job?.state === "QUEUED" && <Button variant="outline" className="shrink-0" disabled={cancel.isPending} onClick={() => cancel.mutate(search.job!._id)}><X /> Cancel</Button>}
        </Panel>
      )}
      <Chips label="Topics" value={group} onChange={(g) => to(g)} options={GROUPS.map(([g, l]) => [g, l, data?.counts[g]] as const)} />
      {error && !data ? <ErrorBox message={apiMessage(error)} retry={() => refetch()} /> : !data ? <div className="space-y-3" role="status" aria-busy="true" aria-label="Loading">{[0, 1].map((i) => <Skeleton key={i} className="h-44 w-full" />)}</div>
        : !data.ideas.length ? <Empty>{GROUPS.find(([g]) => g === group)![2]}</Empty> : (
          <div className={cn("grid items-start gap-3 transition-opacity lg:grid-cols-2", isPlaceholderData && "opacity-60")}>
            {data.ideas.map((t) => <TopicCard key={t._id} topic={t} others={data.ideas.filter((x) => x._id !== t._id && !["DISMISSED", "MERGED", "DRAFTED", "QUEUED", "WORKING"].includes(x.state))} onEdit={() => setEdit(t)} onWrite={() => setWrite(t)} />)}
          </div>
        )}
      <Pager page={page} pages={data?.pages ?? 1} total={data?.total} onPage={(p) => to(group, p)} />
      {(mode || edit) && <TopicForm key={edit?._id ?? mode} mode={mode ?? (edit!.origin === "NOTES" ? "NOTES" : "OWN")} topic={edit} state={state} onClose={() => { setMode(null); setEdit(null); }} onDone={() => { if (!edit) to(mode === "SEARCH" ? "new" : "shortlist"); }} />}
      {write && <WriteDialog topic={write} state={state} onClose={() => setWrite(null)} onDone={() => to("working")} />}
    </div>
  );
}

const WHERE: Record<string, string> = { published: "published blog", archived: "archived blog", draft: "draft", idea: "another idea" };

function TopicCard({ topic: t, others, onEdit, onWrite }: { topic: Topic; others: Topic[]; onEdit: () => void; onWrite: () => void }) {
  const act = useAction(editorialApi.topicAction);
  const cancel = useAction((id: string) => editorialApi.updateJob(id, { action: "cancel" }));
  const answer = useAction((answers: string) => editorialApi.updateTopic({ id: t._id, answers }));
  const [answers, setAnswers] = useState(t.answers);
  const close = t.overlap[0];
  const open = ["SHORTLISTED", "NEEDS_INFO", "FAILED"].includes(t.state);
  const lines = (title: string, items: string[]) => items.length > 0 && <div><dt className="text-xs font-medium text-muted-foreground">{title}</dt><dd><ul className="list-disc space-y-0.5 pl-4">{items.map((x) => <li key={x} className="break-words">{x}</li>)}</ul></dd></div>;
  const fact = (title: string, text?: string) => text && <div><dt className="text-xs font-medium text-muted-foreground">{title}</dt><dd className="break-words">{text}</dd></div>;
  return (
    <Panel className="space-y-3 text-sm">
      <div className="space-y-1.5">
        <h2 className="break-words text-base font-semibold leading-snug">{t.title}</h2>
        <p className="flex flex-wrap gap-1.5">
          {t.webCheck === "DONE" ? <Badge variant="success">{num(t.pages.length)} {t.pages.length === 1 ? "page" : "pages"} read, {formatDay(t.searchedAt)}</Badge> : <Badge variant="warning">Web check pending</Badge>}
          {t.origin === "NOTES" && <Badge variant="outline">From your notes</Badge>}{t.brief.location && <Badge variant="outline">{t.brief.location}</Badge>}
          {t.state === "FAILED" && <Badge variant="destructive">Did not work</Badge>}{t.state === "MERGED" && <Badge variant="outline">Merged</Badge>}{t.state === "WORKING" && <Badge>{t.job?.stage || "Writing"}</Badge>}{t.state === "QUEUED" && <Badge variant="secondary">Waiting for its turn</Badge>}
        </p>
      </div>
      {t.pitch && <p className="break-words">{t.pitch}</p>}
      {t.note && ["SHORTLISTED", "FAILED", "NEEDS_INFO"].includes(t.state) && <p className="break-words rounded-lg bg-warning/10 px-3 py-2">{t.note}</p>}
      {close && close.score >= 0.4 && <p className="flex gap-2 rounded-lg bg-muted px-3 py-2"><CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span className="min-w-0 break-words">Close to a {WHERE[close.where] ?? close.where} of yours: {close.title}</span></p>}
      {(t.question || t.contribution || t.nearest.length > 0 || t.evidence.length > 0) && (
        <details open={t.state === "SUGGESTED"}><summary className="flex min-h-10 cursor-pointer items-center font-medium text-primary">Why this topic</summary>
          <dl className="space-y-2.5 pt-1">
            {fact("The question left open", t.question)}{fact("What this blog would add", t.contribution)}
            {t.nearest.length > 0 && <div><dt className="text-xs font-medium text-muted-foreground">Closest pages found</dt><dd><ul className="space-y-1">{t.nearest.map((n) => <li key={n.title} className="break-words">{n.title}{n.where && <span className="text-muted-foreground">, {n.where}</span>}{n.difference && <span className="block text-muted-foreground">{n.difference}</span>}</li>)}</ul></dd></div>}
            {lines("Has to be checked", t.evidence)}{fact("Possible picture", t.illustration)}
            {t.pages.length > 0 && <div><dt className="text-xs font-medium text-muted-foreground">Pages Claude read</dt><dd><ul className="space-y-1">{t.pages.map((p) => <li key={p.url}><a href={p.url} target="_blank" rel="noreferrer nofollow" className="break-words text-primary underline underline-offset-2">{p.title || p.url}</a></li>)}</ul></dd></div>}
          </dl>
          <p className="pt-2 text-xs text-muted-foreground">Compared with the pages named here and with your own blogs, not with the whole internet.</p>
        </details>
      )}
      {t.ask.length > 0 && open && (
        <div className="space-y-2 rounded-lg border border-border p-3"><p className="font-medium">{t.state === "NEEDS_INFO" ? "Claude needs facts from you" : "You could add"}</p><ul className="list-disc space-y-1 pl-4">{t.ask.map((x) => <li key={x} className="break-words">{x}</li>)}</ul>
          <Textarea rows={4} maxLength={6000} aria-label={`Your answers for ${t.title}`} value={answers} onChange={(e) => setAnswers(e.target.value)} placeholder="Answer in your own words. Leave out what you do not know." />
          {answers !== t.answers && <Button size="sm" className="h-11" variant="outline" disabled={answer.isPending} onClick={() => answer.mutate(answers)}>Save answers</Button>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {["SUGGESTED", "DISMISSED"].includes(t.state) && <Button disabled={act.isPending} onClick={() => act.mutate({ id: t._id, action: "shortlist" })}><Star /> Shortlist</Button>}
        {open && <Button disabled={t.state === "NEEDS_INFO" && t.answers.trim().length < 10} onClick={onWrite}><Sparkles /> Create private draft</Button>}
        {open && <Button variant="outline" onClick={onEdit}><Pencil /> Edit</Button>}
        {(open || t.state === "SUGGESTED") && others.length > 0 && (
          <select aria-label={`Merge ${t.title} with another idea`} className="h-11 max-w-44 rounded-lg border border-input bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value="" disabled={act.isPending} onChange={(e) => act.mutate({ id: t._id, action: "merge", into: e.target.value })}><option value="" disabled>Merge with…</option>{others.map((o) => <option key={o._id} value={o._id}>{o.title}</option>)}</select>
        )}
        {(open || t.state === "SUGGESTED") && <SureButton variant="ghost" sure="Put it aside" pending={act.isPending} onSure={() => act.mutate({ id: t._id, action: "dismiss" })}>Dismiss</SureButton>}
        {t.job?.state === "QUEUED" && <Button variant="outline" disabled={cancel.isPending} onClick={() => cancel.mutate(t.job!._id)}><X /> Cancel</Button>}
        {t.state === "DRAFTED" && t.blog && (t.blogStatus ? <Button asChild><TabLink to="review" query={`blog=${t.blog}`}>Read the draft</TabLink></Button> : <p className="text-muted-foreground">The draft was deleted.</p>)}
      </div>
    </Panel>
  );
}

const EMPTY: TopicBrief = { subject: "", audience: "", language: "ENGLISH", location: "", format: "AUTO", visual: "AUTO", timeRange: "ANY", preset: "", notes: "", sources: [], media: [], mediaApproved: false };
const HEAD: Record<Mode, [string, string, string]> = {
  OWN: ["A topic of your own", "Nothing is written until you ask for a draft.", "Save topic"],
  NOTES: ["From your notes or experience", "Claude may tell in the first person only what you write here.", "Save topic"],
  SEARCH: ["Discover topics", "Claude searches the web, compares with your blogs and proposes 5 to 10 topics. This uses your Claude plan. No blog is written.", "Look for ideas"],
};

function TopicForm({ mode, topic, state, onClose, onDone }: { mode: Mode; topic: Topic | null; state: StudioState; onClose: () => void; onDone: () => void }) {
  const [b, setBrief] = useState<TopicBrief>({ ...EMPTY, ...topic?.brief });
  const [title, setTitle] = useState(topic?.title ?? "");
  const [sources, setSources] = useState((topic?.brief.sources ?? []).join("\n"));
  const set = (v: Partial<TopicBrief>) => setBrief((x) => ({ ...x, ...v }));
  const brief = (): Partial<TopicBrief> => ({ ...b, sources: sources.split(/\s+/).filter(Boolean) });
  const save = useAction(() => (mode === "SEARCH" ? editorialApi.searchTopics(brief()) : topic ? editorialApi.updateTopic({ id: topic._id, title, brief: brief() }) : editorialApi.createTopic({ origin: mode, title, brief: brief() })), () => { onDone(); onClose(); });
  const choices: TopicChoices = state.choices.brief;
  const pick = (label: string, k: keyof TopicChoices) => <Choice label={label} value={b[k]} onChange={(v) => set({ [k]: v })} options={Object.entries(choices[k])} />;
  const input = (label: string, value: string, change: (v: string) => void, placeholder: string, hint?: string) => <label className="block space-y-1.5 text-sm font-medium">{label}<Input value={value} maxLength={300} onChange={(e) => change(e.target.value)} placeholder={placeholder} className="h-11 rounded-lg" />{hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}</label>;
  const photos = b.media.every((m) => m.url.trim() && m.alt.trim().length >= 5) && (!b.media.length || b.mediaApproved);
  const ready = (mode === "SEARCH" ? b.subject.trim().length >= 3 : title.trim().length >= 5) && (mode !== "NOTES" || b.notes.trim().length >= 40) && photos;
  const [head, help, action] = HEAD[mode];
  const usable = state.presets.filter((p) => p.available);
  const media = (i: number, v: Partial<TopicBrief["media"][number]>) => set({ media: b.media.map((m, k) => (k === i ? { ...m, ...v } : m)) });
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !save.isPending) onClose(); }}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto p-5 sm:p-6" onInteractOutside={(e) => { if (title || b.subject || b.notes) e.preventDefault(); }}>
        <DialogHeader><DialogTitle>{topic ? "Edit the topic" : head}</DialogTitle><DialogDescription>{help}</DialogDescription></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready) save.mutate(undefined); }}>
          {mode === "SEARCH" ? input("What should the ideas be about?", b.subject, (subject) => set({ subject }), "For example: cooking for a large family", "A subject, a place, a hobby, a kind of work.") : input("Topic", title, setTitle, "For example: two days in Jaipur with small children")}
          <label className="block space-y-1.5 text-sm font-medium">{mode === "NOTES" ? "What happened, or what you know" : "Your notes (optional)"}<Textarea rows={mode === "NOTES" ? 7 : 3} maxLength={8000} value={b.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="In your own words, in any language. Dates, prices, names, what went wrong." /><span className="block text-xs font-normal text-muted-foreground">Claude treats this as true and does not add experiences to it.</span></label>
          <div className="grid gap-3 sm:grid-cols-2">
            {input("For whom", b.audience, (audience) => set({ audience }), "Parents, students, first-time visitors")}{input("Place (optional)", b.location, (location) => set({ location }), "City, region or country")}
            {pick("Language", "language")}{pick("Kind of blog", "format")}{pick("Visuals", "visual")}{pick(mode === "SEARCH" ? "How recent" : "Sources from", "timeRange")}
            {usable.length > 0 && <Choice label="Model" value={b.preset} onChange={(preset) => set({ preset })} options={[["", "As set in Settings"], ...usable.map((p) => [p.id, `${p.label}: ${p.model}, ${p.effort}`] as [string, string])]} />}
          </div>
          {mode !== "SEARCH" && (
            <>
              <label className="block space-y-1.5 text-sm font-medium">Pages you trust (optional)<Textarea rows={2} value={sources} onChange={(e) => setSources(e.target.value)} placeholder="https://…, one per line" /><span className="block text-xs font-normal text-muted-foreground">Claude reads them. Helpful while the web check is pending.</span></label>
              <fieldset className="space-y-3"><legend className="mb-1 text-sm font-medium">Your pictures (optional)</legend>
                {b.media.map((m, i) => <div key={i} className="space-y-2 rounded-lg border border-border p-3">
                  <div className="flex gap-2"><Input type="url" aria-label="Address of the picture" value={m.url} onChange={(e) => media(i, { url: e.target.value })} placeholder="https://… of the picture" className="h-11 min-w-0 rounded-lg" /><Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label="Remove this picture" onClick={() => set({ media: b.media.filter((_, k) => k !== i) })}><X /></Button></div>
                  <Input aria-label="What the picture shows" value={m.alt} onChange={(e) => media(i, { alt: e.target.value })} placeholder="What it shows" className="h-11 rounded-lg" />
                  <div className="grid grid-cols-2 gap-2"><Input aria-label="Credit" value={m.credit} onChange={(e) => media(i, { credit: e.target.value })} placeholder="Credit" className="h-11 rounded-lg" /><Input aria-label="Licence" value={m.licence} onChange={(e) => media(i, { licence: e.target.value })} placeholder="Licence or: my own" className="h-11 rounded-lg" /></div>
                </div>)}
                {b.media.length < 8 && <Button type="button" variant="outline" onClick={() => set({ media: [...b.media, { url: "", alt: "", credit: "", licence: "" }] })}><ImagePlus /> Add a picture</Button>}
                {b.media.length > 0 && <Check label="I may publish these pictures, and the people in them agree" checked={b.mediaApproved} onChange={(mediaApproved) => set({ mediaApproved })} />}
              </fieldset>
            </>
          )}
          <DialogFooter><Button type="button" variant="ghost" disabled={save.isPending} onClick={onClose}>Cancel</Button><Button disabled={!ready || save.isPending} busy={save.isPending} busyLabel="Saving…">{topic ? "Save" : action}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function WriteDialog({ topic: t, state, onClose, onDone }: { topic: Topic; state: StudioState; onClose: () => void; onDone: () => void }) {
  const usable = state.presets.filter((p) => p.available);
  const [preset, setPreset] = useState<PresetId>(() => (usable.find((p) => p.id === t.brief.preset) ?? usable.find((p) => p.id === state.settings.preset) ?? usable[0])?.id ?? state.settings.preset);
  const [same, setSame] = useState(false);
  const write = useAction(() => editorialApi.draftTopics({ ids: [t._id], preset, sameAnyway: same }), () => { onDone(); onClose(); });
  const overlap = isAxiosError<{ error?: string; message?: string }>(write.error) && write.error.response?.data?.error === "overlap" ? write.error.response.data.message : null;
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !write.isPending) onClose(); }}>
      <DialogContent className="p-5 sm:p-6">
        <DialogHeader><DialogTitle>Create a private draft?</DialogTitle><DialogDescription>{t.title}</DialogDescription></DialogHeader>
        {!usable.length ? <p className="text-sm">Claude is not connected yet. <TabLink to="connections" onClick={onClose} className="font-medium text-primary underline underline-offset-2">Open Connections</TabLink></p> : <Choice label="Model" value={preset} onChange={(v) => setPreset(v as PresetId)} options={usable.map((p) => [p.id, `${p.label}: ${p.model}, ${p.effort}`])} />}
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground"><li>One blog, in one cloud run of your Claude plan.</li><li>Nobody but you sees it. There is no public page before you approve and publish it.</li><li>{t.brief.notes || t.answers ? "Personal parts come only from your notes and answers." : "Without notes from you it is written as an outside author, without personal experience."}</li></ul>
        {overlap && <div className="space-y-2 rounded-lg bg-warning/10 p-3 text-sm"><p>{overlap}</p><Check label="I want a second blog on this" checked={same} onChange={setSame} /></div>}
        <DialogFooter><Button variant="ghost" disabled={write.isPending} onClick={onClose}>Not yet</Button><Button disabled={!usable.length || write.isPending || (Boolean(overlap) && !same)} onClick={() => write.mutate(undefined)} busy={write.isPending} busyLabel="Creating…"><Sparkles /> Create draft</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
