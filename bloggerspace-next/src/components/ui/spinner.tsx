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

/** For a whole page or panel with no shape to draw yet: the ring around the initials. */
export function PageLoader({ label = "Loading", className }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={cn("appear-late flex min-h-[50vh] flex-col items-center justify-center gap-3 px-4 text-center", className)}>
      <span className="relative grid size-14 place-items-center text-primary">
        <Spinner className="absolute size-14" />
        <span aria-hidden="true" className="font-serif text-base font-semibold">BS</span>
      </span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </div>
  );
}
