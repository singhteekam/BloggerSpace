"use client";

import { useEffect } from "react";

/** One listener for all copy buttons that renderBlogHtml() puts on code blocks. */
export function CodeCopy() {
  useEffect(() => {
    const onClick = async (e: MouseEvent) => {
      const button = (e.target as Element).closest?.<HTMLButtonElement>("[data-copy-code]");
      const code = button?.closest(".code-block")?.querySelector("code")?.textContent;
      if (!button || code == null) return;
      try {
        await navigator.clipboard.writeText(code);
        button.textContent = "Copied";
      } catch {
        button.textContent = "Press Ctrl+C";
      }
      setTimeout(() => { button.textContent = "Copy"; }, 1800);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
