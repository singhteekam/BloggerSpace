"use client";

import { useEffect, useRef } from "react";

/** In a blog the bar follows the text and is full at its end, not below the comments. */
export function ReadingProgress() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = 0;
      const text = document.getElementById("blog-body")?.getBoundingClientRect();
      const rest = text ? text.bottom + window.scrollY - window.innerHeight : document.documentElement.scrollHeight - window.innerHeight;
      const done = rest > 0 ? Math.min(1, Math.max(0, window.scrollY / rest)) : text ? 1 : 0;
      if (bar.current) bar.current.style.transform = `scaleX(${done})`;
    };
    const soon = () => { frame ||= requestAnimationFrame(draw); };
    draw();
    window.addEventListener("scroll", soon, { passive: true });
    window.addEventListener("resize", soon);
    // The page also grows without a scroll: pictures, comments, the next page of a list.
    const grown = new ResizeObserver(soon);
    grown.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      grown.disconnect();
      window.removeEventListener("scroll", soon);
      window.removeEventListener("resize", soon);
    };
  }, []);

  return <div ref={bar} aria-hidden="true" className="fixed left-0 right-0 top-0 z-[60] h-[3px] origin-left bg-primary" style={{ transform: "scaleX(0)" }} />;
}
