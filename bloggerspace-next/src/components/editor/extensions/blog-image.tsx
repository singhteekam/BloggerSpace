"use client";

import { useRef, useState } from "react";
import Image from "@tiptap/extension-image";
import { mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { AlignCenter, AlignLeft, AlignRight, Replace, Trash2 } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "sonner";
import { cn } from "@/lib/utils/cn";
import { IMAGE_ACCEPT, uploadImage } from "../image-upload";
import { isImageFigure } from "../editor-html";

type Align = "left" | "center" | "right";
const WIDTHS = [25, 50, 75, 100];

/**
 * A picture with alt text and, for blogs, a caption, a width and an alignment. A picture without
 * those is stored as a plain <img>, exactly as before; otherwise it is wrapped in a <figure>.
 */
export const BlogImage = Image.extend<{ simple: boolean } & Record<string, unknown>>({
  draggable: true,
  addOptions() {
    return { ...this.parent?.(), simple: false } as never;
  },
  addAttributes() {
    return { ...this.parent?.(), size: { default: null, rendered: false }, align: { default: null, rendered: false }, caption: { default: "", rendered: false } };
  },
  parseHTML() {
    return [
      {
        tag: "figure",
        priority: 60,
        getAttrs: (el) => {
          if (!isImageFigure(el)) return false;
          const img = el.querySelector("img")!;
          const width = /^(\d+(?:\.\d+)?)%$/.exec(el.style.width)?.[1];
          return {
            src: img.getAttribute("src"), alt: img.getAttribute("alt"), title: img.getAttribute("title"), width: img.getAttribute("width"), height: img.getAttribute("height"),
            size: width ? Math.round(Number(width)) : null,
            align: el.classList.contains("fig-left") ? "left" : el.classList.contains("fig-right") ? "right" : null,
            caption: el.querySelector("figcaption")?.textContent?.trim() ?? "",
          };
        },
      },
      { tag: "img[src]" },
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    const { size, align, caption } = node.attrs;
    const img = ["img", mergeAttributes(HTMLAttributes)] as const;
    if (this.options.simple || (!size && !align && !caption)) return img as never;
    const attrs = { class: cn("blog-figure", align && `fig-${align}`), ...(size ? { style: `width: ${size}%` } : {}) };
    return (caption ? ["figure", attrs, img, ["figcaption", {}, caption]] : ["figure", attrs, img]) as never;
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});

function ImageView({ node, updateAttributes, selected, deleteNode, extension, editor }: NodeViewProps) {
  const { src, alt, title, size, align, caption } = node.attrs as { src: string; alt?: string; title?: string; size?: number | null; align?: Align | null; caption?: string };
  const simple = extension.options.simple as boolean;
  const file = useRef<HTMLInputElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const width = drag ?? size;
  const open = selected && editor.isEditable;

  const replace = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try { updateAttributes({ src: await uploadImage(f), width: null, height: null }); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const resize = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const room = figure.current!.parentElement!.clientWidth;
    const start = figure.current!.offsetWidth;
    const x = e.clientX;
    let last = 0;
    const move = (m: PointerEvent) => {
      const grow = (m.clientX - x) * (align === "left" ? 1 : align === "right" ? -1 : 2);
      last = Math.max(15, Math.min(100, Math.round(((start + grow) / room) * 100)));
      setDrag(last);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setDrag(null);
      if (last) updateAttributes({ size: last >= 99 ? null : last });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return (
    <NodeViewWrapper as="div" className="image-node" data-drag-handle="">
      <div ref={figure} className={cn("blog-figure", align && `fig-${align}`, open && "is-open")} style={width ? { width: `${width}%` } : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the writer's own picture, any host */}
        <img src={src} alt={alt ?? ""} title={title} draggable={false} />
        {busy && <span className="image-busy"><Spinner className="size-5" /></span>}
        {open && !simple && <button type="button" aria-label="Drag to resize" className={cn("image-grip", align === "right" && "is-left")} onPointerDown={resize} />}
        {!open && caption && <p className="figcaption">{caption}</p>}
      </div>
      {open && (
        <div className="image-panel" contentEditable={false}>
          <div className="flex flex-wrap items-center gap-1">
            {!simple && ([["left", AlignLeft, "Left"], [null, AlignCenter, "Centre"], ["right", AlignRight, "Right"]] as const).map(([value, Icon, label]) => (
              <button key={label} type="button" aria-label={`Align ${label.toLowerCase()}`} title={label} aria-pressed={(align ?? null) === value} onClick={() => updateAttributes({ align: value })}><Icon className="size-4" /></button>
            ))}
            {!simple && WIDTHS.map((w) => <button key={w} type="button" aria-label={`Width ${w} percent`} aria-pressed={(size ?? 100) === w} onClick={() => updateAttributes({ size: w === 100 ? null : w })}>{w}%</button>)}
            <button type="button" onClick={() => file.current?.click()} disabled={busy}><Replace className="size-4" />Replace</button>
            <button type="button" className="text-destructive" onClick={deleteNode}><Trash2 className="size-4" />Remove</button>
            <input ref={file} type="file" hidden accept={IMAGE_ACCEPT} onChange={(e) => { void replace(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          <label>Alt text<input value={alt ?? ""} maxLength={300} placeholder="What the picture shows, for readers who cannot see it" onChange={(e) => updateAttributes({ alt: e.target.value })} /></label>
          {!simple && <label>Caption<input value={caption ?? ""} maxLength={300} placeholder="Optional, shown under the picture" onChange={(e) => updateAttributes({ caption: e.target.value })} /></label>}
        </div>
      )}
    </NodeViewWrapper>
  );
}
