"use client";

import { useEffect, useRef } from "react";
import Link from "@/components/ui/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { EmptyState, PageHeader } from "@/components/layout/page-header";
import { useAuth } from "@/contexts/auth-context";
import { communityApi } from "@/lib/api/community";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError, loadFailed } from "@/components/ui/load-error";
import { Spinner } from "@/components/ui/spinner";
import { formatDate } from "@/lib/utils/html";
import type { CommunityPost } from "@/lib/api/community";

export default function CommunityPage() {
  const { user } = useAuth();

  const {
    data,
    fetchStatus,
    isFetchNextPageError,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["community-posts"],
    queryFn: ({ pageParam }) => communityApi.getPosts(pageParam).then((r) => r.data),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.pages ? lastPage.page + 1 : undefined,
    staleTime: 60_000,
  });

  const posts = data?.pages.flatMap((p) => p.posts) ?? [];
  const total = data?.pages[0]?.total ?? 0;

  // IntersectionObserver sentinel — triggers next page fetch
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) fetchNextPage(); },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeader
        className="mb-8 sm:mb-10"
        title="Community"
        intro="Ask a question, share an idea or help somebody with an answer."
        art="chat"
        tint="coral"
        action={
          <Button asChild>
            <Link href={user ? "/bloggerspace/community/new" : "/login"}>Start a discussion</Link>
          </Button>
        }
      />

      {loadFailed({ data, isError, fetchStatus }) ? (
        <LoadError query={{ data, isError, fetchStatus, refetch }} what="the discussions" />
      ) : isLoading ? (
        <div className="space-y-4" role="status" aria-busy="true" aria-label="Loading">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <EmptyState art="notes" tint="plum" title="No discussions yet" text="Be the first to start a conversation." />
      ) : (
        <>
          <div className="border-t border-border">
            {posts.map((post) => <PostRow key={post._id} post={post} />)}
          </div>

          {/* Sentinel */}
          <div ref={sentinelRef} className="mt-6 flex h-10 items-center justify-center">
            {isFetchingNextPage ? (
              <Spinner className="text-primary" />
            ) : isFetchNextPageError ? (
              <p role="alert" className="flex items-center gap-3 text-sm text-muted-foreground">
              More discussions could not be loaded.
              <Button size="sm" variant="outline" onClick={() => void fetchNextPage()}>Retry</Button>
              </p>
            ) : !hasNextPage ? (
              <p className="text-xs text-muted-foreground">
                {total} discussion{total !== 1 ? "s" : ""} total
              </p>
            ) : null}
          </div>
        </>
      )}
    </main>
  );
}

function PostRow({ post }: { post: CommunityPost }) {
  const authorName =
    post.communityPostAuthor?.fullName ??
    post.communityPostAuthor?.userName ??
    "Anonymous";
  const replyCount = post.communityPostComments?.length ?? 0;
  const date = formatDate(post.lastUpdatedAt || post.createdAt || "");

  return (
    <Link
      href={`/community/${post.communityPostId}/${post.communityPostSlug}`}
      className="group flex items-start justify-between gap-6 border-b border-border py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="min-w-0">
        {post.communityPostCategory && <p className="text-[0.8125rem] font-semibold leading-5 text-primary">{post.communityPostCategory}</p>}
        <h2 className="mt-0.5 text-pretty font-serif text-[1.125rem] font-semibold leading-snug tracking-[-0.012em] decoration-primary/60 decoration-[0.07em] underline-offset-[0.16em] group-hover:underline">
          {post.communityPostTopic}
        </h2>
        <p className="mt-1.5 text-[0.8125rem] leading-5 text-muted-foreground"><span className="font-medium text-foreground">{authorName}</span>{date && ` · ${date}`}</p>
      </div>
      <p className="shrink-0 pt-1 text-right text-[0.8125rem] leading-5 text-muted-foreground"><span className="block font-serif text-2xl font-semibold leading-7 text-foreground">{replyCount}</span>{replyCount === 1 ? "reply" : "replies"}</p>
    </Link>
  );
}
