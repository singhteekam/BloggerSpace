import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { lookupBlog } from "@/lib/api/blogs";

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

  const { blog, redirectTo } = await lookupBlog(slug);
  const target = blog?.slug ?? redirectTo; // the stored slug, or the article it was merged into
  if (!target) notFound();

  // Always a single hop to the canonical address.
  permanentRedirect(`/blogs/${encodeURIComponent(target)}`);
}
