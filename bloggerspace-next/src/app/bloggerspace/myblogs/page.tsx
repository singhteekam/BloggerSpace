"use client";

import Link from "@/components/ui/link";
import { useState } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Eye, Pencil, Trash2, Search, X, Gem } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import * as Dialog from "@radix-ui/react-dialog";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { useRequireAuth } from "@/hooks/use-require-auth";
import { useDebounce } from "@/hooks/use-debounce";
import { myBlogsApi, type MyBlogsResponse, type MyBlogsParams } from "@/lib/api/user";
import { EmptyState } from "@/components/layout/page-header";
import { BlogCover } from "@/components/blog/blog-cover";
import { RefreshButton } from "@/components/ui/refresh-button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/utils/html";
import { BlogRowsSkeleton } from "@/components/blog/blog-skeletons";
import { LoadError, loadFailed } from "@/components/ui/load-error";

const STATUS_BADGE: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  DRAFT:            { label: "Draft",           variant: "outline" },
  PENDING_REVIEW:   { label: "Pending review",  variant: "secondary" },
  UNDER_REVIEW:     { label: "Under review",    variant: "secondary" },
  AWAITING_AUTHOR:  { label: "Changes requested",  variant: "default" },
  PUBLISHED:        { label: "Published",       variant: "default" },
  ADMIN_PUBLISHED:  { label: "Published",       variant: "default" },
};

const TABS = [
  { value: "published",   label: "Published",      fetcher: myBlogsApi.getPublished },
  { value: "draft",       label: "Drafts",         fetcher: myBlogsApi.getDrafts },
  { value: "pending",     label: "Waiting for review", fetcher: myBlogsApi.getPending },
  { value: "underreview", label: "Under review",   fetcher: myBlogsApi.getUnderReview },
  { value: "awaiting",    label: "Changes requested", fetcher: myBlogsApi.getAwaitingAuthor },
] as const;

const EMPTY: Record<string, string> = { published: "Nothing published yet", draft: "No drafts", pending: "Nothing waiting", underreview: "Nothing in review", awaiting: "No changes asked for" };

