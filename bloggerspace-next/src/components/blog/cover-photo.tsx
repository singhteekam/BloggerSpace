"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

// Serve the already optimised file from its original CDN, without a Next image function.
export function CoverPhoto({ url, className, priority, children }: { url: string; className?: string; priority?: boolean; children: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return children;
  return <div className={cn("cover bg-muted", className)}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img alt="" loading={priority ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer"
      className="absolute inset-0 size-full object-cover" src={url} onError={() => setFailed(true)} />
  </div>;
}
