import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { PageHeader } from "@/components/layout/page-header";
import { WriteReviewButton } from "@/app/_sections/write-review-button";
import { fetchApprovedReviews } from "@/lib/api/reviews";
import { AllReviewsList } from "./_list";
import { siteConfig } from "@/lib/constants/site";

const metadata: Metadata = pageMetadata({
  title: "Reviews",
  description:
    `Read what writers and reviewers say about their experience on ${siteConfig.fullName} — honest reviews of the reviewed-blogging platform.`,
  path: "/reviews",
});

// Without a single approved review the page has nothing for a searcher to read.
export async function generateMetadata(): Promise<Metadata> {
  const { total } = await fetchApprovedReviews(1, 9);
  return total > 0 ? metadata : { ...metadata, robots: { index: false, follow: true } };
}

export default function AllReviewsPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeader className="mb-10" title="Reviews" intro="What writers and reviewers say about BloggerSpace." action={<WriteReviewButton />} art="chat" tint="sun" />

      <AllReviewsList />
    </main>
  );
}
