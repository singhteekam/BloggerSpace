// What the editorial queue may ask for and what it accepts back. Everything the worker
// is told comes from these lists plus one short free-text note, so a dashboard field can
// change how an article is written but never what the worker is allowed to do.

// Each preset is one cloud task on claude.ai: model and effort are fixed there and
// cannot be changed by the call that starts it. All of them use the plan's own usage.
const PRESETS = {
  ECONOMY: { label: "Economy", model: "Haiku 5.5", modelId: "claude-haiku-5-5", effort: "low", use: "Classification and basic grammar corrections", workload: "Light" },
  BALANCED: { label: "Balanced", model: "Sonnet 5.6", modelId: "claude-sonnet-5-6", effort: "medium", use: "Standard blog improvements", workload: "Medium" },
  ADVANCED: { label: "Advanced", model: "Sonnet 5.6", modelId: "claude-sonnet-5-6", effort: "high", use: "Blogs with code, numbers or many facts to check", workload: "High" },
  PREMIUM: { label: "Premium", model: "Opus 5.6", modelId: "claude-opus-5-6", effort: "high", use: "Difficult subjects and careful editing", workload: "Very high: uses the plan limit fastest" },
  CUSTOM: { label: "Custom", model: "", modelId: "", effort: "", use: "Your own cloud task with another model and effort", workload: "Depends on the task" },
};
// Models that are billed to usage credits instead of the plan.
const BILLED_SEPARATELY = /fable/i;

// Part of the task of every whole-article job. It is sent from here, not kept in the cloud
// tasks, so a change to it needs only a deployment.
const WORTH = "Before you write, ask what your version would give a reader that the official documentation or the first good search result does not: a worked case, a comparison they can test, a mistake explained, an example with its real output, an answer in fewer words. If you can name nothing, cleaner wording of the same general text is no improvement: hand in `UNSUITABLE`. If the text would only become worth reading with something a person lived through, such as a place seen, a job done or an interview taken, do not write a neutral version of it: hand in `AUTHOR_CONFIRMATION` without a draft, and put up to six short questions in `authorQuestions` that would give you what is missing. Add two fields to the result: `leftOut`, a list of important information of the original that you removed and why, and `humanNeeded`, what only a person could add to make the article better, or an empty text.";

const ACTIONS = {
  IMPROVE: ["Improve blog", `Improve the whole article: find what the reader needs, correct and update it, and write the best honest version. ${WORTH}`],
  REGENERATE: ["Regenerate draft", `An earlier draft was not good enough. Write a new improved version from the original text, with a different structure. ${WORTH}`],
  PARAGRAPH: ["Improve selected paragraph", "Improve only the passage in `paragraph`. Return the whole article with everything else unchanged."],
  INTRO: ["Improve introduction", "Rewrite only the opening so it starts with the reader's concrete problem or a direct answer. Keep the rest unchanged."],
  SIMPLIFY: ["Simplify explanation", "Explain the difficult parts in simpler words without losing accuracy."],
  EXAMPLES: ["Add examples", "Add practical, realistic examples where the text is abstract. Code examples need their verified output."],
  GRAMMAR: ["Correct grammar", "Correct grammar, spelling and formatting only. Do not change meaning, structure or voice."],
  CODE: ["Improve code samples", "For blogs with code. Run every sample that can run, correct mistakes, update old APIs and show the real output."],
  ACCURACY: ["Check the facts", "Check each factual claim against a primary source, for technology the official documentation, and correct what is wrong. List every claim you could not confirm in `concerns`."],
  STRUCTURE: ["Improve structure", "Reorder and re-section the article so that it reads naturally. Do not add filler."],
  SEO: ["Improve SEO", "Improve title, search title, description, headings, tags and internal links for the real search intent. No keyword stuffing."],
  REPETITION: ["Remove repetition", "Remove repeated points, sections and phrases. A shorter article is fine."],
  MERGE_CHECK: ["Suggest a merge", "Compare the article with `similarArticles`. Return DUPLICATE or MERGE with the strongest article in `mergeWith`, or IMPROVED with a draft if it deserves its own page."],
};

const CHOICES = {
  style: { NATURAL: "Natural, one person to another", BEGINNER: "Beginner friendly", PROFESSIONAL: "Professional", CONVERSATIONAL: "Conversational", INTERVIEW: "Interview focused", ADVANCED: "For readers who know the subject", TUTORIAL: "Practical, step by step" },
  language: { ORIGINAL: "The language of the original", ENGLISH: "English", HINDI: "Hindi", HINGLISH: "Hinglish" },
  length: { AUTO: "Automatic", CONCISE: "Concise", STANDARD: "Standard", DETAILED: "Detailed", CUSTOM: "Custom target" },
  audience: { AUTO: "Automatic", BEGINNER: "Beginner", INTERMEDIATE: "Intermediate", ADVANCED: "Advanced", INTERVIEW: "Interview candidate", PROFESSIONAL: "Working professional" },
  visual: { AUTO: "Automatic: only when it helps", NONE: "None", DIAGRAM: "Diagram", TABLE: "Table", ILLUSTRATION: "Illustration" },
};
const FLAGS = {
  keepVoice: ["Preserve original author voice", true],
  examples: ["Include practical examples", true],
  code: ["Include code where the subject needs it", true],
  output: ["Include expected output of code", true],
  references: ["Include references", true],
  readability: ["Improve readability", true],
  seo: ["Improve SEO", true],
  links: ["Suggest internal links", true],
  duplicates: ["Check for duplication", true],
  facts: ["Fact-check content", true],
};

