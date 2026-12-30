import { cache } from "react";
import type { Blog, BlogListResponse } from "@/types/blog";
import { api } from "./client";
import { CACHE_TAGS, REVALIDATE } from "@/lib/constants/revalidate";
import { getWithMissing, getOrThrow, pathParam } from "./public-fetch";

export type RecommendedResponse = { personalized: boolean; blogs: Blog[] };

/** Client-side: personalized recommendations (or trending fallback). */
export async function fetchRecommendedBlogs(userId?: string): Promise<RecommendedResponse> {
  const res = await api.get<RecommendedResponse>("/api/blogs/recommended", {
    params: userId ? { userId } : {},
  });
  return res.data;
}
export const BLOGS_PER_PAGE = 6;

const INDEX_CACHE = { revalidate: REVALIDATE.CONTENT, tags: [CACHE_TAGS.BLOG_INDEX] };
const LISTS_CACHE = { revalidate: REVALIDATE.CONTENT, tags: [CACHE_TAGS.BLOG_LISTS] };

// ── Page data ────────────────────────────────────────────────────────────────
// These throw when the backend is unavailable. The page must not present an
// outage as an empty listing or a missing article.

export function fetchBlogs(page = 1): Promise<BlogListResponse> {
  return getOrThrow<BlogListResponse>(
    `/api/blogs/allblogs?page=${page}&limit=${BLOGS_PER_PAGE}`,
    INDEX_CACHE,
  );
}

/** The 50 newest articles, enough for every list on the homepage. Shares the index cache. */
export function fetchHomeBlogs(): Promise<BlogListResponse> {
  return getOrThrow<BlogListResponse>("/api/blogs/allblogs?page=1&limit=50", INDEX_CACHE);
}

/**
 * Unified filtered listing — handles search, tag, and category filtering through
 * the fetchallblogs endpoint which supports all three + pagination.
 * Use this wherever you need server-side filtered blog results.
 */
export async function fetchFilteredBlogs({
  search,
  titleOnly,
  tag,
  category,
  page = 1,
}: {
  search?: string;
  titleOnly?: boolean;
  tag?: string | string[];
  category?: string | string[];
  page?: number;
}): Promise<BlogListResponse> {
  const params = new URLSearchParams({ page: String(page), limit: String(BLOGS_PER_PAGE) });
  // fetchallblogs uses a regex for title search. Readers type literal text,
  // including punctuation in names such as React.js and C++.
  if (search && !titleOnly) {
    params.set("scope", "all");
    params.set("search", search.trim());
  } else if (search) params.set("search", search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const tagValue = Array.isArray(tag) ? tag.join(",") : tag;
  const catValue = Array.isArray(category) ? category.join(",") : category;
  if (tagValue) params.set("tag", tagValue);
  if (catValue) params.set("category", catValue);
  const data = await getOrThrow<{
    blogs?: Blog[];
    totalCount?: number;
    currentPage?: number;
    totalPages?: number;
  }>(`/api/blogs/fetchallblogs?${params}`, { noStore: true });
  return {
    blogs: data.blogs ?? [],
    total: data.totalCount ?? 0,
    page: data.currentPage ?? page,
    pages: data.totalPages ?? 0,
  };
}

/**
 * An article, or the article it was merged into, or neither. The title, the page and the
 * redirect of one visit share a single request.
 */
export const lookupBlog = cache(async (slug: string): Promise<{ blog?: Blog; redirectTo?: string }> => {
  const key = pathParam(slug);
  const { data, missing } = await getWithMissing<{ blog: Blog }, { redirectTo?: unknown }>(`/api/blogs/${key}`, { revalidate: REVALIDATE.CONTENT, tags: [CACHE_TAGS.blog(key)] });
  if (data) return { blog: data.blog };
  return typeof missing?.redirectTo === "string" ? { redirectTo: missing.redirectTo } : {};
});

export function fetchAdminPublishedBlogs(page = 1): Promise<BlogListResponse> {
  return getOrThrow<BlogListResponse>(
    `/api/blogs/adminpublished?page=${page}&limit=${BLOGS_PER_PAGE}`,
    INDEX_CACHE,
  );
}

// ── Extras ───────────────────────────────────────────────────────────────────
// Secondary blocks: the page is still correct without them, so failures are empty.

export async function fetchRelatedBlogs(blogId: number): Promise<Blog[]> {
  return toList(getOrThrow<Blog[] | { blogs?: Blog[] }>(`/api/blogs/${blogId}/related`, LISTS_CACHE));
}

export async function fetchTopBlogs(): Promise<Blog[]> {
  return toList(getOrThrow<Blog[] | { blogs?: Blog[] }>("/api/blogs/topviewedblogs", LISTS_CACHE));
}

export async function fetchDistinctCategories(): Promise<string[]> {
  try {
    const data = await getOrThrow<{ categories?: string[] }>("/api/blogs/categories", INDEX_CACHE);
    return data.categories ?? [];
  } catch {
    return [];
  }
}

export async function fetchDistinctTags(): Promise<string[]> {
  try {
    const data = await getOrThrow<{ tags?: string[] }>("/api/blogs/tags", INDEX_CACHE);
    return data.tags ?? [];
  } catch {
    return [];
  }
}

/** Total community discussions, or 0 when it cannot be read (the stat is then hidden). */
export async function fetchCommunityPostCount(): Promise<number> {
  try {
    const data = await getOrThrow<{ total?: number }>(
      "/api/community/communityposts?page=1&limit=1",
      { revalidate: REVALIDATE.CONTENT },
    );
    return data.total ?? 0;
  } catch {
    return 0;
  }
}

async function toList(request: Promise<Blog[] | { blogs?: Blog[] }>): Promise<Blog[]> {
  try {
    const data = await request;
    return Array.isArray(data) ? data : (data.blogs ?? []);
  } catch {
    return [];
  }
}
