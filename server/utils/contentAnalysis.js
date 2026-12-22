// Measures an article's text and lists concrete, checkable problems. It never decides
// that an article is good: suggestClassification() can propose IMPROVE, MERGE, HOLD or
// REVIEW, but KEEP is reserved for someone who has actually read the article.
const vm = require("vm");
const { hashHtml } = require("./contentHtml");

const ENTITIES = { lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&", "#39": "'", "#x27": "'" };
const decode = (s) => s
  .replace(/&(lt|gt|quot|apos|nbsp|#39|#x27);/gi, (_, e) => ENTITIES[e.toLowerCase()])
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, "&");
const stripTags = (html) => decode(html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " "));
const squash = (s) => s.replace(/\s+/g, " ").trim();
const wordsOf = (s) => (s ? s.split(/\s+/).filter(Boolean) : []);

const PRE = /<pre\b[^>]*>([\s\S]*?)<\/pre>/gi;
const KNOWN_TAGS = new Set((
  "a abbr article aside audio b blockquote body br button canvas caption cite code col colgroup dd del details dfn div dl dt em embed " +
  "figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hr html i iframe img input ins kbd label legend li link main mark meta nav " +
  "ol optgroup option p picture pre q s samp script section select small source span strike strong style sub summary sup svg path table tbody td " +
  "textarea tfoot th thead time title tr track tt u ul var video wbr font center"
).split(" "));

const OFF_TOPIC = new Set(["Physical Education", "Cricket", "Cards", "SIM", "Personal Development", "Thinking", "Career Development"]);

// Technology facts that changed. `detail` tells the editor what to check.
const OUTDATED = [
  [/\bcacheTime\b/, "cacheTime was renamed gcTime in TanStack Query v5"],
  [/\bReactDOM\.render\(/, "ReactDOM.render was removed in React 19; use createRoot"],
  [/\bcomponentWill(Mount|ReceiveProps|Update)\b/, "Legacy React lifecycle method"],
  [/create-react-app/, "Create React App was deprecated in February 2025"],
  [/functions\.config\(\)/, "functions.config() is deprecated; use parameters or environment variables"],
  [/functions\.https\.onRequest/, "First-generation Cloud Functions API"],
  [/useNewUrlParser|useUnifiedTopology/, "These MongoDB driver options have had no effect since driver 4"],
  [/\bnew Buffer\(/, "new Buffer() is deprecated; use Buffer.from()"],
  [/require\(['"]request['"]\)/, "The request package is deprecated"],
  [/\bfindOneAndRemove\b|\bfindByIdAndRemove\b/, "Removed in Mongoose 8"],
  [/\.remove\(\{/, "collection.remove() was replaced by deleteOne/deleteMany"],
  [/react-query['"]/, "The react-query package is now @tanstack/react-query"],
  [/<Switch>|useHistory\(/, "React Router v5 API"],
];

const GENERIC_INTRO = /^(in (today['’]s|the (world|realm|ever|modern|vast|fast)|this (article|blog|post|guide|tutorial)|modern web)|welcome to|are you (ready|looking)|have you ever|as (a|we) (developer|navigate)|when it comes to|.{0,60}\b(ever-evolving|fast-paced|digital age|dive (in|deep)|let['’]s (dive|explore|embark)))/i;
const GENERIC_END = /^(in conclusion|to conclude|conclusion|in summary|to sum up|overall,|by (understanding|mastering|following|leveraging|using these)|happy coding|remember,|with (this|these) (knowledge|techniques|steps))/i;
const CHAT_LEFTOVER = /\b(as an ai( language)? model|would you like me to|i hope this helps|let me know if you|here(['’]s| is) (a|the|your) (detailed|complete|comprehensive|revised) (blog|article|post)|certainly!|sure[,!] here)/i;
const PLACEHOLDER = /\[(insert|add|your|image|screenshot|link|verify)\b[^\]]{0,80}\]|\[VERIFY|lorem ipsum|\bTBD\b|(?:^|\s)TODO:/i;
const PERSONAL = /\b(in my (previous|last|current) (company|project|role|job)|(i|we) (have )?(worked|built|implemented|developed) (on|a|an|the)|my team|our (production|clients?|company))\b/i;
const NUMBERS = /\b(\d{2,}\s?%\s(faster|slower|improvement|increase|reduction|less|more)|\d+x (faster|better|slower)|studies (show|have shown)|research shows)\b/i;

function parsesAsJs(code) {
  // Compiles only; nothing is executed.
  const compile = (c) => { try { new vm.Script(c); return null; } catch (e) { return e.message; } };
  if (!compile(code)) return null;
  const error = compile(`(async()=>{${code}\n})`);
  // A lone method or option ("origin: (o) => {…},") is a normal way to show a part.
  return error && compile(`({${code}\n})`) ? error : null;
}
const looksLikeJs = (c) =>
  /\b(const|let|var|function|console\.log|=>)\b|=>/.test(c) &&
  !/^\s*[<$#]|^\s*(import|export)\b|<\/?[A-Za-z][\w.]*[\s>/]|#include|\bint main|^\s*(npm|npx|git|cd)\s/m.test(c) &&
  !/\b(printf|scanf|malloc|void|char|float|struct|typedef|cout)\b|\bint \w+|\b(interface|enum|type) \w+\s*[={]|:\s*(string|number|boolean|any|void)\b/.test(c) && c.length < 20000;

// The slug of one of our own articles, or null. Old addresses count too.
function ownSlug(href) {
  const m = String(href).match(/^(?:https?:\/\/(?:www\.|app\.|bloggerspace\.)?singhteekam\.in)?\/(?:blogs\/)?([^/?#]+)\/?(?:[?#].*)?$/i);
  if (!m) return null;
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

function analyseArticle({ html = "", title = "", category = "", autoPublished = false }) {
  const issues = [];
  const add = (code, severity, count, detail) => issues.push({ code, severity, count, detail: String(detail ?? "").slice(0, 220) });

  const codeOf = (m) => decode(m[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();
  const blocks = [...html.matchAll(PRE)].map(codeOf);
  // Blocks labelled as text show output, and output need not be JavaScript.
  const outputs = new Set([...html.matchAll(PRE)].filter((m) => /class="language-text"/.test(m[0])).map(codeOf));
  const proseHtml = html.replace(PRE, " ").replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, " ");
  const prose = squash(stripTags(proseHtml));
  const words = wordsOf(prose).length;
  const paragraphs = [...proseHtml.matchAll(/<(p|li|blockquote|td)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => squash(stripTags(m[2]))).filter(Boolean);

  // ── Unfinished or machine text ──
  if (words < 40 && blocks.length === 0) add("EMPTY", "high", 1, `${words} words and no code`);
  else if (words < 120) add("THIN", "medium", 1, `${words} words of explanation`);
  const fences = (prose.match(/```/g) ?? []).length;
  if (fences) add("RAW_MARKDOWN", "high", fences, "Visible ``` code fence");
  const bold = (prose.match(/\*\*[^*\s][^*]{0,80}\*\*|(?:^|\s)#{2,4}\s\w/g) ?? []);
  if (bold.length) add("RAW_MARKDOWN", "medium", bold.length, `Visible Markdown: ${bold[0]}`);
  const holder = prose.match(PLACEHOLDER);
  if (holder) add("PLACEHOLDER", "high", (prose.match(new RegExp(PLACEHOLDER, "gi")) ?? []).length, holder[0]);
  const chat = prose.match(CHAT_LEFTOVER);
  if (chat) add("CHAT_LEFTOVER", "high", 1, chat[0]);
  if (/<script\b/i.test(html)) add("SCRIPT", "high", 1, "Contains a <script> tag");

  // ── Repetition ──
  const seen = new Map();
  for (const p of paragraphs) if (p.length >= 60) seen.set(p, (seen.get(p) ?? 0) + 1);
  const repeats = [...seen].filter(([, n]) => n > 1);
  const extra = repeats.reduce((s, [, n]) => s + n - 1, 0);
  if (extra) add("REPEATED_TEXT", extra >= 4 ? "high" : "medium", extra, repeats[0][0]);
  const first = paragraphs.find((p) => p.length > 30) ?? "";
  if (GENERIC_INTRO.test(first)) add("GENERIC_INTRO", "low", 1, first);
  const last = [...paragraphs].reverse().find((p) => p.length > 30) ?? "";
  if (GENERIC_END.test(last)) add("GENERIC_ENDING", "low", 1, last);

  // ── Code ──
  let broken = 0;
  let firstError = "";
  for (const code of blocks) {
    if (!looksLikeJs(code) || outputs.has(code)) continue;
    const error = parsesAsJs(code);
    // Redeclaring a name is often the point of a quiz question, or two samples in one block.
    if (error && !/already been declared/.test(error)) { broken++; firstError ||= error; }
  }
  if (broken) add("CODE_SYNTAX", "medium", broken, `JavaScript sample does not parse: ${firstError}`);
  const flat = blocks.filter((c) => !c.includes("\n") && c.length > 200).length;
  if (flat) add("CODE_ONE_LINE", "medium", flat, "Code sample lost its line breaks");
  const strange = [...new Set([...html.matchAll(/<([a-z][\w-]*)/gi)].map((m) => m[1].toLowerCase()).filter((t) => !KNOWN_TAGS.has(t)))];
  if (strange.length) add("HIDDEN_CODE", "high", strange.length, `Unescaped tags, so readers cannot see them: ${strange.slice(0, 5).map((t) => `<${t}>`).join(" ")}`);
  if (blocks.length >= 3 && words / blocks.length < 18) add("MISSING_EXPLANATION", "medium", blocks.length, `${words} words for ${blocks.length} code samples`);

  // ── Facts to check ──
  const all = prose + "\n" + blocks.join("\n");
  const old = OUTDATED.filter(([re]) => re.test(all));
  if (old.length) add("OUTDATED", "medium", old.length, old.map(([, d]) => d).join("; "));
  const claim = prose.match(PERSONAL);
  if (claim) add("PERSONAL_CLAIM", "medium", 1, `Confirm with the author: "${claim[0]}"`);
  const number = prose.match(NUMBERS);
  if (number) add("UNSOURCED_NUMBER", "medium", 1, number[0]);

  // ── Links and topic ──
  const hrefs = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']*)["']/gi)].map((m) => decode(m[1]));
  const bad = hrefs.filter((h) => /^https?:\/{3,}|^\s*$|^javascript:/i.test(h));
  if (bad.length) add("BAD_LINK", "medium", bad.length, bad[0] || "Empty link");
  const links = [...new Set(hrefs.map(ownSlug).filter(Boolean))];
  if (OFF_TOPIC.has(category)) add("OFF_TOPIC", "high", 1, `Category "${category}" is outside software development`);
  if (autoPublished) add("AUTO_PUBLISHED", "medium", 1, "Published by the old automatic job, without a person checking it");

  const headings = (html.match(/<h[2-4]\b/gi) ?? []).length;
  return {
    contentHash: hashHtml(html),
    words,
    codeBlocks: blocks.length,
    issues,
    links,
    signature: minhash(`${title} ${all}`),
    similar: [],
    measured: measure({ issues, words, headings, blocks: blocks.length }),
    analyzedAt: new Date(Date.now() + 330 * 60000), // project convention: IST
  };
}

// Only formatting can be judged from the markup alone. Everything else needs a reader.
function measure({ issues, words, headings, blocks }) {
  const has = (c) => issues.some((i) => i.code === c);
  let points = 5;
  const why = [];
  const cut = (n, text) => { points -= n; why.push(text); };
  if (has("RAW_MARKDOWN")) cut(2, "visible Markdown");
  if (has("CODE_ONE_LINE")) cut(2, "code without line breaks");
  if (has("HIDDEN_CODE")) cut(2, "code readers cannot see");
  if (has("BAD_LINK")) cut(1, "a broken link address");
  if (words > 300 && headings < 2) cut(1, "few headings");
  if (has("EMPTY")) points = 0;
  return {
    formatting: {
      points: Math.max(0, points),
      reason: why.length ? `Measured: ${why.join(", ")}` : `Measured: clean markup, ${headings} headings, ${blocks} code blocks`,
    },
  };
}

// ── Similar text ─────────────────────────────────────────────────────────────
// MinHash over runs of four words: two articles that share x% of their word runs
// agree on about x% of the 64 numbers. Small enough to store and quick to compare.
const HASHES = 64;
const SEEDS = Array.from({ length: HASHES }, (_, i) => (Math.imul(i + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0);
function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
function minhash(text) {
  const w = text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
  if (w.length < 12) return [];
  const mins = new Array(HASHES).fill(0xffffffff);
  for (const h of new Set(w.slice(0, -3).map((_, i) => fnv(w.slice(i, i + 4).join(" "))))) {
    for (let k = 0; k < HASHES; k++) {
      let x = h ^ SEEDS[k];
      x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
      x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
      x = (x ^ (x >>> 16)) >>> 0;
      if (x < mins[k]) mins[k] = x;
    }
  }
  return mins;
}

const STOP = new Set("a an and are as be can code coding do does example examples explain for from give how in is it its of on or output program series part question questions the this to use used using vs what when which why will with write you your q no".split(" "));
const singular = (w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const topicWords = (title) => new Set(
  (title.toLowerCase().replace(/^\s*(q\s*\.?\s*\d+|#\s*\d+|[a-z -]*series[ -]*\d+)\s*[-:.)]*/i, "").match(/[\p{L}\p{N}+#]+/gu) ?? [])
    .map(singular).filter((w) => !STOP.has(w) && !/^\d+$/.test(w)),
);

// rows: [{ slug, title, signature }] → Map(slug → closest matches, best first)
function findSimilar(rows, { textAt = 0.45, topicAt = 0.75, keep = 5 } = {}) {
  const items = rows.map((r) => ({ ...r, topic: topicWords(r.title ?? "") }));
  const out = new Map(items.map((r) => [r.slug, []]));
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      let same = 0;
      if (a.signature?.length && b.signature?.length) for (let k = 0; k < HASHES; k++) if (a.signature[k] === b.signature[k]) same++;
      const text = same / HASHES;
      let shared = 0;
      for (const w of a.topic) if (b.topic.has(w)) shared++;
      const union = a.topic.size + b.topic.size - shared;
      const topic = shared >= 2 && union ? shared / union : 0;
      const kind = text >= textAt ? "TEXT" : topic >= topicAt ? "TOPIC" : null;
      if (!kind) continue;
      const score = Math.round((kind === "TEXT" ? text : topic) * 100) / 100;
      out.get(a.slug).push({ slug: b.slug, title: b.title, kind, score });
      out.get(b.slug).push({ slug: a.slug, title: a.title, kind, score });
    }
  }
  for (const [slug, list] of out) {
    out.set(slug, list.sort((x, y) => (x.kind === y.kind ? y.score - x.score : x.kind === "TEXT" ? -1 : 1)).slice(0, keep));
  }
  return out;
}

// A starting label from the measurements alone, with the reason spelled out.
function suggestClassification({ issues = [], similar = [], words = 0, codeBlocks = 0 }) {
  const find = (c) => issues.find((i) => i.code === c);
  const pick = (classification, reason) => ({ classification, reason });
  for (const c of ["OFF_TOPIC", "EMPTY"]) if (find(c)) return pick("HOLD", find(c).detail);
  const twin = similar.find((s) => s.kind === "TEXT");
  if (twin) return pick("MERGE", `Shares about ${Math.round(twin.score * 100)}% of its text with "${twin.title}"`);
  if (find("THIN") && codeBlocks < 2) return pick("HOLD", find("THIN").detail);
  const topic = similar.find((s) => s.kind === "TOPIC");
  if (topic) return pick("MERGE", `Same topic as "${topic.title}"`);
  const fixable = issues.filter((i) => i.severity === "high" || ["OUTDATED", "CODE_SYNTAX"].includes(i.code));
  if (fixable.length && words >= 250) return pick("IMPROVE", fixable.map((i) => i.detail).slice(0, 2).join("; "));
  return pick("REVIEW", "No clear problem measured. Someone has to read it.");
}

module.exports = { analyseArticle, findSimilar, suggestClassification, ownSlug, HASHES };
