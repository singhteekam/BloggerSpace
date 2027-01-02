import { keepAddresses } from "@/lib/utils/keep-addresses";
import { PartnerResources } from "@/components/partner-resources";
import type { Metadata } from "next";
import { UI } from "@/lib/constants/terms";
import { notFound, permanentRedirect } from "next/navigation";
import Link from "@/components/ui/link";
import { BadgeCheck } from "lucide-react";
import { BackToBlogs } from "@/components/blog/back-to-blogs";
import { BlogActions } from "@/components/blog/blog-actions";
import { CommentsSection } from "@/components/blog/comments-section";
import { BlogViewTracker } from "@/components/blog/blog-view-tracker";
import { LiveViewCount } from "@/components/blog/live-view-count";
import { ShareButtons } from "@/components/blog/share-buttons";
import { NewsletterCta } from "@/components/blog/newsletter-cta";
import { BlogCard } from "@/components/blog/blog-card";
import { ReadingSize } from "@/components/blog/reading-size";
import { BlogCover } from "@/components/blog/blog-cover";
import { BlogSidebar, Outline } from "@/components/blog/blog-sidebar";
import { selectOnce } from "@/lib/blogs/selection";
import { plainSummary } from "@/lib/blogs/plain-summary";
import { summarise } from "@/lib/blogs/summary";
import { CodeCopy } from "@/components/blog/code-copy";
import { ReaderTools } from "@/components/blog/reader-tools";
import { isReviewedSnippet } from "@/lib/reader/runnable";
import { AiDisclosure } from "@/components/blog/ai-disclosure";
import { AdSenseScript } from "@/components/ads/adsense-script";
import { FollowButton } from "@/components/user/follow-button";
import { LiveFollowerCount } from "@/components/user/live-follower-count";
import { UserAvatar } from "@/components/user/user-avatar";
import { ReadingMemory } from "@/components/blog/reading-memory";
import { CreatorInvite } from "@/components/creator/creator-invite";
import { fetchRewardProgram } from "@/lib/api/reward-program";
import { creatorPrompt } from "@/lib/creator-prompts";
import { rewardsOpen } from "@/lib/rewards/program";
import { lookupBlog, fetchRelatedBlogs, fetchTopBlogs } from "@/lib/api/blogs";
import { fetchPublicProfile } from "@/lib/api/user";
import { formatDate, htmlToText, readingTime } from "@/lib/utils/html";
import { outlineOf, renderBlogHtml } from "@/lib/utils/blog-html";
import { articleAuthorName, articleJsonLd, breadcrumbJsonLd } from "@/lib/utils/json-ld";
import { siteConfig } from "@/lib/constants/site";

// ISR window for blog pages = 7 days (604800s), lowered in practice by the 5-minute window
// of the article data.
// NOTE: Next 16 requires this route-segment value to be a LITERAL, so it can't be
// imported. Keep it in sync with REVALIDATE.BLOG_DETAIL in lib/constants/revalidate.ts
// (the reference table). Edits/publishes purge the page
// on demand; the hosting CDN follows within that data window.
export const revalidate = 604800;

type Props = { params: Promise<{ slug: string }> };

// Empty on purpose: pages are cached at their first visit, never stored at build time. Each new
// instance would otherwise bring back the build's copy, even of an article archived since.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { blog } = await lookupBlog(slug);
  // No robots/canonical here: the page component answers with a real 404.
  if (!blog) return { title: "Blog not found" };
  const description = htmlToText(blog.content, 160);
  const authorName = articleAuthorName(blog);
  const canonicalUrl = `${siteConfig.url}/blogs/${blog.slug}`;
  return {
    title: blog.title,
    description,
    alternates: { canonical: canonicalUrl },
    keywords: blog.tags?.length ? blog.tags : [blog.category],
    openGraph: {
      title: blog.title,
      description,
      type: "article",
      url: canonicalUrl,
      publishedTime: blog.createdAt,
      modifiedTime: blog.lastUpdatedAt,
      authors: [authorName],
      tags: blog.tags ?? [],
      siteName: siteConfig.fullName,
      // og:image comes from the dynamic per-blog card in opengraph-image.tsx —
      // do not set a static image here or it overrides that rich 1200×630 card.
    },
    twitter: {
      card: "summary_large_image",
      title: blog.title,
      description,
    },
  };
}

