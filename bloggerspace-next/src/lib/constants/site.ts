import { developer } from "./developer";

const name = "BloggerSpace";
const fullName = developer ? `${name} by ${developer.name}` : name;

// The official address. Another one can be set for a build, for example while testing.
const SUPPORT_EMAIL = "bloggerspace.in@gmail.com";
const contact = (process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "").trim();

export const siteConfig = {
  name,
  fullName,
  shortName: name,
  tagline: "Write. Get reviewed. Get read.",
  description: `${fullName}: blogs on any subject the writer knows well, from travel, food and family to work, culture and technology. New blogs are approved by a person before they are published.`,
  // The one public address of the website. A domain move changes NEXT_PUBLIC_FRONTEND_URL, not code.
  url: (process.env.NEXT_PUBLIC_FRONTEND_URL || "https://www.bloggerspace.in").replace(/\/+$/, ""),
  ogImage: "/opengraph-image", // generated 1200×630 card (app/opengraph-image.tsx)
  contactEmail: /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(contact) ? contact : SUPPORT_EMAIL,
  locale: "en_IN",
};

/** The address as people read it, without "https://". */
export const siteHost = siteConfig.url.replace(/^https?:\/\//, "");

export type SiteConfig = typeof siteConfig;
