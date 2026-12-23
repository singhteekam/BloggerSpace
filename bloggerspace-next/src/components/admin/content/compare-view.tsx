"use client";

import { useMemo, useRef, useState } from "react";
import { Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { wrapTables } from "@/lib/utils/html";
import { cn } from "@/lib/utils/cn";

type Line = { kind: "same" | "removed" | "added"; text: string };

/** The readable lines of an article: paragraphs, headings, list items, table cells and code lines. */
function toLines(html: string): string[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out: string[] = [];
  const block = "h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,td,th,summary,figcaption,dt,dd";
  doc.body.querySelectorAll(block).forEach((el) => {
    if (el.matches("pre")) {
      out.push(...(el.textContent ?? "").replace(/\n$/, "").split("\n").map((l) => `    ${l}`));
      return;
    }
    if (el.closest("pre") || el.querySelector("p,li,pre")) return;
    const text = (el.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) out.push(/^H\d$/.test(el.tagName) ? `${"#".repeat(Number(el.tagName[1]))} ${text}` : el.matches("li") ? `• ${text}` : text);
  });
  return out;
}

function diff(a: string[], b: string[]): Line[] {
  // Longest common subsequence. Very long articles fall back to "all replaced".
  if (a.length * b.length > 9_000_000) return [...a.map((text) => ({ kind: "removed" as const, text })), ...b.map((text) => ({ kind: "added" as const, text }))];
  const w = b.length + 1;
  const t = new Uint16Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    }
  }
  const out: Line[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { out.push({ kind: "same", text: a[i] }); i++; j++; }
    else if (j >= b.length || (i < a.length && t[(i + 1) * w + j] >= t[i * w + j + 1])) out.push({ kind: "removed", text: a[i++] });
    else out.push({ kind: "added", text: b[j++] });
  }
  return out;
}

export const wordCount = (html: string) => html.replace(/<pre[\s\S]*?<\/pre>/gi, " ").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
export const readingMinutes = (html: string) => Math.max(1, Math.round(wordCount(html) / 200));

export function ArticleHtml({ html, className }: { html: string; className?: string }) {
  return <div className={cn("blog-prose", className)} dangerouslySetInnerHTML={{ __html: wrapTables(html) }} />;
}

/** Marks the blocks of one version whose text does not appear in the other. */
function markChanges(html: string, other: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const clean = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const blocks = (d: Document) => [...d.body.querySelectorAll("h1,h2,h3,h4,p,li,pre,td,th")].filter((el) => !el.querySelector("p,li,pre"));
  const known = new Set(blocks(new DOMParser().parseFromString(other, "text/html")).map(clean));
  for (const el of blocks(doc)) if (clean(el) && !known.has(clean(el))) el.setAttribute("data-changed", "");
  return doc.body.innerHTML;
}

type Mode = "before" | "after" | "changes" | "side";

