// Between stored blog HTML and the editor. The editor only knows the elements in its schema;
// everything else is kept as an untouched block instead of being dropped.

const SPECIAL_TAG_RE = /<(style|script)(\s[^>]*)?>[\s\S]*?<\/\1>/gi;

/** <style> and <script> are held apart while editing, so that saving does not lose them silently. */
export function extractSpecialTags(html: string): { tags: string; body: string } {
  const matches = html.match(SPECIAL_TAG_RE) ?? [];
  return { tags: matches.join("\n"), body: html.replace(SPECIAL_TAG_RE, "").trim() };
}

// Only adds line breaks between block tags. It must not re-indent: whitespace inside
// <pre> is the reader's code, and a space around <strong> changes the sentence.
const BLOCK_END = /(<\/(?:p|h[1-6]|ul|ol|li|blockquote|table|thead|tbody|tr|div|section|article|figure|details|summary)>|<hr\s*\/?>)[ \t]*(?=<)/gi;
export const formatHtml = (html: string) =>
  html.split(/(<pre\b[\s\S]*?<\/pre>)/i).map((part, i) => (i % 2 ? `${part}\n` : part.replace(BLOCK_END, "$1\n"))).join("");

const KNOWN_BLOCK_TAGS = new Set([
  "p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote", "pre", "hr",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "details", "summary", "audio", "img", "iframe",
]);

/** A picture with an optional caption, and nothing else inside. */
export function isImageFigure(el: Element): boolean {
  if (el.tagName !== "FIGURE" || el.querySelectorAll("img").length !== 1) return false;
  const rest = el.cloneNode(true) as Element;
  rest.querySelectorAll("img, figcaption").forEach((n) => n.remove());
  return !rest.textContent?.trim() && !rest.querySelector("table, pre, iframe, video, audio, svg");
}

export function preprocessHtmlForEditor(html: string): string {
  if (typeof document === "undefined") return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  const out: string[] = [];
  for (const node of Array.from(template.content.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const p = document.createElement("p");
      p.textContent = (node as Text).data.trim();
      if (p.textContent) out.push(p.outerHTML);
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as Element;
    const youtube = el.matches("div[data-youtube-video]");
    if (KNOWN_BLOCK_TAGS.has(el.tagName.toLowerCase()) || youtube || isImageFigure(el)) out.push(el.outerHTML);
    else out.push(`<div data-type="raw-html" data-raw-html="${encodeURIComponent(el.outerHTML)}"></div>`);
  }
  return out.join("\n") || html;
}

export function postprocessHtmlFromEditor(html: string): string {
  if (typeof document === "undefined") return html;
  const template = document.createElement("template");
  template.innerHTML = html;
  const out: string[] = [];
  for (const node of Array.from(template.content.childNodes)) {
    if (node.nodeType !== Node.ELEMENT_NODE) {
      const text = (node as Text).data?.trim();
      if (text) out.push(text);
      continue;
    }
    const el = node as Element;
    out.push(el.matches('div[data-type="raw-html"]') ? decodeURIComponent(el.getAttribute("data-raw-html") ?? "") : el.outerHTML);
  }
  return out.join("\n") || html;
}

// ── Pasting ──────────────────────────────────────────────────────────────────
const DROP = "script, style, meta, link, title, object, embed, form, input, button, select, textarea, noscript, template, svg, canvas, iframe:not([src*='youtube'])";
const KEEP_ATTR: Record<string, string[]> = {
  A: ["href"], IMG: ["src", "alt", "width", "height"], TD: ["colspan", "rowspan"], TH: ["colspan", "rowspan"], OL: ["start"], IFRAME: ["src"],
};

function wrapIn(el: Element, tag: string) {
  const w = document.createElement(tag);
  w.append(...Array.from(el.childNodes));
  el.append(w);
}

/** Word writes lists as paragraphs with a bullet typed in front. */
function wordLists(root: DocumentFragment) {
  for (const p of Array.from(root.querySelectorAll<HTMLElement>("p[class*='MsoList'], p[style*='mso-list']"))) {
    if (!p.isConnected && !root.contains(p)) continue;
    const marker = p.querySelector("[style*='mso-list:Ignore'], [style*='mso-list: Ignore']");
    const text = (marker?.textContent ?? "").trim();
    marker?.remove();
    const tag = /^(\d+|[a-z]{1,3})[.)]/i.test(text) ? "ol" : "ul";
    const li = document.createElement("li");
    const inner = document.createElement("p");
    inner.append(...Array.from(p.childNodes));
    li.append(inner);
    const before = p.previousElementSibling;
    if (before?.tagName.toLowerCase() === tag && before.hasAttribute("data-word")) { before.append(li); p.remove(); }
    else {
      const list = document.createElement(tag);
      list.setAttribute("data-word", "");
      list.append(li);
      p.replaceWith(list);
    }
  }
}

