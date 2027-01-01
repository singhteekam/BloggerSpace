import { ArrowRight } from "lucide-react";
import { Art } from "@/components/blog/blog-cover";
import { CreatorArt } from "@/components/creator/creator-art";
import { WriteButton } from "@/components/creator/write-button";
import Link from "@/components/ui/link";
import type { Tint } from "@/lib/blogs/look";
import { cn } from "@/lib/utils/cn";

const wrap = "mx-auto max-w-6xl px-4 sm:px-6";
const WAYS: { title: string; text: string; href: string; art: string; tint: Tint }[] = [
  { title: "Write and Earn", text: "Original blogs can earn gems once they are published.", href: "/gems", art: "notebook", tint: "teal" },
  { title: "Become a Reviewer", text: "Help a writer make a good draft better.", href: "/bloggerspace/apply-reviewer", art: "notes", tint: "coral" },
  { title: "Refer and Earn", text: "Invite someone who has a story to tell.", href: "/gems#refer", art: "chat", tint: "sun" },
  { title: "Build Your Portfolio", text: "One public page with everything you wrote.", href: "/signup", art: "badges", tint: "sky" },
];
const STEPS = ["Write", "Submit for review", "Published if approved", "Earn eligible gems", "Request eligible reward"];

/** One quiet section near the end of the homepage. The blogs come first. */
export function CreatorProgram({ publishingOpen, example }: { publishingOpen: boolean; /** A writer whose public page shows what a portfolio looks like. */ example?: string }) {
  const ways = WAYS.map((w) => (w.art === "badges" && example ? { ...w, href: `/user/${example}` } : w));
  return (
    <section id="creator-program" aria-labelledby="write" className={cn(wrap, "pt-11 sm:pt-16")}>
      <div className="overflow-hidden rounded-2xl bg-muted">
        <div className="grid items-center gap-x-10 gap-y-4 px-5 pt-6 sm:grid-cols-[minmax(0,1fr)_15rem] sm:px-8 sm:pt-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div>
            <h2 id="write" className="font-serif text-[1.375rem] font-semibold leading-tight tracking-[-0.015em] sm:text-[1.875rem]">Your knowledge is worth sharing</h2>
            <p className="mt-2 max-w-[54ch] leading-6 text-muted-foreground">A family recipe, a trip you planned or a problem you solved at work. Write it down for the next person who needs it.</p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
              <WriteButton from="creator-program" />
              <Link href="/gems?from=creator-program" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline">How it works <ArrowRight aria-hidden="true" className="size-4" /></Link>
            </div>
          </div>
          <CreatorArt className="w-full max-sm:hidden" />
        </div>
        <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 px-5 sm:px-8 lg:grid-cols-4 lg:gap-x-6">
          {ways.map((w) => (
            <li key={w.title} className="group relative">
              <Art art={w.art} tint={w.tint} className="aspect-[5/3] rounded-xl" />
              <h3 className="mt-2.5 font-serif text-[1.0625rem] font-semibold leading-snug"><Link href={w.href} className="underline-offset-4 after:absolute after:inset-0 after:content-[''] group-hover:underline">{w.title}</Link></h3>
              <p className="mt-0.5 text-sm leading-5 text-muted-foreground">{w.text}</p>
            </li>
          ))}
        </ul>
        <ol className="mt-7 flex flex-wrap items-center gap-x-2.5 gap-y-2 border-t border-border px-5 py-4 text-sm font-medium sm:px-8">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-2.5">
              {i > 0 && <ArrowRight aria-hidden="true" className="size-3.5 text-primary" />}
              {s}
            </li>
          ))}
        </ol>
        <p className="px-5 pb-6 text-[0.8125rem] leading-5 text-muted-foreground sm:px-8">
          {!publishingOpen && "New blogs are not being published at the moment; you can still write and submit one. "}
          Publication and gems are never guaranteed. Rewards depend on eligibility, editorial review and availability in your country.
        </p>
      </div>
    </section>
  );
}

export type Writer = { handle: string; name: string; count: number };

/** `counted`: the list of blogs was complete, so the numbers are true for the whole site. */
export function FeaturedWriters({ writers, counted }: { writers: Writer[]; counted: boolean }) {
  if (writers.length < 2) return null;
  return (
    <section aria-labelledby="writers" className={cn(wrap, "pt-10 sm:pt-14")}>
      <h2 id="writers" className="font-serif text-[1.375rem] font-semibold leading-tight tracking-[-0.015em] sm:text-[1.625rem]">Featured Writers</h2>
      <ul className="mt-4 grid gap-3 sm:mt-5 sm:grid-cols-2 lg:grid-cols-4">
        {writers.slice(0, 4).map((w) => (
          <li key={w.handle} className="group relative flex items-center gap-3.5 rounded-xl border border-border p-3.5 transition-colors hover:border-primary/50">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 font-serif text-lg font-semibold text-primary">{w.name.trim().charAt(0).toUpperCase()}</span>
            <span className="min-w-0">
              <Link href={`/user/${w.handle}`} className="block wrap-anywhere font-semibold leading-snug underline-offset-4 after:absolute after:inset-0 after:content-[''] group-hover:underline">{w.name}</Link>
              <span className="text-sm text-muted-foreground">{counted ? `${w.count} published ${w.count === 1 ? "blog" : "blogs"}` : "Published writer"}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
