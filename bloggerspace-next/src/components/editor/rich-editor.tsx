"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Code from "@tiptap/extension-code";
import Placeholder from "@tiptap/extension-placeholder";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import { Color, FontFamily, FontSize, TextStyle } from "@tiptap/extension-text-style";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableHeader } from "@tiptap/extension-table-header";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Youtube from "@tiptap/extension-youtube";
import Typography from "@tiptap/extension-typography";
import Focus from "@tiptap/extension-focus";
import { Check, Cloud, Crosshair, Eye, Loader2, Maximize2, Minimize2, MoveHorizontal, Save, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { EditorToolbar } from "./editor-toolbar";
import { Btn, Tooltips } from "./editor-ui";
import { SelectionToolbar } from "./selection-toolbar";
import { BlogPreview } from "./blog-preview";
import { OutlineTools, scanDoc, type Outline } from "./outline";
import { cleanPastedHtml, extractSpecialTags, formatHtml, postprocessHtmlFromEditor, preprocessHtmlForEditor } from "./editor-html";
import { ImageUpload, uploadEmbeddedImages } from "./image-upload";
import { BlogImage } from "./extensions/blog-image";
import { CodeBlock } from "./extensions/code-block";
import { Details, DetailsContent, DetailsSummary } from "./extensions/details-extension";
import { Audio } from "./extensions/audio-extension";
import { Find } from "./extensions/find";
import { Indent } from "./extensions/indent";
import { RawHtml } from "./extensions/raw-html-extension";
import "./editor.css";

export type RichEditorProps = {
  content?: string;
  onChange: (html: string) => void;
  className?: string;
  placeholder?: string;
  minHeight?: string;
  /** Discussions: only the formatting that the server keeps for them. */
  simple?: boolean;
  /** Title field of the full-screen view, and heading of the preview. */
  title?: string;
  onTitleChange?: (title: string) => void;
  cover?: string;
  slug?: string;
  category?: string;
  author?: string;
  /** Saves on the server. Also used for Ctrl/Cmd+S. Never publishes. */
  onSave?: () => void;
  saving?: boolean;
  saveLabel?: string;
  /** From useDraftGuard(). */
  guard?: { dirty: boolean; savedAt: number | null; localAt: number | null };
};

const EMIT_DELAY = 250;
const SIZE_WARNING = 200 * 1024;

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const countWords = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export default function RichEditor({
  content = "", onChange, className, placeholder = "Start writing…", minHeight = "420px", simple = false,
  title, onTitleChange, cover, slug, category, author, onSave, saving = false, saveLabel = "Save draft", guard,
}: RichEditorProps) {
  const root = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [wideText, setWideText] = useState(false);
  const [stats, setStats] = useState({ words: 0, chars: 0, bytes: 0 });
  const [outline, setOutline] = useState<Outline>({ headings: [], noAlt: [] });

  const [initial] = useState(() => {
    const { tags, body } = extractSpecialTags(content);
    return { tags, html: preprocessHtmlForEditor(body) };
  });
  const extraTags = useRef(initial.tags);
  // The last text given to the parent. The same text coming back must not reset the cursor.
  const lastEmitted = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacks = useRef({ onChange, onSave });
  useLayoutEffect(() => { callbacks.current = { onChange, onSave }; }, [onChange, onSave]);

  const read = useCallback((e: Editor) => (extraTags.current ? `${extraTags.current}\n` : "") + postprocessHtmlFromEditor(e.getHTML()), []);
  const measure = useCallback((e: Editor, html: string) => {
    const text = e.state.doc.textBetween(0, e.state.doc.content.size, " ", " ");
    setStats({ words: countWords(text), chars: text.length, bytes: new Blob([html]).size });
    setOutline(scanDoc(e.state.doc));
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] }, codeBlock: false, code: false, link: false, underline: false }),
      Code.extend({ excludes: "" }), // a link or bold text may contain code
      Placeholder.configure({ placeholder }),
      Link.configure({ openOnClick: false, defaultProtocol: "https", HTMLAttributes: { class: "text-primary underline underline-offset-4" } }),
      Underline, Subscript, Superscript, TextStyle, Color, FontFamily, FontSize, Indent, Typography, Find, ImageUpload, CodeBlock, RawHtml, Audio,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight.configure({ multicolor: true }),
      BlogImage.configure({ inline: false, allowBase64: true, simple } as never),
      Table.configure({ resizable: !simple }), TableRow, TableHeader, TableCell,
      TaskList, TaskItem.configure({ nested: true }),
      Youtube.configure({ nocookie: true, HTMLAttributes: { class: "youtube-embed" } }),
      Focus.configure({ className: "has-focus", mode: "shallowest" }),
      Details, DetailsSummary, DetailsContent,
    ],
    content: initial.html,
    editorProps: {
      attributes: { class: "blog-prose focus:outline-none", style: `min-height: ${minHeight}`, role: "textbox", "aria-multiline": "true", "aria-label": "Text" },
      transformPastedHTML: cleanPastedHtml,
      // The text field has its own use for Escape. On full screen the key belongs to the way out.
      handleKeyDown: (_view, e) => { if (e.key !== "Escape" || !leaveRef.current) return false; leaveRef.current(); return true; },
      // Keeps the caret clear of the toolbar above and of the status line below.
      scrollThreshold: { top: 130, bottom: 90, left: 0, right: 0 },
      scrollMargin: { top: 140, bottom: 110, left: 0, right: 0 },
    },
    onCreate: ({ editor: e }) => measure(e as Editor, content),
    onPaste: (_e, slice) => {
      let has = false;
      slice.content.descendants((n) => { if (n.type.name === "image" && String(n.attrs.src).startsWith("data:")) has = true; });
      if (has) setTimeout(() => { if (editorRef.current && !editorRef.current.isDestroyed) void uploadEmbeddedImages(editorRef.current); });
    },
    onUpdate: () => {
      // Reading the whole text on every key would make long blogs slow to type in.
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => flushRef.current(), EMIT_DELAY);
    },
    onBlur: () => flushRef.current(),
    immediatelyRender: false,
  });
  const leaveRef = useRef<(() => void) | null>(null);
  const editorRef = useRef<Editor | null>(null);
  useLayoutEffect(() => { editorRef.current = editor; }, [editor]);

  /** Gives the parent what was typed since the last time. */
  const flush = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    const e = editorRef.current;
    if (!e || e.isDestroyed) return;
    const html = read(e);
    lastEmitted.current = html;
    measure(e, html);
    callbacks.current.onChange(html);
  }, [read, measure]);
  const flushRef = useRef(flush);
  useLayoutEffect(() => { flushRef.current = flush; }, [flush]);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") flushRef.current(); };
    // Before the page's own listeners, so that they see the newest text.
    window.addEventListener("beforeunload", hide, true);
    document.addEventListener("visibilitychange", hide, true);
    return () => { window.removeEventListener("beforeunload", hide, true); document.removeEventListener("visibilitychange", hide, true); };
  }, []);

  // A text from outside: loaded, restored or generated.
  const mounted = useRef(content);
  useEffect(() => {
    if (!editor || content === lastEmitted.current || (lastEmitted.current === null && content === mounted.current)) return;
    const { tags, body } = extractSpecialTags(content);
    extraTags.current = tags;
    lastEmitted.current = content;
    editor.chain().setMeta("addToHistory", false).setContent(preprocessHtmlForEditor(body) || "<p></p>", { emitUpdate: false }).run();
    measure(editor, content);
    setSource(null);
  }, [content, editor, measure]);

  const toggleSource = useCallback(() => {
    const e = editorRef.current;
    if (!e) return;
    if (source === null) { flushRef.current(); setSource(formatHtml(read(e))); return; }
    const { tags, body } = extractSpecialTags(source);
    extraTags.current = tags;
    e.commands.setContent(preprocessHtmlForEditor(body) || "<p></p>", { emitUpdate: false });
    const html = read(e);
    lastEmitted.current = html;
    measure(e, html);
    callbacks.current.onChange(html);
    setSource(null);
  }, [source, read, measure]);

  const save = useCallback(() => {
    if (!callbacks.current.onSave) return;
    flushRef.current();
    // One frame later the parent holds the newest text.
    requestAnimationFrame(() => callbacks.current.onSave?.());
  }, []);
  const openPreview = useCallback(() => {
    const e = editorRef.current;
    if (e) { flushRef.current(); setPreview(source ?? read(e)); }
  }, [read, source]);

  const { full, toggleFull } = useFullscreen({ head, scroller, editor });
  useLayoutEffect(() => { leaveRef.current = full ? toggleFull : null; }, [full, toggleFull]);
  useToolbarOffset(root, full);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "s" && !e.shiftKey && callbacks.current.onSave) { e.preventDefault(); save(); }
      else if (k === "f" && e.shiftKey) { e.preventDefault(); toggleFull(); }
      else if (k === "f" && !e.shiftKey && root.current?.contains(document.activeElement)) { e.preventDefault(); setFindOpen(true); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [save, toggleFull]);

  const headBottom = useCallback(() => head.current?.getBoundingClientRect().bottom ?? 0, []);
  const closePreview = useCallback(() => setPreview(null), []);
  const minutes = stats.words ? Math.max(1, Math.round(stats.words / 238)) : 0;

  const actions = (
    <>
      {!full && <Btn label="Preview" onClick={openPreview}><Eye className="size-4" /><span className="text-sm max-lg:hidden">Preview</span></Btn>}
      <Btn label={full ? "Exit full screen" : "Full screen"} keys={full ? "Esc" : "Ctrl+Shift+F"} active={full || undefined} onClick={toggleFull}>{full ? <Minimize2 className="size-4" /> : <><Maximize2 className="size-4" /><span className="text-sm max-lg:hidden">Full screen</span></>}</Btn>
    </>
  );

  return (
    <div ref={root} data-full={full || undefined} data-focus={focusMode || undefined} data-wide={wideText || undefined} className={cn("bs-editor", !full && className)}>
      <div ref={head} className="bs-head">
        <div hidden={!full} className="bs-title">
          {onTitleChange
            ? <input aria-label="Title" value={title ?? ""} onChange={(e) => onTitleChange(e.target.value)} placeholder="Title of your blog" />
            : <p className="truncate font-serif text-lg font-semibold">{title}</p>}
          <Btn label="Focus mode" active={focusMode} onClick={() => setFocusMode(!focusMode)} className="max-sm:hidden"><Crosshair className="size-4" /></Btn>
          <Btn label={wideText ? "Narrow text" : "Wide text"} active={wideText} onClick={() => setWideText(!wideText)} className="max-lg:hidden"><MoveHorizontal className="size-4" /></Btn>
          <Btn label="Preview" onClick={openPreview}><Eye className="size-4" /><span className="text-sm max-sm:hidden">Preview</span></Btn>
          {onSave && <button type="button" aria-label={saveLabel} disabled={saving} onMouseDown={(e) => e.preventDefault()} onClick={save} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground disabled:opacity-60 max-sm:h-10">{saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}<span className="max-sm:hidden">{saveLabel}</span></button>}
        </div>
        {editor && <EditorToolbar editor={editor} simple={simple} sourceMode={source !== null} onToggleSource={toggleSource} findOpen={findOpen} setFindOpen={setFindOpen} actions={actions} />}
      </div>

      <div ref={scroller} className="bs-scroll">
        <div className="bs-page">
          {/* Hidden, not removed: the text, its undo steps and the cursor belong to this one editor. */}
          <div hidden={source !== null}><EditorContent editor={editor} /></div>
          {source !== null && <textarea aria-label="HTML" spellCheck={false} value={source} onChange={(e) => setSource(e.target.value)} className="block w-full resize-y bg-transparent p-4 font-mono text-xs outline-none" style={{ minHeight }} />}
        </div>
      </div>

      <div className="bs-foot">
        <span>{stats.words.toLocaleString("en-IN")} {stats.words === 1 ? "word" : "words"}</span>
        <span className="max-sm:hidden">{stats.chars.toLocaleString("en-IN")} characters</span>
        {minutes > 0 && <span>{minutes} min read</span>}
        {editor && !simple && source === null && <OutlineTools editor={editor} outline={outline} />}
        {stats.bytes > SIZE_WARNING && <span className="text-warning"><TriangleAlert className="inline size-3.5" /> {Math.round(stats.bytes / 1024)} KB, large. Pictures inside the text make a blog slow.</span>}
        <SaveState guard={guard} saving={saving} className="ml-auto" />
      </div>

      {editor && source === null && preview === null && <SelectionToolbar editor={editor} simple={simple} top={headBottom} />}
      <Tooltips area={head} />
      {preview !== null && <BlogPreview cover={cover} slug={slug} title={title} category={category} author={author} html={preview} onClose={closePreview} />}
    </div>
  );
}

