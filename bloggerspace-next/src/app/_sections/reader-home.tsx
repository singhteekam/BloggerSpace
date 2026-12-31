import Link from "@/components/ui/link";
import { ArrowRight } from "lucide-react";
import { BlogCard, BlogRow, cardLink, readTime } from "@/components/blog/blog-card";
import { Art, BlogCover, FeatureCover } from "@/components/blog/blog-cover";
import { CategoryIndex, type CategoryCount } from "@/components/blog/category-tiles";
import { coverLook } from "@/lib/blogs/look";
import { UI } from "@/lib/constants/terms";
import type { BlogSummary } from "@/lib/blogs/plain-summary";
import { cn } from "@/lib/utils/cn";

const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const heading = "font-serif text-[1.375rem] font-semibold leading-tight tracking-[-0.015em] sm:text-[1.625rem]";
const more = "inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline";

/** One linked story, including the cover and the reading cue. */
export function FeaturedSection({ blogs }: { blogs: BlogSummary[] }) {
  const [first, ...rest] = blogs;
  if (!first) return null;
  return (
    <section aria-labelledby="featured" className={cn(wrap, "pt-5 sm:pt-9 lg:pt-11")}>
      <h2 id="featured" className="sr-only">Featured Blogs</h2>
      <article className="group relative grid items-center gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.14fr)] md:gap-8 lg:gap-12">
        <div className="md:order-last"><FeatureCover blog={first} /></div>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold text-primary">
            <span className="inline-flex items-center gap-2 text-[0.6875rem] font-bold uppercase tracking-[0.15em]">
              <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
              Featured blog
            </span>
            {first.category && <span className="border-l border-input pl-3 leading-4">{first.category}</span>}
          </p>
          <h3 className="mt-3 wrap-anywhere text-balance font-serif text-[clamp(1.75rem,6.8vw,2.375rem)] font-semibold leading-[1.06] tracking-[-0.03em] md:text-[clamp(1.875rem,3.5vw,2.75rem)] lg:mt-5">
            <Link href={`/blogs/${first.slug}`} className={cn(cardLink, "after:rounded-2xl group-hover:no-underline")}>{first.title}</Link>
          </h3>
          {first.intro && <p className="mt-3 max-w-[49ch] text-pretty leading-[1.55] text-muted-foreground lg:mt-4 lg:text-[1.0625rem]">{first.intro}</p>}
          <p className="mt-4 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <span className="wrap-anywhere font-semibold text-foreground">{first.author}</span>
            {[first.date, readTime(first)].filter(Boolean).map((fact) => <span key={fact} className="whitespace-nowrap">· &nbsp;{fact}</span>)}
          </p>
          <span aria-hidden="true" className="mt-5 inline-flex items-center gap-3 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground group-hover:bg-primary/90 lg:mt-7">
            Read blog <ArrowRight className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" />
          </span>
        </div>
      </article>
      {rest.length > 0 && (
        <div className="mt-6 grid gap-4 border-t pt-5 sm:mt-9 sm:gap-6 sm:pt-7 lg:grid-cols-3 lg:gap-8">
          {rest.map((b, i) => <BlogRow key={b.id} blog={b} className={cn(i > 0 && "max-lg:border-t max-lg:pt-4")} />)}
        </div>
      )}
    </section>
  );
}

export function CategoriesSection({ categories }: { categories: CategoryCount[] }) {
  if (!categories.length) return null;
  return (
    <section aria-labelledby="category-title" id="categories" className="mt-8 scroll-mt-16 border-y bg-muted sm:mt-11 sm:scroll-mt-18">
      <div className={cn(wrap, "py-6 sm:py-8")}>
        <h2 id="category-title" className={cn(heading, "mb-4 sm:mb-5")}>Explore Categories</h2>
        <CategoryIndex categories={categories} />
      </div>
    </section>
  );
}

