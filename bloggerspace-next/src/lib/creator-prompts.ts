// The question at the end of a blog, chosen from its category, tags and title. Fixed texts.
const PROMPTS: [RegExp, string][] = [
  [/interview/i, "Recently attended an interview? Help someone prepare."],
  [/\breact(\.?js)?\b/i, "Solved a tricky React problem? Share your solution."],
  [/travel|trip|trek|destination/i, "Discovered a destination worth sharing?"],
  [/food|recipe|cook/i, "Have a recipe people keep asking you about?"],
  [/career|\bjobs?\b|hiring|resume/i, "Share a career lesson you wish you knew earlier."],
];
export const GENERIC_PROMPT = "Have something worth sharing? Write your first blog.";

export function creatorPrompt({ category = "", tags = [], title = "" }: { category?: string; tags?: string[]; title?: string }) {
  for (const text of [category, tags.join(" "), title]) {
    const hit = PROMPTS.find(([words]) => words.test(text));
    if (hit) return hit[1];
  }
  return GENERIC_PROMPT;
}