/** Phones: Original, Improved, Changes. Large screens: both side by side as well, scrolling together. */
export function CompareView({ before, after, beforeLabel, afterLabel, tools }: { before: string; after: string; beforeLabel: string; afterLabel: string; tools?: React.ReactNode }) {
  const [chosen, setMode] = useState<Mode | null>(null);
  const [full, setFull] = useState(false);
  const wide = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
  const mode = chosen ?? (wide ? "side" : "after");
  const lines = useMemo(() => diff(toLines(before), toLines(after)), [before, after]);
  const marked = useMemo(() => ({ before: markChanges(before, after), after: markChanges(after, before) }), [before, after]);
  const count = (k: Line["kind"]) => lines.filter((l) => l.kind === k).length;
  const panes = useRef<(HTMLDivElement | null)[]>([]);
  const leader = useRef(-1);
  // The pane under the pointer leads; the other follows by share of its height.
  const follow = (i: number) => {
    const [from, to] = [panes.current[i], panes.current[1 - i]];
    if (leader.current !== i || !from || !to) return;
    to.scrollTop = (from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight)) * (to.scrollHeight - to.clientHeight);
  };
  const tab = (m: Mode, label: string, className?: string) => <Button size="sm" className={cn("h-10 px-3", className)} variant={mode === m ? "secondary" : "ghost"} aria-pressed={mode === m} onClick={() => setMode(m)}>{label}</Button>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
        {tab("side", "Side by side", "hidden lg:inline-flex")}{tab("before", beforeLabel)}{tab("after", afterLabel)}{tab("changes", "Changes")}
        <Button size="sm" variant="ghost" className="h-10 px-3" onClick={() => setFull(true)}><Maximize2 /> Full screen</Button>{tools}
        <span className="text-muted-foreground lg:ml-auto">
          {wordCount(before)} → {wordCount(after)} words, <span className="text-destructive">{count("removed")} lines removed</span>, <span className="text-success">{count("added")} added</span>
        </span>
      </div>
      {mode === "changes" ? (
        <div className="max-h-[70dvh] overflow-auto rounded-xl border border-border bg-card p-2 text-sm">
          {group(collapse(lines)).map((g, i) => (Array.isArray(g) ? (
            <details key={i} open className="my-1 rounded-lg border border-border"><summary className="cursor-pointer px-2 py-1 text-xs text-muted-foreground">Code: {g.filter((l) => l.kind === "removed").length} lines removed, {g.filter((l) => l.kind === "added").length} added</summary><div className="overflow-x-auto">{g.map((l, j) => <Row key={j} line={l} />)}</div></details>
          ) : "skipped" in g ? <p key={i} className="my-1 px-2 text-center text-xs text-muted-foreground">{g.skipped} unchanged lines</p> : <Row key={i} line={g} />))}
        </div>
      ) : mode === "side" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {([[beforeLabel, marked.before, "diff-removed"], [afterLabel, marked.after, "diff-added"]] as const).map(([label, html, tone], i) => (
            <section key={label} className="min-w-0 rounded-xl border border-border bg-card" onPointerEnter={() => { leader.current = i; }} onFocusCapture={() => { leader.current = i; }}>
              <h3 className="border-b border-border px-4 py-2 text-sm font-semibold">{label}</h3>
              <div ref={(el) => { panes.current[i] = el; }} onScroll={() => follow(i)} tabIndex={0} className="max-h-[75dvh] overflow-auto px-5 pb-4"><ArticleHtml html={html} className={tone} /></div>
            </section>
          ))}
        </div>
      ) : <div className="mx-auto max-w-3xl rounded-xl border border-border bg-card px-4 pb-6 sm:px-8"><ArticleHtml html={mode === "before" ? before : after} /></div>}
      <Dialog open={full} onOpenChange={setFull}>
        <DialogContent className="h-dvh max-h-none w-screen max-w-none overflow-y-auto rounded-none">
          <DialogTitle className="sr-only">{mode === "before" ? beforeLabel : afterLabel}</DialogTitle><DialogDescription className="sr-only">Full-screen reading view</DialogDescription>
          <ArticleHtml html={mode === "before" ? before : after} className="mx-auto w-full max-w-3xl pt-6" />
        </DialogContent>
      </Dialog>
    </div>
  );
}

const isCode = (l: Line | { skipped: number }): l is Line => !("skipped" in l) && l.text.startsWith("    ");
function Row({ line: l }: { line: Line }) {
  return (
    <p className={cn("whitespace-pre-wrap break-words rounded px-2 py-0.5", isCode(l) && "font-mono text-xs", l.kind === "removed" && "bg-destructive/10", l.kind === "added" && "bg-success/15")}>
      <span className="mr-2 select-none font-mono text-muted-foreground" aria-hidden="true">{l.kind === "removed" ? "−" : l.kind === "added" ? "+" : " "}</span>
      <span className="sr-only">{l.kind === "removed" ? "Removed: " : l.kind === "added" ? "Added: " : ""}</span>
      {l.text}
    </p>
  );
}

/** Puts neighbouring code lines into one block that can be folded away. */
function group(lines: (Line | { skipped: number })[]): (Line | { skipped: number } | Line[])[] {
  const out: (Line | { skipped: number } | Line[])[] = [];
  for (const l of lines) {
    const last = out[out.length - 1];
    if (!isCode(l)) out.push(l);
    else if (Array.isArray(last)) last.push(l);
    else out.push([l]);
  }
  return out;
}

/** Hides long unchanged stretches, keeping two lines of context around each change. */
function collapse(lines: Line[]): (Line | { skipped: number })[] {
  const near = lines.map((_, i) => lines.slice(Math.max(0, i - 2), i + 3).some((l) => l.kind !== "same"));
  const out: (Line | { skipped: number })[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (near[i]) { out.push(lines[i]); continue; }
    const start = i;
    while (i + 1 < lines.length && !near[i + 1]) i++;
    out.push({ skipped: i - start + 1 });
  }
  return out;
}
