import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { fetchBlogBySlug, fetchMergedInto } from "@/lib/api/blogs";

// The retired frontend served articles at "/:slug". Search engines and other
// sites still hold those addresses, so each one moves permanently to
// /blogs/:slug when that article is public. Everything else is a real 404; it is
// never sent to the homepage. Named routes (/about, /blogs, …) always win over
// this segment, so it only sees addresses no other page owns.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

type Props = { params: Promise<{ slug: string }> };

// Article slugs only. File-like probes ("wp-login.php", ".env") never reach the backend.
const SLUG = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}_-]{2,250}$/u;

export default async function LegacyArticleRedirect({ params }: Props) {
  let slug: string;
  try {
    slug = decodeURIComponent((await params).slug);
  } catch {
    notFound();
  }
  if (!SLUG.test(slug)) notFound();

  const data = await fetchBlogBySlug(slug);
  if (!data) {
    const target = await fetchMergedInto(slug);
    if (target) permanentRedirect(`/blogs/${encodeURIComponent(target)}`);
    notFound();
  }

  // Use the stored slug, so this is always a single hop to the canonical address.
  permanentRedirect(`/blogs/${encodeURIComponent(data.blog.slug)}`);
}
