"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { BlogCard } from "@/components/blog/blog-card";
import { BlogCardSkeleton } from "@/components/blog/blog-skeletons";
import { Button } from "@/components/ui/button";
import { BLOGS_PER_PAGE } from "@/lib/api/blogs";
import { plainSummary, type BlogSummary } from "@/lib/blogs/plain-summary";
import type { Blog } from "@/types/blog";

const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:5000";
// Must equal the size of the server-rendered first page, or "page 2" skips blogs.
const LIMIT = BLOGS_PER_PAGE;

/** null: the request failed, which is not the same as reaching the end. */
async function fetchPage(url: string): Promise<{ blogs: BlogSummary[]; hasMore: boolean } | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const blogs: Blog[] = data.blogs ?? [];
    const pages: number = data.pages ?? data.totalPages ?? 0;
    const currentPage: number = data.page ?? data.currentPage ?? 1;
    return { blogs: blogs.map(plainSummary), hasMore: currentPage < pages };
  } catch {
    return null;
  }
}

/**
 * Client component that renders an initial set of blog cards and automatically
 * loads more as the user scrolls to the bottom via IntersectionObserver.
 *
 * Pass `buildUrl(page)` to control which endpoint/params are used for subsequent pages.
 */
export function InfiniteBlogGrid({
  initialBlogs,
  initialHasMore,
  buildUrl,
}: {
  initialBlogs: BlogSummary[];
  initialHasMore: boolean;
  /** Called with the NEXT page number (2, 3, …) to build the fetch URL */
  buildUrl: (page: number) => string;
}) {
  const [blogs, setBlogs] = useState(initialBlogs);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  // Prevent double-firing while a fetch is in-flight
  const fetchingRef = useRef(false);

  const loadMore = useCallback(async (retry = false) => {
    // After a failure only the button asks again.
    if (fetchingRef.current || !hasMore || (failed && !retry)) return;
    setFailed(false);
    fetchingRef.current = true;
    setLoading(true);
    const nextPage = page + 1;
    const next = await fetchPage(buildUrl(nextPage));
    if (next) {
      setBlogs((prev) => [...prev, ...next.blogs]);
      setPage(nextPage);
      setHasMore(next.hasMore);
    } else setFailed(true);
    setLoading(false);
    fetchingRef.current = false;
  }, [hasMore, page, buildUrl, failed]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) loadMore(); },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore]);

  return (
    <>
      <div className="grid grid-cols-1 gap-x-7 gap-y-5 sm:grid-cols-2 sm:gap-y-10 lg:grid-cols-3">
        {blogs.map((blog) => (
          <BlogCard key={blog.id} blog={blog} views compact />
        ))}
        {loading && [0, 1, 2].map((i) => <BlogCardSkeleton key={i} />)}
      </div>

      {/* Sentinel — triggers next load when it enters the viewport */}
      <div ref={sentinelRef} className="mt-10 flex h-12 items-center justify-center">
        {loading && <span role="status" className="sr-only">Loading more blogs</span>}
        {failed && !loading && (
          <p role="alert" className="flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground">
            More blogs could not be loaded.
            <Button size="sm" variant="outline" onClick={() => void loadMore(true)}>Retry</Button>
          </p>
        )}
        {!loading && !hasMore && blogs.length > 0 && (
          <p className="text-xs text-muted-foreground">You&apos;ve reached the end.</p>
        )}
      </div>
    </>
  );
}

// ─── Pre-built URL factories ──────────────────────────────────────────────────

export function adminPublishedUrl(page: number) {
  return `${BASE}/api/blogs/adminpublished?page=${page}&limit=${LIMIT}&view=card`;
}
