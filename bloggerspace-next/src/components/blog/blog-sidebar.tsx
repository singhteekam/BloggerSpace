import Link from "@/components/ui/link";
import { UI } from "@/lib/constants/terms";
import type { BlogSummary } from "@/lib/blogs/plain-summary";
import { cn } from "@/lib/utils/cn";

type Heading = { id: string; level: number; text: string };

export function Outline({ headings, className }: { headings: Heading[]; className?: string }) {
  return (
    <ul className={className}>
      {headings.map((h) => (
        <li key={h.id} className={h.level === 3 ? "pl-4" : undefined}>
          <a href={`#${h.id}`} className="block rounded py-1.5 leading-5 text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{h.text}</a>
        </li>
      ))}
    </ul>
  );
}

/** Beside the text on large screens: the parts of this blog, then what others read. It stays in view and scrolls on its own. */
export function BlogSidebar({ headings, popular }: { headings: Heading[]; popular: BlogSummary[] }) {
  if (!headings.length && !popular.length) return null;
  return (
    <aside className="max-lg:hidden">
      <div className="scrollbar-none sticky top-20 max-h-[calc(100dvh-5rem)] overflow-y-auto pb-8 pt-3 text-[0.9375rem]">
        {headings.length > 0 && (
          <nav aria-label="In this blog">
            <p className="font-semibold">In this blog</p>
            <Outline headings={headings} className="mt-1.5" />
          </nav>
        )}
        {popular.length > 0 && (
          <section aria-labelledby="sidebar-popular" className={cn(headings.length > 0 && "mt-7 border-t border-border pt-6")}>
            <h2 id="sidebar-popular" className="font-semibold">{UI.popular}</h2>
            <ol className="mt-1">
              {popular.map((b, i) => (
                <li key={b.id} className="flex gap-3 py-2.5">
                  <span aria-hidden="true" className="w-4 shrink-0 font-serif text-xl leading-6 text-primary">{i + 1}</span>
                  <Link href={`/blogs/${b.slug}`} className="text-pretty font-serif text-[1.0625rem] font-medium leading-6 underline-offset-4 hover:text-primary hover:underline">{b.title}</Link>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </aside>
  );
}
