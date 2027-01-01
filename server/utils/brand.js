// Brand name, public address and mail addresses, all from the environment (see .env.example).
// Read at call time: a new mailbox or domain needs a redeploy, not a code change.

const BRAND = "BloggerSpace";
const DEFAULT_SITE = "https://www.bloggerspace.in"; // the live domain until FRONTEND_URL says otherwise

const clean = (v) => String(v ?? "").trim();
// Strict on purpose: these values go into mail headers and into HTML.
const EMAIL_RE = /^[^\s@<>()[\]\\,;:"']+@[^\s@<>()[\]\\,;:"']+\.[^\s@<>()[\]\\,;:"']+$/;
const address = (v) => {
  const s = clean(v);
  return s.length <= 254 && EMAIL_RE.test(s) ? s : "";
};

const siteUrl = () => (clean(process.env.FRONTEND_URL) || DEFAULT_SITE).replace(/\/+$/, "");
const siteHost = () => {
  try {
    return new URL(siteUrl()).host;
  } catch {
    return "";
  }
};

const sender = () => ({ name: clean(process.env.MAIL_FROM_NAME) || BRAND, address: clean(process.env.EMAIL) });
const replyTo = () => address(process.env.MAIL_REPLY_TO) || undefined;

// Shown to members only when it was set on purpose. The sending mailbox is never shown in a text.
const publicContact = () => address(process.env.CONTACT_EMAIL);
const contactInbox = () => publicContact() || clean(process.env.EMAIL);
const adminInbox = () => address(process.env.ADMIN_NOTIFICATION_EMAIL) || clean(process.env.EMAIL);

// "Contact us" inside an email: the address when there is one, otherwise the contact page.
const contactLink = () => {
  const to = publicContact();
  return to ? `<a href="mailto:${to}">${to}</a>` : `<a href="${siteUrl()}/contact">our contact page</a>`;
};

module.exports = { BRAND, address, siteUrl, siteHost, sender, replyTo, publicContact, contactInbox, adminInbox, contactLink };
