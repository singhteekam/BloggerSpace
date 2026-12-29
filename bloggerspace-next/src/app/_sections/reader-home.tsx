import Link from "@/components/ui/link";
import { ArrowRight } from "lucide-react";
import { BlogCard, BlogRow, cardLink, readTime } from "@/components/blog/blog-card";
import { Art, BlogCover } from "@/components/blog/blog-cover";
import { CategoryIndex, type CategoryCount } from "@/components/blog/category-tiles";
import { coverLook } from "@/lib/blogs/look";
import { UI } from "@/lib/constants/terms";
import type { BlogSummary } from "@/lib/blogs/plain-summary";
import { cn } from "@/lib/utils/cn";
import { AuthCtaButton } from "./auth-cta-button";

const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const heading = "font-serif text-[1.625rem] font-semibold leading-tight tracking-[-0.015em] sm:text-[1.875rem]";
const more = "inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline";

export function Masthead() {
  return (
    <div className={cn(wrap, "pb-4 pt-5 sm:flex sm:items-baseline sm:justify-between sm:gap-8 sm:pb-6 sm:pt-8")}>
      <h1 className="font-serif text-[clamp(1.25rem,5.9vw,1.625rem)] font-semibold leading-tight tracking-[-0.02em] sm:text-[2.125rem]">Discover ideas. Share experiences.</h1>
      <p className="text-[0.9375rem] leading-6 text-muted-foreground max-sm:hidden lg:text-base">Guides, stories and perspectives, reviewed before they go online.</p>
    </div>
  );
}

/** One blog in large type on its own two colours, and up to three beside each other below it. */
export function FeaturedSection({ blogs }: { blogs: BlogSummary[] }) {
  const [first, ...rest] = blogs;
  if (!first) return null;
  return (
    <section aria-labelledby="featured" className={wrap}>
      <h2 id="featured" className="sr-only">Featured Blogs</h2>
      <article className={cn("group relative grid overflow-hidden rounded-2xl bg-(--d) text-(--p) md:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)]", `tint-${coverLook(first).tint}`)}>
        <BlogCover blog={first} className="md:aspect-auto md:min-h-[26rem]" />
        <div className="flex flex-col p-5 pb-6 sm:p-8 lg:p-10">
          <p className="text-sm font-semibold opacity-85">{first.category}</p>
          <h3 className="mt-2 text-pretty font-serif text-[1.875rem] font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[2.25rem] lg:text-[2.75rem]"><Link href={`/blogs/${first.slug}`} className={cn(cardLink, "decoration-(--a) after:rounded-2xl focus-visible:after:ring-inset focus-visible:after:ring-offset-0")}>{first.title}</Link></h3>
          {first.intro && <p className="mt-3 max-w-[44ch] text-[1.0625rem] leading-7 opacity-85 sm:mt-4">{first.intro}</p>}
          <p className="mt-auto pt-5 text-sm leading-5 opacity-85"><span className="font-semibold">{first.author}</span>{[first.date, readTime(first)].filter(Boolean).map((f) => ` · ${f}`)}</p>
        </div>
      </article>
      {rest.length > 0 && (
        <div className="mt-5 grid gap-5 sm:mt-7 lg:grid-cols-3 lg:gap-8">
          {rest.slice(0, 3).map((b, i) => <BlogRow key={b.id} blog={b} className={cn(i > 0 && "max-lg:border-t max-lg:border-border max-lg:pt-5")} />)}
        </div>
      )}
    </section>
  );
}

export function CategoriesSection({ categories }: { categories: CategoryCount[] }) {
  if (!categories.length) return null;
  return (
    <section aria-labelledby="categories" className="mt-9 border-y border-border bg-muted sm:mt-12">
      <div className={cn(wrap, "py-6 sm:py-8 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:items-baseline lg:gap-8")}>
        <h2 id="categories" className="text-sm font-semibold text-muted-foreground max-lg:mb-1.5">Explore Categories</h2>
        <CategoryIndex categories={categories} />
      </div>
    </section>
  );
}

/** The newest blogs and, beside them, the most read ones. Numbers come from real view counts. */
export function LatestSection({ blogs, popular }: { blogs: BlogSummary[]; popular: BlogSummary[] }) {
  if (!blogs.length) return null;
  return (
    <div className={cn(wrap, "grid gap-x-14 gap-y-11 pt-9 sm:pt-14", popular.length > 0 && "lg:grid-cols-[minmax(0,1fr)_19rem]")}>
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
          <div className="lg:sticky lg:top-24">
            <h2 id="popular" className={cn(heading, "mb-2 sm:mb-4 lg:min-h-11 lg:content-center")}>{UI.popular}</h2>
            <ol aria-labelledby="popular">
              {popular.map((b, i) => (
                <li key={b.id} className={cn("group relative flex gap-4 py-4", i > 0 && "border-t border-border", i > 2 && "max-sm:hidden")}>
                  <span aria-hidden="true" className="w-7 shrink-0 font-serif text-[2.25rem] font-medium leading-[0.95] tracking-tight text-primary">{i + 1}</span>
                  <span className="min-w-0">
                    <Link href={`/blogs/${b.slug}`} className={cn(cardLink, "block text-pretty font-serif text-[1.125rem] font-semibold leading-[1.28]")}>{b.title}</Link>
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
      <ul className="scrollbar-none -mx-4 flex snap-x scroll-px-4 gap-3.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0">
        {picks.map((b) => {
          const { art, tint } = coverLook(b);
          return (
            <li key={b.id} className={cn("cover group flex aspect-[3/4] w-[62vw] max-w-60 shrink-0 snap-start flex-col justify-between rounded-lg sm:w-auto sm:max-w-none", `tint-${tint}`)}>
              <div className="p-4 pb-0 lg:p-5 lg:pb-0">
                <Link href={`/blogs/${b.slug}`} className={cn(cardLink, "text-pretty font-serif text-[1.25rem] font-semibold leading-[1.16] tracking-[-0.012em] decoration-current lg:text-[1.4375rem]")}>{b.title}</Link>
              </div>
              <Art art={art} tint={tint} className="mt-3 aspect-[5/4]" />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export type Writer = { handle: string; name: string; count: number };

/** Who writes here, and an invitation to join them. */
export function WriteSection({ writers }: { writers: Writer[] }) {
  return (
    <section aria-labelledby="write" className={cn(wrap, "pt-11 sm:pt-16")}>
      <div className="grid overflow-hidden rounded-2xl bg-muted md:grid-cols-[17rem_minmax(0,1fr)]">
        <Art art="notebook" tint="teal" className="aspect-[5/2] md:aspect-auto" />
        <div className="p-5 pb-6 sm:p-8">
          <h2 id="write" className={heading}>Know something worth sharing?</h2>
          <p className="mt-2 max-w-[58ch] leading-7 text-muted-foreground">A trip, a recipe, a hard week at work, a bug you finally fixed. Write about any subject you know well. We review every new blog before it goes online. <Link href="/guidelines" className="font-medium text-primary underline underline-offset-4">How it works</Link></p>
          <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-4">
            <AuthCtaButton label={UI.write} className="px-6 max-sm:w-full" />
            {writers.length > 1 && (
              <p className="text-sm leading-6 text-muted-foreground">Already writing here:{" "}
                {writers.map((w, i) => <span key={w.handle}>{i > 0 && ", "}<Link href={`/user/${w.handle}`} className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-primary">{w.name}</Link></span>)}
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
