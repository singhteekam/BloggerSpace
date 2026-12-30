"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/auth-context";
import { fetchRecommendedBlogs } from "@/lib/api/blogs";
import { BlogCard } from "@/components/blog/blog-card";
import { selectOnce } from "@/lib/blogs/selection";
import { plainSummary } from "@/lib/blogs/plain-summary";

/** `shown`: blogs that are on the page already. */
export function RecommendedSection({ shown }: { shown: string[] }) {
  const { user } = useAuth();

  const { data } = useQuery({
    queryKey: ["recommended-blogs", user?._id ?? "anon"],
    queryFn: () => fetchRecommendedBlogs(user?._id),
    staleTime: 5 * 60 * 1000,
    enabled: Boolean(user), // visitors already see the popular blogs on the page
  });

  const blogs = selectOnce(shown).take(data?.blogs ?? [], 3);
  const personalized = data?.personalized && !!user;

  // Only for members whose reading tells us something. Everybody else gets no extra band.
  if (!personalized || blogs.length === 0) return null;

  return (
    <section className="mx-auto max-w-6xl px-4 pt-11 sm:px-6 sm:pt-16">
      <h2 className="font-serif text-[1.625rem] font-semibold leading-tight tracking-[-0.015em] sm:text-[1.875rem]">Recommended for you</h2>
      <p className="mt-1 text-sm text-muted-foreground">From the categories you read most.</p>
      <div className="mt-6 grid gap-x-7 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {blogs.map((blog) => <BlogCard key={String(blog._id)} blog={plainSummary(blog)} heading="h3" />)}
      </div>
    </section>
  );
}
