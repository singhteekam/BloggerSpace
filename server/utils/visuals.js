// Diagrams for articles. The writer hands in DATA, never markup: this file checks the data
// against the article and draws it with fixed templates. The result is one SVG picture inside
// the draft, so it is private with the draft, versioned with it, covered by the approval of
// exactly that text, and never changed on a public article.
//
// Drawn for phones first: 360 units wide with 14 unit text, on its own light card, so it reads
// the same on a light and on a dark page. SVG in an <img> cannot run scripts or load anything.
const TYPES = ["FLOW", "TIMELINE", "BARS", "SCHEMATIC", "ROUTE"];
const W = 360;
const PAD = 16;
const INK = "#1f2937";
const SOFT = "#4b5563";
const LINE = "#0f766e";
const FILL = "#f0fdfa";
const FONT = 14;
const ROW = 19;

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const list = (v) => (Array.isArray(v) ? v : []);

// Widths are estimated on the generous side, so text never leaves its box in any font.
const widthOf = (s, size = FONT) => [...s].reduce((n, c) => n + (/[ilj.,:;'|! ]/.test(c) ? 0.34 : /[mwMW@%]/.test(c) ? 0.92 : /[A-Z0-9]/.test(c) ? 0.68 : /[^\u0000-\u024f]/.test(c) ? 0.72 : 0.56), 0) * size;
function wrap(text, max, size = FONT) {
  const lines = [];
  for (const word of text.split(" ")) {
    if (widthOf(word, size) > max) return null; // it would be cut off
    const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && widthOf(joined, size) <= max) lines[lines.length - 1] = joined; else lines.push(word);
  }
  return lines;
}
const textAt = (lines, x, y, { size = FONT, anchor = "start", fill = INK, weight = 400 } = {}) =>
  lines.map((l, i) => `<text x="${x}" y="${y + i * (size + 5)}" font-size="${size}" text-anchor="${anchor}" fill="${fill}" font-weight="${weight}">${esc(l)}</text>`).join("");

// ── Comparing with the article ───────────────────────────────────────────────
const plain = (html) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const western = (s) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
const numbersIn = (s) => (western(s).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, "")));
const SMALL = new Set("a an and are as at be by for from in is it of on or the to with your you".split(" "));
const wordsIn = (s) => (western(s).toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => !SMALL.has(w));
function reader(html) {
  const text = plain(html);
  const words = wordsIn(text);
  const has = new Set(words.map((w) => w.slice(0, 6))); // "boiling" and "boil the" are the same step
  const numbers = new Set(numbersIn(text));
  return {
    label: (l) => { const w = wordsIn(l); return !w.length || w.filter((x) => has.has(x.slice(0, 6))).length / w.length >= 0.6; },
    numbers: (l) => numbersIn(l).every((n) => numbers.has(n)),
    number: (n) => numbers.has(n),
    // Where a label is mentioned: the first time after a given word, and the last time.
    after: (l, from) => { const k = wordsIn(l)[0]?.slice(0, 6); return k ? words.findIndex((w, i) => i > from && w.startsWith(k)) : from; },
    last: (l) => { const k = wordsIn(l)[0]?.slice(0, 6); return k ? words.findLastIndex((w) => w.startsWith(k)) : -1; },
  };
}
const FORBIDDEN = /^(lat|lng|lon|latitude|longitude|coordinates?|distance|km|miles|path|svg|html|script|style|href|src|url)$/i;
function findForbidden(v) {
  if (!v || typeof v !== "object") return null;
  for (const [k, x] of Object.entries(v)) { if (!Array.isArray(v) && FORBIDDEN.test(k)) return k; const deep = findForbidden(x); if (deep) return deep; }
  return null;
}
// "2024-05", "Day 3", "Week 2", "09:30": comparable, but only with the same kind.
function moment(when) {
  const w = western(when);
  let m = w.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (m) return ["date", Number(m[1]) * 10000 + Number(m[2] ?? 0) * 100 + Number(m[3] ?? 0)];
  m = w.match(/^(\d{1,2}):(\d{2})$/);
  if (m) return ["clock", Number(m[1]) * 60 + Number(m[2])];
  m = w.match(/^(\p{L}[\p{L}\p{M}]*) (\d{1,4})$/u);
  return m ? [m[1].toLowerCase(), Number(m[2])] : null;
}

