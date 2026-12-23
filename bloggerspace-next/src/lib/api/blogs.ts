import type { Blog, BlogListResponse } from "@/types/blog";
import { api } from "./client";
import { CACHE_TAGS, REVALIDATE } from "@/lib/constants/revalidate";
import { getOrNull, getOrThrow, pathParam } from "./public-fetch";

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

/**
 * Unified filtered listing — handles search, tag, and category filtering through
 * the fetchallblogs endpoint which supports all three + pagination.
 * Use this wherever you need server-side filtered blog results.
 */
export async function fetchFilteredBlogs({
  search,
  tag,
  category,
  page = 1,
}: {
  search?: string;
  tag?: string | string[];
  category?: string | string[];
  page?: number;
}): Promise<BlogListResponse> {
  const params = new URLSearchParams({ page: String(page), limit: String(BLOGS_PER_PAGE) });
  if (search) params.set("search", search.trim());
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

/** null = the article does not exist or is not public (drafts, archived). */
export function fetchBlogBySlug(
  slug: string,
): Promise<{ blog: Blog; alreadyLiked: boolean } | null> {
  const key = pathParam(slug);
  return getOrNull(`/api/blogs/${key}`, {
    revalidate: REVALIDATE.CONTENT,
    tags: [CACHE_TAGS.blog(key)],
  });
}

/**
 * For a slug that fetchBlogBySlug() could not find: the article it was merged
 * into, or null. The backend names it in the body of its 404.
 */
export async function fetchMergedInto(slug: string): Promise<string | null> {
  try {
    const key = pathParam(slug);
    // Not "no-store": that would turn the statically cached article page dynamic.
    const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/api/blogs/${key}`, {
      next: { revalidate: 60, tags: [CACHE_TAGS.blog(key)] },
    });
    if (res.status !== 404) return null;
    const body = (await res.json()) as { redirectTo?: unknown };
    return typeof body.redirectTo === "string" ? body.redirectTo : null;
  } catch {
    return null;
  }
}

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
