import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { InfiniteBlogGrid, adminPublishedUrl } from "@/components/blog/infinite-blog-grid";
import { fetchAdminPublishedBlogs } from "@/lib/api/blogs";
import { summarise } from "@/lib/blogs/summary";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Published by BloggerSpace",
  description:
    "Blogs on technology, careers, and ideas published directly by the BloggerSpace admin.",
  path: "/adminblogs",
});

// Rendered per request: the article data itself is cached for 24h and expired on
// publish, and a build must not depend on the backend being reachable.
export const dynamic = "force-dynamic";

export default async function AdminBlogsPage() {
  const { blogs, pages: totalPages } = await fetchAdminPublishedBlogs(1);
  // A list without articles is not a page worth keeping. The address works again as soon as there is one.
  if (blogs.length === 0) notFound();

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeader
        className="mb-10"
        title="Published by BloggerSpace"
        intro={
          <>
            Blogs published directly by the site admin rather than by a community author. Some are
            drafted with AI tools; see our{" "}
            <Link href="/guidelines#ai-policy" className="text-primary underline underline-offset-4">AI policy</Link>.
          </>
        }
      />

      <InfiniteBlogGrid
        initialBlogs={blogs.map((b) => summarise(b, { intro: 130 }))}
        initialHasMore={totalPages > 1}
        buildUrl={adminPublishedUrl}
      />
    </main>
  );
}
