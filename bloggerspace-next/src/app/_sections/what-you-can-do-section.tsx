import Link from "@/components/ui/link";
import { Art } from "@/components/blog/blog-cover";
import { cardLink } from "@/components/blog/blog-card";
import { ACTION_CARDS } from "@/lib/constants/home";

export function WhatYouCanDoSection() {
  return (
    <section className="mt-12 border-t border-border pt-8 sm:mt-16 sm:pt-10">
      <h2 className="font-serif text-[1.75rem] font-semibold leading-tight tracking-[-0.018em] sm:text-[2rem]">Take part</h2>
      <ul className="mt-6 grid gap-x-7 gap-y-6 sm:grid-cols-3">
        {ACTION_CARDS.map(({ art, tint, title, body, href }) => (
          <li key={title} className="group relative max-sm:grid max-sm:grid-cols-[6.5rem_minmax(0,1fr)] max-sm:gap-4">
            <Art art={art} tint={tint} className="rounded-lg max-sm:aspect-square" />
            <div className="sm:mt-4">
              <h3 className="font-serif text-xl font-semibold leading-snug"><Link href={href} className={cardLink}>{title}</Link></h3>
              <p className="mt-1 text-[0.9375rem] leading-6 text-muted-foreground">{body}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
