import { MailLink } from "@/components/ui/mail-link";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { siteConfig } from "@/lib/constants/site";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Terms & Conditions",
  description: `The terms of service that govern your use of ${siteConfig.fullName} — accounts, content ownership, conduct, and more.`,
  path: "/termsandconditions",
});

const LAST_UPDATED = "2 January 2027";

const SECTIONS = [
  {
    title: "1. Acceptance of terms",
    body: `By creating an account or using ${siteConfig.name} (the "Service"), you agree to be bound by these Terms & Conditions. If you do not agree, you may not use the Service. We may update these terms at any time; continued use of the Service after changes constitutes acceptance.`,
  },
  {
    title: "2. Eligibility",
    body: `You must be at least 13 years old to use the Service. By using it, you confirm that you meet this requirement. If you are under 18, you represent that your parent or guardian has reviewed and agreed to these terms.`,
  },
  {
    title: "3. User accounts",
    body: `You are responsible for maintaining the confidentiality of your account credentials and for all activity that occurs under your account. You must provide accurate information when registering. You may not share your account or create multiple accounts for the purpose of circumventing platform rules. We reserve the right to suspend or terminate accounts that violate these terms.`,
  },
  {
    title: "4. Content ownership",
    body: `You retain ownership of all original content you publish on ${siteConfig.name}. By publishing, you grant us a non-exclusive, worldwide, royalty-free licence to display, distribute, and promote your content on the platform. You represent that your content does not infringe any third-party intellectual property rights. We may remove content that violates our guidelines without prior notice.`,
  },
  {
    title: "5. Prohibited conduct",
    body: `You agree not to: (a) post content that is defamatory, obscene, harassing, or hateful; (b) impersonate another person or entity; (c) attempt to gain unauthorised access to the Service or its systems; (d) use automated tools to scrape, crawl, or harvest data without permission; (e) post spam, pyramid schemes, or unsolicited commercial promotions; (f) violate any applicable law or regulation.`,
  },
  {
    title: "6. Review, moderation, and AI tools",
    body: `Blogs submitted by users are reviewed before publication. We may approve, ask for changes to, or decline any blog, and you may submit an improved version. We may later withdraw a published blog from public view if it no longer meets our guidelines. Community posts, comments, replies, and website reviews, and any later change to them, are also read by an admin before other readers can see them, and we may hide or remove them later. If you used AI tools for a blog, you must say how when you submit it. Our Editorial Guidelines, which include our AI policy, are part of these terms.`,
  },
  {
    title: "7. Intellectual property",
    body: `The ${siteConfig.name} name, logo, design, and platform code are the intellectual property of the operator of ${siteConfig.name}. Nothing in these terms grants you a right to use our trademarks, trade names, or branding without prior written consent.`,
  },
  {
    title: "8. Gems and rewards",
    body: `Gems are points that an admin may award for published blogs, reviews, referrals, and other contributions. Submitting a blog does not guarantee publication or gems. Gems are not money, cannot be sold or passed on, and have no value outside ${siteConfig.name}. You may ask to exchange gems for a gift card where one is available for your country and you meet the minimum, the waiting time, and the account checks shown on the rewards page. Exchange rates are saved by us and may differ from the market. The amount you confirm is the amount that applies to that request, even if prices change later. Each request is checked by a person; if it is declined, the gems go back to your balance and you see the reason. Cards come from other companies and follow their terms. We may change prices, cards, and countries for future requests, or pause new requests and new awards. We do not take back gems you have earned because of such a change. Any tax on a reward is your responsibility.`,
  },
  {
    title: "9. Disclaimers",
    body: `The Service is provided "as is" without warranty of any kind. We do not guarantee uninterrupted access, error-free operation, or that published content is accurate. Blogs are general information, not professional, legal, financial, or medical advice. Opinions expressed in user-published posts are those of the authors and do not represent the views of ${siteConfig.name}. The Service may show third-party advertising; we do not endorse or control the advertised products or sites. Optional email and browser push notifications are provided on a best-effort basis; we do not guarantee their timely delivery, and you can disable them at any time from your settings.`,
  },
  {
    title: "10. Limitation of liability",
    body: `To the fullest extent permitted by law, ${siteConfig.name} shall not be liable for any indirect, incidental, or consequential damages arising from your use of the Service, including loss of data, revenue, or reputation. Our total liability for any claim is limited to INR 0 (the Service is free).`,
  },
  {
    title: "11. Termination",
    body: `You may delete your account at any time. We may suspend or terminate your access if we believe you have violated these terms, with or without notice. Upon termination, your right to use the Service ceases. Provisions that by their nature should survive termination (including content licence, disclaimers, and limitation of liability) will do so.`,
  },
  {
    title: "12. Governing law",
    body: `These terms are governed by the laws of India. Any disputes shall be subject to the exclusive jurisdiction of the courts of India.`,
  },
  {
    title: "13. Contact",
    body: `Questions about these terms? Email us at ${siteConfig.contactEmail}.`,
  },
] as const;

function linkEmails(text: string) {
  const parts = text.split(/([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g);
  return parts.map((part, i) =>
    /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/.test(part)
      ? <MailLink key={i} address={part} className="text-primary underline underline-offset-2 hover:opacity-80" />
      : part
  );
}

export default function TermsPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeader title="Terms & Conditions" intro={<>These terms govern your use of {siteConfig.name}. Please read them carefully. The short
          version: be respectful, write original content, and don&apos;t do anything illegal. The
          long version follows.</>} />
      <p className="mt-4 text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>


      <div className="mt-10 space-y-8 border-t border-border pt-8 sm:space-y-0 sm:pt-0">
        {SECTIONS.map(({ title, body }) => (
          <section key={title} className="sm:grid sm:grid-cols-[14rem_minmax(0,42rem)] sm:gap-10 sm:border-b sm:border-border sm:py-8 lg:grid-cols-[18rem_minmax(0,42rem)] lg:gap-16">
            <h2 className="text-balance font-serif text-xl font-semibold leading-snug tracking-[-0.012em]">{title}</h2>
            <p className="mt-3 sm:mt-0 text-base leading-7 text-foreground/85">{linkEmails(body)}</p>
          </section>
        ))}
      </div>
    </main>
  );
}
