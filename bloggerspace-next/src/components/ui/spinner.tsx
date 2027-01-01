import { cn } from "@/lib/utils/cn";

const SIZES = { sm: "size-4", md: "size-6", lg: "size-10" };

/** The loader of the whole site: a ring in the colour of the text around it. */
export function Spinner({ size = "sm", className }: { size?: keyof typeof SIZES; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={cn("shrink-0 animate-spin motion-reduce:animate-pulse", SIZES[size], className)}>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.75" opacity="0.22" />
      <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" />
    </svg>
  );
}

/** The logo inside a turning ring. The logo file is the one in the header, so it is already there. */
export function LogoRing({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("relative grid size-14 shrink-0 place-items-center text-primary", className)}>
      <Spinner className="absolute inset-0 size-full [&_circle]:[stroke-width:1.6] [&_path]:[stroke-width:1.6]" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/logo128x128.png?v=3" alt="" width={36} height={36} className="size-[56%]" draggable={false} />
    </span>
  );
}

/** For a whole page or panel with no shape to draw yet. */
export function PageLoader({ label = "Loading", className }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-busy="true" data-page-loader className={cn("appear-late flex min-h-[50vh] flex-col items-center justify-center gap-3 px-4 text-center", className)}>
      <LogoRing />
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
}
