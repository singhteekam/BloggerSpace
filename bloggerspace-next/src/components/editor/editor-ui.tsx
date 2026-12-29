"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils/cn";

// Buttons and menus of the editor. They never take the focus away from the text when they are
// clicked or tapped, so the selection stays and the phone's keyboard does not close.

const isField = (t: EventTarget) => (t as Element).closest?.("input, select, textarea, label");
export const keepFocus = (e: React.MouseEvent) => { if (!isField(e.target)) e.preventDefault(); };

const buttonClass = "flex h-9 min-w-9 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-primary/12 aria-pressed:text-primary disabled:pointer-events-none disabled:opacity-35 max-sm:h-10 max-sm:min-w-10";

type BtnProps = { label: string; keys?: string; onClick?: (e: React.MouseEvent) => void; active?: boolean; disabled?: boolean; className?: string; children: ReactNode };

export function Btn({ label, keys, onClick, active, disabled, className, children }: BtnProps) {
  return (
    <button type="button" aria-label={label} data-tip={keys ? `${label} (${keys})` : label} aria-pressed={active} disabled={disabled} onMouseDown={keepFocus} onClick={onClick} className={cn(buttonClass, className)}>
      {children}
    </button>
  );
}

type MenuProps = { label: string; face: ReactNode; active?: boolean; disabled?: boolean; className?: string; panelClass?: string; plain?: boolean; children: (close: () => void) => ReactNode };

// Which button opened a panel. A menu inside a menu is not a child in the page, so this says that they belong together.
const openedBy = new WeakMap<Element, Element>();
const isInside = (target: Element, panel: Element | null) => {
  for (let p = target.closest("[data-editor-panel]"); p; p = openedBy.get(p)?.closest("[data-editor-panel]") ?? null) if (p === panel) return true;
  return false;
};

/** A button with a panel. The panel is drawn on the page body, above the full-screen editor, and always inside the window. */
export function Menu({ label, face, active, disabled, className, panelClass, plain, children }: MenuProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const byKeyboard = useRef(false);

  useLayoutEffect(() => {
    if (!open) return;
    openedBy.set(panel.current!, button.current!);
    const place = () => {
      const b = button.current?.getBoundingClientRect();
      const p = panel.current;
      if (!b || !p) return;
      const vv = window.visualViewport;
      const top0 = vv?.offsetTop ?? 0, left0 = vv?.offsetLeft ?? 0, w = vv?.width ?? innerWidth, h = vv?.height ?? innerHeight;
      const below = top0 + h - b.bottom - 14, above = b.top - top0 - 14;
      const up = below < 180 && above > below;
      p.style.maxHeight = `${Math.max(120, up ? above : below)}px`;
      p.style.left = `${Math.max(left0 + 8, Math.min(b.left, left0 + w - p.offsetWidth - 8))}px`;
      p.style.top = up ? `${b.top - p.offsetHeight - 6}px` : `${b.bottom + 6}px`;
      p.style.visibility = "visible";
    };
    place();
    if (byKeyboard.current) panel.current?.querySelector<HTMLElement>("button, input")?.focus();
    const outside = (e: Event) => { if (!isInside(e.target as Element, panel.current) && !button.current?.contains(e.target as Node)) setOpen(false); };
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); setOpen(false); if (panel.current?.contains(document.activeElement)) button.current?.focus(); return; }
      if (!panel.current?.contains(document.activeElement) || isField(document.activeElement!)) return;
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const all = Array.from(panel.current!.querySelectorAll<HTMLElement>("button:not(:disabled)"));
      all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", keys, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", keys, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button} type="button" aria-label={label} data-tip={label} aria-haspopup="true" aria-expanded={open} aria-pressed={active} disabled={disabled}
        onMouseDown={keepFocus} onClick={(e) => { byKeyboard.current = e.detail === 0; setOpen((v) => !v); }} className={cn(buttonClass, open && "bg-muted text-foreground", className)}
      >
        {face}
        {!plain && <ChevronDown aria-hidden="true" className="size-3 opacity-60" />}
      </button>
      {open && createPortal(
        <div ref={panel} data-editor-panel="" role="group" aria-label={label} onMouseDown={keepFocus} style={{ visibility: "hidden" }} className={cn("fixed left-0 top-0 z-[90] w-max min-w-44 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl", panelClass)}>
          {children(() => setOpen(false))}
        </div>,
        document.body,
      )}
    </>
  );
}

export function Item({ onClick, active, disabled, icon, keys, children }: { onClick: () => void; active?: boolean; disabled?: boolean; icon?: ReactNode; keys?: string; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={active} className="flex min-h-9 w-full items-center gap-2.5 whitespace-nowrap rounded-lg px-2.5 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none aria-pressed:bg-primary/10 aria-pressed:text-primary disabled:opacity-40 max-sm:min-h-11 [&_svg]:size-4 [&_svg]:shrink-0">
      {icon}<span className="flex-1">{children}</span>{keys && <kbd className="text-[11px] text-muted-foreground max-sm:hidden">{keys}</kbd>}
    </button>
  );
}

export const GroupLabel = ({ children }: { children: ReactNode }) => <p className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted-foreground">{children}</p>;
export const Line = () => <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />;

/** One tooltip for everything with data-tip inside `area`. Only for a mouse or the keyboard, never after a tap. */
export function Tooltips({ area }: { area: React.RefObject<HTMLElement | null> }) {
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout>;
    const show = (e: Event) => {
      const target = (e.target as Element).closest<HTMLElement>("[data-tip]");
      clearTimeout(timer);
      if (!target || (e instanceof PointerEvent && e.pointerType !== "mouse") || (e.type === "focusin" && !target.matches(":focus-visible"))) { setTip(null); return; }
      timer = setTimeout(() => {
        if (!target.isConnected || target.getAttribute("aria-expanded") === "true") return;
        const r = target.getBoundingClientRect();
        setTip({ text: target.dataset.tip!, x: Math.max(70, Math.min(innerWidth - 70, r.left + r.width / 2)), y: r.bottom + 6 });
      }, 350);
    };
    const hide = () => { clearTimeout(timer); setTip(null); };
    el.addEventListener("pointerover", show);
    el.addEventListener("focusin", show);
    for (const t of ["pointerleave", "pointerdown", "focusout"]) el.addEventListener(t, hide);
    window.addEventListener("scroll", hide, true);
    return () => {
      hide();
      el.removeEventListener("pointerover", show);
      el.removeEventListener("focusin", show);
      for (const t of ["pointerleave", "pointerdown", "focusout"]) el.removeEventListener(t, hide);
      window.removeEventListener("scroll", hide, true);
    };
  }, [area]);
  return tip && createPortal(<div role="tooltip" style={{ left: tip.x, top: tip.y }} className="pointer-events-none fixed z-[95] -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background shadow">{tip.text}</div>, document.body);
}
