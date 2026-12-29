// Everything that turns outside text into stored article HTML, and back.
const crypto = require("crypto");
const pako = require("pako");
const sanitizeHtml = require("sanitize-html");

const MAX_HTML_BYTES = 600 * 1024;

const pack = (html) => Buffer.from(pako.deflate(html)).toString("base64");
const unpack = (content) => (content ? pako.inflate(Buffer.from(content, "base64"), { to: "string" }) : "");
const hashHtml = (html) => crypto.createHash("sha256").update(html, "utf8").digest("hex").slice(0, 24);

// ── Sanitising ───────────────────────────────────────────────────────────────
// Article HTML is rendered as-is on the public page, so imported and edited text is
// reduced to what the editor can produce plus the quiz markup. Scripts, event
// handlers, forms and unknown embeds never reach the database from here.
const SIZE = [/^\d+(\.\d+)?(px|%|em|rem)?$/];
const COLOR = [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%/]+\)$/i, /^[a-z]+$/i, /^var\(--[\w-]+\)$/];
const SANITIZE = {
  allowedTags: [
    "p", "br", "hr", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "code", "kbd", "samp", "var",
    "strong", "b", "em", "i", "u", "s", "del", "ins", "mark", "small", "sub", "sup", "abbr", "cite", "q", "time", "span",
    "a", "img", "figure", "figcaption", "audio", "iframe",
    "ul", "ol", "li", "dl", "dt", "dd", "input", "label",
    "table", "caption", "colgroup", "col", "thead", "tbody", "tfoot", "tr", "th", "td",
    "div", "section", "article", "header", "footer", "main", "aside", "details", "summary",
  ],
  allowedAttributes: {
    "*": ["id", "class", "style", "title", "data-type", "data-checked", "data-color", "data-details-content", "data-youtube-video"],
    a: ["href", "target", "rel"],
    img: ["src", "alt", "width", "height", "loading"],
    audio: ["src", "controls", "preload"],
    iframe: ["src", "width", "height", "allowfullscreen", "loading", "allow"],
    input: [{ name: "type", values: ["checkbox"] }, "checked", "disabled"],
    ol: ["start", "type"],
    th: ["colspan", "rowspan", "colwidth", "scope"],
    td: ["colspan", "rowspan", "colwidth"],
    details: ["open"],
    time: ["datetime"],
  },
  allowedStyles: {
    "*": {
      color: COLOR, "background-color": COLOR,
      "text-align": [/^(left|right|center|justify)$/],
      // Only sizes a person can read: tiny text could hide words from readers.
      "font-size": [/^(1[2-9]|2\d|3[0-6])px$/],
      "font-family": [/^[\w\s,'"-]{1,80}$/],
      "font-style": [/^\w+$/], "font-weight": [/^\w+$/], "list-style-type": [/^[\w-]+$/],
      width: SIZE, height: SIZE, "min-width": SIZE, "max-width": SIZE,
      "margin-left": SIZE, "margin-top": SIZE, "margin-bottom": SIZE, padding: SIZE,
      "aspect-ratio": [/^[\d\s./]+$/],
    },
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["http", "https", "data"] }, // the editor can embed pasted images
  allowProtocolRelative: false,
  allowedIframeHostnames: ["www.youtube.com", "www.youtube-nocookie.com"],
  // The page already has one h1: the article title.
  transformTags: { h1: "h2" },
  // A checkbox is only ever a quiz marker, never a live form field.
  exclusiveFilter: (frame) => frame.tag === "input" && frame.attribs.type !== "checkbox",
};

const countTags = (html) => {
  const counts = {};
  for (const [, tag] of html.matchAll(/<([a-z][\w-]*)/gi)) {
    const t = tag.toLowerCase() === "h1" ? "h2" : tag.toLowerCase();
    counts[t] = (counts[t] ?? 0) + 1;
  }
  return counts;
};

// Returns the clean HTML and what was dropped, so a removal is always visible to the
// editor. Unescaped code such as <MyComponent> inside a sample shows up here.
function sanitizeArticle(html) {
  const clean = sanitizeHtml(String(html ?? ""), SANITIZE).trim();
  const before = countTags(String(html ?? ""));
  const after = countTags(clean);
  const removed = Object.keys(before)
    .filter((t) => before[t] > (after[t] ?? 0))
    .map((t) => ({ tag: t, count: before[t] - (after[t] ?? 0) }));
  return { html: clean, removed };
}

// ── Markdown ─────────────────────────────────────────────────────────────────
// `---` front matter with simple "key: value" lines, as written by the export.
function parseFrontMatter(text) {
  const src = String(text ?? "").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: src };
  const meta = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([A-Za-z]\w*)\s*:\s*(.*)$/);
    if (!kv) continue;
    let value = kv[2].trim();
    if (/^".*"$/.test(value)) {
      try { value = JSON.parse(value); } catch { value = value.slice(1, -1); }
    } else if (/^\[.*\]$/.test(value)) {
      value = value.slice(1, -1).split(",").map((v) => v.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    } else if (value === "true" || value === "false") value = value === "true";
    meta[kv[1]] = value;
  }
  return { meta, body: src.slice(m[0].length) };
}

let marked;
async function markdownToHtml(markdown) {
  marked ??= (await import("marked")).marked; // ES module only
  return marked.parse(String(markdown ?? ""), { gfm: true, async: false });
}

module.exports = { MAX_HTML_BYTES, pack, unpack, hashHtml, sanitizeArticle, parseFrontMatter, markdownToHtml };