// For new blogs and topic searches.
const BRIEF = {
  language: { ENGLISH: "English", HINDI: "Hindi", HINGLISH: "Hinglish" },
  format: { AUTO: "Whatever suits the subject", GUIDE: "How-to guide", EXPLAINER: "Explainer", STORY: "Personal story", ITINERARY: "Travel plan", OPINION: "Essay or opinion", COMPARISON: "Comparison", INTERVIEW: "Interview" },
  visual: CHOICES.visual,
  timeRange: { ANY: "Any time", YEAR: "The last 12 months", MONTH: "The last month", WEEK: "The last week" },
};
// Subjects a new blog can be filed under. All of them are offered in the site's editor too.
const OPEN_CATEGORIES = ["Travel", "Food", "Cooking", "Family", "Parenting", "Education", "Work", "Career Development", "Sports", "Cricket", "Culture", "Festivals", "Technology", "Science", "Health", "Personal Finance", "Books", "Music", "Nature", "History", "Photography", "Home and Living", "Local Life", "Relationships", "Personal Development", "Personal Essays"];

function cleanOptions(raw = {}) {
  const out = {};
  for (const [k, values] of Object.entries(CHOICES)) out[k] = Object.hasOwn(values, raw?.[k]) ? raw[k] : Object.keys(values)[0];
  const target = Math.round(Number(raw?.lengthTarget));
  if (out.length === "CUSTOM") out.lengthTarget = Number.isFinite(target) ? Math.min(5000, Math.max(200, target)) : 1000;
  for (const [k, [, def]] of Object.entries(FLAGS)) out[k] = typeof raw?.[k] === "boolean" ? raw[k] : def;
  out.note = String(raw?.note ?? "").trim().slice(0, 1500);
  return out;
}

// What the worker reports → the editorial status an admin sees.
const OUTCOMES = {
  IMPROVED: { draft: true, status: "READY_FOR_REVIEW" },
  PARTIAL: { draft: true, status: "NEEDS_ATTENTION" },
  TECHNICAL_REVIEW: { draft: true, status: "TECHNICAL_REVIEW" },
  AUTHOR_CONFIRMATION: { draft: "optional", status: "AUTHOR_APPROVAL_REQUIRED" },
  MERGE: { draft: "optional", status: "MERGE_SUGGESTED" },
  DUPLICATE: { draft: false, status: "DUPLICATE" },
  UNSUITABLE: { draft: false, status: "KEEP_ARCHIVED" },
};
const EDITORIAL_STATUSES = ["NOT_STARTED", "QUEUED", "IN_PROGRESS", "AI_IMPROVED", "READY_FOR_REVIEW", "NEEDS_ATTENTION", "TECHNICAL_REVIEW", "AUTHOR_APPROVAL_REQUIRED", "MERGE_SUGGESTED", "DUPLICATE", "KEEP_ARCHIVED", "FAILED", "APPROVED"];

