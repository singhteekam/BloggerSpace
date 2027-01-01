// Brand, mail addresses and domain settings. No database, and no mail leaves: nodemailer is replaced.
const test = require("node:test");
const assert = require("node:assert");
const nodemailer = require("nodemailer");

const sent = [];
const transports = [];
nodemailer.createTransport = (options) => {
  transports.push(options);
  return { sendMail: (mail, done) => { sent.push(mail); done(null, { response: "250 ok" }); } };
};
const keys = ["FRONTEND_URL", "BACKEND_URL", "EMAIL", "PASS", "MAIL_FROM_NAME", "MAIL_REPLY_TO", "CONTACT_EMAIL", "ADMIN_NOTIFICATION_EMAIL", "SMTP_HOST", "SMTP_PORT"];
for (const k of keys) delete process.env[k];
process.env.EMAIL = "sender@example.test";
process.env.PASS = "not-a-real-password";

const brand = require("../utils/brand");
const sendEmail = require("../services/mailer");

test("a mail carries the brand and no person, profile or fixed domain", async () => {
  process.env.FRONTEND_URL = "https://www.example.test/";
  process.env.BACKEND_URL = "https://api.example.test";
  await sendEmail("member@example.test", "Hello", '<div class="content"><p>Text</p></div>', [], { unsubscribeUrl: "https://api.example.test/u" });
  const mail = sent.at(-1);
  assert.deepEqual(mail.from, { name: "BloggerSpace", address: "sender@example.test" });
  assert.equal(mail.replyTo, "bloggerspace.in@gmail.com");
  assert.doesNotMatch(mail.html, /teekam|singhteekam|github\.com|linkedin|flaticon/i);
  assert.match(mail.html, /href="mailto:bloggerspace\.in@gmail\.com"/);
  assert.ok(!mail.html.includes("sender@example.test"), "the sending mailbox is not written in the text");
  assert.match(mail.html, /https:\/\/api\.example\.test\/assets\/logo128x128\.png\?v=3/);
  assert.match(mail.html, /href="https:\/\/www\.example\.test\/contact"/);
  assert.match(mail.html, /The BloggerSpace Team/);
  assert.match(mail.html, new RegExp(`&copy; ${new Date().getFullYear()} BloggerSpace\\. All rights reserved\\.`));
  assert.match(mail.html, /Unsubscribe here/);
});

test("sender name and Reply-To come from the environment", async () => {
  process.env.MAIL_FROM_NAME = "BloggerSpace Desk";
  process.env.MAIL_REPLY_TO = "help@example.test";
  await sendEmail("member@example.test", "Hello", "<p>Text</p>");
  assert.equal(sent.at(-1).from.name, "BloggerSpace Desk");
  assert.equal(sent.at(-1).replyTo, "help@example.test");
  await sendEmail("member@example.test", "Hello", "<p>Text</p>", [], { replyTo: "visitor@example.test" });
  assert.equal(sent.at(-1).replyTo, "visitor@example.test");
  delete process.env.MAIL_FROM_NAME;
  delete process.env.MAIL_REPLY_TO;
});

test("every mail has a readable plain-text part made from the same content", async () => {
  const html = '<div class="content"><h2>Hi Asha &amp; co,</h2><p>Your code:</p><div class="otp-code">123456</div><ul><li>One</li><li>Two</li></ul><p><a class="btn" href="https://www.example.test/blogs/x">Read it</a></p></div>';
  await sendEmail("member@example.test", "Hello", html, [], { unsubscribeUrl: "https://api.example.test/u" });
  const { text } = sent.at(-1);
  assert.match(text, /^Hi Asha & co,\n\nYour code:\n\n123456\n/);
  assert.match(text, /- One\n- Two/);
  assert.match(text, /Read it \(https:\/\/www\.example\.test\/blogs\/x\)/);
  assert.match(text, /The BloggerSpace Team[\s\S]*bloggerspace\.in@gmail\.com[\s\S]*Unsubscribe from the newsletter: https:\/\/api\.example\.test\/u$/);
  assert.doesNotMatch(text, /<[a-z]/i);
});

test("support, replies and admin notices use the official address, never the sending mailbox", () => {
  const official = "bloggerspace.in@gmail.com";
  assert.equal(brand.contactInbox(), official);
  assert.equal(brand.adminInbox(), official);
  assert.equal(brand.publicContact(), official);
  assert.equal(brand.replyTo(), official);
  assert.equal(brand.sender().address, "sender@example.test", "From stays the account that signs in");
  process.env.CONTACT_EMAIL = "hello@example.test";
  process.env.ADMIN_NOTIFICATION_EMAIL = "admin@example.test";
  assert.equal(brand.contactInbox(), "hello@example.test");
  assert.equal(brand.adminInbox(), "admin@example.test");
  assert.equal(brand.contactLink(), '<a href="mailto:hello@example.test">hello@example.test</a>');
  for (const bad of ['a@b.co"><script>', "a@b.co, c@d.co", "a@b.co\r\nBcc: x@y.co", "Name <a@b.co>"]) assert.equal(brand.address(bad), "", bad);
  delete process.env.CONTACT_EMAIL;
  delete process.env.ADMIN_NOTIFICATION_EMAIL;
});

test("Gmail stays the default transport with certificate checks on", () => {
  assert.equal(transports[0].service, "Gmail");
  assert.equal(transports[0].tls.rejectUnauthorized, true);
});
