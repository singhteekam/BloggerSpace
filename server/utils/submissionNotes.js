// What an author tells the reviewers about a blog. Private: never part of a public answer.
const AI_USE = ["NONE", "LANGUAGE", "RESEARCH", "DRAFTING"];
const FIELDS = { contribution: 1500, notes: 3000, experience: 1000, sources: 2000, verified: 1000 };

function cleanNotes(input) {
  if (!input || typeof input !== "object") return null;
  const out = { aiUse: AI_USE.includes(input.aiUse) ? input.aiUse : "" };
  for (const [k, max] of Object.entries(FIELDS)) out[k] = String(input[k] ?? "").trim().slice(0, max);
  return out;
}

// Copies the notes onto a blog. Drafts may be incomplete. Returns a readable refusal or null.
function applyNotes(blog, body, { draft = false } = {}) {
  const notes = cleanNotes(body?.submissionNotes);
  if (!notes) return null; // sent by an older page: the reviewer sees "not answered"
  if (!draft) {
    if (notes.contribution.length < 20) return "Tell the reviewers what you added yourself (at least 20 characters).";
    if (!notes.aiUse) return "Say whether you used an AI tool.";
    if (notes.verified.length < 10) return "Tell the reviewers what you checked yourself.";
  }
  blog.submissionNotes = notes;
  // Help with spelling or translation needs no label. Everything beyond it does.
  if (["RESEARCH", "DRAFTING"].includes(notes.aiUse) && !blog.contentOrigin) blog.contentOrigin = "AI_ASSISTED";
  return null;
}

module.exports = { AI_USE, applyNotes };
