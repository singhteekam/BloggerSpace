"use client";

import NextLink from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * The link of the whole site. Next.js would load the page behind every link on the screen, about
 * fifteen server requests per page view. This one loads a page only when somebody points at the
 * link, touches it or reaches it with the keyboard.
 */
export default function Link({ prefetch, onMouseEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof NextLink>) {
  const [wanted, setWanted] = useState(false);
  return (
    <NextLink
      {...props}
      prefetch={prefetch ?? (wanted ? null : false)}
      onMouseEnter={(e) => { setWanted(true); onMouseEnter?.(e); }}
      onTouchStart={(e) => { setWanted(true); onTouchStart?.(e); }}
      onFocus={(e) => { setWanted(true); onFocus?.(e); }}
    />
  );
}
