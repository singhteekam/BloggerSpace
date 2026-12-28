import Link from "@/components/ui/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LinkPending } from "@/components/layout/link-pending";
import { cn } from "@/lib/utils/cn";

type Props = {
  page: number;
  totalPages: number;
  basePath: string; // e.g. "/blogs"
  preservedParams?: string; // serialised query string of params to keep (q, category, tag)
};

// Real links, so search engines can follow them to every article. Page 1 always
// links to the bare URL: "?page=1" would be a second address for the same page.
export function Pagination({ page, totalPages, basePath, preservedParams = "" }: Props) {
  if (totalPages <= 1) return null;

  const hrefFor = (p: number) => {
    const next = new URLSearchParams(preservedParams);
    next.delete("page");
    if (p > 1) next.set("page", String(p));
    const qs = next.toString();
    return qs ? `${basePath}?${qs}` : basePath;
  };

  const pages: (number | "…")[] = [];
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || Math.abs(i - page) <= 1) {
      pages.push(i);
    } else if (pages[pages.length - 1] !== "…") {
      pages.push("…");
    }
  }

  return (
    <nav className="flex flex-wrap items-center justify-center gap-1" aria-label="Pagination">
      <Step href={page > 1 ? hrefFor(page - 1) : undefined} label="Previous page" rel="prev">
        <ChevronLeft className="size-4" />
      </Step>

      {pages.map((p, i) =>
        p === "…" ? (
          <span key={`ellipsis-${i}`} className="px-2 text-muted-foreground">
            …
          </span>
        ) : (
          <Button
            key={`page-${p}`}
            asChild
            variant={p === page ? "default" : "outline"}
            size="icon"
            className={cn("relative", p === page && "pointer-events-none")}
          >
            <Link
              href={hrefFor(p)}
              prefetch={false}
              aria-label={`Page ${p}`}
              aria-current={p === page ? "page" : undefined}
            >
              {p}
              <LinkPending />
            </Link>
          </Button>
        ),
      )}

      <Step href={page < totalPages ? hrefFor(page + 1) : undefined} label="Next page" rel="next">
        <ChevronRight className="size-4" />
      </Step>
    </nav>
  );
}

function Step({
  href,
  label,
  rel,
  children,
}: {
  href?: string;
  label: string;
  rel: "prev" | "next";
  children: React.ReactNode;
}) {
  if (!href) {
    return (
      <Button variant="outline" size="icon" disabled aria-label={label}>
        {children}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" size="icon" className="relative">
      <Link href={href} prefetch={false} rel={rel} aria-label={label}>
        {children}
        <LinkPending />
      </Link>
    </Button>
  );
}
