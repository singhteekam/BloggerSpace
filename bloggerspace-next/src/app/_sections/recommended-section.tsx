"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { fetchRecommendedBlogs } from "@/lib/api/blogs";
import { BlogCard } from "@/components/blog/blog-card";

/** `shown`: articles that are on the page already. */
export function RecommendedSection({ shown }: { shown: string[] }) {
  const { user } = useAuth();

  const { data } = useQuery({
    queryKey: ["recommended-blogs", user?._id ?? "anon"],
    queryFn: () => fetchRecommendedBlogs(user?._id),
    staleTime: 5 * 60 * 1000,
    enabled: Boolean(user), // visitors already see the most read articles on the page
  });

  const blogs = (data?.blogs ?? []).filter((b) => !shown.includes(b.slug));
  const personalized = data?.personalized && !!user;

  // Only for members whose reading tells us something. Everybody else gets no extra band.
  if (!personalized || blogs.length === 0) return null;

  return (
    <section className="mx-auto max-w-6xl border-t border-border px-5 py-10 sm:px-6">
      <h2 className="font-serif text-2xl font-semibold tracking-tight">Recommended for you</h2>
      <p className="mt-1 text-sm text-muted-foreground">From the topics you read most.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {blogs.slice(0, 3).map((blog) => <BlogCard key={String(blog._id)} blog={blog} />)}
      </div>
    </section>
  );
}
