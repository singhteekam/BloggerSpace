"use client";

import { useEffect } from "react";
import { mountReader } from "@/lib/reader/mount-reader";
import "@/lib/reader/reader.css";

/** Picture zoom, Expand and "Try code" for the blog text with this id. The server marks what may run. */
export function ReaderTools({ target, blog }: { target: string; blog: string }) {
  useEffect(() => {
    const body = document.getElementById(target);
    return body ? mountReader(body, { canRun: (block) => block.hasAttribute("data-run") }) : undefined;
  }, [target, blog]);
  return null;
}
