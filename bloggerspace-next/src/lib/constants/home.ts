import type { Tint } from "@/lib/blogs/look";
import type { ComponentType } from "react";
import { MessageSquare, Star, TrendingUp } from "lucide-react";

type IconType = ComponentType<{ size?: number; className?: string }>;

// ── What you can do ──────────────────────────────────────────────────────────
export const ACTION_CARDS: { art: string; tint: Tint; title: string; body: string; href: string }[] = [
  { art: "keys", tint: "sun", title: "Write a blog", body: "Pick any subject you know well, write your draft, and send it for review.", href: "/bloggerspace/newblog" },
  { art: "chat", tint: "coral", title: "Join a discussion", body: "Ask a question, share an idea, or help another reader with an answer.", href: "/community" },
  { art: "scissors", tint: "sage", title: "Become a reviewer", body: "Read drafts, leave useful feedback, and help every blog get better.", href: "/bloggerspace/apply-reviewer" },
];

// ── Gems section ─────────────────────────────────────────────────────────────
export const WRITER_BULLETS = [
  "Submit a draft for editorial review",
  "Gems land on your profile when your blog goes live",
  "Admin rates each published blog 0–10 for quality",
  "Scores accumulate into your public Creator Score",
];

export const REVIEWER_BULLETS = [
  "Get assigned blog drafts to review",
  "Leave structured feedback and help authors improve",
  "Earn gems when the blog you reviewed publishes",
  "Admin rates your review quality 0–10 per review",
];

export const SCORE_BREAKDOWN_CARDS: { icon: IconType; iconClassName: string; bg: string; title: string; body: string }[] = [
  {
    icon: Star,
    iconClassName: "size-5 fill-warning text-warning",
    bg: "bg-warning/10",
    title: "Blog quality score",
    body: "Each published blog can receive a 0–10 score from the admin team, reflecting depth, clarity, and originality.",
  },
  {
    icon: TrendingUp,
    iconClassName: "size-5 text-warning",
    bg: "bg-warning/10",
    title: "Creator Score",
    body: "The running total of all your blog scores — every great post adds to it. Shown prominently on your public profile.",
  },
  {
    icon: MessageSquare,
    iconClassName: "size-5 text-info",
    bg: "bg-info/10",
    title: "Reviewer Score",
    body: "Your average review rating across all scored reviews. A high score signals trustworthy, constructive feedback.",
  },
];

