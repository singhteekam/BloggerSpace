import { cn } from "@/lib/utils/cn";
import { siteConfig } from "@/lib/constants/site";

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
          src="/brand/logo128x128.png?v=2"
          alt={`${siteConfig.name} logo`}
          width={size}
          height={size}
          className="shrink-0"
          draggable={false}
        />
      )}
      {variant !== "mark" && (
        <span className="flex flex-col leading-none">
          <span className="font-serif text-[1.1875rem] font-semibold tracking-[-0.02em] text-foreground">
            {siteConfig.name}
          </span>
          <span className="mt-1 text-[0.6875rem] font-normal text-muted-foreground">
            by Teekam Singh
          </span>
        </span>
      )}
    </span>
  );
}
