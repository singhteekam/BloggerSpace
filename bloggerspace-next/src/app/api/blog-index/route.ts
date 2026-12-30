import { fetchHomeBlogs } from "@/lib/api/blogs";
import { getOrThrow } from "@/lib/api/public-fetch";
import { CACHE_TAGS, REVALIDATE } from "@/lib/constants/revalidate";
import type { Blog } from "@/types/blog";

// Reuse the homepage's tagged cache for small catalogues. For larger sites read
// one bounded projection, never a loop through pages of full blog bodies.
export async function GET() {
  try {
    const home = await fetchHomeBlogs();
    const index = home.total > home.blogs.length
      ? await getOrThrow<{ blogs: Blog[]; truncated: boolean }>("/api/blogs/allblogs?view=suggestions",
          { tags: [CACHE_TAGS.BLOG_INDEX], revalidate: REVALIDATE.CONTENT })
      : { blogs: home.blogs, truncated: false };
    const seen = new Set<string>();
    const rows = [];
    for (const b of index.blogs) {
      if (!b.slug || seen.has(b.slug) || !b.title) continue;
      seen.add(b.slug);
      const tags = Array.isArray(b.tags) ? b.tags.filter(t => typeof t === "string") : [];
      rows.push({ slug: b.slug, title: b.title, category: b.category || "", tags, cover: b.cover || undefined });
    }
    return Response.json({ rows, truncated: index.truncated }, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=60", "X-Robots-Tag": "noindex" },
    });
  } catch {
    return Response.json({ error: "Search suggestions unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
