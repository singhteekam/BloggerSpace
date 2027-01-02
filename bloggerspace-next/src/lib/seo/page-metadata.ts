import type { Metadata } from "next";
import { siteConfig } from "@/lib/constants/site";

/**
 * Per-page metadata builder. Produces a self-contained, correct set of SEO +
 * social tags for one route — crucially its OWN canonical + og:url + og:title,
 * so a shared sub-page never inherits (and impersonates) the homepage.
 *
 * `path` is the route path ("/blogs"); it is resolved to an absolute URL via the
 * `metadataBase` set in the root layout. A page that sets its own
 * openGraph loses the picture of app/opengraph-image.tsx, so the picture is named again.
 */
export const shareImage = { url: "/opengraph-image", width: 1200, height: 630, alt: siteConfig.fullName };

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
      images: [shareImage],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
    },
  };
}
