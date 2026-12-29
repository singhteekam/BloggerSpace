import { common, createLowlight } from "lowlight";
import { wrapTables } from "@/lib/utils/html";

// What the reading page and the editor's preview do to stored blog HTML before showing it.
// It runs on the server for readers, so highlighting costs them no script.

const lowlight = createLowlight(common);

const LABEL: Record<string, string> = {
  javascript: "JavaScript", js: "JavaScript", typescript: "TypeScript", ts: "TypeScript", jsx: "JSX", tsx: "TSX", html: "HTML", xml: "XML",
  css: "CSS", scss: "SCSS", json: "JSON", python: "Python", java: "Java", c: "C", cpp: "C++", csharp: "C#", go: "Go", rust: "Rust", php: "PHP",
  ruby: "Ruby", swift: "Swift", kotlin: "Kotlin", sql: "SQL", bash: "Shell", shell: "Shell", yaml: "YAML", markdown: "Markdown", dockerfile: "Dockerfile",
};
export const codeLabel = (lang: string) => LABEL[lang] ?? (lang === "plaintext" ? "Text" : lang.toUpperCase());

const ENTITY: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: "\u00a0" };
const decode = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (all, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITY[String(name).toLowerCase()] ?? all));
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

type Hast = { type: string; value?: string; properties?: { className?: string[] }; children?: Hast[] };
const toHtml = (n: Hast): string =>
  n.type === "text" ? escape(n.value ?? "")
    : n.type === "element" ? `<span class="${(n.properties?.className ?? []).join(" ")}">${(n.children ?? []).map(toHtml).join("")}</span>`
      : (n.children ?? []).map(toHtml).join("");

const CODE_BLOCK = /<pre\b[^>]*>\s*<code\b([^>]*)>([\s\S]*?)<\/code>\s*<\/pre>/gi;

/** Adds the language name, a copy button and colours to code blocks. The code itself is never changed or run. */
function dressCode(html: string): string {
  return html.replace(CODE_BLOCK, (_all, attrs: string, inner: string) => {
    const lang = /language-([\w+#-]+)/.exec(attrs)?.[1]?.toLowerCase() ?? "plaintext";
    let body = inner;
    // Text that already holds tags of its own is left as it is.
    if (!inner.includes("<") && lang !== "plaintext" && lowlight.registered(lang)) {
      try {
        body = toHtml(lowlight.highlight(lang, decode(inner)) as unknown as Hast);
      } catch {
        body = inner;
      }
    }
    return `<div class="code-block"><div class="code-head"><span>${escape(codeLabel(lang))}</span><button type="button" data-copy-code>Copy</button></div><pre tabindex="0"><code class="language-${escape(lang)}">${body}</code></pre></div>`;
  });
}

export const renderBlogHtml = (html: string) => (html ? dressCode(wrapTables(html)) : "");
