// mailer.js — Email service for BloggerSpace
// All outgoing emails pass through emailTemplate() which wraps arbitrary HTML
// content in the branded shell. Content strings may use the CSS classes defined
// in the <style> block below (.content, .otp-code, .btn, .info-box, etc.).

const nodemailer = require("nodemailer");
const { siteUrl, siteHost, sender, replyTo, publicContact } = require("../utils/brand");

// ── Brand / URL constants ──────────────────────────────────────────────────
// The logo is the homepage logo, served from the backend's /assets/ route (app.js), with the
// frontend's copy of the same file as fallback.
const logoUrl = () => {
  const backend = String(process.env.BACKEND_URL || "").replace(/\/+$/, "");
  return backend ? `${backend}/assets/logo128x128.png?v=3` : `${siteUrl()}/brand/logo128x128.png?v=3`;
};

// ── HTML email template ────────────────────────────────────────────────────
// opts (all optional):
//   preheader      — hidden inbox-preview text (the snippet Gmail shows in the list)
//   unsubscribeUrl — when set, a footer "Unsubscribe" link is shown (newsletter only)
const emailTemplate = (content, opts = {}) => {
  const year = new Date().getFullYear();
  const preheader = opts.preheader || "";
  const unsubscribeUrl = opts.unsubscribeUrl || "";
  const site = siteUrl();
  const footerLink = "color:#0b6e6a; text-decoration:none; font-weight:600;";

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>BloggerSpace</title>
  <style>
    /* ── Reset ─────────────────────────────────────────────────────── */
    * { box-sizing: border-box; }
    body {
      margin: 0; padding: 0;
      background-color: #f0f4f4;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,
                   'Helvetica Neue', Arial, sans-serif;
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
    }
    img { border: 0; display: block; }
    a { color: #0b6e6a; }

    /* ── Content area ──────────────────────────────────────────────── */
    /* Wrap your email body in <div class="content">...</div>          */
    .content { color: #1f2937; font-size: 15px; line-height: 1.75; }
    .content h2 {
      margin: 0 0 16px;
      font-size: 20px; font-weight: 700; line-height: 1.3;
      color: #1f2937;
      font-family: Georgia, 'Times New Roman', serif;
    }
    .content h3 {
      margin: 20px 0 10px;
      font-size: 16px; font-weight: 600;
      color: #374151;
    }
    .content p { margin: 0 0 14px; color: #374151; }
    .content p:last-child { margin-bottom: 0; }
    .content ul,
    .content ol  { margin: 0 0 14px; padding-left: 24px; color: #374151; }
    .content li  { margin-bottom: 6px; line-height: 1.65; }
    .content strong,
    .content b   { color: #111827; }
    .content a   { color: #0b6e6a; }

    /* ── OTP / verification code ───────────────────────────────────── */
    /* Usage: <div class="otp-code">123456</div>                       */
    .otp-code {
      display: block;
      margin: 24px auto;
      padding: 18px 32px;
      background-color: #f0fafa;
      border: 2px dashed #0b6e6a;
      border-radius: 12px;
      font-size: 40px; font-weight: 800;
      letter-spacing: 12px;
      color: #0b6e6a;
      text-align: center;
      font-family: 'Courier New', 'Lucida Console', monospace;
      max-width: 300px;
    }

    /* ── CTA buttons ───────────────────────────────────────────────── */
    /* Usage: <a class="btn" href="...">Label</a>                      */
    .btn,
    .button {
      display: inline-block;
      padding: 12px 28px;
      background-color: #0b6e6a;
      color: #ffffff !important;
      font-size: 14px; font-weight: 600;
      text-decoration: none !important;
      border-radius: 8px;
      letter-spacing: 0.2px;
      margin-top: 8px;
    }
    .btn-outline {
      display: inline-block;
      padding: 11px 28px;
      background-color: transparent;
      color: #0b6e6a !important;
      font-size: 14px; font-weight: 600;
      text-decoration: none !important;
      border-radius: 8px;
      border: 1.5px solid #0b6e6a;
      margin-top: 8px;
    }

    /* ── Info / alert callouts ─────────────────────────────────────── */
    /* Usage: <div class="info-box">...</div>                          */
    .info-box {
      background-color: #f0fafa;
      border-left: 4px solid #0b6e6a;
      border-radius: 0 8px 8px 0;
      padding: 14px 16px;
      margin: 16px 0;
      font-size: 14px; line-height: 1.65;
      color: #374151;
    }
    .warn-box {
      background-color: #fffbeb;
      border-left: 4px solid #f59e0b;
      border-radius: 0 8px 8px 0;
      padding: 14px 16px;
      margin: 16px 0;
      font-size: 14px; line-height: 1.65;
      color: #374151;
    }

    /* ── Misc helpers ──────────────────────────────────────────────── */
    .teal-green { color: #0b6e6a; font-weight: 600; }
    .text-muted { color: #6b7280; font-size: 13px; }
    .divider    { border: none; border-top: 1px solid #e5e7eb; margin: 20px 0; }

    /* ── Mobile overrides ──────────────────────────────────────────── */
    @media (max-width: 620px) {
      .email-wrapper    { padding: 20px 10px !important; }
      .email-card       { border-radius: 10px !important; }
      .email-header     { padding: 24px 20px 20px !important; }
      .email-body-cell  { padding: 28px 20px 24px !important; }
      .email-footer-cell{ padding: 20px 20px 26px !important; }
      .otp-code { font-size: 32px !important; letter-spacing: 8px !important; padding: 14px 20px !important; }
    }
  </style>
</head>
<body>

  <!-- ── Preheader (hidden inbox-preview text) ────────────────────────── -->
  <div style="display:none; max-height:0; overflow:hidden; opacity:0; color:transparent;
              height:0; width:0; mso-hide:all;">${preheader}</div>

  <!-- ── Outer wrapper ────────────────────────────────────────────────── -->
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"
    class="email-wrapper"
    style="background-color:#f0f4f4; padding:40px 16px;">
    <tr>
      <td align="center" valign="top">

        <!-- ── Email card ──────────────────────────────────────────── -->
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600"
          class="email-card"
          style="max-width:600px; width:100%; background-color:#ffffff;
                 border-radius:14px; overflow:hidden; border:1px solid #e0e7e7;
                 box-shadow:0 6px 24px rgba(15,23,42,0.06);">

          <!-- ── Top accent strip ──────────────────────────────────── -->
          <tr>
            <td style="background-color:#0b6e6a; height:5px; line-height:5px; font-size:0;">&nbsp;</td>
          </tr>

          <!-- ── Header: the same lockup as the website ───────────── -->
          <tr>
            <td class="email-header"
              style="background-color:#ffffff; padding:24px 40px 20px; border-bottom:1px solid #e5e7eb;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="padding-right:8px;">
                    <a href="${site}" target="_blank" style="text-decoration:none;">
                      <img src="${logoUrl()}" alt="BloggerSpace logo" width="52" height="52" style="display:block;">
                    </a>
                  </td>
                  <td valign="middle">
                    <a href="${site}" target="_blank"
                      style="color:#111827; text-decoration:none; font-family:Georgia,'Times New Roman',serif; font-size:23px; font-weight:700; letter-spacing:-0.3px;">BloggerSpace</a>
                    <div style="margin-top:2px; font-size:12px; color:#6b7280;">Write. Get reviewed. Get read.</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- ── Body ──────────────────────────────────────────────── -->
          <tr>
            <td class="email-body-cell"
              style="padding:40px 40px 32px; background-color:#ffffff;">
              <div class="content">
                ${content}
              </div>
              <p style="margin:28px 0 0; font-size:14px; line-height:1.6; color:#374151;">
                &mdash; The BloggerSpace Team
              </p>
            </td>
          </tr>

          <!-- ── Separator ─────────────────────────────────────────── -->
          <tr>
            <td style="padding:0 40px;">
              <hr style="border:none; border-top:1px solid #e5e7eb; margin:0;">
            </td>
          </tr>

          <!-- ── Footer ────────────────────────────────────────────── -->
          <tr>
            <td class="email-footer-cell"
              style="background-color:#f9fafa; padding:24px 40px 30px; text-align:center;">

              <p style="margin:0 0 12px; font-size:13px; line-height:1.6;">
                <a href="${site}" style="${footerLink}">Home</a>&nbsp;&nbsp;&middot;&nbsp;&nbsp;
                <a href="${site}/contact" style="${footerLink}">Contact</a>&nbsp;&nbsp;&middot;&nbsp;&nbsp;
                <a href="${site}/privacypolicy" style="${footerLink}">Privacy Policy</a>
              </p>
              <p style="margin:0 0 6px; font-size:12px; color:#6b7280; line-height:1.6;">
                Questions? Write to
                <a href="mailto:${publicContact()}" style="color:#0b6e6a; text-decoration:underline;">${publicContact()}</a>.
              </p>
              ${
                unsubscribeUrl
                  ? `<p style="margin:0 0 6px; font-size:12px; color:#6b7280; line-height:1.6;">
                Don't want the newsletter?
                <a href="${unsubscribeUrl}" style="color:#0b6e6a; text-decoration:underline;">Unsubscribe here</a>.
              </p>`
                  : ""
              }
              <p style="margin:0; font-size:12px; color:#6b7280;">
                &copy; ${year} BloggerSpace. All rights reserved.
              </p>

            </td>
          </tr>

        </table>
        <!-- /Email card -->

        <!-- Below-card domain link -->
        <p style="margin:18px 0 0; font-size:11px; color:#6b7280; text-align:center;">
          <a href="${site}" style="color:#6b7280; text-decoration:none;">${siteHost()}</a>
        </p>

      </td>
    </tr>
  </table>

</body>
</html>`;
};

// ── Plain-text alternative ─────────────────────────────────────────────────
// For mail programs that show no HTML. Made from the same content, so the two never differ.
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", mdash: "—", ndash: "–", rarr: "→", hellip: "…", copy: "©" };
const plainText = (html) =>
  String(html ?? "")
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/\s+/g, " ")
    .replace(/<a\b[^>]*?href=(["'])(.*?)\1[^>]*>(.*?)<\/a>/gi, (_all, _q, href, label) => {
      const text = label.replace(/<[^>]+>/g, "").trim();
      const target = href.replace(/^mailto:/i, "");
      return !text || text === target ? target : `${text} (${target})`;
    })
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(tr|ul|ol|table)>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|blockquote)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_all, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)))
    .replace(/&([a-z]+);/gi, (all, name) => ENTITIES[name.toLowerCase()] ?? all)
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const textVersion = (content, opts = {}) =>
  [
    plainText(content),
    "— The BloggerSpace Team",
    `${siteUrl()}\nQuestions? Write to ${publicContact()}`,
    opts.unsubscribeUrl ? `Unsubscribe from the newsletter: ${opts.unsubscribeUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

// ── Nodemailer transport ───────────────────────────────────────────────────
// Gmail (or Google Workspace) unless SMTP_HOST names another provider.
const smtpPort = Number(process.env.SMTP_PORT) || 465;
const transporter = nodemailer.createTransport({
  ...(process.env.SMTP_HOST
    ? { host: process.env.SMTP_HOST, port: smtpPort, secure: smtpPort === 465, requireTLS: smtpPort !== 465 }
    : { service: "Gmail" }),
  auth: {
    user: process.env.EMAIL,
    pass: process.env.PASS,
  },
  tls: {
    rejectUnauthorized: true,
  },
});

// ── sendEmail helper ───────────────────────────────────────────────────────
// @param {string}   receiver    — To address
// @param {string}   subject     — Email subject line
// @param {string}   html        — Inner HTML content (will be wrapped in emailTemplate)
// @param {Array}    attachments — Optional nodemailer attachment objects
// @param {Object}   opts        — Optional: { preheader, unsubscribeUrl, headers, replyTo }
//                                 (unsubscribeUrl → footer link; headers → e.g. List-Unsubscribe;
//                                  replyTo → overrides MAIL_REPLY_TO)
const sendEmail = (receiver, subject, html, attachments = [], opts = {}) => {
  const answerTo = opts.replyTo || replyTo();
  const mailOptions = {
    from: sender(),
    to: receiver,
    subject: subject,
    html: emailTemplate(html, opts),
    text: textVersion(html, opts),
    attachments,
    ...(answerTo ? { replyTo: answerTo } : {}),
    ...(opts.headers ? { headers: opts.headers } : {}),
  };

  return new Promise((resolve, reject) => {
    transporter.sendMail(mailOptions, (error, info) => {
      if (error) {
        console.error("Error sending email:", error.code || "SMTP_ERROR");
        reject(error);
      } else {
        resolve(info.response);
      }
    });
  });
};

module.exports = sendEmail;
module.exports.emailTemplate = emailTemplate;
module.exports.textVersion = textVersion;
