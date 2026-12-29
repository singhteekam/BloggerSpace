import { Extension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

// Find and replace, and the selection that stays visible while the writer is in a field of the toolbar.

type Match = { from: number; to: number };
type FindState = { term: string; exact: boolean; index: number; matches: Match[] };
const key = new PluginKey<FindState>("find");

function search(doc: PMNode, term: string, exact: boolean): Match[] {
  const out: Match[] = [];
  if (!term) return out;
  const needle = exact ? term : term.toLowerCase();
  doc.descendants((block, pos) => {
    if (!block.isTextblock) return;
    // Positions inside a block count 1 for a line break, which textBetween gives as one character too.
    const text = block.textBetween(0, block.content.size, "\n", "\n");
    const hay = exact ? text : text.toLowerCase();
    if (hay.length !== text.length) return;
    for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + needle.length)) out.push({ from: pos + 1 + i, to: pos + 1 + i + needle.length });
    return false;
  });
  return out;
}

export const Find = Extension.create({
  name: "find",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [new Plugin<FindState>({
      key,
      state: {
        init: () => ({ term: "", exact: false, index: 0, matches: [] }),
        apply(tr, old) {
          const set = tr.getMeta(key) as Partial<FindState> | undefined;
          if (!set && !tr.docChanged) return old;
          const next = { ...old, ...set };
          if (!next.term) return { ...next, matches: [], index: 0 };
          if (tr.docChanged || next.term !== old.term || next.exact !== old.exact) next.matches = search(tr.doc, next.term, next.exact);
          next.index = next.matches.length ? ((next.index % next.matches.length) + next.matches.length) % next.matches.length : 0;
          return next;
        },
      },
      props: {
        decorations(state) {
          const f = key.getState(state)!;
          const list = f.matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === f.index ? "find-hit find-now" : "find-hit" }));
          const { from, to, empty } = state.selection;
          if (!empty && !editor.isFocused && !f.matches.length) list.push(Decoration.inline(from, to, { class: "kept-selection" }));
          return list.length ? DecorationSet.create(state.doc, list) : null;
        },
        // Focus changes make no transaction of their own that would redraw the kept selection.
        handleDOMEvents: { blur: (view) => { setTimeout(() => { if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta("addToHistory", false)); }); return false; } },
      },
    })];
  },
});

export const findState = (editor: Editor) => key.getState(editor.state);
export function setFind(editor: Editor, next: Partial<Pick<FindState, "term" | "exact" | "index">>) {
  editor.view.dispatch(editor.state.tr.setMeta(key, next).setMeta("addToHistory", false));
  const f = key.getState(editor.state)!;
  const hit = f.matches[f.index];
  if (hit && next.term !== "") {
    const at = editor.view.domAtPos(hit.from).node;
    (at instanceof Element ? at : at.parentElement)?.scrollIntoView({ block: "center" });
  }
}
export function replaceMatches(editor: Editor, withText: string, all: boolean): number {
  const f = key.getState(editor.state)!;
  const list = all ? f.matches : f.matches.slice(f.index, f.index + 1);
  const tr = editor.state.tr;
  for (const m of [...list].reverse()) {
    if (withText) tr.insertText(withText, m.from, m.to);
    else tr.delete(m.from, m.to);
  }
  if (list.length) editor.view.dispatch(tr);
  return list.length;
}