// Phrases that tell the reader nothing. A draft that contains one is sent back.
const FILLER = [
  /in today['’]s (fast-paced |modern )?(digital )?(world|age|landscape|era)/i, /ever-(evolving|changing) (landscape|world|field)/i,
  /let['’]s (dive|delve)( deep| in|\b)/i, /\bdive deep(er)? into\b/i, /unlock(ing)? the (full )?(power|potential|secrets)/i,
  /whether you(['’]re| are) a (beginner|seasoned|novice|newbie)/i, /\bgame[- ]changer\b/i, /buckle up/i, /embark on (a|this|your) journey/i,
  /\bnestled (in|between|among|amid)\b/i, /\brich tapestry\b/i, /\bhidden gems?\b/i, /\bfeast for the (senses|eyes)\b/i, /\bmemories (that|to) last a lifetime\b/i, /\ba testament to\b/i,
  /in this (comprehensive|ultimate) (guide|article)/i, /take your .{3,30} to the next level/i, /happy coding/i, /look no further/i,
];
// Claims an AI tool cannot have made truthfully. Allowed only when the original has them.
const INVENTED = [
  /\b(at|in) my (company|job|workplace|office|team|last job|previous job)\b/i, /\bwhen i (worked|was working)\b/i, /\bin my experience\b/i,
  /\b(we|i) (once )?(had|faced|hit|ran into) (a|an|this) .{0,40}(in production|outage|incident)\b/i, /\bone of (my|our) (clients?|customers?)\b/i,
  /\bin (my|our) (benchmarks?|tests?|measurements?)\b/i,
  // Experience of any kind, in the three languages of the site.
  /\b(i|we) (visited|travell?ed|stayed|hiked|trekked|cooked|tasted|ate|drove|flew|bought|interviewed|met|spent|grew up|studied|felt)\b/i,
  /\b(on|during) (my|our) (last |first |recent )?(trip|visit|journey|holiday|vacation|trek|stay)\b/i, /\bmy (mother|father|grandmother|grandfather|wife|husband|son|daughter|friend|teacher|colleague|boss)\b/i,
  /\b(maine|hamne|humne) .{0,40}(kiya|dekha|khaya|banaya|liya|bitaya)\b/i, /\b(main|hum) .{0,30}(gaya|gayi|gaye) (tha|thi|the)\b/i,
  /(मैंने|हमने) .{0,40}(किया|देखा|खाया|बनाया|लिया|बिताया|बिताई)/, /(मैं|हम) .{0,40}(गया|गई|गयी|गए) (था|थी|थे)/,
];
// Nobody can check the whole internet, so a proposal must not say it did.
const UNIQUENESS = /\b(no ?one|nobody) (else )?(has|have|is|writes?|covers?)\b|\b(only|first) (article|blog|guide|post|one) (on|in|about|that)\b|\bnot (covered|available|written) anywhere\b|\bnever been (written|covered)\b|\b(completely|100%|totally) unique\b/i;

function checkStyle(html, original = "", action = "IMPROVE") {
  const plain = (s) => s.replace(/<(pre|blockquote)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const text = plain(html);
  const before = original.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const errors = [];
  for (const re of FILLER) { const m = text.match(re); if (m) errors.push(`Filler phrase: "${m[0]}". Say something concrete or remove it.`); }
  for (const re of INVENTED) { const m = text.match(re); if (m && !re.test(before)) errors.push(`Personal claim that is not in the original or in the owner's notes: "${m[0]}".`); }
  const emoji = (t) => (t.match(/\p{Extended_Pictographic}/gu) ?? []).length;
  // Correcting grammar leaves the author's own emojis alone.
  if (emoji(text) > (action === "GRAMMAR" ? Math.max(3, emoji(before)) : 3)) errors.push("Too many emojis. Use none or very few.");
  return errors;
}

// Why a cloud run ended early. `config` needs a person: repeating it changes nothing.
// The others can pass by themselves, so automation tries again after a pause.
const RUN_ERRORS = {
  NO_CONTACT: { config: true, message: "Claude started successfully but could not reach the BloggerSpace backend.", action: "Check the cloud environment's allowed domains and retry this run." },
  LOST_CONTACT: { config: false, message: "Claude stopped answering in the middle of the run.", action: "Your Claude plan limit may be used up. Unfinished blogs are back in the queue. Retry when the limit has reset." },
  EXPIRED: { config: false, message: "The run lasted longer than six hours and its ticket expired.", action: "Unfinished blogs are back in the queue. Retry with a smaller batch." },
  LIMIT: { config: false, message: "Claude refused to start because your plan limit is reached.", action: "Wait for the limit to reset, then retry. No extra usage was bought." },
  CLAUDE_DOWN: { config: false, message: "Claude was temporarily unavailable.", action: "Retry in a few minutes." },
  TOKEN: { config: true, message: "The saved key is not valid any more.", action: "Generate a new token for this cloud task and connect the preset again." },
  TASK_OFF: { config: true, message: "The cloud task is switched off or was changed.", action: "Open the task on claude.ai, switch it on and retry." },
  ACCOUNT: { config: true, message: "Your Claude account has no access to cloud tasks right now.", action: "Check your plan on claude.ai, then retry." },
  TASK_GONE: { config: true, message: "The cloud task no longer exists.", action: "Create it again on claude.ai and connect the preset." },
  ENDED: { config: false, message: "You ended this run.", action: "Unfinished blogs are back in the queue." },
};
const errorForStatus = (status) => ({ 400: "TASK_OFF", 401: "TOKEN", 403: "ACCOUNT", 404: "TASK_GONE", 429: "LIMIT" }[status] ?? "CLAUDE_DOWN");
// Runs recorded before the codes existed.
const errorOf = (run) => (run.errorCode && RUN_ERRORS[run.errorCode] ? run.errorCode : /never reported back/i.test(run.error) ? "NO_CONTACT" : /stopped answering/i.test(run.error) ? "LOST_CONTACT" : "");

module.exports = { BRIEF, OPEN_CATEGORIES, UNIQUENESS, RUN_ERRORS, errorForStatus, errorOf, PRESETS, BILLED_SEPARATELY, ACTIONS, CHOICES, FLAGS, cleanOptions, OUTCOMES, EDITORIAL_STATUSES, checkStyle };
