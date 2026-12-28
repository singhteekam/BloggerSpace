import Link from "@/components/ui/link";
import { ArrowRight, Clock } from "lucide-react";
import { BlogCard } from "@/components/blog/blog-card";
import type { Blog } from "@/types/blog";

// Server-rendered, so the homepage HTML itself links to articles. The
// recommendations below it are personal and only exist in the browser.
export function LatestArticlesSection({ blogs }: { blogs: Blog[] }) {
  if (blogs.length === 0) return null;

  return (
    <section className="mx-auto max-w-6xl px-6 pt-16">
      <div className="mb-8 flex items-end justify-between gap-4">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-widest text-primary">
            <Clock className="size-3.5" />
            New
          </p>
          <h2 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">
            Latest articles
          </h2>
        </div>
        <Link
          href="/blogs"
          className="flex shrink-0 items-center gap-1 text-sm font-medium text-primary hover:opacity-80"
        >
          Browse all
          <ArrowRight className="size-4" />
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {blogs.map((blog) => (
          <BlogCard key={String(blog._id)} blog={blog} />
        ))}
      </div>
    </section>
  );
}
