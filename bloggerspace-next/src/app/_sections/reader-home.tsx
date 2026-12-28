import Link from "@/components/ui/link";
import { ArrowRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ArticleSummary } from "@/lib/articles/summary";
import { cn } from "@/lib/utils/cn";
import { AuthCtaButton } from "./auth-cta-button";

const wrap = "mx-auto max-w-6xl px-5 sm:px-6";
const heading = "font-serif text-2xl font-semibold tracking-tight";
const titleLink = "after:absolute after:inset-0 group-hover:text-primary focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring transition-colors";
const facts = (a: ArticleSummary) => [a.author, a.date, a.minutes > 0 && `${a.minutes} min read`].filter(Boolean).join(" · ");
const topicHref = (name: string) => `/blogs?category=${encodeURIComponent(name)}`;

export function HomeIntro() {
  return (
    <section className={cn(wrap, "flex flex-col gap-5 pb-8 pt-10 md:flex-row md:items-end md:justify-between md:gap-10 md:pt-14")}>
      <div>
        <h1 className="max-w-[24ch] text-balance font-serif text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">Practical answers, worked through with examples</h1>
        <p className="mt-3 max-w-[56ch] leading-7 text-muted-foreground">By Teekam Singh and community writers. Nothing is published without an editor&apos;s approval, and articles made with help from AI say so.</p>
      </div>
      <form action="/blogs" role="search" className="flex w-full gap-2 md:max-w-sm">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search articles</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input name="q" type="search" required maxLength={100} placeholder="Search articles" className="h-11 w-full rounded-lg border border-input bg-card pl-10 pr-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm" />
        </label>
        <Button type="submit" className="h-11">Search</Button>
      </form>
    </section>
  );
}

/** The large article and, next to it, the other picks. */
export function PicksSection({ picks }: { picks: ArticleSummary[] }) {
  const [first, ...rest] = picks;
  if (!first) return null;
  return (
    <section className={cn(wrap, "grid gap-8 pb-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-14")}>
      <article className="group relative self-start rounded-2xl bg-primary/5 p-6 sm:p-9">
        <p className="text-sm font-medium text-primary">{first.category}</p>
        <h2 className="mt-2 font-serif text-2xl font-semibold leading-tight tracking-tight sm:text-[2.125rem]"><Link href={`/blogs/${first.slug}`} className={titleLink}>{first.title}</Link></h2>
        {first.excerpt && <p className="mt-4 max-w-[62ch] leading-8 text-muted-foreground sm:text-[1.0625rem]">{first.excerpt}</p>}
        <p className="mt-5 text-sm text-muted-foreground">{facts(first)}</p>
      </article>
      {rest.length > 0 && (
        <div>
          <h2 className="font-serif text-xl font-semibold tracking-tight">Editor&apos;s picks</h2>
          <ul className="mt-2 divide-y divide-border">{rest.map((a) => <li key={a.id}><Row a={a} /></li>)}</ul>
        </div>
      )}
    </section>
  );
}

function Row({ a, excerpt = false }: { a: ArticleSummary; excerpt?: boolean }) {
  return (
    <article className="group relative py-4">
      <p className="text-xs font-medium text-primary">{a.category}</p>
      <h3 className={cn("mt-1 font-semibold leading-snug", excerpt ? "font-serif text-lg tracking-tight" : "text-[0.9375rem]")}><Link href={`/blogs/${a.slug}`} className={titleLink}>{a.title}</Link></h3>
      {excerpt && a.excerpt && <p className="mt-1.5 line-clamp-2 text-sm leading-6 text-muted-foreground">{a.excerpt}</p>}
      <p className="mt-1.5 text-xs text-muted-foreground">{facts(a)}</p>
    </article>
  );
}

export function LatestSection({ articles }: { articles: ArticleSummary[] }) {
  if (!articles.length) return null;
  return (
    <section className={cn(wrap, "py-10")}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className={heading}>Latest</h2>
        <Link href="/blogs" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline">All articles<ArrowRight aria-hidden="true" className="size-4" /></Link>
      </div>
      <ul className="mt-1 grid gap-x-12 md:grid-cols-2">{articles.map((a) => <li key={a.id} className="border-b border-border"><Row a={a} excerpt /></li>)}</ul>
    </section>
  );
}

export type Topic = { name: string; count: number };

export function PopularSection({ popular, topics }: { popular: ArticleSummary[]; topics: Topic[] }) {
  if (!popular.length && !topics.length) return null;
  return (
    <section className={cn(wrap, "grid gap-12 py-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-14")}>
      {popular.length > 0 && (
        <div>
          <h2 className={heading}>Most read</h2>
          <ol className="mt-3 divide-y divide-border">
            {popular.map((a, i) => (
              <li key={a.id} className="group relative flex items-baseline gap-4 py-3.5">
                <span aria-hidden="true" className="w-5 shrink-0 font-serif text-xl font-semibold text-primary/60">{i + 1}</span>
                <span className="min-w-0"><Link href={`/blogs/${a.slug}`} className={cn(titleLink, "block font-medium leading-snug")}>{a.title}</Link><span className="mt-1 block text-xs text-muted-foreground">{a.category}{a.minutes > 0 && ` · ${a.minutes} min read`}</span></span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {topics.length > 0 && (
        <nav aria-labelledby="topics">
          <h2 id="topics" className={heading}>Topics</h2>
          <ul className="mt-3 divide-y divide-border">{topics.map((t) => <li key={t.name}><Link href={topicHref(t.name)} className="flex min-h-12 items-center justify-between gap-4 py-2 font-medium hover:text-primary">{t.name}<span className="text-sm font-normal text-muted-foreground">{t.count} {t.count === 1 ? "article" : "articles"}</span></Link></li>)}</ul>
        </nav>
      )}
    </section>
  );
}

export function WriteStrip() {
  return (
    <section className="border-t border-border bg-muted/40">
      <div className={cn(wrap, "flex flex-col gap-5 py-10 sm:flex-row sm:items-center sm:justify-between")}>
        <div>
          <h2 className="font-serif text-xl font-semibold tracking-tight">Know something worth sharing?</h2>
          <p className="mt-1.5 max-w-[58ch] text-sm leading-6 text-muted-foreground">Write about any subject you know well. An editor reads it before it goes online. <Link href="/guidelines" className="text-primary underline underline-offset-4">How it works</Link></p>
        </div>
        <div className="shrink-0"><AuthCtaButton label="Write an article" size="lg" /></div>
      </div>
    </section>
  );
}
