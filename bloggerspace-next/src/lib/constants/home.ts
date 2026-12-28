import type { ComponentType } from "react";
import { ShieldCheck, Users, Pencil, MessageSquare, Star, TrendingUp } from "lucide-react";

type IconType = ComponentType<{ size?: number; className?: string }>;

// ── What you can do ──────────────────────────────────────────────────────────
export const ACTION_CARDS: { icon: IconType; title: string; body: string; href: string; cta: string; authRequired: boolean }[] = [
  {
    icon: Pencil,
    title: "Write blogs",
    body: "Anyone can sign up and start writing. Pick any subject you know well, write your draft, and submit it for review.",
    href: "/bloggerspace/newblog",
    cta: "Start writing",
    authRequired: true,
  },
  {
    icon: Users,
    title: "Post in community",
    body: "Share questions, ideas, and discussions with the BloggerSpace community. Engage with fellow writers and readers.",
    href: "/community",
    cta: "Browse community",
    authRequired: false,
  },
  {
    icon: ShieldCheck,
    title: "Become a reviewer",
    body: "Apply to join the reviewer team. Read drafts, leave constructive feedback, and help raise the quality bar for every post.",
    href: "/bloggerspace/apply-reviewer",
    cta: "Apply now",
    authRequired: false,
  },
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

// ── Contact ──────────────────────────────────────────────────────────────────
export const CONTACT_LOOKING_FOR = [
  "Corrections to an article",
  "Bug reports",
  "Feature suggestions",
  "Writing collaborations",
  "Reviewer applications",
];

