// Text sent in by members: what may be stored, and which links need a second look.
// Nothing here opens a link. Addresses are only read as text.
const sanitizeHtml = require("sanitize-html");

const LINK_REL = "ugc nofollow noopener noreferrer";
const MAX_COMMENT = 4000;
const MAX_POST_HTML = 300 * 1024;

// Much smaller than the set for articles: no styles, classes or embeds, so a link cannot be
// hidden or dressed up as something else.
const RULES = {
  allowedTags: [
    "p", "br", "hr", "h2", "h3", "h4", "blockquote", "pre", "code", "strong", "b", "em", "i", "u", "s",
    "sub", "sup", "mark", "a", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "img",
  ],
  allowedAttributes: { a: ["href", "rel", "target"], img: ["src", "alt", "width", "height", "loading"], th: ["colspan", "rowspan"], td: ["colspan", "rowspan"], ol: ["start"] },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["https", "data"] },
  allowProtocolRelative: false,
  transformTags: {
    h1: "h2",
    a: (tagName, a) => ({ tagName, attribs: { ...(a.href ? { href: a.href } : {}), rel: LINK_REL, target: "_blank" } }),
    img: (tagName, a) => ({ tagName, attribs: { ...a, loading: "lazy" } }),
  },
  // data: is for pasted pictures only, never for svg or html.
  exclusiveFilter: (f) => f.tag === "img" && (!f.attribs.src || (/^data:/i.test(f.attribs.src) && !/^data:image\/(png|jpe?g|gif|webp);base64,/i.test(f.attribs.src))),
};
const cleanPost = (html) => sanitizeHtml(String(html ?? ""), RULES).trim();
const plainText = (html) => sanitizeHtml(String(html ?? "").replace(/<\/(p|li|h\d|tr|blockquote|pre)>|<br\s*\/?>/gi, "$&\n"), { allowedTags: [], allowedAttributes: {} })
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/\n{3,}/g, "\n\n").trim();

// ── Links ────────────────────────────────────────────────────────────────────
const WORDS = [
  ["adult", /porn|xxx|\bsex|escort|onlyfans|camgirl|nude|hentai|erotic|adult[-.]?(dating|video)/i],
  ["gambling", /casino|\bbet(ting|365|way)?\b|poker|\bslots?\b|jackpot|baccarat|roulette|satta|matka|rummy|\bteen ?patti|lottery/i],
  ["medicine or loans", /viagra|cialis|pharmacy|payday|crypto ?(giveaway|doubler)|forex signal/i],
  ["promotion", /guest ?post|backlink|seo (service|agency)|buy (followers|traffic|links)|link ?exchange|promo ?code|whats ?app (me|us)|telegram\.me|\bt\.me\//i],
];
const SHORTENERS = new Set(["bit.ly", "tinyurl.com", "goo.gl", "t.co", "ow.ly", "is.gd", "cutt.ly", "rb.gy", "shorturl.at", "rebrand.ly", "adf.ly", "s.id", "tiny.cc", "lnkd.in"]);
const DOMAIN = /\b(?:[a-z0-9-]+\.)+(?:com|org|net|io|in|co|dev|app|xyz|info|biz|online|site|shop|club|top|ru|cn|me|link|live|bet|casino|sex|porn)\b/i;
const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } };
const OWN = () => [hostOf(process.env.FRONTEND_URL), "singhteekam.in"].filter(Boolean);

function flagsFor(href, label) {
  const flags = [];
  const host = hostOf(href);
  if (!host) return /^mailto:/i.test(href) ? ["email address"] : ["not a normal web address"];
  if (/^\d+(\.\d+){3}$/.test(host) || host.startsWith("[")) flags.push("number instead of a name");
  if (/(^|\.)xn--/.test(host)) flags.push("look-alike letters");
  if (SHORTENERS.has(host)) flags.push("short link, hides its target");
  if (/[?&](url|u|redirect|redirect_uri|next|goto|dest|destination|return|continue)=https?(:|%3a)/i.test(href)) flags.push("sends the reader on to another site");
  const shown = label?.match(DOMAIN)?.[0]?.toLowerCase().replace(/^www\./, "");
  if (shown && host !== shown && !host.endsWith(`.${shown}`) && !shown.endsWith(`.${host}`)) flags.push("text names another site");
  if (label !== undefined && !label.trim()) flags.push("no visible text");
  for (const [name, re] of WORDS) if (re.test(href) || (label && re.test(label))) flags.push(name);
  return flags;
}

// Every address in the text, visible or not, with the reasons to be careful.
function inspectText(raw, { html = false } = {}) {
  const src = String(raw ?? "");
  const links = new Map();
  const add = (href, label) => { if (links.size < 50 && !links.has(href)) links.set(href, { href: href.slice(0, 500), label: (label ?? "").trim().slice(0, 120), flags: flagsFor(href, label) }); };
  if (html) {
    for (const [, attrs, inner] of src.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const href = attrs.match(/href\s*=\s*("([^"]*)"|'([^']*)'|(\S+))/i);
      if (href) add((href[2] ?? href[3] ?? href[4]).replace(/&amp;/g, "&"), /<img/i.test(inner) ? undefined : plainText(inner));
    }
    for (const [, u] of src.matchAll(/<(?:img|iframe|audio|video|source)\b[^>]*?\ssrc\s*=\s*["']?(https?:[^"'\s>]+)/gi)) add(u.replace(/&amp;/g, "&"));
  }
  const text = html ? plainText(src) : src;
  for (const [u] of text.matchAll(/https?:\/\/[^\s<>"')\]]+|\bwww\.[^\s<>"')\]]+/gi)) add(/^www/i.test(u) ? `https://${u}` : u);
  const words = WORDS.filter(([, re]) => re.test(text)).map(([name]) => name);
  const list = [...links.values()];
  const outside = list.filter((l) => !OWN().some((h) => hostOf(l.href) === h || hostOf(l.href).endsWith(`.${h}`)));
  return { links: list, outside: outside.length, words, risky: words.length > 0 || list.some((l) => l.flags.length > 0) };
}

module.exports = { LINK_REL, MAX_COMMENT, MAX_POST_HTML, cleanPost, plainText, inspectText };