// ── One reader and one template per type ─────────────────────────────────────
// check() returns the cleaned data and pushes a plain sentence for everything that is wrong.
const KINDS = {
  FLOW: {
    check(raw, a, bad) {
      const nodes = list(raw.nodes).map((n) => ({ id: clean(n?.id, 20), label: clean(n?.label, 60), kind: n?.kind === "decision" ? "decision" : "step" }));
      const edges = list(raw.edges).map((e) => ({ from: clean(e?.from, 20), to: clean(e?.to, 20), label: clean(e?.label, 18) }));
      const ids = new Set(nodes.map((n) => n.id));
      if (nodes.length < 2 || nodes.length > 10) bad("A flowchart needs 2 to 10 steps.");
      if (ids.size !== nodes.length || nodes.some((n) => !n.id || !n.label)) bad("Every step needs its own id and a label.");
      const seen = new Set();
      for (const e of edges) {
        if (!ids.has(e.from) || !ids.has(e.to) || e.from === e.to) bad(`The arrow ${e.from} → ${e.to} does not connect two steps.`);
        if (seen.has(`${e.from}>${e.to}`)) bad(`The arrow ${e.from} → ${e.to} appears twice.`);
        seen.add(`${e.from}>${e.to}`);
      }
      for (const n of nodes) {
        if (!edges.some((e) => e.from === n.id || e.to === n.id)) bad(`"${n.label}" is not connected to anything.`);
        if (n.kind === "decision" && edges.filter((e) => e.from === n.id && e.label).length < 2) bad(`The decision "${n.label}" needs at least two labelled arrows.`);
        if (!a.label(n.label) || !a.numbers(n.label)) bad(`The article does not mention the step "${n.label}".`);
      }
      return { nodes, edges };
    },
    warn: ({ nodes, edges }, a) => {
      const order = new Map(nodes.map((n, i) => [n.id, i]));
      const name = (id) => nodes[order.get(id)].label;
      return edges.filter((e) => order.get(e.from) < order.get(e.to) && a.after(name(e.from), -1) > a.last(name(e.to))).map((e) => `Check the arrow "${name(e.from)}" → "${name(e.to)}": the text mentions them the other way round.`);
    },
    draw({ nodes, edges }) {
      // Rows from the longest way to each step; an arrow back never moves a step down.
      const order = new Map(nodes.map((n, i) => [n.id, i]));
      const row = new Map(nodes.map((n) => [n.id, 0]));
      for (let i = 0; i < nodes.length; i += 1) for (const e of edges) if (order.get(e.from) < order.get(e.to)) row.set(e.to, Math.max(row.get(e.to), row.get(e.from) + 1));
      const rows = [];
      for (const n of nodes) (rows[row.get(n.id)] ??= []).push(n);
      if (rows.some((r) => r.length > 2)) return { problem: "More than two steps stand side by side. Use a simpler flowchart or a table." };
      const side = edges.filter((e) => row.get(e.to) - row.get(e.from) !== 1);
      if (side.length > 2) return { problem: "Too many arrows skip steps. Use a simpler flowchart." };
      const right = W - PAD - side.length * 18;
      const box = new Map();
      let y = 0;
      for (const r of rows) {
        const w = r.length === 1 ? Math.min(250, right - PAD) : (right - PAD - 16) / 2;
        const lines = r.map((n) => wrap(n.label, w - 20));
        if (lines.includes(null)) return { problem: "A word is too long for its box on a phone. Use shorter labels." };
        const h = Math.max(...lines.map((l) => l.length)) * ROW + 18;
        r.forEach((n, i) => box.set(n.id, { x: r.length === 1 ? PAD + (right - PAD - w) / 2 : PAD + i * (w + 16), y, w, h, lines: lines[i], n }));
        y += h + 46;
      }
      const out = [];
      const labels = [];
      const tag = (text, x, ty) => { const w = widthOf(text, 12) + 10; labels.push(`<rect x="${x - w / 2}" y="${ty - 11}" width="${w}" height="17" rx="4" fill="#ffffff"/>${textAt([text], x, ty + 2, { size: 12, anchor: "middle", fill: SOFT, weight: 600 })}`); };
      for (const e of edges.filter((x) => !side.includes(x))) {
        const a = box.get(e.from); const b = box.get(e.to);
        const [ax, bx, top, end] = [a.x + a.w / 2, b.x + b.w / 2, a.y + a.h, b.y - 2];
        const mid = end - 18;
        out.push(`<path d="M${ax} ${top}V${mid}H${bx}V${end}" fill="none" stroke="${LINE}" stroke-width="2" marker-end="url(#a)"/>`);
        if (e.label) tag(e.label, ax === bx ? ax : (ax + bx) / 2 + (bx > ax ? 14 : -14), mid - (ax === bx ? 2 : 0));
      }
      side.forEach((e, i) => {
        const a = box.get(e.from); const b = box.get(e.to);
        const rail = right + 10 + i * 18;
        out.push(`<path d="M${a.x + a.w} ${a.y + a.h / 2 + 4}H${rail}V${b.y + b.h / 2 - 4}H${b.x + b.w + 3}" fill="none" stroke="${LINE}" stroke-width="2" stroke-dasharray="5 4" marker-end="url(#a)"/>`);
        // In the gap next to the step it leaves, where no box can be under it.
        if (e.label) tag(e.label, rail - widthOf(e.label, 12) / 2 - 8, b.y < a.y ? a.y - 22 : a.y + a.h + 24);
      });
      for (const b of box.values()) {
        const top = b.y + (b.h - b.lines.length * ROW) / 2 + 14;
        out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${b.n.kind === "decision" ? b.h / 2 : 8}" fill="${b.n.kind === "decision" ? "#ffffff" : FILL}" stroke="${LINE}" stroke-width="1.5"/>${textAt(b.lines, b.x + b.w / 2, top, { anchor: "middle" })}`);
      }
      return { body: out.join("") + labels.join(""), height: y - 46 };
    },
    words: ({ nodes, edges }) => { const name = new Map(nodes.map((n) => [n.id, n.label])); return edges.map((e) => `${name.get(e.from)} → ${name.get(e.to)}${e.label ? ` (${e.label})` : ""}`); },
  },

  TIMELINE: {
    check(raw, a, bad) {
      const events = list(raw.events).map((e) => ({ when: clean(e?.when, 20), label: clean(e?.label, 90) }));
      if (events.length < 2 || events.length > 10) bad("A timeline needs 2 to 10 entries.");
      let before = null;
      for (const e of events) {
        const at = moment(e.when);
        if (!at) { bad(`"${e.when}" is not a clear point in time. Use 2024-05, 09:30 or Day 3.`); continue; }
        if (before && (before[0] !== at[0] || before[1] > at[1])) bad(`"${e.when}" is not in the right order.`);
        before = at;
        if (!e.label || !a.label(e.label) || !a.numbers(e.label)) bad(`The article does not mention "${e.label}".`);
        const year = e.when.match(/^\d{4}/);
        if (year ? !a.number(Number(year[0])) : !a.numbers(e.when)) bad(`The article does not mention "${e.when}".`);
      }
      return { events };
    },
    draw: ({ events }) => rail(events.map((e) => ({ head: e.when, label: e.label }))),
    words: ({ events }) => events.map((e) => `${e.when}: ${e.label}`),
  },

  ROUTE: {
    check(raw, a, bad) {
      const stops = list(raw.stops).map((e) => ({ label: clean(e?.label, 50), note: clean(e?.note, 80) }));
      if (stops.length < 2 || stops.length > 12) bad("A route needs 2 to 12 stops.");
      let last = -1;
      for (const s of stops) {
        if (!s.label || !a.label(s.label)) bad(`The article does not mention the stop "${s.label}".`);
        if (s.note && (!a.label(s.note) || !a.numbers(s.note))) bad(`The article does not support the note "${s.note}".`);
        const at = a.after(s.label, last);
        if (at < 0) bad(`The article does not name the stops in this order: check "${s.label}".`);
        else last = at;
      }
      return { stops };
    },
    fixedNote: "Schematic order of stops. Not to scale and not for navigation.",
    draw: ({ stops }) => rail(stops.map((s) => ({ head: s.label, label: s.note }))),
    words: ({ stops }) => stops.map((s, i) => `Stop ${i + 1}: ${s.label}${s.note ? `. ${s.note}` : ""}`),
  },

  SCHEMATIC: {
    check(raw, a, bad) {
      const parts = list(raw.parts).map((e) => ({ label: clean(e?.label, 50), note: clean(e?.note, 90) }));
      if (parts.length < 2 || parts.length > 8) bad("A schematic needs 2 to 8 parts.");
      for (const p of parts) if (!p.label || !a.label(p.label) || (p.note && (!a.label(p.note) || !a.numbers(p.note)))) bad(`The article does not support the part "${p.label}".`);
      return { parts };
    },
    fixedNote: "Simplified drawing, not to scale.",
    draw({ parts }) {
      const out = [];
      let y = 0;
      for (const [i, p] of parts.entries()) {
        const head = wrap(p.label, W - 2 * PAD - 52); const note = p.note ? wrap(p.note, W - 2 * PAD - 52, 12) : [];
        if (!head || !note) return { problem: "A word is too long for its box on a phone. Use shorter labels." };
        const h = head.length * ROW + note.length * 17 + 20;
        out.push(`<rect x="${PAD}" y="${y}" width="${W - 2 * PAD}" height="${h}" rx="8" fill="${FILL}" stroke="${LINE}" stroke-width="1.5"/><circle cx="${PAD + 22}" cy="${y + 20}" r="12" fill="${LINE}"/>${textAt([String(i + 1)], PAD + 22, y + 25, { size: 13, anchor: "middle", fill: "#ffffff", weight: 700 })}${textAt(head, PAD + 42, y + 25, { weight: 600 })}${textAt(note, PAD + 42, y + 25 + head.length * ROW, { size: 12, fill: SOFT })}`);
        y += h + 8;
      }
      return { body: out.join(""), height: y - 8 };
    },
    words: ({ parts }) => parts.map((p, i) => `${i + 1}. ${p.label}${p.note ? `: ${p.note}` : ""}`),
  },

  BARS: {
    check(raw, a, bad) {
      const items = list(raw.items).map((e) => ({ label: clean(e?.label, 50), value: typeof e?.value === "number" ? e.value : NaN }));
      const unit = clean(raw.unit, 20);
      if (items.length < 2 || items.length > 10) bad("A bar chart needs 2 to 10 values.");
      if (!unit) bad("Say which unit the values have.");
      if (!clean(raw.source, 160)) bad("A chart needs the source of its numbers.");
      for (const i of items) {
        if (!Number.isFinite(i.value) || i.value < 0) { bad(`"${i.label}" has no usable value.`); continue; }
        if (!i.label || !a.label(i.label) || !a.numbers(i.label)) bad(`The article does not mention "${i.label}".`);
        if (!a.number(i.value)) bad(`The value ${i.value} for "${i.label}" does not appear in the article.`);
      }
      const total = raw.total === undefined || raw.total === null ? null : Number(raw.total);
      const sum = Math.round(items.reduce((n, i) => n + i.value, 0) * 1000) / 1000;
      if (total !== null && Math.abs(sum - total) > 0.001) bad(`The values add up to ${sum}, not ${total}.`);
      if (items.every((i) => i.value === 0)) bad("All values are zero.");
      return { items, unit, total };
    },
    draw({ items, unit }) {
      const max = Math.max(...items.map((i) => i.value));
      const out = [];
      let y = 0;
      for (const i of items) {
        const value = `${i.value.toLocaleString("en-IN", { maximumFractionDigits: 3 })} ${unit}`;
        const room = W - 2 * PAD - widthOf(value, 13) - 8;
        const lines = wrap(i.label, W - 2 * PAD);
        if (!lines || room < 60) return { problem: "A label is too long for a phone. Use shorter labels." };
        const w = Math.max(i.value ? 3 : 0, (i.value / max) * room);
        const top = y + lines.length * ROW;
        out.push(`${textAt(lines, PAD, y + 13)}<rect x="${PAD}" y="${top}" width="${w}" height="14" rx="4" fill="${LINE}"/>${textAt([value], PAD + w + 7, top + 12, { size: 13, weight: 600 })}`);
        y = top + 30;
      }
      return { body: out.join(""), height: y - 16 };
    },
    words: ({ items, unit, total }) => [...items.map((i) => `${i.label}: ${i.value} ${unit}`), ...(total !== null ? [`Total: ${total} ${unit}`] : [])],
  },
};
// Points on one vertical line: timelines and routes.
function rail(points) {
  const out = [];
  const dots = [];
  let y = 0;
  for (const p of points) {
    const head = wrap(p.head, W - 2 * PAD - 30); const text = p.label ? wrap(p.label, W - 2 * PAD - 30) : [];
    if (!head || !text) return { problem: "A word is too long for a phone. Use shorter labels." };
    dots.push(y + 8);
    out.push(`${textAt(head, PAD + 30, y + 13, { weight: 600 })}${textAt(text, PAD + 30, y + 13 + head.length * ROW, { fill: SOFT })}`);
    y += (head.length + text.length) * ROW + 14;
  }
  return { body: `<path d="M${PAD + 8} ${dots[0]}V${dots.at(-1)}" stroke="${LINE}" stroke-width="2"/>${dots.map((d) => `<circle cx="${PAD + 8}" cy="${d}" r="6" fill="#ffffff" stroke="${LINE}" stroke-width="3"/>`).join("")}${out.join("")}`, height: y - 14 };
}

