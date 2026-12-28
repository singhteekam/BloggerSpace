import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Become a Reviewer",
    description:
      "Apply to become a BloggerSpace reviewer — help maintain content quality by reviewing blog submissions before they go live, and earn gems for great reviews.",
    path: "/bloggerspace/apply-reviewer",
  }),
  robots: { index: false, follow: true }, // a form, nothing to read
};

export default function ApplyReviewerLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
