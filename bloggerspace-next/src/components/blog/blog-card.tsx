import Link from "@/components/ui/link";
import { LinkPending } from "@/components/layout/link-pending";
import type { BlogSummary } from "@/lib/blogs/plain-summary";
import { cn } from "@/lib/utils/cn";
import { BlogCover } from "./blog-cover";

// The whole card is the link. Screen readers hear one name: the title.
export const cardLink = "after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-offset-4 focus-visible:after:ring-offset-background decoration-primary/60 decoration-[0.07em] underline-offset-[0.16em] group-hover:underline";

export function CategoryName({ name, className }: { name: string; className?: string }) {
  return <p className={cn("text-[0.8125rem] font-semibold leading-5 text-primary", className)}>{name}</p>;
}

export const readTime = (b: BlogSummary) => (b.minutes > 0 ? `${b.minutes} min read` : "");

/** Author, date and reading time on one line. */
export function Byline({ b, views = false, className }: { b: BlogSummary; views?: boolean; className?: string }) {
  const facts = [b.date, readTime(b)];
  const seen = views && b.views > 0 && `${b.views.toLocaleString("en-IN")} ${b.views === 1 ? "view" : "views"}`;
  return <p className={cn("wrap-anywhere text-[0.8125rem] leading-5 text-muted-foreground [word-spacing:0.08em]", className)}><span className="font-medium text-foreground">{b.author}</span>{facts.filter(Boolean).map((f) => <span key={String(f)}> · <span className="whitespace-nowrap">{f}</span></span>)}{seen && <span className="max-sm:hidden"> · {seen}</span>}</p>;
}

/** One card for every grid of blogs. `compact`: on phones the picture sits beside the title, which keeps long lists short. */
export function BlogCard({ blog: b, heading: Title = "h2", views = false, compact = false }: { blog: BlogSummary; heading?: "h2" | "h3"; views?: boolean; compact?: boolean }) {
  return (
    <article className={cn("group relative flex h-full min-w-0 flex-col", compact && "max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_6.5rem] max-sm:items-start max-sm:gap-4 max-sm:border-t max-sm:border-border max-sm:pt-5")}>
      <BlogCover blog={b} className={cn("rounded-lg", compact && "max-sm:order-2 max-sm:aspect-square")} />
      <div className={cn("flex min-w-0 flex-1 flex-col pt-4", compact && "max-sm:pt-0")}>
        {b.category && <CategoryName name={b.category} />}
        <Title className="mt-1 wrap-anywhere text-pretty font-serif text-[1.1875rem] font-semibold leading-[1.22] tracking-[-0.012em]">
          <Link href={`/blogs/${b.slug}`} className={cardLink}><LinkPending className="z-10" />{b.title}</Link>
        </Title>
        {b.intro && <p className={cn("mt-2 line-clamp-3 text-[0.9375rem] leading-6 text-muted-foreground", compact && "max-sm:hidden")}>{b.intro}</p>}
        <Byline b={b} views={views} className={cn("mt-auto pt-2.5", compact && "max-sm:pt-1.5")} />
      </div>
    </article>
  );
}

/** Picture, title and author in one short row. */
export function BlogRow({ blog: b, heading: Title = "h3", className }: { blog: BlogSummary; heading?: "h2" | "h3"; className?: string }) {
  return (
    <article className={cn("group relative grid min-w-0 grid-cols-[minmax(0,1fr)_5rem] items-center gap-3.5 sm:grid-cols-[5.75rem_minmax(0,1fr)]", className)}>
      <BlogCover blog={b} className="aspect-square rounded-xl max-sm:order-2" />
      <div className="min-w-0">
        <CategoryName name={b.category} />
        <Title className="mt-1 wrap-anywhere text-pretty font-serif text-[1.0625rem] font-semibold leading-[1.24] tracking-[-0.01em]"><Link href={`/blogs/${b.slug}`} className={cardLink}>{b.title}</Link></Title>
        <p className="mt-1.5 wrap-anywhere text-[0.8125rem] leading-5 text-muted-foreground">{[b.author, readTime(b)].filter(Boolean).join(" · ")}</p>
      </div>
    </article>
  );
}
