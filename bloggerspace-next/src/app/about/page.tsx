import { MailLink } from "@/components/ui/mail-link";
import type { Metadata } from "next";
import { siteConfig } from "@/lib/constants/site";
import Link from "@/components/ui/link";
import { PageHeader } from "@/components/layout/page-header";
import { WhatYouCanDoSection } from "@/app/_sections/what-you-can-do-section";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { developer } from "@/lib/constants/developer";

export const metadata: Metadata = pageMetadata({
  title: "About",
  description:
    "What BloggerSpace is, who runs it, how blogs are reviewed before they are published, how AI tools are used, and how the site pays its costs.",
  path: "/about",
});

const STEPS = [
  {
    title: "Write",
    body: "Pick any subject you know well and write it in the editor, with photos, tables, lists, or code where they help.",
  },
  {
    title: "Get reviewed",
    body: "A reviewer or the admin reads your draft and sends feedback if it needs changes. An admin approves it for publishing.",
  },
  {
    title: "Get read",
    body: "The approved version appears on the site, right away or on a date the admin picks. Readers can find it by category, tag, or search.",
  },
] as const;

const VALUES = [
  {
    title: "Quality over volume",
    body: "We'd rather have ten useful blogs than a thousand average ones, so we remove or rewrite older ones that fall short.",
  },
  {
    title: "A person decides",
    body: "AI tools may help with a draft. A person has to approve that exact version before it can be published.",
  },
  {
    title: "Community first",
    body: "Readers, writers, and reviewers share the same space. Everyone can discuss, save, and recommend.",
  },
  {
    title: "Built for reading",
    body: "Typography, contrast, and layout are tuned for long reads — not engagement metrics.",
  },
] as const;

const TITLE = "font-serif text-[1.75rem] font-semibold leading-tight tracking-[-0.018em] sm:text-[2rem]";

export default function AboutPage() {
  return (
    <main>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <PageHeader
          title="A quieter corner of the internet"
          intro={
            <>
              Share what you&apos;ve learned, where you&apos;ve been, or how you solved a problem. Write
              about any subject you know well. Some blogs here are written by community authors, and
              some are published by the site itself.
            </>
          }
          art="notebook"
          tint="teal"
        />

        <section className="mt-12 border-t border-border pt-8 sm:mt-16 sm:pt-10">
          <h2 className={TITLE}>From draft to published blog</h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-3 sm:gap-10">
            {STEPS.map(({ title, body }, i) => (
              <li key={title} className="grid grid-cols-[2.25rem_minmax(0,1fr)] sm:block">
                <span aria-hidden="true" className="font-serif text-4xl font-medium leading-none text-primary sm:text-5xl">{i + 1}</span>
                <div className="sm:mt-4">
                  <h3 className="font-serif text-xl font-semibold">{title}</h3>
                  <p className="mt-1.5 text-base leading-7 text-muted-foreground">{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="border-y border-border bg-muted">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-16">
          <h2 className={TITLE}>What we stand for</h2>
          <dl className="grid gap-x-12 gap-y-7 sm:grid-cols-2">
            {VALUES.map(({ title, body }) => (
              <div key={title}>
                <dt className="font-serif text-xl font-semibold">{title}</dt>
                <dd className="mt-1.5 text-base leading-7 text-muted-foreground">{body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <section className="grid gap-6 lg:grid-cols-[18rem_minmax(0,42rem)] lg:gap-16">
          <h2 className={TITLE}>{developer ? "Who runs this site" : "An independent site"}</h2>
          <div className="space-y-4 text-base leading-7 text-foreground/85">
            {developer ? (
              <p>
                BloggerSpace is built and run by{" "}
                <Link href="/aboutdeveloper" className="text-primary underline underline-offset-4">
                  {developer.name}
                </Link>
                , a full-stack developer. It is an independent site, not a company or a news
                organisation. Community members write blogs and some help as reviewers.
              </p>
            ) : (
              <p>
                BloggerSpace is an independent site, not a company or a news organisation.
                Community members write blogs and some help as reviewers. For questions or
                corrections, use the{" "}
                <Link href="/contact" className="text-primary underline underline-offset-4">Contact page</Link>.
              </p>
            )}
            <p>
              Blogs appear under their author&apos;s name. Many were prepared with help from AI
              tools, and those say so at the end. Our{" "}
              <Link href="/guidelines#ai-policy" className="text-primary underline underline-offset-4">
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
              <Link href="/contact" className="text-primary underline underline-offset-4">
                Tell us
              </Link>{" "}
              and we will check it. You can also write to{" "}
              <MailLink address={siteConfig.contactEmail} className="wrap-anywhere text-primary underline underline-offset-4" />.
            </p>
          </div>
        </section>

        <WhatYouCanDoSection />
        <p className="mt-6 text-sm text-muted-foreground">
          Writers and reviewers also earn gems.{" "}
          <Link href="/gems" className="text-primary underline underline-offset-4">How gems and scores work</Link>
        </p>
      </div>
    </main>
  );
}
