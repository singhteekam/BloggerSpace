import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { ArrowRight, CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ScrollReveal } from "@/components/animated/scroll-reveal";
import { FadeIn } from "@/components/animated/fade-in";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Editorial Guidelines and AI Policy",
  description:
    "How articles are reviewed on BloggerSpace, what we accept, how AI tools may be used, how we correct mistakes, and how comments are moderated.",
  path: "/guidelines",
});

const SECTIONS = [
  {
    title: "Content quality",
    rules: [
      { ok: true, text: "Original writing — your own ideas and words" },
      { ok: true, text: "As long as the subject needs, and no longer. There is no word count to reach" },
      { ok: true, text: "Factual claims backed by a source, or clearly labeled as your opinion or experience" },
      { ok: true, text: "A shape that suits the story: a travel diary, a recipe, and a how-to need not look alike" },
      { ok: false, text: "AI-generated text submitted as your own without disclosure" },
      { ok: false, text: "Plagiarism, or photos and text you have no right to use" },
      { ok: false, text: "Thin, filler, or low-effort content, including generic text made in bulk with AI" },
    ],
  },
  {
    title: "Tone & voice",
    rules: [
      { ok: true, text: "Conversational and clear — write as you speak, but edit well" },
      { ok: true, text: "Respectful disagreement with ideas, not people" },
      { ok: true, text: "First-person perspective is encouraged" },
      { ok: false, text: "Clickbait titles that mislead the reader" },
      { ok: false, text: "Aggressive, hateful, or discriminatory language" },
      { ok: false, text: "Excessive self-promotion disguised as an article" },
    ],
  },
  {
    title: "Formatting",
    rules: [
      { ok: true, text: "Use headings (H2, H3) to break up long sections" },
      { ok: true, text: "Short paragraphs — 3–5 sentences max" },
      { ok: true, text: "Tables, steps, or code blocks where they make the point clearer" },
      { ok: true, text: "Descriptive alt text on all images" },
      { ok: false, text: "Giant walls of text with no breaks" },
      { ok: false, text: "Excessive bold/italic that loses meaning" },
    ],
  },
  {
    title: "What you can write about",
    rules: [
      { ok: true, text: "Any subject you know well. No article is declined because of its subject alone" },
      { ok: true, text: "Travel, food, family, education, sports, and culture" },
      { ok: true, text: "Work, careers, technology, and how you solved a problem" },
      { ok: true, text: "Personal essays, and stories from your own experience" },
      { ok: true, text: "Health, money, and legal topics, with sources and without personal advice" },
      { ok: false, text: "Explicit, adult, or NSFW content" },
      { ok: false, text: "Political content designed to inflame, not inform" },
      { ok: false, text: "Crypto promotions, MLM, or financial solicitations" },
    ],
  },
] as const;

