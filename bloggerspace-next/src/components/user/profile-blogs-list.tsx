"use client";

import { useState } from "react";
import Link from "@/components/ui/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { BlogRowsSkeleton } from "@/components/blog/blog-skeletons";
import { LoadError, loadFailed } from "@/components/ui/load-error";
import { BlogCover } from "@/components/blog/blog-cover";
import { CategoryName, cardLink } from "@/components/blog/blog-card";
import { Button } from "@/components/ui/button";
import { useDebounce } from "@/hooks/use-debounce";
import { fetchProfileBlogs, type PublicBlog, type ProfileBlogsResponse } from "@/lib/api/user";
import { formatDate } from "@/lib/utils/html";

// Renders an author's published blogs. The FIRST page is passed in from the
// server-rendered profile (so crawlers + first paint see content — SEO intact);
// further pages load on demand via "Load more". A search box runs a server-side
// search across ALL the author's published blogs (not just the loaded ones).
export function ProfileBlogsList({
  username,
  initialBlogs,
  total,
  pageSize,
}: {
  username: string;
  initialBlogs: PublicBlog[];
  total: number;
  pageSize: number;
}) {
  const [search, setSearch] = useState("");
  const q = useDebounce(search.trim(), 400);

  const query = useInfiniteQuery({
    queryKey: ["profileBlogs", username, q],
    queryFn: ({ pageParam }) => fetchProfileBlogs(username, pageParam, q),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
    // Seed the no-search view with the SSR first page so there's no refetch on
    // mount (keeps the server-rendered content; only "Load more"/search hit the API).
    initialData: q
      ? undefined
      : {
          pages: [
            {
              blogs: initialBlogs,
              total,
              page: 1,
              pages: Math.max(1, Math.ceil(total / pageSize)),
            } as ProfileBlogsResponse,
          ],
          pageParams: [1],
        },
    staleTime: 60 * 1000,
  });
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = query;

  const blogs = data?.pages.flatMap((p) => p.blogs) ?? [];
  const matchTotal = data?.pages[0]?.total ?? 0;

  return (
    <>
      {/* Search across all of this author's published blogs */}
      <div className="relative mb-2 max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search this author's blogs…"
          className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-9 py-2 text-sm outline-none focus:ring-2 focus:ring-ring focus:border-transparent placeholder:text-muted-foreground"
        />
        {search && (
          <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="size-3.5" />
          </button>
        )}
      </div>

      {loadFailed(query) ? (
        <LoadError query={query} what="these blogs" />
      ) : isLoading ? (
        <BlogRowsSkeleton cover="w-24 sm:w-44" />
      ) : blogs.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {q ? `No blogs match "${q}".` : "No published blogs yet."}
        </p>
      ) : (
        <>
          <div>
            {blogs.map((blog, i) => (
              <article key={`${blog._id}-${i}`} className="group relative flex items-start gap-4 border-b border-border py-5 sm:gap-6">
                <BlogCover blog={blog} className="aspect-square w-24 shrink-0 rounded-lg sm:aspect-[16/10] sm:w-44" />
                <div className="min-w-0">
                  {blog.category && <CategoryName name={blog.category} />}
                  <h3 className="mt-0.5 line-clamp-3 text-pretty font-serif text-lg font-semibold leading-snug tracking-[-0.012em] sm:text-xl">
                    <Link href={`/blogs/${blog.slug}`} className={cardLink}>{blog.title}</Link>
                  </h3>
                  <p className="mt-1.5 text-[0.8125rem] leading-5 text-muted-foreground">
                    {[
                      blog.lastUpdatedAt && formatDate(blog.lastUpdatedAt),
                      (blog.blogViews ?? 0) > 0 && `${blog.blogViews.toLocaleString()} ${blog.blogViews === 1 ? "view" : "views"}`,
                      (blog.blogLikes?.length ?? 0) > 0 && `${blog.blogLikes.length} ${blog.blogLikes.length === 1 ? "like" : "likes"}`,
                      (blog.blogScore ?? 0) > 0 && `Score ${blog.blogScore}`,
                    ].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </article>
            ))}
          </div>

          <div className="mt-6 flex flex-col items-center gap-2">
            {hasNextPage && (
              <Button variant="outline" onClick={() => fetchNextPage()} className="gap-1.5" busy={isFetchingNextPage} busyLabel="Loading…">
                Load more ({(matchTotal - blogs.length).toLocaleString()} more)
              </Button>
            )}
            <span className="text-xs text-muted-foreground">
              {blogs.length} of {matchTotal.toLocaleString()}{q && " matching"}
            </span>
          </div>
        </>
      )}
    </>
  );
}
