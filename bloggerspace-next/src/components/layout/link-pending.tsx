"use client";

import { useLinkStatus } from "next/link";
import { cn } from "@/lib/utils/cn";

/**
 * Thin progress bar shown while the parent <Link> is navigating. Article and
 * listing pages have no loading.tsx on purpose: a streamed skeleton commits the
 * response to "200 OK" before we know whether the content exists.
 * The parent must be `relative`.
 */
export function LinkPending({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      aria-hidden="true"
      className={cn("absolute inset-x-0 top-0 h-0.5 animate-pulse rounded-full bg-primary", className)}
    />
  );
}
