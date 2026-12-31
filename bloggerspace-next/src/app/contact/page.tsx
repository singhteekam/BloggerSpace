import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { PageHeader } from "@/components/layout/page-header";
import { ContactForm } from "@/app/_sections/contact-form";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { siteConfig } from "@/lib/constants/site";
import { developer } from "@/lib/constants/developer";

export const metadata: Metadata = pageMetadata({
  title: "Contact",
  description: `Contact ${siteConfig.fullName}: report an error in a blog, ask for content to be removed, request your data, or send feedback.`,
  path: "/contact",
});

const REASONS = [
  {
    title: "Something in a blog is wrong",
    body: "Send the blog's address and what is incorrect. A source helps us fix it faster.",
  },
  {
    title: "Copyright or content removal",
    body: "Send the address of the page, what belongs to you, and where the original is published.",
  },
  {
    title: "Your account or your data",
    body: "Write from the email address on your account, so we know the request is yours.",
  },
  {
    title: "Abuse in comments or community posts",
    body: "Send the address of the page and the username of the person who posted it.",
  },
] as const;

const LINK = "font-medium underline decoration-primary/40 underline-offset-4 transition-colors hover:text-primary";

export default function ContactPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeader
        title="Contact"
        intro={developer
          ? `Found a mistake or a bug? Have an idea? Your message goes straight to ${developer.name}, who runs this site.`
          : "Found a mistake or a bug? Have an idea? Send a message to the BloggerSpace team."}
        art="phone"
        tint="sky"
      />

      <div className="mt-8 grid gap-10 border-t border-border pt-8 sm:mt-12 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-20">
        <section>
          <h2 className="mb-5 font-serif text-2xl font-semibold tracking-[-0.015em]">Send a message</h2>
          <ContactForm />
          <p className="mt-5 text-sm leading-6 text-muted-foreground">
            How we use what you send is explained in the{" "}
            <Link href="/privacypolicy" className="text-primary underline underline-offset-4">Privacy Policy</Link>.
          </p>
        </section>

        <section>
          <h2 className="font-serif text-2xl font-semibold tracking-[-0.015em]">What to include</h2>
          <dl className="mt-4">
            {REASONS.map(({ title, body }) => (
              <div key={title} className="border-b border-border py-4 first:pt-0">
                <dt className="text-base font-semibold">{title}</dt>
                <dd className="mt-1 text-[0.9375rem] leading-6 text-muted-foreground">{body}</dd>
              </div>
            ))}
          </dl>
          {(siteConfig.contactEmail || developer) && (
            <p className="mt-5 text-[0.9375rem] leading-7">
              {siteConfig.contactEmail && <>Or write to <a href={`mailto:${siteConfig.contactEmail}`} className={LINK}>{siteConfig.contactEmail}</a>. </>}
              {developer && <>{developer.name} is also on <a href={developer.github} target="_blank" rel="noopener noreferrer" className={LINK}>GitHub</a>.</>}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
