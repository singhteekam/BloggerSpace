import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/constants/site";
import { developer } from "@/lib/constants/developer";
import { CACHE_TAGS, REVALIDATE } from "@/lib/constants/revalidate";
import { getOrThrow } from "@/lib/api/public-fetch";
import { fetchAdminPublishedBlogs } from "@/lib/api/blogs";
import { fetchApprovedReviews } from "@/lib/api/reviews";

const BASE = siteConfig.url;

// Not stored at build time: every new instance would start with that old list.
export const dynamic = "force-dynamic";

// Content and information pages only. Sign-in, sign-up, application forms and every
// private area are left out: they are not pages a searcher should land on for content.
const STATIC_ROUTES: MetadataRoute.Sitemap = [
  { url: BASE,                          changeFrequency: "daily",   priority: 1.0 },
  { url: `${BASE}/blogs`,               changeFrequency: "hourly",  priority: 0.9 },
  { url: `${BASE}/community`,           changeFrequency: "hourly",  priority: 0.8 },
  { url: `${BASE}/about`,               changeFrequency: "monthly", priority: 0.6 },
  { url: `${BASE}/guidelines`,          changeFrequency: "monthly", priority: 0.5 },
  ...(developer ? [{ url: `${BASE}/aboutdeveloper`, changeFrequency: "monthly" as const, priority: 0.5 }] : []),
  { url: `${BASE}/contact`,             changeFrequency: "yearly",  priority: 0.5 },
  { url: `${BASE}/privacypolicy`,       changeFrequency: "yearly",  priority: 0.3 },
  { url: `${BASE}/termsandconditions`,  changeFrequency: "yearly",  priority: 0.3 },
];

const CACHE = { revalidate: REVALIDATE.SITEMAP, tags: [CACHE_TAGS.BLOG_INDEX] };

// A backend outage is an error (5xx), so crawlers keep the list they have. An answer without
// articles would tell them that everything is gone.
async function list<T>(path: string): Promise<T[]> {
  const data = await getOrThrow<T[]>(path, CACHE);
  return Array.isArray(data) ? data : [];
}

async function fetchAllBlogSlugs(): Promise<{ slug: string; lastModified?: Date }[]> {
  const blogs = await list<{ slug: string; lastUpdatedAt?: string }>("/api/blogs/sitemap");
  return blogs.map((b) => ({
    slug: b.slug,
    lastModified: b.lastUpdatedAt ? new Date(b.lastUpdatedAt) : undefined,
  }));
}

async function fetchAllAuthorUsernames(): Promise<string[]> {
  const authors = await list<{ userName: string }>("/api/blogs/authors/sitemap");
  return authors.map((a) => a.userName).filter(Boolean);
}

async function fetchAllCommunityPostSlugs(): Promise<{ id: string; slug: string }[]> {
  const posts = await list<{ communityPostId: string; communityPostSlug: string }>(
    "/api/community/sitemap",
  );
  return posts
    .filter((p) => p.communityPostId && p.communityPostSlug)
    .map((p) => ({ id: p.communityPostId, slug: p.communityPostSlug }));
}

// /adminblogs is a 404 while the list is empty, so it is listed only when it has articles.
async function hasAdminArticles(): Promise<boolean> {
  return (await fetchAdminPublishedBlogs(1)).blogs.length > 0;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [blogSlugs, communityPosts, authorUsernames, adminArticles, reviews] = await Promise.all([
    fetchAllBlogSlugs(),
    fetchAllCommunityPostSlugs(),
    fetchAllAuthorUsernames(),
    hasAdminArticles(),
    fetchApprovedReviews(1, 9),
  ]);

  const blogEntries: MetadataRoute.Sitemap = blogSlugs.map(({ slug, lastModified }) => ({
    url: `${BASE}/blogs/${slug}`,
    changeFrequency: "weekly",
    priority: 0.7,
    ...(lastModified ? { lastModified } : {}),
  }));

  const communityEntries: MetadataRoute.Sitemap = communityPosts.map(({ id, slug }) => ({
    // Actual route is /community/[communityPostId]/[communityPostSlug] — no "/post/".
    url: `${BASE}/community/${id}/${slug}`,
    changeFrequency: "weekly",
    priority: 0.6,
  }));

  // Public author profiles (only users who have published blogs).
  const profileEntries: MetadataRoute.Sitemap = authorUsernames.map((userName) => ({
    url: `${BASE}/user/${userName}`,
    changeFrequency: "weekly",
    priority: 0.5,
  }));

  const adminEntry: MetadataRoute.Sitemap = adminArticles ? [{ url: `${BASE}/adminblogs`, changeFrequency: "daily", priority: 0.8 }] : [];
  // The reviews page is noindex until it has a review.
  const reviewsEntry: MetadataRoute.Sitemap = reviews.total > 0 ? [{ url: `${BASE}/reviews`, changeFrequency: "weekly", priority: 0.6 }] : [];

  return [...STATIC_ROUTES, ...adminEntry, ...reviewsEntry, ...blogEntries, ...communityEntries, ...profileEntries];
}
