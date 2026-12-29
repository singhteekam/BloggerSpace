import { Extension } from "@tiptap/core";

declare module "@tiptap/core" {
  interface Commands<ReturnType> { indent: { indent: () => ReturnType; outdent: () => ReturnType } }
}

const STEP = 2; // em
const MAX = 6;
const TYPES = ["paragraph", "heading"];

/** Moves a list item in or out, or gives paragraphs and headings a left margin. */
export const Indent = Extension.create({
  name: "indent",
  addGlobalAttributes() {
    return [{
      types: TYPES,
      attributes: {
        indent: {
          default: 0,
          parseHTML: (el) => {
            const m = /^([\d.]+)(em|rem|px|pt)$/.exec(el.style.marginLeft);
            if (!m) return 0;
            const em = Number(m[1]) / (m[2] === "px" ? 17 : m[2] === "pt" ? 13 : 1);
            return Math.max(0, Math.min(MAX, Math.round(em / STEP)));
          },
          renderHTML: (a) => (a.indent ? { style: `margin-left: ${a.indent * STEP}em` } : {}),
        },
      },
    }];
  },
  addCommands() {
    const move = (by: 1 | -1) => () => ({ editor, state, tr, dispatch, commands }: { editor: import("@tiptap/core").Editor; state: import("@tiptap/pm/state").EditorState; tr: import("@tiptap/pm/state").Transaction; dispatch?: unknown; commands: import("@tiptap/core").SingleCommands }) => {
      for (const item of ["listItem", "taskItem"]) if (editor.isActive(item)) return by > 0 ? commands.sinkListItem(item) : commands.liftListItem(item);
      const { from, to } = state.selection;
      let done = false;
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (!TYPES.includes(node.type.name)) return;
        const next = Math.max(0, Math.min(MAX, (node.attrs.indent ?? 0) + by));
        if (next === node.attrs.indent) return;
        if (dispatch) tr.setNodeAttribute(pos, "indent", next);
        done = true;
      });
      return done;
    };
    return { indent: move(1) as never, outdent: move(-1) as never };
  },
  addKeyboardShortcuts() {
    return { "Mod-]": () => this.editor.commands.indent(), "Mod-[": () => this.editor.commands.outdent() };
  },
});
