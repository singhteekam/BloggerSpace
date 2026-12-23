"use client";

import { usePathname } from "next/navigation";

/** The public header, footer and chat. The admin area has its own frame, so they stay out of it. */
export function SiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return pathname.startsWith("/admin/") && pathname !== "/admin/login" ? null : children;
}
