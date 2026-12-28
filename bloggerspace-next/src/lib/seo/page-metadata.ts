import type { Metadata } from "next";
import { siteConfig } from "@/lib/constants/site";

/**
 * Per-page metadata builder. Produces a self-contained, correct set of SEO +
 * social tags for one route — crucially its OWN canonical + og:url + og:title,
 * so a shared sub-page never inherits (and impersonates) the homepage.
 *
 * `path` is the route path ("/blogs"); it is resolved to an absolute URL via the
 * `metadataBase` set in the root layout. The 1200×630 og:image comes from the
 * generated app/opengraph-image.tsx (file convention), so it is omitted here.
 */
export function pageMetadata({
  title,
  description,
  path,
  type = "website",
}: {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article" | "profile";
}): Metadata {
  const ogTitle = `${title} · ${siteConfig.name}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: ogTitle,
      description,
      url: path,
      type,
      siteName: siteConfig.fullName,
      locale: siteConfig.locale,
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
    },
  };
}