/**
 * Checks one description against the article text and draws it.
 * Returns { ok, problems, warnings, html, text }. `html` is the finished <figure>.
 */
function buildVisual(raw, articleHtml) {
  const problems = [];
  const bad = (m) => { if (problems.length < 6 && !problems.includes(m)) problems.push(m); };
  const kind = KINDS[raw?.type];
  if (!kind) return { ok: false, problems: [`Unknown kind of visual. Use one of ${TYPES.join(", ")}.`], warnings: [], html: "", text: [] };
  const forbidden = findForbidden(raw);
  if (forbidden) bad(`"${forbidden}" is not accepted. Send labels and values only; put distances and links into the text with their source.`);
  const title = clean(raw.title, 90);
  const alt = clean(raw.alt, 300);
  const caption = clean(raw.caption, 240);
  const source = clean(raw.source, 160);
  if (!title) bad("The visual needs a title.");
  if (alt.length < 20) bad("The alt text must say what the picture shows (at least 20 characters).");
  if (!caption) bad("The visual needs a caption.");
  const article = reader(articleHtml);
  const data = kind.check(raw, article, bad);
  if (problems.length) return { ok: false, problems, warnings: [], html: "", text: [] };
  const drawn = kind.draw(data);
  if (drawn.problem) return { ok: false, problems: [drawn.problem], warnings: [], html: "", text: [] };

  const head = wrap(title, W - 2 * PAD, 15);
  const foot = kind.fixedNote ? wrap(kind.fixedNote, W - 2 * PAD, 12) : [];
  if (!head) return { ok: false, problems: ["The title does not fit on a phone."], warnings: [], html: "", text: [] };
  const top = 20 + head.length * 20;
  const height = Math.ceil(top + drawn.height + (foot.length ? 14 + foot.length * 17 : 0) + 18);
  if (height > 1100) return { ok: false, problems: ["The visual is too long. Leave out details that the text explains."], warnings: [], html: "", text: [] };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" font-family="system-ui,-apple-system,'Segoe UI',Roboto,'Noto Sans','Noto Sans Devanagari',sans-serif">`
    + `<defs><marker id="a" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8Z" fill="${LINE}"/></marker></defs>`
    + `<rect x="0.5" y="0.5" width="${W - 1}" height="${height - 1}" rx="12" fill="#ffffff" stroke="#cbd5e1"/>${textAt(head, PAD, 27, { size: 15, weight: 700 })}<g transform="translate(0 ${top})">${drawn.body}</g>`
    + `${textAt(foot, PAD, top + drawn.height + 24, { size: 12, fill: SOFT })}</svg>`;
  const text = kind.words(data);
  const shown = 480; // on wide screens; a phone scales it to the width of the text
  const note = [caption, source && `Source: ${source}`].filter(Boolean).map((x) => x.replace(/[.\s]+$/, "")).join(". ") + ".";
  const html = `<figure><img src="data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}" alt="${esc(alt)}" width="${shown}" height="${Math.round((height * shown) / W)}" loading="lazy"><figcaption>${esc(note)}</figcaption></figure>`
    + `<details><summary>Read this picture as text</summary><div data-details-content=""><ul>${text.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div></details>`;
  return { ok: true, problems: [], warnings: kind.warn?.(data, article) ?? [], html, text, svg };
}