/** The newest blogs and, beside them, the most read ones. Numbers come from real view counts. */
export function LatestSection({ blogs, popular }: { blogs: BlogSummary[]; popular: BlogSummary[] }) {
  if (!blogs.length) return null;
  return (
    <div className={cn(wrap, "grid gap-x-14 gap-y-11 pt-9 sm:pt-14", popular.length > 0 && "lg:grid-cols-[minmax(0,1fr)_20rem]")}>
      <section aria-labelledby="latest">
        <div className="mb-4 flex items-center justify-between gap-4 sm:mb-6">
          <h2 id="latest" className={heading}>Latest Blogs</h2>
          <Link href="/blogs" className={more}>{UI.viewAll}<ArrowRight aria-hidden="true" className="size-4" /></Link>
        </div>
        <div className={cn("grid gap-x-7 gap-y-5 sm:grid-cols-2 sm:gap-y-10", !popular.length && "lg:grid-cols-3")}>
          {blogs.map((b, i) => <BlogCard key={b.id} blog={b} heading="h3" compact={i > 0} />)}
        </div>
      </section>
      {popular.length > 0 && (
        <section aria-labelledby="popular">
          <div className="lg:sticky lg:top-24 lg:border-l lg:pl-8">
            <h2 id="popular" className={cn(heading, "mb-2 sm:mb-4 lg:min-h-11 lg:content-center")}>{UI.popular}</h2>
            <ol aria-labelledby="popular">
              {popular.map((b, i) => (
                <li key={b.id} className={cn("group relative flex gap-4 py-4", i > 0 && "border-t border-border", i > 2 && "max-sm:hidden")}>
                  <span aria-hidden="true" className="w-10 shrink-0 font-serif text-[2rem] tabular-nums font-medium leading-[0.95] tracking-tight text-primary">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0">
                    <Link href={`/blogs/${b.slug}`} className={cn(cardLink, "block wrap-anywhere text-pretty font-serif text-[1.0625rem] font-semibold leading-[1.28]")}>{b.title}</Link>
                    <span className="mt-1.5 block text-[0.8125rem] text-muted-foreground">{b.views.toLocaleString("en-IN")} views{readTime(b) && ` · ${readTime(b)}`}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </div>
  );
}

/** Chosen by a person, shown like book covers on a shelf. */
export function PicksSection({ picks }: { picks: BlogSummary[] }) {
  if (picks.length < 3) return null;
  return (
    <section aria-labelledby="picks" className={cn(wrap, "pt-11 sm:pt-16")}>
      <h2 id="picks" className={cn(heading, "mb-4 sm:mb-6")}>Editor’s Picks</h2>
      <ul className="scrollbar-none -mx-4 flex snap-x scroll-px-4 gap-3.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 lg:grid-cols-4 sm:overflow-visible sm:px-0 sm:pb-0">
        {picks.map((b) => {
          const { tint } = coverLook(b);
          return (
            <li key={b.id} className={cn("cover group flex min-w-0 aspect-[3/4] w-[62vw] max-w-60 shrink-0 snap-start flex-col justify-between rounded-lg sm:w-auto sm:max-w-none sm:max-lg:aspect-auto", `tint-${tint}`)}>
              <div className="p-4 pb-0 lg:p-5 lg:pb-0">
                <Link href={`/blogs/${b.slug}`} className={cn(cardLink, "wrap-anywhere text-pretty font-serif text-[1.125rem] font-semibold leading-[1.16] tracking-[-0.012em] decoration-current lg:text-[1.25rem]")}>{b.title}</Link>
              </div>
              <BlogCover blog={b} className="mt-3 aspect-[5/4]" />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export type Writer = { handle: string; name: string; count: number };

/** Writing stays in the sticky header. Here readers can meet the contributors. */
export function WriteSection({ writers }: { writers: Writer[] }) {
  return (
    <section aria-labelledby="write" className={cn(wrap, "pt-10 sm:pt-14")}>
      <div className="grid items-center overflow-hidden rounded-2xl bg-muted sm:grid-cols-[minmax(0,1fr)_14rem] lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="p-5 sm:p-8">
          <h2 id="write" className={heading}>Earn by writing blogs</h2>
          <p className="mt-2 max-w-[60ch] leading-6 text-muted-foreground">
            A family recipe, a trip you planned or a problem you solved at work.
            Share what you learned. Original blogs can earn rewards after review and publication.
          </p>
          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/gems" className={more}>How writing rewards work <ArrowRight aria-hidden="true" className="size-4" /></Link>
            <Link href="/gems#refer" className={more}>Refer &amp; Earn <ArrowRight aria-hidden="true" className="size-4" /></Link>
          </div>
          {writers.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4 text-sm">
              <span className="text-muted-foreground">Meet the writers</span>
              {writers.map((w) => <Link key={w.handle} href={`/user/${w.handle}`} className="wrap-anywhere font-semibold underline-offset-4 hover:text-primary hover:underline">{w.name}</Link>)}
            </div>
          )}
        </div>
        <Art art="notebook" tint="teal" className="hidden aspect-auto self-stretch sm:block" />
      </div>
    </section>
  );
}
