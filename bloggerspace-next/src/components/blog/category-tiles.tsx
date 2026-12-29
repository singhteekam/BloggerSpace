import Link from "@/components/ui/link";
import { cn } from "@/lib/utils/cn";

export type CategoryCount = { name: string; count?: number };

/** Real categories only, set like the index of a book. The chosen one leads back to all blogs. */
export function CategoryIndex({ categories, active = [], small = false, className }: { categories: CategoryCount[]; active?: string[]; small?: boolean; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap items-baseline gap-x-6 gap-y-0.5 sm:gap-x-8 sm:gap-y-1", small && "scrollbar-none max-sm:-mx-4 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-4 max-sm:whitespace-nowrap", className)}>
      {categories.map(({ name, count }) => {
        const on = active.includes(name);
        return (
          <li key={name}>
            <Link
              href={on ? "/blogs" : `/blogs?category=${encodeURIComponent(name)}`}
              aria-current={on ? "true" : undefined}
              aria-label={count === undefined ? undefined : `${name}, ${count} ${count === 1 ? "blog" : "blogs"}`}
              className={cn("inline-flex min-h-11 items-center rounded font-serif text-[1.375rem] font-medium leading-tight tracking-[-0.012em] decoration-accent decoration-[3px] underline-offset-[0.3em] transition-colors hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[1.625rem]", small && "min-h-10 text-lg sm:text-xl", on && "text-primary underline")}
            >
              {name}
              {count !== undefined && <span aria-hidden="true" className="mb-3 ml-1 font-sans text-xs font-medium tracking-normal text-muted-foreground">{count}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
