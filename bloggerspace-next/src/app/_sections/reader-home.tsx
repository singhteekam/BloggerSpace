import Link from "@/components/ui/link";
import { ArrowRight, Eye, Search } from "lucide-react";
import { BlogCard, Byline, cardFrame as card, cardLink, CategoryName, readTime as minutes } from "@/components/blog/blog-card";
import { BlogCover } from "@/components/blog/blog-cover";
import { CategoryTiles, type CategoryCount } from "@/components/blog/category-tiles";
import { Button } from "@/components/ui/button";
import { UI } from "@/lib/constants/terms";
import type { BlogSummary } from "@/lib/blogs/plain-summary";
import { cn } from "@/lib/utils/cn";
import { AuthCtaButton } from "./auth-cta-button";
import { HomeArt } from "./home-art";

const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const heading = "font-serif text-[1.625rem] font-semibold leading-tight tracking-tight sm:text-3xl";
const Heading = ({ id, title, href, link }: { id: string; title: string; href?: string; link?: string }) => (
  <div className="mb-5 flex items-end justify-between gap-4 sm:mb-6">
    <h2 id={id} className={heading}>{title}</h2>
    {href && <Link href={href} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline">{link}<ArrowRight aria-hidden="true" className="size-4" /></Link>}
  </div>
);

export function HomeHero() {
  return (
    <section className="hero border-b border-border">
      <div className={cn(wrap, "grid grid-cols-[minmax(0,1fr)] items-center gap-8 pb-9 pt-8 sm:pt-12 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:pb-12 lg:gap-14")}>
        <div>
          <h1 className="font-serif text-[clamp(1.9rem,9.8vw,2.5rem)] font-semibold leading-[1.04] tracking-tight sm:text-[3.25rem] md:text-[2.5rem] lg:text-[3.5rem] xl:text-[3.75rem]">Discover ideas.<br /><span className="text-primary">Share experiences.</span></h1>
          <p className="mt-4 max-w-[46ch] text-[1.0625rem] leading-7 text-muted-foreground sm:mt-5 sm:text-lg sm:leading-8">Practical guides, personal stories and fresh perspectives from people who have something worth sharing.</p>
          <form action="/blogs" role="search" className="mt-6 flex max-w-xl items-center rounded-2xl border border-input bg-card p-1.5 shadow-sm focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/40 sm:mt-7">
            <Search aria-hidden="true" className="ml-3 size-5 shrink-0 text-muted-foreground" />
            <input name="q" type="search" required maxLength={100} aria-label={UI.search} placeholder={UI.search} className="h-11 min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-muted-foreground" />
            <Button type="submit" className="h-11 rounded-xl px-5">Search</Button>
          </form>
          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <Button asChild className="h-11 rounded-xl max-sm:flex-1"><Link href="/blogs">{UI.explore}<ArrowRight className="size-4" /></Link></Button>
            <AuthCtaButton label={UI.write} variant="ghost" className="h-11 rounded-xl border border-input bg-card max-sm:flex-1" arrow={false} />
          </div>
        </div>
        <HomeArt className="hero-art mx-auto h-auto w-full max-w-[29rem] max-md:hidden" />
      </div>
    </section>
  );
}

export function CategoriesSection({ categories }: { categories: CategoryCount[] }) {
  if (!categories.length) return null;
  return (
    <section aria-labelledby="categories" className={cn(wrap, "pt-9 sm:pt-12")}>
      <Heading id="categories" title="Explore Categories" />
      <CategoryTiles categories={categories} />
    </section>
  );
}

/** One large card and, next to it, up to three smaller ones. */
export function FeaturedSection({ blogs }: { blogs: BlogSummary[] }) {
  const [first, ...rest] = blogs;
  if (!first) return null;
  return (
    <section aria-labelledby="featured" className={cn(wrap, "pt-11 sm:pt-14")}>
      <Heading id="featured" title="Featured Blogs" />
      <div className={cn("grid gap-4 sm:gap-5", rest.length > 0 && "lg:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)]")}>
        <article className={cn(card, "flex flex-col")}>
          <BlogCover blog={first} className="aspect-[2/1] lg:aspect-auto lg:min-h-72 lg:flex-1" />
          <div className="flex flex-col p-5 sm:p-7">
            <CategoryName name={first.category} />
            <h3 className="mt-2.5 text-balance font-serif text-2xl font-semibold leading-[1.18] tracking-tight sm:text-[2rem]"><Link href={`/blogs/${first.slug}`} className={cardLink}>{first.title}</Link></h3>
            {first.intro && <p className="mt-3 max-w-[60ch] leading-7 text-muted-foreground">{first.intro}</p>}
            <div className="mt-auto flex items-end justify-between gap-4 pt-5"><Byline b={first} /><span aria-hidden="true" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground">{UI.read}<ArrowRight className="size-4" /></span></div>
          </div>
        </article>
        <div className="grid gap-4 sm:gap-5">
          {rest.slice(0, 3).map((b) => (
            <article key={b.id} className={cn(card, "grid grid-cols-[6.75rem_minmax(0,1fr)] sm:grid-cols-[11rem_minmax(0,1fr)]")}>
              <BlogCover blog={b} className="cover-narrow aspect-auto h-full" />
              <div className="p-4 sm:p-5">
                <CategoryName name={b.category} />
                <h3 className="mt-1.5 font-serif text-lg font-semibold leading-snug tracking-tight"><Link href={`/blogs/${b.slug}`} className={cardLink}>{b.title}</Link></h3>
                {b.intro && <p className="mt-1.5 text-sm leading-6 text-muted-foreground max-sm:hidden">{b.intro}</p>}
                <p className="mt-2 text-[0.8125rem] text-muted-foreground">{[b.author, minutes(b)].filter(Boolean).join(" · ")}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function LatestSection({ blogs }: { blogs: BlogSummary[] }) {
  if (!blogs.length) return null;
  return (
    <section aria-labelledby="latest" className={cn(wrap, "pt-12 sm:pt-16")}>
      <Heading id="latest" title="Latest Blogs" href="/blogs" link={UI.viewAll} />
      <div className="grid gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
        {blogs.map((b, i) => <BlogCard key={b.id} blog={b} heading="h3" compact={i > 0} />)}
      </div>
    </section>
  );
}

/** Two short lists that look different on purpose: numbers from real view counts, and a choice made by a person. */
export function PopularSection({ popular, picks }: { popular: BlogSummary[]; picks: BlogSummary[] }) {
  if (!popular.length && !picks.length) return null;
  return (
    <section className={cn(wrap, "grid gap-10 pt-12 sm:pt-16 lg:grid-cols-2 lg:gap-14")}>
      {popular.length > 0 && (
        <div>
          <Heading id="popular" title={UI.popular} />
          <ol aria-labelledby="popular" className="space-y-1">
            {popular.map((b, i) => (
              <li key={b.id} className="group relative -mx-3 flex gap-4 rounded-2xl px-3 py-3 hover:bg-muted">
                <span aria-hidden="true" className="w-9 shrink-0 text-center font-serif text-[2.125rem] font-semibold leading-none text-primary/45">{i + 1}</span>
                <span className="min-w-0">
                  <Link href={`/blogs/${b.slug}`} className={cn(cardLink, "block font-semibold leading-snug")}>{b.title}</Link>
                  <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[0.8125rem] text-muted-foreground"><Eye aria-hidden="true" className="size-3.5" />{b.views.toLocaleString("en-IN")} views{minutes(b) && ` · ${minutes(b)}`}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {picks.length > 0 && (
        <div>
          <Heading id="picks" title="Editor’s Picks" />
          <ul aria-labelledby="picks" className="grid grid-cols-2 gap-3 sm:gap-4">
            {picks.map((b) => (
              <li key={b.id} className={cn(card, "flex flex-col")}>
                <BlogCover blog={b} className="aspect-[5/2]" />
                <div className="p-3.5 sm:p-4">
                  <Link href={`/blogs/${b.slug}`} className={cn(cardLink, "block text-[0.9375rem] font-semibold leading-snug")}>{b.title}</Link>
                  <span className="mt-1.5 block text-[0.8125rem] text-muted-foreground">{b.category}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function WriteBand() {
  return (
    <section className={cn(wrap, "py-14 sm:py-20")}>
      <div className="hero relative overflow-hidden rounded-3xl border border-border bg-card px-6 py-9 sm:px-12 sm:py-12">
        <svg aria-hidden="true" viewBox="0 0 160 100" className="tone-indigo absolute -bottom-5 right-4 w-60 max-md:hidden"><use href="/brand/covers.svg#write" /></svg>
        <div className="relative max-w-[34rem]">
          <h2 className="font-serif text-[1.75rem] font-semibold leading-tight tracking-tight sm:text-4xl">Have something worth sharing?</h2>
          <p className="mt-3 leading-7 text-muted-foreground">Write about what you know, made, cooked, fixed or lived through. An editor reads every blog before it goes online. <Link href="/guidelines" className="font-medium text-primary underline underline-offset-4">How it works</Link></p>
          <AuthCtaButton label={UI.write} className="mt-6 h-12 rounded-xl px-6" />
        </div>
      </div>
    </section>
  );
}
