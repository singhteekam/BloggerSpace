import { Art } from "@/components/blog/blog-cover";
import type { Tint } from "@/lib/blogs/look";
import { cn } from "@/lib/utils/cn";

type Props = { title: React.ReactNode; intro?: React.ReactNode; action?: React.ReactNode; art?: string; tint?: Tint; className?: string };

/** The top of every page that is not a blog: a large title, one sentence, one action and, where it helps, a drawing. */
export function PageHeader({ title, intro, action, art, tint = "teal", className }: Props) {
  return (
    <header className={cn("flex items-center justify-between gap-8 lg:gap-16", className)}>
      <div className="min-w-0 max-w-2xl">
        <h1 className="text-balance font-serif text-[1.875rem] font-semibold leading-[1.1] tracking-[-0.022em] sm:text-[2.5rem]">{title}</h1>
        {intro && <p className="mt-3 text-pretty text-[1.0625rem] leading-7 text-muted-foreground">{intro}</p>}
        {action && <div className="mt-5 flex flex-wrap items-center gap-3">{action}</div>}
      </div>
      {art && <Art art={art} tint={tint} className="hidden w-72 shrink-0 rounded-lg md:block lg:w-80" />}
    </header>
  );
}

/** Nothing to show yet: a drawing, one line and a way on. */
export function EmptyState({ art = "notebook", tint = "sand", title, text, action, heading: Title = "h2" }: { art?: string; tint?: Tint; title: string; text?: string; action?: React.ReactNode; heading?: "h2" | "p" }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center py-12 text-center sm:py-16">
      <Art art={art} tint={tint} className="w-44 rounded-lg" />
      <Title className="mt-6 font-serif text-2xl font-semibold tracking-[-0.015em]">{title}</Title>
      {text && <p className="mt-2 text-pretty text-[0.9375rem] leading-6 text-muted-foreground">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
