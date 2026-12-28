import type { Metadata } from "next";
import { AdSenseScript } from "@/components/ads/adsense-script";
import { fetchHomeBlogs } from "@/lib/api/blogs";
import { summarise } from "@/lib/articles/summary";
import { EDITORS_PICKS } from "@/lib/constants/editors-picks";
import { siteConfig } from "@/lib/constants/site";
import type { Blog } from "@/types/blog";
import { RecommendedSection } from "./_sections/recommended-section";
import { HomeIntro, LatestSection, PicksSection, PopularSection, WriteStrip } from "./_sections/reader-home";

// Rendered per request, from data that is cached for 5 minutes (REVALIDATE.CONTENT). A page
// stored at build time would come back with old counts each time a new instance starts.
export const dynamic = "force-dynamic";

const shareTitle = `${siteConfig.fullName} — ${siteConfig.tagline}`;
const shareDescription =
  "Share what you've learned, where you've been, or how you solved a problem. Write about any subject you know well.";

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

// The homepage also stands without the article list, so a backend outage hides the lists
// instead of taking the page down. Nothing of this answer is cached.
async function loadBlogs(): Promise<Blog[]> {
  try {
    return (await fetchHomeBlogs()).blogs;
  } catch {
    return [];
  }
}

export default async function Home() {
  // One request holds everything on this page. Lists are made here, not in the database.
  const blogs = await loadBlogs();
  const bySlug = new Map(blogs.map((b) => [b.slug, b]));
  const picks = EDITORS_PICKS.map((slug) => bySlug.get(slug)).filter((b): b is Blog => Boolean(b));
  if (!picks.length && blogs[0]) picks.push(blogs[0]); // no pick is public: lead with the newest
  // An article appears once on the page, except in the list of the most read ones.
  const shown = new Set(picks.map((b) => b.slug));
  const latest = blogs.filter((b) => !shown.has(b.slug)).slice(0, 6);
  const popular = [...blogs].sort((a, b) => (b.blogViews ?? 0) - (a.blogViews ?? 0)).slice(0, 5);
  const counts = new Map<string, number>();
  for (const b of blogs) if (b.category) counts.set(b.category, (counts.get(b.category) ?? 0) + 1);
  const topics = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8);

  return (
    <main>
      {blogs.length > 0 && <AdSenseScript />}
      <HomeIntro />
      <PicksSection picks={picks.map((b, i) => summarise(b, i ? 0 : 320))} />
      <LatestSection articles={latest.map((b) => summarise(b, 150))} />
      <PopularSection popular={popular.map((b) => summarise(b))} topics={topics} />
      <RecommendedSection shown={[...picks, ...latest, ...popular].map((b) => b.slug)} />
      <WriteStrip />
    </main>
  );
}