export default async function BlogDetailPage({ params }: Props) {
  const { slug } = await params;
  const { blog, redirectTo } = await lookupBlog(slug);
  if (!blog) {
    if (redirectTo) permanentRedirect(`/blogs/${encodeURIComponent(redirectTo)}`);
    notFound();
  }

  const isAdminBlog = blog.status === "ADMIN_PUBLISHED";
  const authorName = articleAuthorName(blog);
  const date = formatDate(blog.createdAt || blog.lastUpdatedAt);
  const shareUrl = `${siteConfig.url}/blogs/${blog.slug}`;

  const authorUserName = isAdminBlog ? undefined : blog.authorDetails?.userName;

  const [related, topViewed, authorProfile, program] = await Promise.all([
    blog.blogId ? fetchRelatedBlogs(blog.blogId) : Promise.resolve([]),
    fetchTopBlogs(),
    // Only decorates the author card, so a failure here must not fail the article.
    authorUserName ? fetchPublicProfile(authorUserName).catch(() => null) : Promise.resolve(null),
    fetchRewardProgram(),
  ]);

  const body = outlineOf(renderBlogHtml(blog.content, isReviewedSnippet));
  const hasOutline = body.headings.length > 2;
  const minutes = readingTime(blog.content);
  const { take } = selectOnce([blog.slug]);
  const more = take(related, 3);
  const popular = take(topViewed, 5).map(plainSummary);
  const ldArticle = articleJsonLd(blog);
  const ldBreadcrumb = breadcrumbJsonLd([
    { name: "Home", url: siteConfig.url },
    { name: "Blogs", url: `${siteConfig.url}/blogs` },
    { name: blog.title, url: `${siteConfig.url}/blogs/${blog.slug}` },
  ]);

  return (
    <main>
      <AdSenseScript />
      <BlogViewTracker slug={blog.slug} blogId={blog.blogId} title={blog.title} category={blog.category} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(ldArticle) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(ldBreadcrumb) }}
      />

      <div className="mx-auto max-w-6xl justify-between gap-12 px-4 pt-5 sm:px-6 sm:pt-8 lg:grid lg:grid-cols-[minmax(0,43rem)_17.5rem]">
        <div className="min-w-0 max-lg:mx-auto max-lg:max-w-[43rem]">
          <header>
            <div className="flex flex-wrap items-center gap-x-5">
              <BackToBlogs />
              {blog.category && <Link href={`/blogs?category=${encodeURIComponent(blog.category)}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline">{blog.category}</Link>}
              <ReadingSize key={blog.slug} />
            </div>
            <h1 className="mt-1 wrap-anywhere text-pretty font-serif text-[1.6875rem] font-semibold leading-[1.1] tracking-[-0.022em] sm:text-[2.25rem] lg:text-[2.5rem]">{blog.title}</h1>

            <div className="mt-5 flex items-center gap-3">
              <UserAvatar src={authorProfile?.profilePicture} name={authorName} size="md" />
              <div className="min-w-0 text-sm leading-6">
                {authorUserName
                  ? <Link href={`/user/${authorUserName}`} className="font-semibold underline-offset-4 hover:text-primary hover:underline">{authorName}</Link>
                  : <span className="font-semibold">{authorName}</span>}
                <p className="flex flex-wrap items-center gap-x-1.5 text-muted-foreground">
                  {date && <><span>{date}</span><span aria-hidden="true">·</span></>}
                  {minutes && <><span>{minutes}</span><span aria-hidden="true">·</span></>}
                  <LiveViewCount slug={blog.slug} initial={blog.blogViews ?? 0} />
                </p>
              </div>
            </div>
            <BlogCover blog={blog} whole className="mt-6 aspect-[2/1] rounded-xl sm:aspect-[12/5]" />
          </header>

          <article className="pt-7 sm:pt-9">
            {hasOutline && (
              <details className="mb-7 rounded-lg border border-border text-[0.9375rem] lg:hidden">
                <summary className="cursor-pointer select-none px-4 py-3 font-semibold">In this blog</summary>
                <Outline headings={body.headings} className="max-h-80 overflow-y-auto border-t border-border px-4 py-2" />
              </details>
            )}
            <div id="blog-body" className="blog-prose" dangerouslySetInnerHTML={{ __html: keepAddresses(body.html) }} />
            <CodeCopy />
            <ReadingMemory key={blog.slug} slug={blog.slug} title={blog.title} category={blog.category ?? ""} />
            <ReaderTools target="blog-body" blog={blog.slug} />
            <AiDisclosure origin={blog.contentOrigin} />
          </article>
          <PartnerResources items={blog.resources} />

          {blog.tags?.length > 0 && (
            <ul aria-label="Tags" className="mt-8 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {blog.tags.map((tag) => <li key={tag}>#{tag}</li>)}
            </ul>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-border py-3.5">
            <BlogActions
              blogId={blog._id}
              blogSlug={blog.slug}
              blogTitle={blog.title}
              blogCategory={blog.category}
              blogTags={blog.tags ?? []}
              initialLikes={blog.blogLikes ?? []}
            />
            <ShareButtons url={shareUrl} title={blog.title} />
          </div>

          {program && (
            <CreatorInvite
              place="blog"
              settings={program.invitation}
              publishingOpen={program.publishingOpen}
              earning={program.publishingOpen && rewardsOpen(program)}
              prompt={creatorPrompt(blog)}
            />
          )}

          <section aria-label="About the author" className="flex flex-wrap items-center gap-x-4 gap-y-3 py-7">
            <UserAvatar src={authorProfile?.profilePicture} name={authorName} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted-foreground">Written by</p>
              <p className="flex items-center gap-1.5 font-serif text-xl font-semibold leading-tight tracking-[-0.01em]">
                {authorUserName ? <Link href={`/user/${authorUserName}`} className="underline-offset-4 hover:text-primary hover:underline">{authorName}</Link> : authorName}
                {authorProfile?.isVerified && <BadgeCheck className="size-4 text-primary" aria-label="Verified" />}
              </p>
              {authorProfile && <p className="mt-0.5 text-sm text-muted-foreground"><LiveFollowerCount targetId={authorProfile._id} initialCount={authorProfile.followersCount} /></p>}
            </div>
            {authorProfile && <FollowButton targetId={authorProfile._id} initialFollowing={authorProfile.isFollowing} className="max-sm:w-full" />}
          </section>

          <CommentsSection
            slug={blog.slug}
            blogId={blog._id}
            initialCount={(blog.comments ?? []).reduce(
              (n, c) => n + 1 + (c.commentReplies?.length ?? 0),
              0,
            )}
          />
        </div>

        <BlogSidebar headings={hasOutline ? body.headings : []} popular={popular} />
      </div>

      <div className="mt-12 border-t border-border bg-muted sm:mt-16">
        <div className="mx-auto max-w-6xl px-4 pb-4 pt-9 sm:px-6 sm:pt-12">
          {more.length > 0 && (
            <section aria-labelledby="related">
              <h2 id="related" className="font-serif text-[1.375rem] font-semibold leading-tight tracking-[-0.015em] sm:text-[1.625rem]">{UI.related}</h2>
              <div className="mt-5 grid gap-x-7 gap-y-5 sm:grid-cols-3 sm:gap-y-10">
                {more.map((b) => <BlogCard key={String(b._id)} blog={summarise(b)} heading="h3" compact />)}
              </div>
            </section>
          )}
          <NewsletterCta />
        </div>
      </div>
    </main>
  );
}
