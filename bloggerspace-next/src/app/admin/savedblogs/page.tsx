"use client";

import Link from "@/components/ui/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Trash2, ArrowRight } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { useRequireAdmin } from "@/hooks/use-require-admin";
import { adminApi } from "@/lib/api/admin";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError, loadFailed } from "@/components/ui/load-error";

export default function AdminSavedBlogsPage() {
  const { user, isLoading: authLoading } = useRequireAdmin();
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ["admin-savedblogs", user?._id],
    queryFn: () => adminApi.getAdminSavedBlogs(user!._id).then((r) => r.data),
    enabled: !!user,
  });
  const { data: saved = [], isLoading } = query;

  const remove = useMutation({
    mutationFn: (slug: string) => adminApi.removeAdminSavedBlog(user!._id, slug),
    onSuccess: (_, slug) => {
      toast.success("Removed from saved blogs.");
      qc.setQueryData<typeof saved>(["admin-savedblogs", user?._id], (prev) =>
        prev?.filter((b) => b.slug !== slug) ?? [],
      );
    },
    onError: (err) => {
      const msg = isAxiosError(err) ? (err.response?.data?.message ?? "Failed to remove.") : "Error.";
      toast.error(msg);
    },
  });

  if (authLoading || isLoading) return <SavedSkeleton />;
  if (!user) return null;
  if (loadFailed(query)) return <main className="mx-auto max-w-4xl px-4 py-10"><LoadError query={query} what="your saved blogs" /></main>;

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <div className="mb-8 flex items-center gap-3">
        <Bookmark className="size-6 text-primary" />
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Saved blogs</h1>
      </div>

      {saved.length === 0 ? (
        <div className="flex flex-col items-center gap-4 py-24 text-center">
          <div className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Bookmark className="size-6" />
          </div>
          <h2 className="font-serif text-xl font-semibold">Nothing saved yet</h2>
          <p className="max-w-xs text-sm text-muted-foreground">
            Bookmark blogs while reading and they&apos;ll appear here.
          </p>
          <Button asChild variant="outline">
            <Link href="/blogs">
              Browse blogs
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="mb-4 text-sm text-muted-foreground">
            {saved.length} saved {saved.length === 1 ? "post" : "posts"}
          </p>
          {saved.map((blog) => (
            <div
              key={blog.slug}
              className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-4"
            >
              <div className="min-w-0 flex-1">
                <div className="mb-1">
                  <Badge variant="secondary" className="text-xs">{blog.category}</Badge>
                </div>
                {blog.available === false ? (
                  <>
                    <p className="font-medium text-muted-foreground line-clamp-1">{blog.title}</p>
                    <p className="text-xs text-muted-foreground">This blog is no longer available.</p>
                  </>
                ) : (
                  <Link
                    href={`/blogs/${blog.slug}`}
                    className="font-medium text-foreground hover:text-primary transition-colors line-clamp-1"
                  >
                    {blog.title}
                  </Link>
                )}
                {blog.tags?.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {blog.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {blog.available !== false && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/blogs/${blog.slug}`}>Read</Link>
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8 text-muted-foreground hover:text-destructive"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(blog.slug)}
                  aria-label="Remove from saved"
                >
                  {remove.isPending ? (
                    <Spinner className="size-3.5" />
                  ) : (
                    <Trash2 className="size-3.5" />
                  )}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

function SavedSkeleton() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-12" aria-busy="true">
      <span role="status" className="sr-only">Loading</span>
      <Skeleton className="mb-8 h-9 w-44" />
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
      </div>
    </div>
  );
}
