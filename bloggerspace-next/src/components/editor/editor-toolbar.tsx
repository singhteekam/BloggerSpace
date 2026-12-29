"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, ChevronsDownUp, Code, CodeSquare, Ellipsis, FileCode, Highlighter, Image as ImageIcon,
  IndentDecrease, IndentIncrease, Italic, Keyboard, Link2, List, ListChecks, ListOrdered, Minus, Music, Omega, Quote, Redo2, RemoveFormatting, Search, SmilePlus,
  Strikethrough, Subscript, Superscript, Table as TableIcon, Underline, Undo2, Upload, Video, X, ChevronUp, ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils/cn";
import { EMOJIS, FONTS, SIZES, SPECIAL_CHARS } from "./editor-data";
import { Btn, GroupLabel, Item, Line, Menu } from "./editor-ui";
import { AddressPanel, ColorPanel, LinkPanel } from "./editor-panels";
import { findState, replaceMatches, setFind } from "./extensions/find";
import { IMAGE_ACCEPT, insertImages } from "./image-upload";

type Props = { editor: Editor; simple: boolean; sourceMode: boolean; onToggleSource: () => void; findOpen: boolean; setFindOpen: (v: boolean) => void; actions: ReactNode };

const icon = "size-4";
const ALIGN = { left: AlignLeft, center: AlignCenter, right: AlignRight, justify: AlignJustify };

