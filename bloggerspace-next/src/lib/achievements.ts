import { Award, CalendarCheck, PenLine, ShieldCheck, type LucideIcon } from "lucide-react";
import { BESIDE, COVER_STORIES, FEATURED } from "@/lib/constants/editors-picks";
import type { PublicProfile } from "@/lib/api/user";

export type Achievement = { id: string; title: string; reason: string; icon: LucideIcon };

const PICKED = new Set([...COVER_STORIES, ...FEATURED, ...BESIDE].map((p) => p.slug));

/** Only what the public profile already proves. Nothing is stored and nobody is ranked. */
export function achievements(p: Pick<PublicProfile, "blogs" | "blogsTotal" | "reviewerScoreAvg" | "reviewerScoreCount">): Achievement[] {
  const out: Achievement[] = [];
  // The newest blogs are enough: more of them could only add months.
  const months = new Set(p.blogs.map((b) => String(b.createdAt ?? "").slice(0, 7)).filter((m) => m.length === 7)).size;
  if (p.blogs.some((b) => PICKED.has(b.slug))) out.push({ id: "featured", title: "Featured Writer", reason: "An editor chose one of these blogs", icon: Award });
  if (months >= 3) out.push({ id: "consistent", title: "Consistent Contributor", reason: `Published blogs from ${months} different months`, icon: CalendarCheck });
  if ((p.reviewerScoreCount ?? 0) >= 3 && (p.reviewerScoreAvg ?? 0) >= 7) out.push({ id: "reviewer", title: "Helpful Reviewer", reason: `${p.reviewerScoreCount} rated reviews, ${p.reviewerScoreAvg} out of 10 on average`, icon: ShieldCheck });
  if ((p.blogsTotal ?? p.blogs.length) >= 1) out.push({ id: "first", title: "First Published Blog", reason: "Passed the review and went live", icon: PenLine });
  return out;
}
