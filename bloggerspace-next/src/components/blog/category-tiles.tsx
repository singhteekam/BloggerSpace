import Link from "@/components/ui/link";
import { categoryLook } from "@/lib/blogs/look";
import { cn } from "@/lib/utils/cn";

export type CategoryCount = { name: string; count?: number };

/** Real categories only. The chosen one leads back to all blogs. A row to swipe on phones, a grid on larger screens. */
export function CategoryTiles({ categories, active = [] }: { categories: CategoryCount[]; active?: string[] }) {
  return (
    <ul className="scrollbar-none -mx-4 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] sm:gap-3 sm:overflow-visible sm:px-0">
      {categories.map(({ name, count }) => {
        const { tone, icon: Icon } = categoryLook(name);
        const on = active.includes(name);
        return (
          <li key={name} className="shrink-0 snap-start">
            <Link href={on ? "/blogs" : `/blogs?category=${encodeURIComponent(name)}`} aria-current={on ? "true" : undefined} className={cn("group flex h-full min-h-16 items-center gap-3 rounded-2xl border bg-card py-2.5 pl-2.5 pr-4 transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", on ? "border-primary ring-1 ring-primary" : "border-border")}>
              <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl tone-fill", `tone-${tone}`)}><Icon aria-hidden="true" className="size-5" /></span>
              <span className="min-w-0 max-sm:max-w-40">
                <span className="block text-sm font-semibold leading-tight">{name}</span>
                {count !== undefined && <span className="mt-0.5 block text-xs text-muted-foreground">{count} {count === 1 ? "blog" : "blogs"}</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