function SaveState({ guard, saving, className }: { guard?: RichEditorProps["guard"]; saving: boolean; className?: string }) {
  if (!guard) return null;
  const [Icon, text, tone] = saving
    ? [Loader2, "Saving…", ""]
    : guard.dirty
      ? [Cloud, <>Not saved yet{guard.localAt && <span className="max-sm:hidden">. Copy on this device {time(guard.localAt)}</span>}</>, "text-warning"]
      : guard.savedAt ? [Check, `Saved ${time(guard.savedAt)}`, "text-success"] : [Check, "No changes", ""];
  return <span role="status" className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs", tone || "text-muted-foreground", className)}><Icon className={cn("size-3.5", saving && "animate-spin")} />{text}</span>;
}

const scrollBox = (el: HTMLElement): HTMLElement | null => {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  return null;
};

/** The toolbar sticks below the site's own header, also while a phone keyboard moves the page. */
function useToolbarOffset(root: React.RefObject<HTMLDivElement | null>, full: boolean) {
  useEffect(() => {
    const el = root.current!;
    const set = () => {
      const header = document.querySelector<HTMLElement>("[data-site-header]");
      const vv = window.visualViewport;
      const inBox = scrollBox(el) !== null;
      const shift = vv && vv.scale < 1.02 ? vv.offsetTop : 0;
      el.style.setProperty("--bs-top", `${inBox ? 0 : Math.max(header?.offsetHeight ?? 0, shift)}px`);
      el.style.setProperty("--bs-vh", vv && vv.scale < 1.02 ? `${vv.height}px` : "100dvh");
      el.style.setProperty("--bs-vt", `${shift}px`);
    };
    set();
    window.addEventListener("resize", set);
    window.visualViewport?.addEventListener("resize", set);
    window.visualViewport?.addEventListener("scroll", set);
    return () => { window.removeEventListener("resize", set); window.visualViewport?.removeEventListener("resize", set); window.visualViewport?.removeEventListener("scroll", set); };
  }, [root, full]);
}

