import { cn } from "@/lib/utils/cn";
import { siteConfig } from "@/lib/constants/site";
import { developer } from "@/lib/constants/developer";

type LogoVariant = "mark" | "wordmark" | "lockup";

type LogoProps = {
  variant?: LogoVariant;
  className?: string;
  size?: number;
};

export function Logo({ variant = "lockup", className, size = 32 }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      {variant !== "wordmark" && (
        // Already small and cached: no need for the picture service of Next.js.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/brand/logo128x128.png?v=3"
          alt={`${siteConfig.name} logo`}
          width={size}
          height={size}
          className="shrink-0"
          draggable={false}
        />
      )}
      {variant !== "mark" && (
        <span className="flex flex-col leading-none">
          {/* On its own the name grows with the mark, so the two keep their balance. */}
          <span
            className={cn("font-serif font-semibold tracking-[-0.022em] text-foreground", !developer && "relative top-[2px]")}
            style={{ fontSize: developer ? 19 : Math.max(18, Math.round(size * 0.6)) }}
          >
            {siteConfig.name}
          </span>
          {developer && (
            <span className="mt-1 text-[0.6875rem] font-normal text-muted-foreground">
              by {developer.name}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