export default function MyBlogsPage() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<string>("published");

  if (authLoading) return <PageSkeleton />;
  if (!user) return null;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-[1.75rem] font-semibold leading-tight tracking-[-0.022em] sm:text-[2.25rem]">My Blogs</h1>
        <div className="flex items-center gap-2">
          <RefreshButton onRefresh={() => qc.invalidateQueries({ queryKey: ["myblogs"] })} />
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="overflow-x-auto [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          <TabsList className="flex w-max gap-1">
            {TABS.map(({ value, label }) => (
              <TabsTrigger key={value} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {TABS.map(({ value, fetcher }) => (
          <TabsContent key={value} value={value}>
            <BlogTab
              userId={user._id}
              userEmail={user.email}
              tabKey={value}
              activeTab={activeTab}
              fetcher={fetcher}
              showEdit={value === "draft" || value === "awaiting"}
              showView={value === "published"}
              showDiscard={value !== "underreview" && value !== "published"}
            />
          </TabsContent>
        ))}
      </Tabs>
    </main>
  );
}

function BlogTab({
  userId,
  userEmail,
  tabKey,
  activeTab,
  fetcher,
  showEdit,
  showView,
  showDiscard,
}: {
  userId: string;
  userEmail: string;
  tabKey: string;
  activeTab: string;
  fetcher: (userId: string, params: MyBlogsParams) => Promise<{ data: MyBlogsResponse }>;
  showEdit: boolean;
  showView: boolean;
  showDiscard: boolean;
}) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const q = useDebounce(search.trim(), 400);

  // Server-side search + "load more": filters across ALL the author's blogs of
  // this status (not just the loaded page), then loads pages on demand.
  const query = useInfiniteQuery({
    queryKey: ["myblogs", tabKey, userId, q],
    queryFn: ({ pageParam }) => fetcher(userId, { page: pageParam, search: q }).then((r) => r.data),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
    enabled: activeTab === tabKey,
  });
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = query;

  const blogs = data?.pages.flatMap((p) => p.blogs) ?? [];
  const total = data?.pages[0]?.total ?? 0;

  const discard = useMutation({
    mutationFn: ({ blogId, slug }: { blogId: string; slug: string }) =>
      myBlogsApi.discard(blogId, userId, { authorEmail: userEmail, slug }),
    onSuccess: () => {
      toast.success("Blog discarded.");
      qc.invalidateQueries({ queryKey: ["myblogs"] });
    },
    onError: (err) => {
      const msg = isAxiosError(err) ? (err.response?.data?.message ?? "Failed to discard.") : "Error.";
      toast.error(msg);
    },
  });

  if (loadFailed(query)) return <LoadError query={query} what="your blogs" className="mt-4" />;
  // A new search keeps the box; only the list below waits.
  if (isLoading && !q) return <div className="pt-4"><BlogRowsSkeleton cover="w-20 sm:w-32" /></div>;

  const showSearch = blogs.length > 0 || q.length > 0;

  return (
    <div className="pt-4">
      {showSearch && (
        <div className="relative mb-3 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title or category…"
            className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-9 py-2 text-sm outline-none focus:ring-2 focus:ring-ring focus:border-transparent placeholder:text-muted-foreground"
          />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      )}

      {blogs.length === 0 ? (
        <EmptyState
          title={q ? "No matching blogs" : EMPTY[tabKey] ?? "No blogs here yet"}
          text={q ? `Nothing matches "${q}".` : undefined}
          action={!q && (tabKey === "published" || tabKey === "draft") && <Button asChild variant="outline"><Link href="/bloggerspace/newblog">Write a Blog</Link></Button>}
        />
      ) : (
        <>
          <div className="border-t border-border">
            {blogs.map((blog) => {
              const badge = STATUS_BADGE[blog.status] ?? { label: blog.status, variant: "outline" as const };
              return (
                <div
                  key={blog._id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-border py-4 sm:flex-nowrap sm:gap-x-5"
                >
                  <BlogCover blog={blog} className="aspect-square w-20 shrink-0 rounded-lg sm:aspect-[16/10] sm:w-32" />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center gap-2 flex-wrap">
                      <Badge variant={badge.variant} className="text-xs">
                        {badge.label}
                      </Badge>
                      {blog.category && (
                        <span className="text-xs text-muted-foreground">{blog.category}</span>
                      )}
                      {blog.gems?.awarded && (blog.gems.authorGems ?? 0) > 0 && (
                        <span className="flex items-center gap-0.5 text-xs font-medium text-primary">
                          <Gem className="size-3" />{blog.gems.authorGems} gems
                        </span>
                      )}
                    </div>
                    <p className="font-serif text-lg font-semibold leading-snug tracking-[-0.01em] line-clamp-2">{blog.title}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatDate(blog.createdAt || blog.lastUpdatedAt)}
                      {blog.blogViews ? ` · ${blog.blogViews} views` : ""}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 max-sm:w-full max-sm:pl-24">
                    {showView && (
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/blogs/${blog.slug}`}>
                          <Eye className="size-3.5" />
                          View
                        </Link>
                      </Button>
                    )}
                    {showEdit && (
                      <Button asChild variant="outline" size="sm">
                        <Link href={`/bloggerspace/newblog?edit=${blog._id}`}>
                          <Pencil className="size-3.5" />
                          Edit
                        </Link>
                      </Button>
                    )}
                    {showDiscard && (
                      <DiscardConfirmButton
                        title={blog.title}
                        isPending={discard.isPending}
                        onConfirm={() => discard.mutate({ blogId: blog._id, slug: blog.slug })}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex flex-col items-center gap-2">
            {hasNextPage && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
               
                onClick={() => fetchNextPage()}
 busy={isFetchingNextPage} busyLabel="Loading…">
                Load more ({(total - blogs.length).toLocaleString()} more)
              </Button>
            )}
            <span className="text-xs text-muted-foreground">
              {blogs.length} of {total.toLocaleString()}
              {q && " matching"}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function DiscardConfirmButton({
  title, isPending, onConfirm,
}: { title: string; isPending: boolean; onConfirm: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={isPending}>
          {isPending ? <Spinner className="size-3.5" /> : <Trash2 className="size-3.5" />}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-sm -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 shadow-xl">
          <Dialog.Title className="font-serif text-lg font-semibold">Discard blog?</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-muted-foreground line-clamp-3">
            &ldquo;{title}&rdquo; will be discarded. This action is difficult to undo.
          </Dialog.Description>
          <div className="mt-5 flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="outline" size="sm">Cancel</Button>
            </Dialog.Close>
            <Button
              variant="destructive" size="sm"
             
              onClick={() => { onConfirm(); setOpen(false); }}
              className="gap-1.5"
 busy={isPending} busyLabel="Discarding…">
              <Trash2 className="size-3.5" />
              Discard
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function PageSkeleton() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12" aria-busy="true">
      <span role="status" className="sr-only">Loading</span>
      <Skeleton className="mb-8 h-9 w-36" />
      <Skeleton className="mb-4 h-10 w-96 rounded-full" />
      <Skeleton className="mb-4 h-10 w-full rounded-lg" />
      <div className="space-y-3">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-24 rounded-lg" />)}
      </div>
    </div>
  );
}
