import Link from "@/components/ui/link";
import type { Metadata } from "next";
import { AdSenseScript } from "@/components/ads/adsense-script";
import { fetchHomeBlogs } from "@/lib/api/blogs";
import { fetchRewardProgram } from "@/lib/api/reward-program";
import { CreatorInvite } from "@/components/creator/creator-invite";
import { rewardsOpen } from "@/lib/rewards/program";
import { selectOnce } from "@/lib/blogs/selection";
import { summarise } from "@/lib/blogs/summary";
import { BESIDE, COVER_STORIES, EDITORS_PICKS, FEATURED } from "@/lib/constants/editors-picks";
import { siteConfig } from "@/lib/constants/site";
import type { Blog } from "@/types/blog";
import { RecommendedSection } from "./_sections/recommended-section";
import { CategoriesSection, FeaturedSection, LatestSection, PicksSection } from "./_sections/reader-home";
import { ContinueReading } from "./_sections/continue-reading";
import { CreatorProgram, FeaturedWriters, type Writer } from "./_sections/creator-program";

// Rendered per request, from data that is cached for 5 minutes (REVALIDATE.CONTENT). A page
// stored at build time would come back with old counts each time a new instance starts.
export const dynamic = "force-dynamic";

const shareTitle = `${siteConfig.fullName} — ${siteConfig.tagline}`;
const shareDescription =
  "Discover practical guides, personal stories and fresh perspectives. Read blogs on many subjects, or write about what you know.";

export const metadata: Metadata = {
  title: shareTitle,
  description: shareDescription,
  alternates: { canonical: "/" },
  // Explicit social tags so shared links (WhatsApp/X/LinkedIn) always show the
  // site name + a short description + the generated card — not just a bare link.
  openGraph: {
    title: shareTitle,
    description: shareDescription,
    type: "website",
    url: siteConfig.url,
    siteName: siteConfig.fullName,
  },
  twitter: {
    card: "summary_large_image",
    title: shareTitle,
    description: shareDescription,
  },
};

// The homepage also stands without the list of blogs, so a backend outage hides the lists
// instead of taking the page down. Nothing of this answer is cached.
async function loadEdition() {
  // One lead for the whole day in India, without a timer or another fetch.
  const day = Math.floor((Date.now() + 330 * 60_000) / 86_400_000);
  try {
    const { blogs, total } = await fetchHomeBlogs();
    return { day, blogs: selectOnce().take(blogs, blogs.length), total };
  } catch {
    return { day, blogs: [], total: 0 };
  }
}

export default async function Home() {
  const [{ day, blogs, total }, program] = await Promise.all([loadEdition(), fetchRewardProgram()]);
  const complete = total === blogs.length;
  const publishingOpen = program?.publishingOpen ?? false;
  const bySlug = new Map(blogs.map((b) => [b.slug, b]));
  const { shown, take } = selectOnce();
  const chosen = (list: typeof FEATURED) => list.map((p) => bySlug.get(p.slug)).filter((b): b is Blog => Boolean(b));

  function rotate(list: Blog[]) {
    if (list.length < 2) return list;
    const offset = day % list.length;
    return [...list.slice(offset), ...list.slice(0, offset)];
  }
  const supporting = rotate(chosen(FEATURED));
  const [lead] = rotate(chosen(COVER_STORIES));
  const featured = take([lead ?? supporting[0] ?? blogs[0], ...chosen(BESIDE), ...supporting, ...blogs].filter(Boolean), 4);
  const selected = chosen(EDITORS_PICKS).filter((b) => !shown.has(b.slug));
  const picks = selected.length >= 3 ? take(selected, 4) : [];
  const latest = take(blogs, 4);
  const popular = take(blogs.filter((b) => b.blogViews > 0).sort((a, b) => b.blogViews - a.blogViews), 5);
  const notes = new Map([...COVER_STORIES, ...FEATURED].map((p) => [p.slug, p.note]));
  const counts = new Map<string, number>();
  for (const b of blogs) if (b.category) counts.set(b.category, (counts.get(b.category) ?? 0) + 1);
  // The feed is capped at 50. Never show partial counts as site totals.
  const categories = [...counts].sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({ name, count: complete ? count : undefined }));

  const writers = new Map<string, Writer>();
  for (const { authorDetails: a } of blogs) if (a?.userName) writers.set(a.userName, { handle: a.userName, name: a.fullName, count: (writers.get(a.userName)?.count ?? 0) + 1 });

  const ranked = [...writers.values()].sort((a, b) => b.count - a.count);

  return (
    <main className="pb-14 sm:pb-20">
      {blogs.length > 0 && <AdSenseScript />}
      <h1 className={blogs.length ? "sr-only" : "mx-auto max-w-6xl px-4 pt-12 font-serif text-4xl sm:px-6"}>{siteConfig.fullName}</h1>
      {!blogs.length && (
        <p className="mx-auto max-w-6xl px-4 pt-3 text-muted-foreground sm:px-6">
          The featured blogs are unavailable right now. <Link href="/blogs" className="text-primary underline">Browse all blogs</Link>
        </p>
      )}
      <FeaturedSection blogs={featured.map((b, i) => summarise(b, i ? {} : { note: notes.get(b.slug), intro: 160 }))} />
      <CategoriesSection categories={categories} />
      <ContinueReading known={complete && blogs.length ? blogs.map((b) => b.slug) : null} />
      <LatestSection blogs={latest.map((b) => summarise(b, { note: notes.get(b.slug), intro: 135 }))} popular={popular.map((b) => summarise(b))} />
      <PicksSection picks={picks.map((b) => summarise(b))} />
      <RecommendedSection shown={[...shown]} />
      <FeaturedWriters writers={ranked} counted={complete} />
      <CreatorProgram publishingOpen={publishingOpen} example={ranked[0]?.handle} />
      {program && <CreatorInvite place="home" settings={program.invitation} publishingOpen={publishingOpen} earning={publishingOpen && rewardsOpen(program)} />}
    </main>
  );
}
