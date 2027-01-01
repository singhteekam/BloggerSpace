import type { Tint } from "@/lib/blogs/look";

// ── What you can do ──────────────────────────────────────────────────────────
export const ACTION_CARDS: { art: string; tint: Tint; title: string; body: string; href: string }[] = [
  { art: "keys", tint: "sun", title: "Write a blog", body: "Pick any subject you know well, write your draft, and send it for review.", href: "/bloggerspace/newblog" },
  { art: "chat", tint: "coral", title: "Join a discussion", body: "Ask a question, share an idea, or help another reader with an answer.", href: "/community" },
  { art: "scissors", tint: "sage", title: "Become a reviewer", body: "Read drafts, leave useful feedback, and help every blog get better.", href: "/bloggerspace/apply-reviewer" },
];