/**
 * Text from Google Docs, Word and other websites: keeps headings, lists, tables, links, pictures
 * and emphasis; drops scripts, page colours, fonts and tracking attributes.
 */
export function cleanPastedHtml(html: string): string {
  if (typeof document === "undefined" || html.includes("data-pm-slice")) return html; // copied inside the editor
  const template = document.createElement("template");
  template.innerHTML = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<\/?o:p[^>]*>/gi, "");
  const root = template.content;
  root.querySelectorAll(DROP).forEach((n) => n.remove());
  root.querySelectorAll("[data-raw-html]").forEach((n) => n.remove());
  wordLists(root);
  // Google Docs wraps everything in one <b> that is not bold.
  root.querySelectorAll("b[id^='docs-internal'], b[style*='font-weight:normal'], b[style*='font-weight: normal']").forEach((b) => b.replaceWith(...Array.from(b.childNodes)));
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    const s = el.style;
    const inHeading = Boolean(el.closest("h1, h2, h3, h4, h5, h6"));
    if (el.tagName === "SPAN" || el.tagName === "FONT") {
      const weight = s.fontWeight;
      if (!inHeading && (weight === "bold" || weight === "bolder" || Number(weight) >= 600)) wrapIn(el, "strong");
      if (s.fontStyle === "italic") wrapIn(el, "em");
      const line = `${s.textDecoration} ${s.textDecorationLine}`;
      if (line.includes("underline") && !el.closest("a") && !el.querySelector("a")) wrapIn(el, "u");
      if (line.includes("line-through")) wrapIn(el, "s");
      if (s.verticalAlign === "super") wrapIn(el, "sup");
      if (s.verticalAlign === "sub") wrapIn(el, "sub");
    }
    const align = /^(P|H[1-6])$/.test(el.tagName) && /^(center|right|justify)$/.test(s.textAlign) ? s.textAlign : "";
    const keep = KEEP_ATTR[el.tagName] ?? [];
    const lang = el.tagName === "CODE" ? /language-[\w-]+/.exec(el.className)?.[0] : undefined;
    for (const a of Array.from(el.attributes)) if (!keep.includes(a.name)) el.removeAttribute(a.name);
    if (align) el.style.textAlign = align;
    if (lang) el.className = lang;
    const src = el.tagName === "IMG" ? el.getAttribute("src") ?? "" : null;
    if (src !== null && !/^(https?:|data:image\/(png|jpe?g|gif|webp|avif);base64,)/i.test(src)) { el.remove(); continue; } // file:// and tracking pixels
    if (el.tagName === "IMG" && (el.getAttribute("width") === "1" || el.getAttribute("height") === "1")) { el.remove(); continue; }
    // The page's one h1 is the blog title.
    if (el.tagName === "H1") {
      const h2 = document.createElement("h2");
      if (align) h2.style.textAlign = align;
      h2.append(...Array.from(el.childNodes));
      el.replaceWith(h2);
    } else if (el.tagName === "SPAN" || el.tagName === "FONT") el.replaceWith(...Array.from(el.childNodes));
  }
  // Unwrap layout boxes, so their paragraphs become normal paragraphs.
  for (const box of Array.from(root.querySelectorAll("div, section, article, main, header, footer, aside, nav")).reverse()) {
    if (box.querySelector("p, h2, h3, h4, h5, h6, ul, ol, table, pre, blockquote, img, hr, figure")) box.replaceWith(...Array.from(box.childNodes));
    else {
      const p = document.createElement("p");
      p.append(...Array.from(box.childNodes));
      box.replaceWith(p);
    }
  }
  const box = document.createElement("div");
  box.append(root);
  return box.innerHTML;
}
