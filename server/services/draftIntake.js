// Reads one proposal of the worker, for an existing article or for a new one, and turns it
// into a clean private draft with its evidence. Everything wrong is returned as a sentence
// the worker can act on; nothing is stored here.
const Blog = require("../models/Blog");
const { MAX_HTML_BYTES, hashHtml, sanitizeArticle, markdownToHtml } = require("../utils/contentHtml");
const { analyseArticle } = require("../utils/contentAnalysis");
const { checkStyle } = require("../utils/editorialRules");
const { placeVisuals } = require("../utils/visuals");
const { PUBLIC_STATUSES } = require("../utils/publicBlog");
const { checkBlogDuplicate } = require("../utils/checkBlogDuplicate");
const { shared } = require("../controllers/Admin/contentRevisionController");

const text = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const httpUrl = (u) => { try { const x = new URL(String(u)); return /^https?:$/.test(x.protocol) ? x.href.slice(0, 500) : ""; } catch { return ""; } };
const publicSlugs = async () => new Set((await Blog.find({ status: { $in: PUBLIC_STATUSES } }).select("slug").lean()).map((x) => x.slug));

const CLAIM_STATES = ["SUPPORTED", "UNCERTAIN", "CHANGING", "HIGH_STAKES"];
const METHODS = ["RUN", "DOCS", "CALCULATED", "NOT_RUN"];

// What the separate check found, and what it leaves open for a person.
function evidenceOf(b) {
  const sources = list(b.sources, 20).map((c) => ({ title: text(c?.title, 200), url: httpUrl(c?.url), date: text(c?.date, 20) })).filter((c) => c.url);
  const known = new Set(sources.map((s) => s.url));
  const open = [];
  const claims = list(b.claims, 40).map((c) => ({ claim: text(c?.claim, 300), support: text(c?.support, 500), status: CLAIM_STATES.includes(c?.status) ? c.status : "UNCERTAIN" })).filter((c) => c.claim);
  for (const c of claims) {
    const link = httpUrl(c.support);
    if (c.status === "SUPPORTED" && (!c.support || (link && !known.has(link)))) { c.status = "UNCERTAIN"; open.push(`No source was given for: ${c.claim}`); }
    else if (c.status === "UNCERTAIN") open.push(`Not confirmed: ${c.claim}`);
    else if (c.status === "CHANGING") open.push(`May change, check the date: ${c.claim}`);
    else if (c.status === "HIGH_STAKES") open.push(`Needs a qualified person: ${c.claim}`);
  }
  const checks = list(b.checks, 40).map((c) => ({ what: text(c?.what, 300), result: text(c?.result, 400), method: METHODS.includes(c?.method) ? c.method : "NOT_RUN" })).filter((c) => c.what);
  if (b.editorialCheck !== true) open.push("The separate check of facts and numbers was not reported.");
  return { sources, claims, checks, open, highStakes: claims.some((c) => c.status === "HIGH_STAKES") };
}

/**
 * original: text that personal statements may come from (the article, or the owner's notes).
 * images: addresses of pictures that may be used. lastTry: a required picture that still
 * does not fit is left out and reported, so that good text is not lost over it.
 */
