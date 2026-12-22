// Models often wrap HTML in a Markdown code fence (```html … ```). Left in place it is
// shown to readers as literal text, so it is removed before a draft is stored.
function stripCodeFence(text) {
  return String(text ?? "")
    .trim()
    .replace(/^```[a-z]*\s*\n?/i, "")
    .replace(/\n?```\s*$/, "")
    .trim();
}

// Authors and admins declare AI help from the editor. The mark is never downgraded.
function markAiAssisted(blog, declared) {
  if (declared === true && !blog.contentOrigin) blog.contentOrigin = "AI_ASSISTED";
}

module.exports = { stripCodeFence, markAiAssisted };
