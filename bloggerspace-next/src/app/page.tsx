import type { Metadata } from "next";
import { AdSenseScript } from "@/components/ads/adsense-script";
import { fetchHomeBlogs } from "@/lib/api/blogs";
import { summarise } from "@/lib/blogs/summary";
import { EDITORS_PICKS, FEATURED } from "@/lib/constants/editors-picks";
import { siteConfig } from "@/lib/constants/site";
import type { Blog } from "@/types/blog";
import { RecommendedSection } from "./_sections/recommended-section";
import { CategoriesSection, FeaturedSection, HomeHero, LatestSection, PopularSection, WriteBand } from "./_sections/reader-home";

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
  // Each blog appears once on the page, so every section has something new.
  const shown = new Set<string>();
  const take = (list: Blog[]) => { list.forEach((b) => shown.add(b.slug)); return list; };
  const fresh = (list: Blog[], n: number) => take(list.filter((b) => !shown.has(b.slug)).slice(0, n));
  const chosen = (list: typeof FEATURED) => list.map((p) => bySlug.get(p.slug)).filter((b): b is Blog => Boolean(b));

  const featured = take(chosen(FEATURED));
  if (!featured.length) fresh(blogs, 1).forEach((b) => featured.push(b)); // none of them is public: lead with the newest
  const picks = fresh(chosen(EDITORS_PICKS), 4);
  const latest = fresh(blogs, 6);
  const popular = fresh([...blogs].filter((b) => b.blogViews).sort((a, b) => (b.blogViews ?? 0) - (a.blogViews ?? 0)), 5);

  const notes = new Map(FEATURED.map((p) => [p.slug, p.note]));
  const counts = new Map<string, number>();
  for (const b of blogs) if (b.category) counts.set(b.category, (counts.get(b.category) ?? 0) + 1);
  const categories = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

  return (
    <main>
      {blogs.length > 0 && <AdSenseScript />}
      <HomeHero />
      <CategoriesSection categories={categories} />
      <FeaturedSection blogs={featured.map((b) => summarise(b, { note: notes.get(b.slug), intro: 160 }))} />
      <LatestSection blogs={latest.map((b) => summarise(b))} />
      <PopularSection popular={popular.map((b) => summarise(b))} picks={picks.map((b) => summarise(b))} />
      <RecommendedSection shown={[...shown]} />
      <WriteBand />
    </main>
  );
}
