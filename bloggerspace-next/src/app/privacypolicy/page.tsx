import { MailLink } from "@/components/ui/mail-link";
import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { siteConfig } from "@/lib/constants/site";
import { dataController } from "@/lib/constants/legal";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "Privacy Policy",
  description: `How ${siteConfig.fullName} collects and uses your data: accounts, visits, advertising cookies, third-party services, and your choices.`,
  path: "/privacypolicy",
});

const LAST_UPDATED = "2 January 2027";

// Every statement here describes what the code and hosting actually do. When a
// provider, cookie or stored field changes, change this text in the same commit.
const SECTIONS = [
  {
    title: "1. Information you give us",
    body: `Account: your name, username, email address, and password (stored as a salted hash, never as plain text). If you sign in with Google or GitHub, we receive your name, email address, and profile picture from them instead of a password.\n\nProfile: anything you choose to add, such as a bio, a picture, and links to LinkedIn, GitHub, or your website. Your name, username, picture, bio, and links are shown on your public profile.\n\nContent: blogs, comments, replies, community posts, and site reviews, with their dates. Published blogs and approved comments, community posts, and site reviews are public. Drafts, reviewer feedback, your answers about how you wrote a blog, and texts that wait for approval or were declined are visible to you, the reviewers who work on them, and the admin. We keep earlier versions and decisions so that we can handle reports.\n\nMessages: if you use the contact form or email us, we receive your email address and your message. If you redeem gems for a gift card, we use your account email address to deliver it, and the country you choose to show cards that work there. We keep your last ten changes of that country and use them to check redemption requests. We do not collect bank or card details.`,
  },
  {
    title: "2. Information collected automatically",
    body: `Visits: for each page view we record the page, the referring page, device type, browser, operating system, approximate country, and a random visitor ID kept in your browser. If you came from one of our invitations to write, we record that with the page view. We also store a one-way hash of your IP address so that repeat visits are not counted twice. These visit records are deleted after 90 days.\n\nSecurity: on sign-in, sign-up, and one-time-code requests we keep your IP address for a short time (about 15 minutes) to block repeated attempts. Our hosting provider also keeps technical logs that can include IP addresses.\n\nReading history: while you are signed in, we keep a list of the last 50 blogs you opened. Only you can see it, and it is used for recommendations. You can turn it off under Settings → Privacy, which also deletes the list.\n\nPush notifications: only if you turn them on, we store a device token so we can send them. Turning them off removes the token.`,
  },
  {
    title: "3. Advertising",
    body: `We use Google AdSense, and pages with blogs may show ads. Third-party vendors, including Google, use cookies to serve ads based on your earlier visits to this website or other websites. Google's use of advertising cookies enables it and its partners to serve ads to you based on your visit to this site and other sites on the internet.\n\nTo show and measure ads, Google and its partners may place or read cookies in your browser, and may use web beacons, your IP address, or similar identifiers. We do not give them your name, email address, or account details.\n\nYou can turn off personalised ads in Google's Ads Settings: https://www.google.com/settings/ads. You can opt out of some other vendors' personalised advertising at https://www.aboutads.info. Google explains how it uses this information at https://policies.google.com/technologies/partner-sites.\n\nIn places where the law requires your consent for advertising cookies, including the European Economic Area, the United Kingdom, and Switzerland, personalised ads depend on the choice you make in the consent message.\n\nAffiliate links are labelled. Following one takes you to a partner, who may use a tracking code or cookies under its own privacy policy. We may receive a commission on qualifying purchases. Our affiliate reports store daily totals, without individual click records or buyer details.`,
  },
  {
    title: "4. Cookies and browser storage",
    body: `Sign-in: when you sign in, a sign-in token and a copy of your basic account details are kept in your browser's local storage until you sign out. Signing in with Google or GitHub also sets a session cookie that lasts up to 7 days.\n\nVisitor ID: a random ID in local storage, used only for our own visit counts. It contains no personal details.\n\nWriter invitations: Opening an invitation saves its code in this tab’s session storage until cleared, accepted or the tab session ends. Your share link includes a simplified form of your public username at creation. Accepting links the two accounts for review and reward records. The inviter sees the acceptance date, status and reward amount. We do not show them your email or name.\n\nPreferences: local storage also remembers choices such as light or dark theme and which blogs you liked or saved. If you close the invitation to write, we remember that there, so it does not come back soon.\n\nContinue reading: the last 20 blogs you opened and how far you read are kept in local storage on this device and are not sent to us. You can clear the list on the homepage.\n\nAdvertising cookies: set by Google and its partners as described in section 3.\n\nYou can clear all of these in your browser settings. If you do, you will be signed out.`,
  },
  {
    title: "5. How we use information",
    body: `We use it to run your account, publish and review blogs, show comments, recommend blogs, count visits, prevent abuse, and answer your messages.\n\nWe email you about your account and about what you send in, for example when a review is finished or a comment is approved. Emails about new replies can be turned off in your settings. The newsletter is off unless you turn it on under Settings → Notifications, and you can turn it off there at any time.\n\nWe do not sell your personal information.`,
  },
  {
    title: "6. Services that process data for us",
    body: `Google Firebase and Google Cloud host the website and its server, and deliver push notifications. MongoDB stores the database. Gmail sends our emails. Cloudinary and GitHub store uploaded images. Google AdSense serves ads. Google and GitHub provide optional sign-in.\n\nThe chat assistant sends the messages you type to Google Gemini to produce an answer. Please don't type personal or confidential information into it. The admin's drafting tool sends a blog title to Google Gemini, and the admin's editing tool sends blogs of the site to Claude by Anthropic. Neither receives your account details.\n\nEach service handles data under its own privacy policy, and may process it outside your country.`,
  },
  {
    title: "7. How long we keep it",
    body: `We keep account data while your account exists. If you delete your account, your personal details are removed within 7 days. Blogs you published stay online without your name, so that links to them keep working. You can ask us to remove them as well.\n\nVisit records are deleted after 90 days.`,
  },
  {
    title: "8. Your choices and rights",
    body: `You can edit your profile, turn off reading history, notifications, and the newsletter, and delete your account from your settings. You can also ask for a copy of your data, a correction, or deletion. Email ${siteConfig.contactEmail} from your account address with the subject "Data request". We will respond within 14 days.`,
  },
  {
    title: "9. Children",
    body: `BloggerSpace is not directed at children under 13, and we do not knowingly collect their personal information. If you believe a child has given us personal information, contact us and we will delete it.`,
  },
  {
    title: "10. Changes and contact",
    body: `When this policy changes, we update the date at the top. If a change is significant, we will email registered users.\n\nBloggerSpace is operated by ${dataController}, who is responsible for the personal data described here. Questions about privacy: ${siteConfig.contactEmail}.`,
  },
] as const;

