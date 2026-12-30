"use client";

import Link from "@/components/ui/link";
import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2, Search, X } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { useDebounce } from "@/hooks/use-debounce";
import { userApi } from "@/lib/api/user";
import { Button } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
import { BlogCover } from "@/components/blog/blog-cover";
import { CategoryName } from "@/components/blog/blog-card";
import { cn } from "@/lib/utils/cn";
import { Skeleton } from "@/components/ui/skeleton";
import { BlogRowsSkeleton } from "@/components/blog/blog-skeletons";
import { LoadError, loadFailed } from "@/components/ui/load-error";

export default function SavedBlogsPage() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const q = useDebounce(search.trim(), 400);

  // Server-side search + "load more": filters across ALL the user's saved
  // blogs (not just the loaded page), then loads pages on demand.
  const query = useInfiniteQuery({
    queryKey: ["savedblogs", user?._id, q],
    queryFn: ({ pageParam }) =>
      userApi.getSavedBlogs(user!._id, { page: pageParam, search: q }).then((r) => r.data),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
    enabled: !!user,
  });
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = query;

  const saved = data?.pages.flatMap((p) => p.blogs) ?? [];
  const total = data?.pages[0]?.total ?? 0;

  const remove = useMutation({
    mutationFn: (slug: string) => userApi.removeFromSaved(slug, user!._id),
    onSuccess: () => {
      toast.success("Removed from saved blogs.");
      // Refetch loaded pages so the list + total stay accurate.
      qc.invalidateQueries({ queryKey: ["savedblogs", user?._id] });
    },
    onError: (err) => {
      const msg = isAxiosError(err) ? (err.response?.data?.message ?? "Failed to remove.") : "Error.";
      toast.error(msg);
    },
  });

  // A new search keeps the heading and the box; only the list below waits.
  if (authLoading || (isLoading && !q)) return <SavedSkeleton />;
  if (!user) return null;

  // Show the search box once there's anything to search (or an active query).
  const showSearch = saved.length > 0 || q.length > 0;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <PageHeader className="mb-7" title="Saved Blogs" />

      {showSearch && (
        <div className="relative mb-5 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search saved blogs by title or category…"
            className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-9 py-2 text-sm outline-none focus:ring-2 focus:ring-ring focus:border-transparent placeholder:text-muted-foreground"
          />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}

      {loadFailed(query) ? (
        <LoadError query={query} what="your saved blogs" />
      ) : isLoading ? (
        <BlogRowsSkeleton rows={4} />
      ) : saved.length === 0 ? (
        <EmptyState
          art="shelf"
          title={q ? "No matching saved blogs" : "Nothing saved yet"}
          text={q ? `No saved blogs match "${q}".` : "Save a blog while reading and it will wait for you here."}
          action={!q && <Button asChild><Link href="/blogs">Explore Blogs</Link></Button>}
        />
      ) : (
        <div>
          <p className="border-b border-border pb-3 text-sm text-muted-foreground">
            {total.toLocaleString()} saved {total === 1 ? "blog" : "blogs"}
            {q && " matching"}
          </p>
          {saved.map((blog) => (
            <div
              key={blog.slug}
              className="group flex items-center gap-4 border-b border-border py-4 sm:gap-5"
            >
              <BlogCover blog={blog} className={cn("aspect-square w-20 shrink-0 rounded-lg sm:aspect-[16/10] sm:w-36", blog.available === false && "opacity-40 grayscale")} />
              <div className="min-w-0 flex-1">
                <CategoryName name={blog.category} />
                {blog.available === false ? (
                  <>
                    <p className="font-serif text-lg font-semibold leading-snug text-muted-foreground line-clamp-2">{blog.title}</p>
                    <p className="text-xs text-muted-foreground">This blog is no longer available.</p>
                  </>
                ) : (
                  <Link
                    href={`/blogs/${blog.slug}`}
                    className="font-serif text-lg font-semibold leading-snug tracking-[-0.01em] underline-offset-4 hover:underline line-clamp-3"
                  >
                    {blog.title}
                  </Link>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {blog.available !== false && (
                  <Button asChild variant="outline" size="sm" className="max-sm:hidden">
                    <Link href={`/blogs/${blog.slug}`}>Read</Link>
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-10 text-muted-foreground hover:text-destructive"
                  // Scope the spinner to the row actually being removed — `isPending`
                  // alone is shared, so every button would spin on a single click.
                  disabled={remove.isPending && remove.variables === blog.slug}
                  onClick={() => remove.mutate(blog.slug)}
                  aria-label="Remove from saved"
                >
                  {remove.isPending && remove.variables === blog.slug ? (
                    <Spinner className="size-3.5" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                </Button>
              </div>
            </div>
          ))}

          <div className="mt-5 flex flex-col items-center gap-2">
            {hasNextPage && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
               
                onClick={() => fetchNextPage()}
 busy={isFetchingNextPage} busyLabel="Loading…">
                Load more ({(total - saved.length).toLocaleString()} more)
              </Button>
            )}
            <span className="text-xs text-muted-foreground">
              {saved.length} of {total.toLocaleString()}
            </span>
          </div>
        </div>
      )}
    </main>
  );
}

function SavedSkeleton() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12" aria-busy="true">
      <span role="status" className="sr-only">Loading</span>
      <Skeleton className="mb-8 h-9 w-44" />
      <BlogRowsSkeleton rows={4} />
    </div>
  );
}
