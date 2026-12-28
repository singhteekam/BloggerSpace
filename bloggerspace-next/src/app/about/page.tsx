import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { ArrowRight, PenLine, UserCheck, BookMarked, Sparkles, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ScrollReveal } from "@/components/animated/scroll-reveal";
import { FadeIn } from "@/components/animated/fade-in";
import { Logo } from "@/components/brand/logo";
import { WhatYouCanDoSection } from "@/app/_sections/what-you-can-do-section";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "About",
  description:
    "What BloggerSpace is, who runs it, how articles are reviewed before they are published, how AI tools are used, and how the site pays its costs.",
  path: "/about",
});

const STEPS = [
  {
    number: "01",
    icon: PenLine,
    title: "Write",
    body: "Pick any subject you know well and write it in the editor, with photos, tables, lists, or code where they help.",
  },
  {
    number: "02",
    icon: UserCheck,
    title: "Get reviewed",
    body: "A reviewer or the admin reads your draft and sends feedback if it needs changes. An admin approves it for publishing.",
  },
  {
    number: "03",
    icon: BookMarked,
    title: "Get read",
    body: "The approved version appears on the site, right away or on a date the admin picks. Readers can find it by topic, tag, or search.",
  },
] as const;

const VALUES = [
  {
    icon: ShieldCheck,
    title: "Quality over volume",
    body: "We'd rather have ten useful articles than a thousand average ones, so we remove or rewrite older ones that fall short.",
  },
  {
    icon: UserCheck,
    title: "A person decides",
    body: "AI tools may help with a draft. A person has to approve that exact version before it can be published.",
  },
  {
    icon: Users,
    title: "Community first",
    body: "Readers, writers, and reviewers share the same space. Everyone can discuss, save, and recommend.",
  },
  {
    icon: Sparkles,
    title: "Built for reading",
    body: "Typography, contrast, and layout are tuned for long reads — not engagement metrics.",
  },
] as const;

export default function AboutPage() {
  return (
    <main>
      {/* Hero */}
      <section className="mx-auto max-w-4xl px-6 py-16 text-center sm:py-24">
        <FadeIn>
          <div className="mb-6 flex justify-center">
            <Logo variant="mark" size={72} />
          </div>
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.25em] text-primary">
            About BloggerSpace
          </p>
        </FadeIn>
        <FadeIn delay={0.1} duration={0.7}>
          <h1 className="font-serif text-4xl font-semibold leading-tight tracking-tight sm:text-5xl md:text-6xl">
            A quieter corner of
            <br />
            <span className="text-primary">the internet.</span>
          </h1>
        </FadeIn>
        <FadeIn delay={0.2}>
          <p className="mx-auto mt-6 max-w-2xl text-balance text-base leading-7 text-muted-foreground sm:text-lg">
            Share what you&apos;ve learned, where you&apos;ve been, or how you solved a problem. Write
            about any subject you know well. Some articles here are written by community authors, and
            some are published by the site itself.
          </p>
        </FadeIn>
      </section>

      <Separator />

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
        <ScrollReveal>
          <h2 className="text-center font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
            How it works
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-center text-sm leading-6 text-muted-foreground">
            Three steps from draft to published post.
          </p>
        </ScrollReveal>

        <div className="mt-12 grid gap-6 sm:grid-cols-3">
          {STEPS.map(({ number, icon: Icon, title, body }, i) => (
            <ScrollReveal key={title} delay={i * 0.1}>
              <Card className="relative h-full overflow-hidden p-6">
                <span className="absolute right-4 top-4 font-mono text-5xl font-bold leading-none text-border select-none">
                  {number}
                </span>
                <div className="mb-4 inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-5" />
                </div>
                <h3 className="font-semibold text-foreground">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
              </Card>
            </ScrollReveal>
          ))}
        </div>
      </section>

      <Separator />

      {/* Values */}
      <section className="mx-auto max-w-6xl px-6 py-16 sm:py-20">
        <ScrollReveal>
          <h2 className="text-center font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
            What we stand for
          </h2>
        </ScrollReveal>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {VALUES.map(({ icon: Icon, title, body }, i) => (
            <ScrollReveal key={title} delay={i * 0.08}>
              <Card className="h-full p-5">
                <div className="mb-3 inline-flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Icon className="size-4" />
                </div>
                <h3 className="text-sm font-semibold text-foreground">{title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{body}</p>
              </Card>
            </ScrollReveal>
          ))}
        </div>
      </section>

      <Separator />

      {/* Who runs it */}
      <section className="mx-auto max-w-3xl px-6 py-16 sm:py-20">
        <ScrollReveal>
          <h2 className="font-serif text-3xl font-semibold tracking-tight">Who runs this site</h2>
          <div className="mt-5 space-y-4 text-sm leading-7 text-muted-foreground">
            <p>
              BloggerSpace is built and run by{" "}
              <Link href="/aboutdeveloper" className="text-primary underline-offset-4 hover:underline">
                Teekam Singh
              </Link>
              , a full-stack developer. It is an independent site, not a company or a news
              organisation. Community members write articles and some help as reviewers.
            </p>
            <p>
              Articles appear under their author&apos;s name. Many were prepared with help from AI
              tools, and those say so at the end. Our{" "}
              <Link href="/guidelines#ai-policy" className="text-primary underline-offset-4 hover:underline">
                AI policy
              </Link>{" "}
              explains how that works.
            </p>
            <p>
              The site is free to read. We may show ads from Google AdSense to cover its costs.
              Advertisers do not choose, see, or approve what we publish.
            </p>
            <p>
              Found a mistake?{" "}
              <Link href="/contact" className="text-primary underline-offset-4 hover:underline">
                Tell us
              </Link>{" "}
              and we will check it.
            </p>
          </div>
        </ScrollReveal>
      </section>

      <Separator />

      <WhatYouCanDoSection />
      <p className="bg-muted/30 px-6 pb-16 text-center text-sm text-muted-foreground">
        Writers and reviewers also earn gems.{" "}
        <Link href="/gems" className="text-primary underline underline-offset-4">How gems and scores work</Link>
      </p>

      {/* CTA */}
      <section className="mx-auto max-w-4xl px-6 py-16 text-center sm:py-20">
        <ScrollReveal>
          <h2 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
            Ready to write?
          </h2>
          <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-muted-foreground">
            Create a free account, write your first article, and send it for review.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="group">
              <Link href="/signup">
                Start writing
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/blogs">Browse posts</Link>
            </Button>
          </div>
        </ScrollReveal>
      </section>
    </main>
  );
}