const MARK = /<p>\s*\[\[visual:([a-z0-9-]{1,20})\]\]\s*<\/p>|\[\[visual:([a-z0-9-]{1,20})\]\]/gi;
/**
 * Puts the visuals of a proposal into the article. `choice` is what the owner asked for:
 * AUTO and TABLE accept none at all, NONE refuses any, DIAGRAM and ILLUSTRATION need one.
 */
function placeVisuals(html, specs, choice = "AUTO") {
  const wanted = list(specs).slice(0, 3);
  const base = html.replace(MARK, " ");
  const marks = [...html.matchAll(MARK)].map((m) => m[1] ?? m[2]);
  const report = [];
  const built = new Map();
  for (const raw of wanted) {
    const id = clean(raw?.id, 20);
    const v = choice === "NONE" ? { ok: false, problems: ["The owner asked for no visual."], warnings: [], text: [], html: "" } : buildVisual(raw, base);
    if (v.ok && marks.filter((m) => m === id).length !== 1) { v.ok = false; v.problems = [`Put [[visual:${id}]] on its own line exactly once.`]; }
    if (v.ok) built.set(id, v.html);
    report.push({ id, type: clean(raw?.type, 20), title: clean(raw?.title, 90), shown: v.ok, problems: v.ok ? v.warnings : v.problems, text: v.text ?? [] });
  }
  const required = ["DIAGRAM", "ILLUSTRATION"].includes(choice);
  return { html: html.replace(MARK, (_, a, b) => built.get(a ?? b) ?? ""), report, missing: required && !built.size };
}

module.exports = { buildVisual, placeVisuals, TYPES };