export default function GuidelinesPage() {
  return (
    <main>
      {/* Hero */}
      <section className="mx-auto max-w-4xl px-6 py-16 text-center sm:py-24">
        <FadeIn>
          <p className="mb-4 font-mono text-xs uppercase tracking-[0.25em] text-primary">
            Editorial
          </p>
        </FadeIn>
        <FadeIn delay={0.1} duration={0.7}>
          <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
            Editorial guidelines
          </h1>
        </FadeIn>
        <FadeIn delay={0.2}>
          <p className="mx-auto mt-5 max-w-xl text-balance text-base leading-7 text-muted-foreground sm:text-lg">
            What we publish, how an article gets approved, and how AI tools may be used. Read this
            before you submit.
          </p>
        </FadeIn>
      </section>

      <Separator />

      {/* Guidelines */}
      <section className="mx-auto max-w-3xl px-6 py-16 sm:py-20">
        <div className="space-y-14">
          {SECTIONS.map(({ title, rules }, i) => (
            <ScrollReveal key={title} delay={i * 0.05}>
              <h2 className="mb-5 font-serif text-2xl font-semibold tracking-tight">{title}</h2>
              <ul className="space-y-2.5">
                {rules.map(({ ok, text }) => (
                  <li key={text} className="flex items-start gap-3 text-sm leading-6">
                    {ok ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                    ) : (
                      <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" />
                    )}
                    <span className={ok ? "text-foreground" : "text-muted-foreground"}>
                      {text}
                    </span>
                  </li>
                ))}
              </ul>
            </ScrollReveal>
          ))}
        </div>
      </section>

      <Separator />

      {/* AI policy, corrections, moderation */}
      <section className="mx-auto max-w-3xl space-y-12 px-6 py-16 sm:py-20">
        <div id="ai-policy" className="scroll-mt-24">
          <h2 className="font-serif text-2xl font-semibold tracking-tight">AI policy</h2>
          <div className="mt-4 space-y-4 text-sm leading-7 text-muted-foreground">
            <p>
              <strong className="text-foreground">AI may help with your own material.</strong> You can
              use a tool to correct grammar, translate, put a draft in order, research a subject, have
              something explained, check code, or improve what you wrote yourself. The site owner also
              uses AI tools to prepare many of the articles here.
            </p>
            <p>
              <strong className="text-foreground">Your part has to be real.</strong> We don&apos;t accept
              generic articles produced in bulk. An article needs something of yours: a problem you
              solved, code you ran, a comparison you made, or a place, job, or exam you know. With each
              article we ask what you added, whether and how you used an AI tool, and what you checked
              yourself. Only reviewers and admins see these answers.
            </p>
            <p>
              <strong className="text-foreground">We judge the text.</strong> We don&apos;t use the
              percentage of an AI detector to accept or refuse an article. Those numbers are not
              reliable.
            </p>
            <p>
              <strong className="text-foreground">A person approves it.</strong> An AI draft stays
              unpublished until an admin has read it, recorded what they checked, and approved that
              exact version. The admin can publish it at once or choose a later date, and the site
              then releases the approved version on that date. If the text or a picture changes after
              approval, it needs a new approval.
            </p>
            <p>
              <strong className="text-foreground">We tell readers.</strong> When AI use is recorded
              for an article, a note at the end of the article says so, before the author section.
              If a tool only helped with the language, there is no note.
            </p>
            <p>
              <strong className="text-foreground">Older articles.</strong>{" "}
              We did not always record
              AI use, and some earlier articles were checked less than we now require. In December
              2026 we improved some of them and withdrew the others from public view.
            </p>
            <p>
              <strong className="text-foreground">What is not allowed.</strong> Invented facts,
              sources, quotes, test results, or personal experience, whether a person or an AI tool
              wrote them.
            </p>
          </div>
        </div>

        <div id="corrections" className="scroll-mt-24">
          <h2 className="font-serif text-2xl font-semibold tracking-tight">Corrections</h2>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            If something is wrong or out of date,{" "}
            <Link href="/contact" className="text-primary underline-offset-4 hover:underline">
              contact us
            </Link>{" "}
            with the article&apos;s address. We check it and correct the article, or withdraw it if it
            can&apos;t be fixed.
          </p>
        </div>

        <div id="moderation" className="scroll-mt-24">
          <h2 className="font-serif text-2xl font-semibold tracking-tight">
            Comments and community posts
          </h2>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            An admin reviews community posts, comments, replies, website reviews, and edits before
            readers can see them. While an edit is waiting, the last approved version stays visible.
            You can see the decision under{" "}
            <Link href="/bloggerspace/submissions" className="text-primary underline-offset-4 hover:underline">
              My submissions
            </Link>{" "}
            in your account. We are a small site, so we can&apos;t promise how fast this happens.
          </p>
          <p className="mt-4 text-sm leading-7 text-muted-foreground">
            Spam, advertising, abuse, and links that hide where they lead are declined. The admin can
            also hide something later and can suspend the account behind it. Signed-in readers can use
            the Report button on a comment or post. Everyone else can use the{" "}
            <Link href="/contact" className="text-primary underline-offset-4 hover:underline">
              contact page
            </Link>
            .
          </p>
        </div>
      </section>

      <Separator />

      {/* Review process note */}
      <section className="mx-auto max-w-3xl px-6 py-14">
        <ScrollReveal>
          <div className="rounded-2xl border border-border bg-muted/30 p-6 sm:p-8">
            <h2 className="font-serif text-xl font-semibold">The review process</h2>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              A submitted article waits in a queue until a reviewer or the admin picks it up. They
              can approve it, ask for changes, or decline it. If changes are needed you get written
              feedback and can submit again. An admin makes the final decision and gives the
              approval. We are a small site, so we can&apos;t promise how long this takes. You are
              told by email when the status changes.
            </p>
            <Button asChild className="mt-5 group" size="sm">
              <Link href="/signup">
                Start writing
                <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </Button>
          </div>
        </ScrollReveal>
      </section>
    </main>
  );
}
