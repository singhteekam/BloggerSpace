// Finds what we already have on a topic. Titles are compared by their meaningful words, which
// catches the same intent in other words only partly: the result is a hint for the owner and
// for the writer, never a claim that a topic is new.
const STOP = new Set(("a an and are as at be best by can do does for from guide how i in into is it its ka ke ki kaise kya main me my of on or our tips to the this using vs what when where which who why will with without you your "
  + "complete simple easy introduction beginner beginners explained tutorial example examples part series").split(" "));
const stem = (w) => (w.length > 4 ? w.replace(/(ies)$/, "y").replace(/(ing|ed|es|s)$/, "") : w);
const words = (s) => new Set((String(s ?? "").toLowerCase().match(/[\p{L}\p{M}\p{N}+#]+/gu) ?? []).filter((w) => !STOP.has(w)).map(stem).filter(Boolean));

function closeness(a, b) {
  const [x, y] = [words(a), words(b)];
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared += 1;
  if (!shared || (shared < 2 && Math.min(x.size, y.size) > 1)) return 0;
  return Math.round(((shared / Math.min(x.size, y.size)) * 0.5 + (shared / (x.size + y.size - shared)) * 0.5) * 100) / 100;
}
// items: [{ title, … }] → the closest ones, best first.
const nearest = (title, items, { keep = 3, from = 0.45 } = {}) =>
  items.map((i) => ({ ...i, score: closeness(title, i.title) })).filter((i) => i.score >= from).sort((a, b) => b.score - a.score).slice(0, keep);
const SAME = 0.8; // close enough to be the same question

module.exports = { closeness, nearest, SAME };
