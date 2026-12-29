"use client";

import { useState } from "react";
import type { Editor } from "@tiptap/react";
import { Ban, ExternalLink, Unlink } from "lucide-react";
import { MARK_COLORS, TEXT_COLORS } from "./editor-data";

const field = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm";
const solid = "h-9 shrink-0 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground disabled:opacity-50";

/** Accepts "example.com" too. Anything that is not a web or mail address is refused. */
export function toAddress(text: string): string | null {
  const t = text.trim();
  if (/^(\/|#)[^\s]*$/.test(t)) return t;
  const full = /^(https?:\/\/|mailto:)/i.test(t) ? t : /^[^\s@/]+@[^\s@]+\.\w+$/.test(t) ? `mailto:${t}` : `https://${t}`;
  try {
    const u = new URL(full);
    return u.protocol === "mailto:" || u.hostname.includes(".") || u.hostname === "localhost" ? full : null;
  } catch {
    return null;
  }
}

export function LinkPanel({ editor, close }: { editor: Editor; close: () => void }) {
  const old = (editor.getAttributes("link").href as string | undefined) ?? "";
  const [url, setUrl] = useState(old);
  const [text, setText] = useState("");
  const [bad, setBad] = useState(false);
  const needsText = editor.state.selection.empty && !old;
  const apply = () => {
    const href = toAddress(url);
    if (!href) { setBad(true); return; }
    if (needsText) editor.chain().focus().insertContent({ type: "text", text: text.trim() || url.trim(), marks: [{ type: "link", attrs: { href } }] }).unsetMark("link").run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    close();
  };
  return (
    <div className="w-72 max-w-full space-y-2 p-1.5" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); apply(); } }}>
      {needsText && <input className={field} aria-label="Text to show" placeholder="Text to show" value={text} onChange={(e) => setText(e.target.value)} />}
      <div className="flex gap-2">
        <input autoFocus className={field} type="url" inputMode="url" autoCapitalize="off" aria-label="Web address" aria-invalid={bad} placeholder="example.com/page" value={url} onChange={(e) => { setUrl(e.target.value); setBad(false); }} />
        <button type="button" className={solid} onClick={apply} disabled={!url.trim()}>Apply</button>
      </div>
      {bad && <p role="alert" className="text-xs text-destructive">This is not a web address.</p>}
      {old && (
        <div className="flex gap-4 text-sm">
          <button type="button" className="inline-flex min-h-9 items-center gap-1.5 text-destructive" onClick={() => { editor.chain().focus().extendMarkRange("link").unsetLink().run(); close(); }}><Unlink className="size-4" />Remove link</button>
          <a href={old} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1.5 text-primary"><ExternalLink className="size-4" />Open</a>
        </div>
      )}
    </div>
  );
}

export function ColorPanel({ editor, kind, close }: { editor: Editor; kind: "text" | "mark"; close: () => void }) {
  const list = kind === "text" ? TEXT_COLORS : MARK_COLORS;
  const now = (kind === "text" ? editor.getAttributes("textStyle").color : editor.getAttributes("highlight").color) as string | undefined;
  const set = (c: string | null, done = true) => {
    const chain = editor.chain().focus();
    if (kind === "text") (c ? chain.setColor(c) : chain.unsetColor()).run();
    else (c ? chain.setHighlight({ color: c }) : chain.unsetHighlight()).run();
    if (done) close();
  };
  return (
    <div className="w-56 p-1.5">
      <div className="grid grid-cols-5 gap-1.5">
        {list.map(([name, value]) => (
          <button key={value} type="button" title={name} aria-label={name} aria-pressed={now?.toLowerCase() === value} onClick={() => set(value)} className="flex aspect-square items-center justify-center rounded-md border border-border text-sm font-semibold ring-offset-2 ring-offset-popover hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-primary" style={kind === "text" ? { color: value } : { background: value, color: "#1f2937" }}>A</button>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-sm">
        <button type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-1.5 hover:bg-muted" onClick={() => set(null)}><Ban className="size-4" />{kind === "text" ? "Default colour" : "No highlight"}</button>
        <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5">Other<input type="color" className="size-7 cursor-pointer rounded border border-border bg-transparent" value={now?.startsWith("#") && now.length === 7 ? now : "#2563eb"} onChange={(e) => set(e.target.value, false)} /></label>
      </div>
    </div>
  );
}

/** One address, used for pictures, videos and audio. */
export function AddressPanel({ label, placeholder, onApply, close, children }: { label: string; placeholder: string; onApply: (url: string) => boolean | void; close: () => void; children?: React.ReactNode }) {
  const [url, setUrl] = useState("");
  const [bad, setBad] = useState(false);
  const apply = () => {
    const href = toAddress(url);
    if (!href || !/^https?:/.test(href) || onApply(href) === false) { setBad(true); return; }
    close();
  };
  return (
    <div className="w-72 max-w-full space-y-2 p-1.5" onKeyDown={(e) => { if (e.key === "Enter" && (e.target as Element).tagName === "INPUT") { e.preventDefault(); e.stopPropagation(); apply(); } }}>
      {children}
      <div className="flex gap-2">
        <input className={field} type="url" inputMode="url" autoCapitalize="off" aria-label={label} aria-invalid={bad} placeholder={placeholder} value={url} onChange={(e) => { setUrl(e.target.value); setBad(false); }} />
        <button type="button" className={solid} onClick={apply} disabled={!url.trim()}>Add</button>
      </div>
      {bad && <p role="alert" className="text-xs text-destructive">This address cannot be used here.</p>}
    </div>
  );
}
