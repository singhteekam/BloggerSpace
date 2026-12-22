import { siteConfig } from "@/lib/constants/site";
import type { Blog } from "@/types/blog";

export function websiteJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: siteConfig.fullName,
    alternateName: ["BloggerSpace", "Blogger Space", "Teekam Singh Blogs"],
    url: siteConfig.url,
    description: siteConfig.description,
    inLanguage: "en",
    publisher: { "@id": `${siteConfig.url}/#organization` },
    author: {
      "@type": "Person",
      name: siteConfig.author.name,
      url: siteConfig.author.url,
    },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${siteConfig.url}/blogs?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

// Brand entity — helps Google associate the site with "BloggerSpace" and its
// founder for the Knowledge Graph.
export function organizationJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteConfig.url}/#organization`,
    name: siteConfig.fullName,
    alternateName: ["BloggerSpace", "Blogger Space"],
    url: siteConfig.url,
    logo: `${siteConfig.url}/brand/logo128x128.png`,
    description: siteConfig.description,
    founder: {
      "@type": "Person",
      name: siteConfig.author.name,
      url: siteConfig.author.url,
    },
  };
}

// Person entity for the owner/developer — targets "Teekam Singh" searches.
export function personJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": `${siteConfig.url}/#person`,
    name: siteConfig.author.name,
    alternateName: "singhteekam",
    url: siteConfig.author.url,
    jobTitle: "Full-Stack Developer",
    worksFor: { "@type": "Organization", name: siteConfig.fullName, url: siteConfig.url },
    sameAs: [siteConfig.author.url].filter(Boolean),
  };
}

/**
 * The byline. One function for the visible page, its metadata and its structured
 * data: they must never name different authors.
 */
export function articleAuthorName(blog: Blog): string {
  if (blog.status === "ADMIN_PUBLISHED") return siteConfig.name;
  return blog.authorDetails?.fullName ?? blog.authorDetails?.userName ?? "Anonymous";
}

export function articleJsonLd(blog: Blog) {
  const isEditorial = blog.status === "ADMIN_PUBLISHED";
  const userName = isEditorial ? undefined : blog.authorDetails?.userName;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: blog.title,
    url: `${siteConfig.url}/blogs/${blog.slug}`,
    datePublished: blog.createdAt,
    dateModified: blog.lastUpdatedAt || blog.createdAt,
    keywords: blog.tags?.join(", ") || blog.category || undefined,
    author: isEditorial
      ? { "@id": `${siteConfig.url}/#organization`, "@type": "Organization", name: siteConfig.fullName, url: siteConfig.url }
      : {
          "@type": "Person",
          name: articleAuthorName(blog),
          ...(userName ? { url: `${siteConfig.url}/user/${userName}` } : {}),
        },
    publisher: { "@type": "Organization", name: siteConfig.name, url: siteConfig.url },
  };
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
