"use client";

import { useState } from "react";
import type { Editor } from "@tiptap/react";
import { ImageIcon, ListTree } from "lucide-react";
import { cn } from "@/lib/utils/cn";

type Doc = Editor["state"]["doc"];
export type Outline = { headings: { pos: number; level: number; text: string }[]; noAlt: number[] };

/** The headings of the text, and the pictures that have no description yet. */
export function scanDoc(doc: Doc): Outline {
  const out: Outline = { headings: [], noAlt: [] };
  doc.descendants((node, pos) => {
    if (node.type.name === "heading" && node.textContent.trim()) out.headings.push({ pos, level: node.attrs.level as number, text: node.textContent.trim() });
    else if (node.type.name === "image" && !String(node.attrs.alt ?? "").trim()) out.noAlt.push(pos);
  });
  return out;
}

const chip = "inline-flex h-8 items-center gap-1.5 rounded-md px-2 font-medium hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Sits in the status line of the editor: jump to a heading, or to a picture without a description. */
export function OutlineTools({ editor, outline }: { editor: Editor; outline: Outline }) {
  const [open, setOpen] = useState(false);
  const show = (pos: number) => {
    const node = editor.view.nodeDOM(pos);
    if (node instanceof HTMLElement) node.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  const toHeading = (pos: number) => {
    setOpen(false);
    editor.chain().setTextSelection(pos + 1).focus(undefined, { scrollIntoView: false }).run();
    show(pos);
  };
  const toPicture = () => {
    // Selecting the picture opens its own box, where the description is typed.
    const pos = scanDoc(editor.state.doc).noAlt[0];
    if (pos === undefined) return;
    editor.chain().setNodeSelection(pos).run();
    show(pos);
  };
  const missing = outline.noAlt.length;
  return (
    <>
      {outline.headings.length > 0 && (
        <span className="relative" onKeyDown={(e) => { if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); } }}>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={cn(chip, open && "bg-muted text-foreground")}><ListTree className="size-3.5" />Outline ({outline.headings.length})</button>
          {open && (
            <span className="absolute bottom-full left-0 z-30 mb-1 block max-h-64 w-72 max-w-[80vw] overflow-y-auto rounded-lg border border-border bg-popover p-1.5 text-sm text-popover-foreground shadow-lg">
              {outline.headings.map((h) => (
                <button key={h.pos} type="button" onClick={() => toHeading(h.pos)} style={{ paddingLeft: `${0.5 + Math.max(0, h.level - 2) * 0.9}rem` }} className="block w-full truncate rounded py-1.5 pr-2 text-left hover:bg-muted">{h.text}</button>
              ))}
            </span>
          )}
        </span>
      )}
      {missing > 0 && (
        <button type="button" onClick={toPicture} className={chip}><ImageIcon className="size-3.5" />{missing === 1 ? "1 picture needs" : `${missing} pictures need`} a description</button>
      )}
    </>
  );
}
