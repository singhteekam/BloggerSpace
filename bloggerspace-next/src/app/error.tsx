"use client";

import { useEffect } from "react";
import Link from "@/components/ui/link";
import { RotateCw, Home } from "lucide-react";
import { Art } from "@/components/blog/blog-cover";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/lib/constants/site";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Phase 13 will wire Sentry. For now, log to console for dev visibility.
    console.error("Route error:", error);
  }, [error]);

  return (
    <main className="mx-auto flex max-w-2xl flex-col items-center gap-5 px-4 py-14 text-center">
      <Art art="pipes" tint="plum" className="w-64 rounded-lg" />
      <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
        Something broke on our side.
      </h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {siteConfig.name}{" "}
        hit an unexpected error rendering this page. Try again, or head home and
        we&apos;ll keep an eye on it.
      </p>
      {error.digest && (
        <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button onClick={() => reset()}>
          <RotateCw className="size-4" />
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/">
            <Home className="size-4" />
            Go home
          </Link>
        </Button>
      </div>
    </main>
  );
}
