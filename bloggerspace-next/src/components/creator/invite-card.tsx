import { ArrowRight, X } from "lucide-react";
import Link from "@/components/ui/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { CreatorArt } from "./creator-art";

export type InviteProps = {
  title: string; text: string; ctaLabel: string; href: string;
  /** False while publishing is locked or no reward is available: then nothing is said about earning. */
  earning: boolean;
  floating?: boolean; className?: string;
  onStart?: () => void; onMore?: () => void; onLater?: () => void; onClose?: () => void;
};

/** How the invitation looks. It decides nothing, so the admin preview shows exactly the same. */
export function InviteCard({ title, text, ctaLabel, href, earning, floating, className, onStart, onMore, onLater, onClose }: InviteProps) {
  return (
    <section aria-label="Creator Program" className={cn("relative rounded-2xl border border-primary/25 bg-card text-card-foreground", floating ? "p-4 shadow-[0_16px_44px_#0029282b] sm:p-5" : "grid items-center gap-x-7 p-5 sm:grid-cols-[minmax(0,1fr)_11rem] sm:p-7", className)}>
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Close this invitation" className="absolute right-1.5 top-1.5 z-10 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <X className="size-4" />
        </button>
      )}
      <CreatorArt gems={earning} className={cn(floating ? "mb-2 h-20 w-auto max-sm:hidden" : "order-last w-full max-sm:hidden")} />
      <div className="min-w-0">
        <p className="pr-9 text-[0.6875rem] font-bold uppercase tracking-[0.13em] text-primary">BloggerSpace Creator Program</p>
        <p className={cn("mt-1.5 text-balance font-serif font-semibold leading-[1.2] tracking-[-0.015em]", floating ? "pr-3 text-[1.1875rem]" : "text-[1.375rem] sm:text-2xl")}>{title}</p>
        <p className={cn("mt-1.5 leading-6 text-muted-foreground", floating ? "text-sm max-sm:hidden" : "text-[0.9375rem]")}>{text}</p>
        <div className="mt-3.5 flex flex-wrap items-center gap-x-1 gap-y-1.5">
          <Button asChild size="sm" className="mr-1 min-h-10"><Link href={href} onClick={onStart}>{ctaLabel}<ArrowRight className="size-4" /></Link></Button>
          <Button type="button" size="sm" variant="ghost" className="min-h-10 px-2.5" onClick={onMore} aria-haspopup="dialog">Learn more</Button>
          {onLater && <Button type="button" size="sm" variant="ghost" className="min-h-10 px-2.5 text-muted-foreground" onClick={onLater}>Maybe later</Button>}
        </div>
      </div>
    </section>
  );
}
