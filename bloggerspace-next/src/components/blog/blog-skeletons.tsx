import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

/** The shape of one `BlogCard compact`: cover, title, author and date. */
export function BlogCardSkeleton() {
  return (
    <div className="flex flex-col max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_6.5rem] max-sm:items-start max-sm:gap-4 max-sm:border-t max-sm:border-border max-sm:pt-5">
      <Skeleton className="aspect-[16/10] w-full rounded-lg max-sm:order-2 max-sm:aspect-square" />
      <div className="space-y-2 pt-4 max-sm:pt-0">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-3.5 w-40 max-w-full" />
      </div>
    </div>
  );
}

/** The rows of a list of blogs. `cover`: the widths of the real covers, so nothing moves. */
export function BlogRowsSkeleton({ rows = 3, cover = "w-20 sm:w-36" }: { rows?: number; cover?: string }) {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Loading blogs</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 border-b border-border py-4 sm:gap-5">
          <Skeleton className={cn("aspect-square shrink-0 rounded-lg sm:aspect-[16/10]", cover)} />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-5 w-11/12 max-w-md" />
            <Skeleton className="h-3.5 w-36 max-w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
