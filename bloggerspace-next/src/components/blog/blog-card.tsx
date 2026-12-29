import Link from "@/components/ui/link";
import { LinkPending } from "@/components/layout/link-pending";
import { categoryLook } from "@/lib/blogs/look";
import type { BlogSummary } from "@/lib/blogs/plain-summary";
import { cn } from "@/lib/utils/cn";
import { BlogCover } from "./blog-cover";

// The whole card is the link. Screen readers hear one name: the title.
export const cardLink = "after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring group-hover:text-primary";
export const cardFrame = "group relative overflow-hidden rounded-2xl border border-border bg-card transition-[box-shadow,transform,border-color] duration-300 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg motion-reduce:transform-none";

export function CategoryName({ name, className }: { name: string; className?: string }) {
  const { tone, icon: Icon } = categoryLook(name);
  return <p className={cn("flex items-center gap-1.5 text-[0.8125rem] font-semibold tone-ink", `tone-${tone}`, className)}><Icon aria-hidden="true" className="size-3.5 shrink-0" />{name}</p>;
}

export const readTime = (b: BlogSummary) => (b.minutes > 0 ? `${b.minutes} min read` : "");

export function Byline({ b, views = false, className }: { b: BlogSummary; views?: boolean; className?: string }) {
  const facts = [b.date, readTime(b), views && b.views > 0 && `${b.views.toLocaleString("en-IN")} ${b.views === 1 ? "view" : "views"}`];
  return <p className={cn("text-[0.8125rem] leading-5 text-muted-foreground", className)}><span className="font-medium text-foreground">{b.author}</span><br />{facts.filter(Boolean).join(" · ")}</p>;
}

/** One card for every grid of blogs. `compact`: on phones the picture sits beside the title, which keeps long lists short. */
export function BlogCard({ blog: b, heading: Title = "h2", views = false, compact = false }: { blog: BlogSummary; heading?: "h2" | "h3"; views?: boolean; compact?: boolean }) {
  return (
    <article className={cn(cardFrame, "flex h-full flex-col", compact && "max-sm:grid max-sm:grid-cols-[6.75rem_minmax(0,1fr)]")}>
      <BlogCover blog={b} className={compact ? "max-sm:[--art:88%] max-sm:aspect-auto" : "max-sm:aspect-[2/1]"} />
      <div className={cn("flex flex-1 flex-col p-5", compact && "max-sm:p-4")}>
        <CategoryName name={b.category} />
        <Title className={cn("mt-2 font-serif text-xl font-semibold leading-snug tracking-tight", compact && "max-sm:mt-1.5 max-sm:text-lg")}>
          <Link href={`/blogs/${b.slug}`} className={cardLink}><LinkPending className="z-10" />{b.title}</Link>
        </Title>
        {b.intro && <p className="mt-2 text-sm leading-6 text-muted-foreground">{b.intro}</p>}
        <Byline b={b} views={views} className={cn("mt-auto pt-4", compact && "max-sm:pt-2")} />
      </div>
    </article>
  );
}
