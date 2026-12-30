import { cn } from "@/lib/utils/cn";

/**
 * A placeholder with the shape of what is coming. It appears only when the wait is longer than a
 * moment (see `.skeleton` in globals.css), so fast answers do not flash it.
 */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn("skeleton rounded-md", className)} {...props} />;
}
