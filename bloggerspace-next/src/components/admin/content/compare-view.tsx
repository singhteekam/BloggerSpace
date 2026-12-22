"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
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

const words = (html: string) => html.replace(/<pre[\s\S]*?<\/pre>/gi, " ").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;

export function ArticleHtml({ html, className }: { html: string; className?: string }) {
  return <div className={cn("blog-prose", className)} dangerouslySetInnerHTML={{ __html: wrapTables(html) }} />;
}

export function CompareView({ before, after, beforeLabel, afterLabel }: { before: string; after: string; beforeLabel: string; afterLabel: string }) {
  const [mode, setMode] = useState<"changes" | "side">("changes");
  const lines = useMemo(() => diff(toLines(before), toLines(after)), [before, after]);
  const count = (k: Line["kind"]) => lines.filter((l) => l.kind === k).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Button size="sm" variant={mode === "changes" ? "secondary" : "ghost"} aria-pressed={mode === "changes"} onClick={() => setMode("changes")}>Changes</Button>
        <Button size="sm" variant={mode === "side" ? "secondary" : "ghost"} aria-pressed={mode === "side"} onClick={() => setMode("side")}>Side by side</Button>
        <span className="text-muted-foreground">
          {words(before)} → {words(after)} words · <span className="text-destructive">{count("removed")} lines removed</span> · <span className="text-success">{count("added")} lines added</span>
        </span>
      </div>
      {mode === "changes" ? (
        <div className="max-h-[70vh] overflow-auto rounded-2xl border border-border bg-card p-2 text-sm">
          {collapse(lines).map((l, i) =>
            "skipped" in l ? <p key={i} className="my-1 px-2 text-center text-xs text-muted-foreground">{l.skipped} unchanged lines</p> : (
              <p key={i} className={cn("whitespace-pre-wrap break-words rounded px-2 py-0.5", l.text.startsWith("    ") && "font-mono text-xs", l.kind === "removed" && "bg-destructive/10", l.kind === "added" && "bg-success/15")}>
                <span className="mr-2 select-none font-mono text-muted-foreground" aria-hidden="true">{l.kind === "removed" ? "−" : l.kind === "added" ? "+" : " "}</span>
                <span className="sr-only">{l.kind === "removed" ? "Removed: " : l.kind === "added" ? "Added: " : ""}</span>
                {l.text}
              </p>
            ))}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {([[beforeLabel, before], [afterLabel, after]] as const).map(([label, html]) => (
            <section key={label} className="min-w-0 rounded-2xl border border-border bg-card">
              <h3 className="border-b border-border px-4 py-2 text-sm font-semibold">{label}</h3>
              <div className="max-h-[70vh] overflow-auto px-4 pb-4"><ArticleHtml html={html} /></div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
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
