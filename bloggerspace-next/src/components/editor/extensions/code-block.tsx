"use client";

import { useState } from "react";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { common, createLowlight } from "lowlight";
import { CODE_LANGUAGES } from "../editor-data";

/** Language, copy button and colours. The code is only shown, never run. */
export const CodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeView);
  },
}).configure({ lowlight: createLowlight(common), defaultLanguage: "plaintext", enableTabIndentation: true, tabSize: 2, HTMLAttributes: { class: "code-block-lowlight" } });

function CodeView({ node, updateAttributes, editor }: NodeViewProps) {
  const [copied, setCopied] = useState(false);
  const lang = (node.attrs.language as string) ?? "plaintext";
  const copy = async () => {
    try { await navigator.clipboard.writeText(node.textContent); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* no permission */ }
  };
  return (
    <NodeViewWrapper className="code-block">
      <div className="code-head" contentEditable={false}>
        <select aria-label="Language of this code" value={lang} disabled={!editor.isEditable} onChange={(e) => updateAttributes({ language: e.target.value })}>
          {!CODE_LANGUAGES.some((l) => l.value === lang) && <option value={lang}>{lang}</option>}
          {CODE_LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
        </select>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={copy}>{copied ? "Copied" : "Copy"}</button>
      </div>
      <pre spellCheck={false}><NodeViewContent<"code"> as="code" /></pre>
    </NodeViewWrapper>
  );
}
