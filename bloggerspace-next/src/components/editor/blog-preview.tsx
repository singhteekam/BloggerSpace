"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Monitor, Smartphone, X } from "lucide-react";
import { coverLook, spriteFor, isCoverPhoto } from "@/lib/blogs/look";
import { cn } from "@/lib/utils/cn";
import { renderBlogHtml } from "@/lib/utils/blog-html";
import { mountReader } from "@/lib/reader/mount-reader";
import "@/lib/reader/reader.css";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/**
 * Shows the text with the styles of the public blog page. It is a separate small document without
 * any permission to run scripts, so a phone preview has a real phone width and pasted code stays code.
 */
export function BlogPreview({ title, slug, cover, category, author, html, onClose }: { title?: string; slug?: string; cover?: string; category?: string; author?: string; html: string; onClose: () => void }) {
  const [phone, setPhone] = useState(() => innerWidth < 640);
  const small = typeof window !== "undefined" && innerWidth < 640;
  const closeRef = useRef<HTMLButtonElement>(null);
  // The reader's tools, inside the preview. The writer may try their own JavaScript.
  const unmount = useRef<(() => void) | null>(null);
  const mount = (frame: HTMLIFrameElement) => {
    unmount.current?.();
    const body = frame.contentDocument?.querySelector<HTMLElement>(".blog-prose");
    unmount.current = body ? mountReader(body, { canRun: () => true, copy: true }) : null;
  };
  useEffect(() => () => unmount.current?.(), []);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    // An open picture or code window takes Escape for itself.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) { e.preventDefault(); e.stopImmediatePropagation(); onClose(); } };
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("keydown", key, true); before?.focus?.({ preventScroll: true }); };
  }, [onClose]);

  const doc = useMemo(() => {
    const { art, tint } = coverLook({ title: title ?? "", slug: slug || "new", category, cover });
    const picture = isCoverPhoto(cover)
      ? `<img src="${cover}" alt="" class="size-full object-cover">`
      : `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMax meet"><use href="${spriteFor(art)}#${art}"/></svg>`;
    const hero = cover === undefined ? "" : `<div class="cover tint-${tint} mt-6 aspect-[2/1] rounded-xl sm:aspect-[12/5]">${picture}</div>`;
    const css = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'), (n) => (n instanceof HTMLLinkElement ? `<link rel="stylesheet" href="${n.href}">` : n.outerHTML)).join("");
    return `<!doctype html><html class="${document.documentElement.className.replace("bs-writing", "")}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><base href="${location.origin}/" target="_blank">${css}</head><body class="bg-background font-sans text-foreground"><main class="mx-auto max-w-3xl px-6 py-10">${category ? `<p class="mb-3 text-sm font-medium text-primary">${esc(category)}</p>` : ""}<h1 class="font-serif text-[1.6875rem] font-semibold leading-[1.1] tracking-[-0.022em] sm:text-[2.25rem] lg:text-[2.5rem]">${esc(title || "Untitled blog")}</h1>${author ? `<p class="mt-5 text-sm text-muted-foreground">${esc(author)}</p>` : ""}${hero}<article class="py-10"><div class="blog-prose text-[1.0625rem] sm:text-[1.125rem]">${renderBlogHtml(html) || '<p class="text-muted-foreground">Nothing written yet.</p>'}</div></article></main></body></html>`;
  }, [title, category, author, html, slug, cover]);

  return createPortal(
    <div data-editor-panel="" role="dialog" aria-modal="true" aria-label="Preview of the blog" className="fixed inset-0 z-[85] flex flex-col bg-muted">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-3 sm:px-5">
        <p className="min-w-0 flex-1 truncate text-sm font-medium">Preview <span className="font-normal text-muted-foreground max-sm:hidden">Only you can see this</span></p>
        <div role="group" aria-label="Preview size" className={cn("flex rounded-lg border border-border p-0.5", small && "hidden")}>
          {([[false, Monitor, "Desktop"], [true, Smartphone, "Phone"]] as const).map(([value, Icon, label]) => (
            <button key={label} type="button" aria-pressed={phone === value} onClick={() => setPhone(value)} className="inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground"><Icon className="size-4" />{label}</button>
          ))}
        </div>
        <button ref={closeRef} type="button" onClick={onClose} className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" />Close</button>
      </div>
      <div className={cn("flex min-h-0 flex-1 justify-center", phone && !small && "p-5")}>
        <iframe title="Blog preview" sandbox="allow-same-origin" srcDoc={doc} onLoad={(e) => mount(e.currentTarget)} className={cn("h-full bg-background", phone && !small ? "w-[390px] max-w-full rounded-2xl border border-border shadow-lg" : "w-full")} />
      </div>
    </div>,
    document.body,
  );
}
