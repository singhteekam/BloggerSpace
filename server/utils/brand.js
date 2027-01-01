// Brand name, public address and mail addresses, all from the environment (see .env.example).
// Read at call time: a new mailbox or domain needs a redeploy, not a code change.

const BRAND = "BloggerSpace";
// The official mailbox: support, replies and admin notices, unless the environment names another.
// It is an address people see, not a credential. Mail is still sent from EMAIL, the account that
// signs in to the mail server, because a From address must belong to that account.
const SUPPORT_EMAIL = "bloggerspace.in@gmail.com";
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
const publicContact = () => address(process.env.CONTACT_EMAIL) || SUPPORT_EMAIL;
const replyTo = () => address(process.env.MAIL_REPLY_TO) || publicContact();
const contactInbox = publicContact;
const adminInbox = () => address(process.env.ADMIN_NOTIFICATION_EMAIL) || publicContact();

// "Contact us" inside an email.
const contactLink = () => {
  const to = publicContact();
  return `<a href="mailto:${to}">${to}</a>`;
};

module.exports = { BRAND, SUPPORT_EMAIL, address, siteUrl, siteHost, sender, replyTo, publicContact, contactInbox, adminInbox, contactLink };
