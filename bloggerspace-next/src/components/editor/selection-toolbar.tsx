"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEditorState, type Editor } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import { CellSelection } from "@tiptap/pm/tables";
import { Baseline, Bold, Code, Italic, Link2, RemoveFormatting, Underline } from "lucide-react";
import { Btn, keepFocus, Line } from "./editor-ui";
import { ColorPanel, LinkPanel } from "./editor-panels";

/** Appears next to selected text. `top` is the lowest edge of everything that is fixed above the text. */
export function SelectionToolbar({ editor, simple, top }: { editor: Editor; simple: boolean; top: () => number }) {
  const box = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<"link" | "color" | null>(null);
  const [held, setHeld] = useState(false); // the pointer is still selecting
  const [touch, setTouch] = useState(false);
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const { selection } = e.state;
      return {
        from: selection.from, to: selection.to,
        text: !selection.empty && !(selection instanceof NodeSelection) && !(selection instanceof CellSelection) && !e.isActive("codeBlock") && e.state.doc.textBetween(selection.from, selection.to, " ").trim().length > 0,
        bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), code: e.isActive("code"), link: e.isActive("link"),
      };
    },
  });

  useEffect(() => {
    const dom = editor.view.dom;
    const down = (e: PointerEvent) => { setTouch(e.pointerType === "touch"); setHeld(e.pointerType !== "touch"); setPanel(null); };
    const up = () => setHeld(false);
    dom.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { dom.removeEventListener("pointerdown", down); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [editor]);

  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const on = () => setFocused(true);
    const off = ({ event }: { event: FocusEvent }) => { if (!box.current?.contains(event.relatedTarget as Node)) { setFocused(false); setPanel(null); } };
    editor.on("focus", on);
    editor.on("blur", off);
    setFocused(editor.isFocused);
    return () => { editor.off("focus", on); editor.off("blur", off); };
  }, [editor]);

  const open = s.text && !held && (focused || panel !== null);

  useLayoutEffect(() => {
    if (!open) return;
    let frame = 0;
    const place = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = box.current;
        if (!el || editor.isDestroyed) return;
        const a = editor.view.coordsAtPos(s.from), b = editor.view.coordsAtPos(s.to, -1);
        const vv = window.visualViewport;
        const y0 = Math.max(vv?.offsetTop ?? 0, top()), y1 = (vv?.offsetTop ?? 0) + (vv?.height ?? innerHeight), w = vv?.width ?? innerWidth;
        // Phones draw their own menu above the selection and handles below it: stay under both.
        const gap = touch ? 34 : 10;
        const above = a.top - el.offsetHeight - 10, below = b.bottom + gap;
        const y = !touch && above >= y0 + 4 ? above : below + el.offsetHeight <= y1 - 4 ? below : above >= y0 + 4 ? above : null;
        const visible = b.bottom > y0 && a.top < y1;
        el.style.visibility = visible ? "visible" : "hidden";
        // A selection taller than the window: at the lower edge.
        el.style.top = `${y ?? y1 - el.offsetHeight - 8}px`;
        const middle = Math.abs(a.top - b.top) < 4 ? (a.left + b.left) / 2 : (touch ? b.left : a.left);
        // Over the text, not over the margin next to it.
        const edge = editor.view.dom.getBoundingClientRect();
        el.style.left = `${Math.max(8, Math.min(w - el.offsetWidth - 8, Math.max(edge.left, Math.min(edge.right - el.offsetWidth, middle - el.offsetWidth / 2))))}px`;
      });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    window.visualViewport?.addEventListener("scroll", place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("scroll", place);
    };
  }, [open, s.from, s.to, panel, touch, editor, top]);

  if (!open) return null;
  const run = () => editor.chain().focus();
  return createPortal(
    <div ref={box} data-editor-panel="" role="toolbar" aria-label="Format the selected text" onMouseDown={keepFocus} style={{ visibility: "hidden" }}
      onKeyDown={(e) => { if (e.key === "Escape" && panel) { e.preventDefault(); e.stopPropagation(); setPanel(null); editor.commands.focus(); } }}
      className="fixed left-0 top-0 z-[80] max-w-[calc(100vw-1rem)] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-xl">
      {panel === "link" ? <LinkPanel editor={editor} close={() => setPanel(null)} /> : panel === "color" ? <ColorPanel editor={editor} kind="text" close={() => setPanel(null)} /> : (
        <div className="flex items-center gap-0.5">
          <Btn label="Bold" active={s.bold} onClick={() => run().toggleBold().run()}><Bold className="size-4" /></Btn>
          <Btn label="Italic" active={s.italic} onClick={() => run().toggleItalic().run()}><Italic className="size-4" /></Btn>
          <Btn label="Underline" active={s.underline} onClick={() => run().toggleUnderline().run()}><Underline className="size-4" /></Btn>
          <Line />
          <Btn label="Link" active={s.link} onClick={() => setPanel("link")}><Link2 className="size-4" /></Btn>
          <Btn label="Inline code" active={s.code} onClick={() => run().toggleCode().run()}><Code className="size-4" /></Btn>
          {!simple && <Btn label="Text colour" onClick={() => setPanel("color")}><Baseline className="size-4" /></Btn>}
          <Btn label="Remove formatting" onClick={() => run().unsetAllMarks().run()}><RemoveFormatting className="size-4" /></Btn>
        </div>
      )}
    </div>,
    document.body,
  );
}