const TOKENS = /(https:\/\/[^\s]+[^\s.,]|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;

function linkify(text: string) {
  return text.split(TOKENS).map((part, i) => {
    if (i % 2 === 0) return part;
    const look = "break-words text-primary underline underline-offset-2 hover:opacity-80";
    if (!part.startsWith("https://")) return <MailLink key={i} address={part} className={look} />;
    return (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        className={look}
      >
        {part.replace("https://", "")}
      </a>
    );
  });
}

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeader title="Privacy Policy" intro={<>What {siteConfig.name} collects, why, who else receives it, and what you can turn off.</>} />
      <p className="mt-4 text-sm text-muted-foreground">Last updated: {LAST_UPDATED}</p>


      <div className="mt-10 space-y-8 border-t border-border pt-8 sm:space-y-0 sm:pt-0">
        {SECTIONS.map(({ title, body }) => (
          <section key={title} className="sm:grid sm:grid-cols-[14rem_minmax(0,42rem)] sm:gap-10 sm:border-b sm:border-border sm:py-8 lg:grid-cols-[18rem_minmax(0,42rem)] lg:gap-16">
            <h2 className="text-balance font-serif text-xl font-semibold leading-snug tracking-[-0.012em]">{title}</h2>
            <div className="mt-3 space-y-3 sm:mt-0">
              {body.split("\n\n").map((para, i) => (
                <p key={i} className="text-base leading-7 text-foreground/85">{linkify(para)}</p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