async function readDraft(b, { blog = null, live = "", original = live, images = [], options = {}, action = "IMPROVE", lastTry = false }) {
  const errors = [];
  const raw = typeof b.markdown === "string" && b.markdown.trim() ? await markdownToHtml(b.markdown) : typeof b.html === "string" ? b.html : "";
  if (!raw.trim()) return { errors: ["markdown is missing."] };
  if (Buffer.byteLength(raw, "utf8") > MAX_HTML_BYTES) return { errors: ["The article is larger than 600 KB."] };
  const { html: clean, removed } = sanitizeArticle(raw);

  const allowed = new Set([...images, ...[...live.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/gi)].map((m) => m[1].replace(/&amp;/g, "&"))]);
  const foreign = [...clean.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/gi)].map((m) => m[1].replace(/&amp;/g, "&")).filter((u) => !allowed.has(u));
  if (foreign.length) errors.push(`Pictures that are not in the article and not approved by the owner: ${foreign[0].slice(0, 80)}. Use only the given ones, or describe a visual as data in \`visuals\`.`);

  const placed = placeVisuals(clean, b.visuals, options.visual);
  const faulty = placed.report.filter((v) => !v.shown);
  if (options.visual !== "NONE" && faulty.length && !lastTry) errors.push(...faulty.flatMap((v) => v.problems.map((p) => `Visual "${v.id || v.title}": ${p}`)).slice(0, 6));
  if (placed.missing && !faulty.length && !lastTry) errors.push("The owner asked for a picture. Describe it as data in `visuals` and place it with [[visual:id]].");

  const words = clean.replace(/\[\[visual:[^\]]*\]\]/gi, "");
  const check = shared.checkDraft(words, { removed, before: blog ? analyseArticle({ html: live }) : undefined });
  errors.push(...check.errors, ...checkStyle(words, original, action));
  if (Buffer.byteLength(placed.html, "utf8") > MAX_HTML_BYTES) errors.push("The article is larger than 600 KB.");
  const title = text(b.title, 200) || blog?.title || "";
  if (!title) errors.push("title is missing.");
  const dup = title ? await checkBlogDuplicate(Blog, blog ? { title, excludeId: blog._id, original: blog } : { title }) : null;
  if (dup) errors.push(dup);
  const lost = removed.filter((r) => !["html", "head", "body", "meta", "title", "style"].includes(r.tag));
  if (lost.length) errors.push(`These tags were not escaped or are not allowed: ${lost.map((r) => `<${r.tag}>`).join(", ")}. Put sample markup inside code.`);
  const open = await publicSlugs();
  const dead = check.links.filter((l) => l !== blog?.slug && !open.has(l) && /-/.test(l));
  if (dead.length) errors.push(`Links to articles that are not public: ${dead.slice(0, 5).join(", ")}. Use only slugs from publicArticles.`);

  const e = evidenceOf(b);
  const missingVisual = placed.missing && lastTry ? ["The picture you asked for is missing, because its data did not match the text."] : [];
  const concerns = [...list(b.concerns, 15).map((c) => text(c, 400)).filter(Boolean), ...e.open, ...missingVisual, ...placed.report.filter((v) => v.shown).flatMap((v) => v.problems)];
  return {
    errors: [...new Set(errors)], html: placed.html, hash: hashHtml(placed.html), title, words: check.words, open,
    highStakes: e.highStakes,
    settled: !concerns.length && !e.checks.some((c) => c.method === "NOT_RUN"),
    ai: {
      reportedModel: text(b.model, 60), wordsAfter: check.words, seoTitle: text(b.seoTitle, 120), metaDescription: text(b.metaDescription, 320),
      internalLinks: list(b.internalLinks, 10).map((x) => text(x, 250)).filter((x) => open.has(x)),
      changes: list(b.changes, 25).map((c) => ({ what: text(c?.what, 400), why: text(c?.why, 400) })).filter((c) => c.what),
      checks: e.checks, claims: e.claims, sources: e.sources, visuals: placed.report,
      quality: list(b.quality, 12).map((c) => ({ aspect: text(c?.aspect, 60), note: text(c?.note, 400) })).filter((c) => c.aspect && c.note),
      concerns: concerns.slice(0, 25), authorQuestions: list(b.authorQuestions, 10).map((c) => text(c, 400)).filter(Boolean),
      leftOut: list(b.leftOut, 15).map((c) => text(c, 400)).filter(Boolean), humanNeeded: text(b.humanNeeded, 600),
      warnings: check.warnings.slice(0, 15),
    },
  };
}

module.exports = { readDraft, text, list, httpUrl };