type FullArgs = { head: React.RefObject<HTMLDivElement | null>; scroller: React.RefObject<HTMLDivElement | null>; editor: Editor | null };

/**
 * Full-screen writing. The same editor element only changes its styles, so text, undo steps,
 * selection and running uploads are untouched. Where the browser allows it, its own bars are
 * hidden too (the whole page is put on full screen, so menus and dialogs still show). iPhones
 * and iPads do not allow that for text, there the editor covers the page.
 */
function useFullscreen({ head, scroller, editor }: FullArgs) {
  const [full, setFull] = useState(false);
  const spot = useRef<{ pos: number; gap: number } | null>(null);
  const pageY = useRef(0);
  const native = useRef(false);

  /** Remembers which line is where, so that the same line is there after the switch. */
  const remember = useCallback(() => {
    if (!editor) return;
    const top = head.current!.getBoundingClientRect().bottom, bottom = window.visualViewport?.height ?? innerHeight;
    const caret = editor.view.coordsAtPos(editor.state.selection.head);
    if (caret.top >= top && caret.bottom <= bottom) { spot.current = { pos: editor.state.selection.head, gap: caret.top - top }; return; }
    const box = editor.view.dom.getBoundingClientRect();
    const at = box.top > top ? null : editor.view.posAtCoords({ left: box.left + box.width / 3, top: top + 12 });
    spot.current = at ? { pos: at.pos, gap: editor.view.coordsAtPos(at.pos).top - top } : { pos: 0, gap: 24 };
  }, [editor, head]);

  const set = useCallback((next: boolean) => {
    remember();
    if (next) pageY.current = window.scrollY;
    setFull(next);
  }, [remember]);

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("bs-writing", full);
    const s = spot.current;
    if (!editor || !s) return;
    if (!full) window.scrollTo({ top: pageY.current, behavior: "instant" });
    const place = () => {
      if (editor.isDestroyed || !head.current) return;
      const top = head.current.getBoundingClientRect().bottom;
      const now = editor.view.coordsAtPos(Math.min(s.pos, editor.state.doc.content.size)).top;
      const by = now - top - Math.min(s.gap, innerHeight / 2);
      if (Math.abs(by) < 2) return;
      if (full) scroller.current?.scrollBy({ top: by, behavior: "instant" });
      else window.scrollBy({ top: by, behavior: "instant" });
    };
    place();
    // Once more when the browser has finished its own resize.
    const t = setTimeout(place, 120);
    return () => clearTimeout(t);
  }, [full, editor, head, scroller]);
  useEffect(() => () => document.documentElement.classList.remove("bs-writing"), []);

  const leave = useCallback(() => {
    set(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, [set]);

  const toggleFull = useCallback(() => {
    if (full) { leave(); return; }
    const hadFocus = editor?.isFocused;
    set(true);
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
    if (!apple && document.fullscreenEnabled) {
      document.documentElement.requestFullscreen({ navigationUI: "hide" }).then(() => { native.current = true; }).catch(() => { native.current = false; });
    }
    if (hadFocus) editor?.view.focus();
  }, [full, leave, set, editor]);

  useEffect(() => {
    if (!full) return;
    // Escape, the back button of Android or F11: the browser has left full screen, so the editor does too.
    const onChange = () => { if (!document.fullscreenElement && native.current) { native.current = false; set(false); } };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing || document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      leave();
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("fullscreenchange", onChange); document.removeEventListener("keydown", onKey); };
  }, [full, leave, set]);
  // Leaving the page while writing on full screen.
  useEffect(() => () => { if (native.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {}); }, []);

  return { full, toggleFull };
}
