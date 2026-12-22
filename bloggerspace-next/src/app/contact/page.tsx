import type { Metadata } from "next";
import Link from "next/link";
import { ContactSection } from "@/app/_sections/contact-section";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Contact",
  description:
    "Contact BloggerSpace: report an error in an article, ask for content to be removed, request your data, or send feedback to Teekam Singh.",
  path: "/contact",
  keywords: ["contact bloggerspace", "report an error", "bloggerspace support"],
});

const REASONS = [
  {
    title: "Something in an article is wrong",
    body: "Send the article's address and what is incorrect. A source helps us fix it faster.",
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

export default function ContactPage() {
  return (
    <main>
      <ContactSection asPage />
      <section className="mx-auto max-w-5xl px-6 py-16">
        <h2 className="font-serif text-2xl font-semibold tracking-tight">What to include</h2>
        <dl className="mt-6 grid gap-6 sm:grid-cols-2">
          {REASONS.map(({ title, body }) => (
            <div key={title}>
              <dt className="text-sm font-semibold text-foreground">{title}</dt>
              <dd className="mt-1 text-sm leading-6 text-muted-foreground">{body}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-8 text-sm text-muted-foreground">
          How we use what you send is explained in the{" "}
          <Link href="/privacypolicy" className="text-primary underline-offset-4 hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      </section>
    </main>
  );
}
