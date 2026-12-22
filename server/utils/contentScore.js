// Internal editorial score, 0–100. It helps the editors compare articles with each
// other. It is NOT a Google or AdSense score and says nothing about approval.
const DIMENSIONS = [
  { key: "usefulness", label: "Original contribution and usefulness", max: 25 },
  { key: "accuracy", label: "Technical accuracy", max: 20 },
  { key: "examples", label: "Practical examples and evidence", max: 15 },
  { key: "completeness", label: "Topic completeness", max: 15 },
  { key: "clarity", label: "Clarity and readability", max: 10 },
  { key: "formatting", label: "Formatting and presentation", max: 5 },
  { key: "credibility", label: "Editorial credibility", max: 10 },
];
const DIMENSION_KEYS = DIMENSIONS.map((d) => d.key);
const MAX = Object.fromEntries(DIMENSIONS.map((d) => [d.key, d.max]));

// Combines what a reviewer entered with what can be measured. Everything else stays
// "needs review": a missing judgement is reported as missing, not guessed.
//   total    — only when every part has points
//   assessed — how many of the 100 possible points have been judged
function summariseScore(reviewed = {}, measured = {}) {
  let points = 0;
  let assessed = 0;
  const parts = DIMENSIONS.map(({ key, label, max }) => {
    const byReviewer = typeof reviewed?.[key]?.points === "number";
    const part = byReviewer ? reviewed[key] : measured?.[key];
    const known = typeof part?.points === "number";
    if (known) {
      points += part.points;
      assessed += max;
    }
    return {
      key, label, max,
      points: known ? part.points : null,
      reason: part?.reason ?? "",
      source: known ? (byReviewer ? "REVIEWER" : "MEASURED") : "NEEDS_REVIEW",
    };
  });
  return { parts, points, assessed, total: assessed === 100 ? points : null };
}

// Accepts { key: { points, reason } }. Returns only valid entries; throws on bad input.
function cleanScores(input = {}) {
  const out = {};
  for (const [key, value] of Object.entries(input)) {
    if (!DIMENSION_KEYS.includes(key)) throw new Error(`Unknown score part: ${key}`);
    const empty = value?.points === null || value?.points === undefined || value?.points === "";
    const points = empty ? null : Number(value.points);
    if (points !== null && (!Number.isFinite(points) || points < 0 || points > MAX[key])) {
      throw new Error(`${key} must be between 0 and ${MAX[key]}`);
    }
    const reason = String(value?.reason ?? "").trim().slice(0, 500);
    if (points !== null && reason.length < 3) throw new Error(`Give a short reason for ${key}`);
    out[key] = { points, reason };
  }
  return out;
}

module.exports = { DIMENSIONS, DIMENSION_KEYS, summariseScore, cleanScores };
