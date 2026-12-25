export const siteConfig = {
  name: "BloggerSpace",
  fullName: "BloggerSpace by Teekam Singh",
  shortName: "BloggerSpace",
  tagline: "Write. Get reviewed. Get read.",
  description:
    "BloggerSpace by Teekam Singh: articles on any subject the writer knows well, from travel, food and family to work, culture and technology. New articles are approved by a person before they are published.",
  url: process.env.NEXT_PUBLIC_FRONTEND_URL ?? "https://singhteekam.in",
  ogImage: "/opengraph-image", // generated 1200×630 card (app/opengraph-image.tsx)
  author: {
    name: "Teekam Singh",
    url: process.env.NEXT_PUBLIC_PORTFOLIO_URL ?? "https://portfolio.singhteekam.in",
    email: "singhteekam.in@gmail.com",
  },
  keywords: [
    "Teekam Singh",
    "singhteekam",
    "blog",
    "blogging platform",
    "writers",
    "community blog",
    "reviewed posts",
    "BloggerSpace",
  ],
  locale: "en_IN",
} as const;

export type SiteConfig = typeof siteConfig;
