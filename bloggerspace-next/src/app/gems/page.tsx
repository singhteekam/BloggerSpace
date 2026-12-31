import type { Metadata } from "next";
import { GemsSection } from "@/app/_sections/gems-section";
import { pageMetadata } from "@/lib/seo/page-metadata";

// Information for members, so it stays out of search results and shows no ads.
export const metadata: Metadata = {
  ...pageMetadata({ title: "Earn by writing blogs | Refer & Earn", description: "How writers and reviewers earn gems on BloggerSpace and what the scores on a profile mean.", path: "/gems" }),
  robots: { index: false, follow: true },
};

export default function GemsPage() {
  return <main><GemsSection /></main>;
}