export function EditorToolbar({ editor, simple, sourceMode, onToggleSource, findOpen, setFindOpen, actions }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(bar.current!);
    return () => ro.disconnect();
  }, []);
  const wide = width >= 1060, phone = width < 600;

  // Without this the buttons would only follow typing, not a moved cursor.
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      undo: e.can().undo(), redo: e.can().redo(),
      heading: [1, 2, 3, 4, 5, 6].find((level) => e.isActive("heading", { level })) ?? 0,
      bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"), strike: e.isActive("strike"), sub: e.isActive("subscript"), sup: e.isActive("superscript"),
      code: e.isActive("code"), codeBlock: e.isActive("codeBlock"), quote: e.isActive("blockquote"), link: e.isActive("link"), mark: e.isActive("highlight"), table: e.isActive("table"),
      bullet: e.isActive("bulletList"), ordered: e.isActive("orderedList"), task: e.isActive("taskList"),
      align: ((["center", "right", "justify"] as const).find((a) => e.isActive({ textAlign: a })) ?? "left") as "left" | "center" | "right" | "justify",
      color: (e.getAttributes("textStyle").color as string | undefined) ?? "", font: (e.getAttributes("textStyle").fontFamily as string | undefined) ?? "", size: (e.getAttributes("textStyle").fontSize as string | undefined) ?? "",
    }),
  });

  const run = () => editor.chain().focus();
  const AlignIcon = ALIGN[s.align];
  const mod = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

  const history = <><Btn label="Undo" keys={`${mod}Z`} disabled={!s.undo} onClick={() => run().undo().run()}><Undo2 className={icon} /></Btn><Btn label="Redo" keys={`${mod}Y`} disabled={!s.redo} onClick={() => run().redo().run()}><Redo2 className={icon} /></Btn></>;

  const style = (
    <Menu label="Paragraph style" face={<span className={cn("text-left text-sm", phone ? "" : "min-w-16")}>{s.heading ? (phone ? `H${s.heading}` : `Heading ${s.heading}`) : phone ? "Text" : "Paragraph"}</span>}>
      {(close) => (
        <>
          <Item active={!s.heading && !s.codeBlock} onClick={() => { run().setParagraph().run(); close(); }} keys={`${mod}Alt+0`}>Paragraph</Item>
          {([2, 3, 4, 5, 6] as const).map((level) => (
            <Item key={level} active={s.heading === level} onClick={() => { run().toggleHeading({ level }).run(); close(); }} keys={`${mod}Alt+${level}`}>
              <span className="font-serif font-semibold" style={{ fontSize: `${[0, 0, 1.35, 1.2, 1.08, 1, 0.92][level]}rem` }}>Heading {level}</span>
            </Item>
          ))}
        </>
      )}
    </Menu>
  );

  const fontMenu = (
    <Menu label="Font" face={<span className="max-w-20 truncate text-sm">{FONTS.find((f) => f.value && f.value === s.font)?.label ?? "Font"}</span>} active={Boolean(s.font)}>
      {(close) => FONTS.map((f) => <Item key={f.label} active={s.font === f.value} onClick={() => { (f.value ? run().setFontFamily(f.value) : run().unsetFontFamily()).run(); close(); }}><span style={{ fontFamily: f.value || undefined }}>{f.label}</span></Item>)}
    </Menu>
  );
  const sizeMenu = (
    <Menu label="Font size" face={<span className="text-sm">{s.size ? s.size.replace("px", "") : "Size"}</span>} active={Boolean(s.size)}>
      {(close) => SIZES.map((f) => <Item key={f.label} active={s.size === f.value} onClick={() => { (f.value ? run().setFontSize(f.value) : run().unsetFontSize()).run(); close(); }}>{f.label}</Item>)}
    </Menu>
  );
  const fonts = <>{fontMenu}{sizeMenu}</>;

  const marks = (
    <>
      <Btn label="Bold" keys={`${mod}B`} active={s.bold} onClick={() => run().toggleBold().run()}><Bold className={icon} /></Btn>
      <Btn label="Italic" keys={`${mod}I`} active={s.italic} onClick={() => run().toggleItalic().run()}><Italic className={icon} /></Btn>
      <Btn label="Underline" keys={`${mod}U`} active={s.underline} onClick={() => run().toggleUnderline().run()}><Underline className={icon} /></Btn>
      {(wide || phone) && <Btn label="Strikethrough" active={s.strike} onClick={() => run().toggleStrike().run()}><Strikethrough className={icon} /></Btn>}
    </>
  );
  const colors = simple ? null : (
    <>
      <Menu label="Text colour" active={Boolean(s.color)} plain face={<Baseline className={icon} style={s.color ? { color: s.color } : undefined} />}>{(close) => <ColorPanel editor={editor} kind="text" close={close} />}</Menu>
      <Menu label="Background colour" active={s.mark} plain face={<Highlighter className={icon} />}>{(close) => <ColorPanel editor={editor} kind="mark" close={close} />}</Menu>
    </>
  );
  const align = simple ? null : (
    <Menu label="Alignment" active={s.align !== "left"} face={<AlignIcon className={icon} />}>
      {(close) => (Object.keys(ALIGN) as (keyof typeof ALIGN)[]).map((a) => {
        const I = ALIGN[a];
        return <Item key={a} icon={<I />} active={s.align === a} onClick={() => { (a === "left" ? run().unsetTextAlign() : run().setTextAlign(a)).run(); close(); }}>{{ left: "Left", center: "Centre", right: "Right", justify: "Justify" }[a]}</Item>;
      })}
    </Menu>
  );
  const lists = (
    <>
      <Btn label="Bulleted list" active={s.bullet} onClick={() => run().toggleBulletList().run()}><List className={icon} /></Btn>
      <Btn label="Numbered list" active={s.ordered} onClick={() => run().toggleOrderedList().run()}><ListOrdered className={icon} /></Btn>
      {(wide || phone) && <Btn label="Less indent" keys={`${mod}[`} onClick={() => run().outdent().run()}><IndentDecrease className={icon} /></Btn>}
      {(wide || phone) && <Btn label="More indent" keys={`${mod}]`} onClick={() => run().indent().run()}><IndentIncrease className={icon} /></Btn>}
    </>
  );
  const insert = (
    <>
      <Menu label="Link" active={s.link} plain face={<Link2 className={icon} />}>{(close) => <LinkPanel editor={editor} close={close} />}</Menu>
      <Menu label="Picture" plain face={<ImageIcon className={icon} />}>
        {(close) => (
          <AddressPanel label="Picture address" placeholder="or paste an image address" close={close} onApply={(src) => { run().setImage({ src }).run(); }}>
            <label className="flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-input text-sm font-medium hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
              <Upload className={icon} />Choose from this device
              <input type="file" multiple accept={IMAGE_ACCEPT} className="sr-only" onChange={(e) => { const list = Array.from(e.target.files ?? []); close(); void insertImages(editor, list); }} />
            </label>
            <p className="text-xs leading-5 text-muted-foreground">PNG, JPEG, WebP, GIF or AVIF, up to 10 MB. You can also drop or paste a picture into the text.</p>
          </AddressPanel>
        )}
      </Menu>
      <Btn label="Table" disabled={s.table} onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon className={icon} /></Btn>
    </>
  );
  const blocks = (
    <>
      <Btn label="Quote" active={s.quote} onClick={() => run().toggleBlockquote().run()}><Quote className={icon} /></Btn>
      {(wide || phone) && <Btn label="Inline code" keys={`${mod}E`} active={s.code} onClick={() => run().toggleCode().run()}><Code className={icon} /></Btn>}
      <Btn label="Code block" active={s.codeBlock} onClick={() => run().toggleCodeBlock().run()}><CodeSquare className={icon} /></Btn>
      {wide && <Btn label="Dividing line" onClick={() => run().setHorizontalRule().run()}><Minus className={icon} /></Btn>}
    </>
  );
  const tidy = wide ? <><Btn label="Clear formatting" onClick={() => run().clearNodes().unsetAllMarks().run()}><RemoveFormatting className={icon} /></Btn><Btn label="Find and replace" keys={`${mod}F`} active={findOpen} onClick={() => setFindOpen(!findOpen)}><Search className={icon} /></Btn></> : null;

  // Phones: what is needed most comes first, the rest is a swipe away. Nothing wraps or pushes the page wide.
  const groups: [string, ReactNode][] = phone
    ? [["history", history], ["style", style], ["marks", marks], ["lists", lists], ["insert", insert], ["blocks", blocks], ["colors", colors], ["align", align], ["fonts", simple ? null : fonts]]
    : [["history", history], ["style", wide && !simple ? <>{style}{fonts}</> : style], ["marks", marks], ["colors", colors], ["align", align], ["lists", lists], ["insert", insert], ["blocks", blocks], ["tidy", tidy]];

  const more = (
    <Menu label="More tools" plain face={<Ellipsis className={icon} />} panelClass="w-64">
      {(close) => {
        const go = (f: () => void) => () => { f(); close(); };
        return (
          <>
            {!wide && <Item icon={<Search />} keys={`${mod}F`} onClick={go(() => setFindOpen(true))}>Find and replace</Item>}
            {!wide && <Item icon={<RemoveFormatting />} onClick={go(() => run().clearNodes().unsetAllMarks().run())}>Clear formatting</Item>}
            {!wide && !phone && <Item icon={<Strikethrough />} active={s.strike} onClick={go(() => run().toggleStrike().run())}>Strikethrough</Item>}
            {!wide && !phone && <Item icon={<Code />} active={s.code} onClick={go(() => run().toggleCode().run())}>Inline code</Item>}
            <Item icon={<Subscript />} active={s.sub} onClick={go(() => run().toggleSubscript().run())}>Subscript</Item>
            <Item icon={<Superscript />} active={s.sup} onClick={go(() => run().toggleSuperscript().run())}>Superscript</Item>
            {!wide && !phone && <Item icon={<IndentIncrease />} keys={`${mod}]`} onClick={go(() => run().indent().run())}>More indent</Item>}
            {!wide && !phone && <Item icon={<IndentDecrease />} keys={`${mod}[`} onClick={go(() => run().outdent().run())}>Less indent</Item>}
            {!wide && !phone && !simple && <div className="flex items-center gap-1 px-1">{fonts}</div>}
            <GroupLabel>Insert</GroupLabel>
            {!wide && <Item icon={<Minus />} onClick={go(() => run().setHorizontalRule().run())}>Dividing line</Item>}
            {!simple && <Item icon={<ListChecks />} active={s.task} onClick={go(() => run().toggleTaskList().run())}>Checklist</Item>}
            {!simple && <Item icon={<ChevronsDownUp />} onClick={go(() => { (editor.chain().focus() as unknown as { insertDetails: () => { run: () => void } }).insertDetails().run(); })}>Fold-out section</Item>}
            <Sub icon={<SmilePlus />} label="Emoji"><Characters groups={EMOJIS.map((g) => ({ group: g.group, chars: g.emojis }))} onPick={(c) => { run().insertContent(c).run(); close(); }} big /></Sub>
            <Sub icon={<Omega />} label="Special characters"><Characters groups={SPECIAL_CHARS} onPick={(c) => { run().insertContent(c).run(); close(); }} /></Sub>
            {!simple && <Sub icon={<Video />} label="YouTube video"><AddressPanel label="YouTube address" placeholder="youtube.com/watch?v=…" close={close} onApply={(src) => /(youtube(-nocookie)?\.com|youtu\.be)\//.test(src) && run().setYoutubeVideo({ src }).run()} /></Sub>}
            {!simple && <Sub icon={<Music />} label="Audio"><AddressPanel label="Audio address" placeholder="example.com/sound.mp3" close={close} onApply={(src) => { run().insertAudio({ src }).run(); }} /></Sub>}
            {!simple && <Item icon={<FileCode />} onClick={go(onToggleSource)}>Edit as HTML</Item>}
            {!phone && <Sub icon={<Keyboard />} label="Keyboard shortcuts"><Shortcuts mod={mod} /></Sub>}
          </>
        );
      }}
    </Menu>
  );

  return (
    <div ref={bar} role="toolbar" aria-label="Formatting" onKeyDown={arrowKeys}>
      <div className="flex items-center">
        {sourceMode ? (
          <div className="flex flex-1 items-center gap-3 px-3 py-1.5"><FileCode className="size-4 text-muted-foreground" /><span className="flex-1 text-sm">HTML of this blog</span><button type="button" onClick={onToggleSource} className="h-9 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground">Back to the editor</button></div>
        ) : (
          <div className="scrollbar-none flex min-w-0 flex-1 items-center overflow-x-auto overscroll-x-contain px-1.5 py-1.5">
            {groups.filter(([, g]) => g).map(([name, g], i) => <Fragment key={name}>{i > 0 && <Line />}{g}</Fragment>)}
          </div>
        )}
        <div className="flex shrink-0 items-center border-l border-border px-1 py-1.5">{!sourceMode && more}{actions}</div>
      </div>
      {!sourceMode && s.table && <TableBar editor={editor} />}
      {!sourceMode && findOpen && <FindBar editor={editor} close={() => setFindOpen(false)} />}
    </div>
  );
}

/** Left and right move between the buttons, as in other toolbars. */
function arrowKeys(e: React.KeyboardEvent<HTMLDivElement>) {
  if ((e.key !== "ArrowRight" && e.key !== "ArrowLeft") || !(e.target instanceof HTMLButtonElement)) return;
  const all = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
  const at = all.indexOf(e.target);
  if (at === -1) return;
  e.preventDefault();
  all[(at + (e.key === "ArrowRight" ? 1 : -1) + all.length) % all.length].focus();
}

function Sub({ icon: i, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>{<Item icon={i} active={open || undefined} onClick={() => setOpen(!open)}>{label}</Item>}{open && <div className="mb-1 rounded-lg bg-muted/50 [&>div]:w-full">{children}</div>}</>;
}

function Characters({ groups, onPick, big }: { groups: { group: string; chars: string[] }[]; onPick: (c: string) => void; big?: boolean }) {
  return (
    <div className="max-h-56 overflow-y-auto p-1.5">
      {groups.map((g) => (
        <div key={g.group}>
          <GroupLabel>{g.group}</GroupLabel>
          <div className="grid grid-cols-6">{g.chars.map((c, i) => <button key={i} type="button" aria-label={c} onClick={() => onPick(c)} className={cn("flex h-9 items-center justify-center rounded hover:bg-muted", big && "text-lg")}>{c}</button>)}</div>
        </div>
      ))}
    </div>
  );
}

function Shortcuts({ mod }: { mod: string }) {
  const list = [["Save draft", `${mod}S`], ["Full screen", `${mod}Shift+F`], ["Bold, italic, underline", `${mod}B / I / U`], ["Undo, redo", `${mod}Z / Y`], ["Find and replace", `${mod}F`], ["Heading 2 to 6", `${mod}Alt+2 … 6`], ["Code block", `${mod}Alt+C`], ["Numbered, bulleted list", `${mod}Shift+7 / 8`], ["Quote", `${mod}Shift+B`]];
  return <dl className="space-y-1.5 p-2.5 text-xs">{list.map(([what, keys]) => <div key={what} className="flex justify-between gap-3"><dt className="text-muted-foreground">{what}</dt><dd className="whitespace-nowrap font-medium">{keys}</dd></div>)}</dl>;
}

const small = "h-8 shrink-0 whitespace-nowrap rounded-md px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-40 max-sm:h-10";

function TableBar({ editor }: { editor: Editor }) {
  const run = () => editor.chain().focus();
  const list: [string, () => boolean, boolean?][] = [
    ["Row above", () => run().addRowBefore().run()], ["Row below", () => run().addRowAfter().run()], ["Column left", () => run().addColumnBefore().run()], ["Column right", () => run().addColumnAfter().run()],
    ["Merge cells", () => run().mergeCells().run()], ["Split cell", () => run().splitCell().run()], ["Heading row", () => run().toggleHeaderRow().run()],
    ["Delete row", () => run().deleteRow().run(), true], ["Delete column", () => run().deleteColumn().run(), true], ["Delete table", () => run().deleteTable().run(), true],
  ];
  return <div role="group" aria-label="Table" className="scrollbar-none flex items-center gap-0.5 overflow-x-auto border-t border-border px-1.5 py-1">{list.map(([label, act, danger]) => <button key={label} type="button" onMouseDown={(e) => e.preventDefault()} onClick={act} className={cn(small, danger ? "text-destructive" : "text-muted-foreground hover:text-foreground")}>{label}</button>)}</div>;
}

function FindBar({ editor, close }: { editor: Editor; close: () => void }) {
  const [term, setTerm] = useState(() => { const { from, to } = editor.state.selection; const t = editor.state.doc.textBetween(from, to, " "); return t.length < 60 ? t : ""; });
  const [other, setOther] = useState("");
  const [exact, setExact] = useState(false);
  const found = useEditorState({ editor, selector: ({ editor: e }) => { const f = findState(e); return { n: f?.matches.length ?? 0, i: f?.index ?? 0 }; } });
  useEffect(() => { setFind(editor, { term, exact, index: 0 }); }, [editor, term, exact]);
  useEffect(() => () => { if (!editor.isDestroyed) setFind(editor, { term: "" }); }, [editor]);
  const step = (by: number) => setFind(editor, { index: found.i + by });
  const input = "h-9 min-w-0 flex-1 basis-36 rounded-md border border-input bg-background px-2.5 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm";
  return (
    <div role="search" className="flex flex-wrap items-center gap-1.5 border-t border-border p-2" onKeyDown={(e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); editor.commands.focus(); }
      if (e.key === "Enter" && e.target instanceof HTMLInputElement) { e.preventDefault(); e.stopPropagation(); step(e.shiftKey ? -1 : 1); }
    }}>
      <input autoFocus onFocus={(e) => e.target.select()} className={input} aria-label="Find" placeholder="Find" value={term} onChange={(e) => setTerm(e.target.value)} />
      <input className={input} aria-label="Replace with" placeholder="Replace with" value={other} onChange={(e) => setOther(e.target.value)} />
      <span aria-live="polite" className="min-w-14 text-center text-xs tabular-nums text-muted-foreground">{term ? (found.n ? `${found.i + 1} of ${found.n}` : "None") : ""}</span>
      <Btn label="Previous match" disabled={!found.n} onClick={() => step(-1)}><ChevronUp className={icon} /></Btn>
      <Btn label="Next match" disabled={!found.n} onClick={() => step(1)}><ChevronDown className={icon} /></Btn>
      <Btn label="Match capital letters" active={exact} onClick={() => setExact(!exact)}><span className="text-sm">Aa</span></Btn>
      <button type="button" className={small} disabled={!found.n} onClick={() => replaceMatches(editor, other, false)}>Replace</button>
      <button type="button" className={small} disabled={!found.n} onClick={() => { const n = replaceMatches(editor, other, true); toast.success(`${n} ${n === 1 ? "place" : "places"} replaced.`); }}>Replace all</button>
      <Btn label="Close find" onClick={() => { close(); editor.commands.focus(); }}><X className={icon} /></Btn>
    </div>
  );
}
