import type { Metadata } from "next";
import { AdSenseScript } from "@/components/ads/adsense-script";
import { fetchBlogs, fetchCommunityPostCount, fetchDistinctCategories } from "@/lib/api/blogs";
import { siteConfig } from "@/lib/constants/site";
import { PersonalIntroSection } from "./_sections/personal-intro-section";
import { HeroSection } from "./_sections/hero-section";
import { StatsSection } from "./_sections/stats-section";
import { HowItWorksSection } from "./_sections/how-it-works-section";
import { WhatYouCanDoSection } from "./_sections/what-you-can-do-section";
import { GemsSection } from "./_sections/gems-section";
import { ReviewsSection } from "./_sections/reviews-section";
import { fetchApprovedReviews } from "@/lib/api/reviews";
import { TechStackSection } from "./_sections/tech-stack-section";
import { DeveloperSection } from "./_sections/developer-section";
import { ContactSection } from "./_sections/contact-section";
import { LatestArticlesSection } from "./_sections/latest-articles-section";
import { RecommendedSection } from "./_sections/recommended-section";
import { PushCtaSection } from "./_sections/push-cta-section";

// Home shell ISR window = 7 days (604800s), lowered in practice by the 5-minute window of
// the article data it shows. That data carries the "blog-index" tag, so a publish,
// edit or archive refreshes this page. Per-user blocks are client-rendered.
// NOTE: Next 16 needs this to be a LITERAL — keep in sync with REVALIDATE.HOME in
// lib/constants/revalidate.ts (reference table).
export const revalidate = 604800;

const shareTitle = `${siteConfig.fullName} — ${siteConfig.tagline}`;
const shareDescription =
  "Read and write articles on technology, careers, and ideas. Community submissions are reviewed before they are published.";

export const metadata: Metadata = {
  title: shareTitle,
  description: shareDescription,
  alternates: { canonical: "/" },
  // Explicit social tags so shared links (WhatsApp/X/LinkedIn) always show the
  // site name + a short description + the generated card — not just a bare link.
  openGraph: {
    title: shareTitle,
    description: shareDescription,
    type: "website",
    url: siteConfig.url,
    siteName: siteConfig.fullName,
  },
  twitter: {
    card: "summary_large_image",
    title: shareTitle,
    description: shareDescription,
  },
};

// During a build there is no earlier copy of the page to keep, so an unreachable
// backend must not fail the build. At request time the error is allowed through:
// Next then keeps serving the last good homepage instead of an empty one.
const isBuild = process.env.NEXT_PHASE === "phase-production-build";

async function loadLatest() {
  try {
    return await fetchBlogs(1);
  } catch (error) {
    if (isBuild) return { blogs: [], total: 0, page: 1, pages: 0 };
    throw error;
  }
}

export default async function Home() {
  const [latest, topics, discussions, { reviews, total: reviewsTotal }] = await Promise.all([
    loadLatest(),
    fetchDistinctCategories(),
    fetchCommunityPostCount(),
    fetchApprovedReviews(1, 9),
  ]);

  return (
    <main className="relative isolate overflow-hidden bg-background">
      {latest.blogs.length > 0 && <AdSenseScript />}
      <HeroSection totalBlogs={latest.total} />
      <LatestArticlesSection blogs={latest.blogs} />
      <RecommendedSection />
      <PersonalIntroSection />
      <StatsSection stats={{ articles: latest.total, topics: topics.length, discussions }} />
      <HowItWorksSection />
      <WhatYouCanDoSection />
      <GemsSection />
      {reviews.length > 0 && <ReviewsSection reviews={reviews} total={reviewsTotal} />}
      <TechStackSection />
      <DeveloperSection />
      <ContactSection />
      <PushCtaSection />
    </main>
  );
}
