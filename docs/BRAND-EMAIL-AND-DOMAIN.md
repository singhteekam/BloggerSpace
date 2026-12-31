# Brand, mailbox and domain

BloggerSpace is the only public brand. This page says how to change the mailbox, how to bring the
developer attribution back, and how to move to `www.bloggerspace.in`. **The domain move has not
been done.** `www.singhteekam.in` is still the live address.

## 1. Where the settings live

| Setting | Variable | Where it is set |
|---|---|---|
| Website address (API side) | `FRONTEND_URL` | `server/.env` |
| Website address (site side) | `NEXT_PUBLIC_FRONTEND_URL` | App Hosting environment |
| API address | `BACKEND_URL` / `NEXT_PUBLIC_BACKEND_URL` | `server/.env` / App Hosting |
| Sending account and app password | `EMAIL`, `PASS` | `server/.env` |
| Sender name | `MAIL_FROM_NAME` (default `BloggerSpace`) | `server/.env` |
| Reply-To | `MAIL_REPLY_TO` | `server/.env` |
| Contact form recipient and address in emails | `CONTACT_EMAIL` | `server/.env` |
| Admin notices | `ADMIN_NOTIFICATION_EMAIL` | `server/.env` |
| Other mail provider | `SMTP_HOST`, `SMTP_PORT` | `server/.env` |
| Address shown on the website | `NEXT_PUBLIC_CONTACT_EMAIL` | App Hosting environment |
| Developer attribution | `NEXT_PUBLIC_SHOW_DEVELOPER`, `SHOW_DEVELOPER` | App Hosting / `server/.env` |

Empty means: replies go to `EMAIL`; the contact form and admin notices go to `EMAIL`; emails link
to `/contact` instead of printing an address; the website shows no address.

## 2. Changing the mailbox

1. Create the mailbox. For Gmail or Google Workspace, turn on 2-step verification and create an
   **app password**. For another provider, note its SMTP host and port and set up SPF, DKIM and
   DMARC for the domain, or mail will land in spam.
2. Edit `server/.env` (never commit it):
   `EMAIL`, `PASS`, and as needed `MAIL_REPLY_TO`, `CONTACT_EMAIL`, `ADMIN_NOTIFICATION_EMAIL`.
   Only for a provider that is not Google: `SMTP_HOST`, `SMTP_PORT` (465, or 587).
3. Deploy the two functions that send email, from `server/`, with Node 22:

   ```
   firebase deploy --only functions:bloggerspacebackend2,functions:editorialQueueTick --project bloggerspace-backend
   ```

   (`dailyTrendingNotification` sends no email and needs no redeploy.)
4. To show the address on the website: Firebase console → App Hosting → `bloggerspace` →
   Settings → Environment → add `NEXT_PUBLIC_CONTACT_EMAIL`, save, then create a new rollout.
5. Check: send one message through `/contact` and confirm it arrives, and that "Reply" answers the
   address you typed into the form.

Admin and member sign-in addresses are not affected.

## 3. Developer attribution

Off by default. To bring it back, set `NEXT_PUBLIC_SHOW_DEVELOPER=true` in App Hosting and
`SHOW_DEVELOPER=true` in `server/.env`, then roll out both. The page, the links, the metadata and
the pictures return; nothing was deleted. The data is in
`bloggerspace-next/src/lib/constants/developer.ts`.

The Privacy Policy names the person responsible for members' data
(`src/lib/constants/legal.ts`), independent of the flag.

## 4. Moving to www.bloggerspace.in

Keep the old domain working at every step. Do not redirect anything until step C.

### A. Connect (no visitor notices)

- [ ] App Hosting → `bloggerspace` → Domains: add `www.bloggerspace.in` and `bloggerspace.in`;
      enter the DNS records it shows. Choose the root domain to redirect to `www`.
- [ ] Wait until both show as connected and `https://www.bloggerspace.in` has a valid certificate.
- [ ] `server/.env`: set `BLOGGERSPACE2=https://www.bloggerspace.in` (CORS), deploy the API.
- [ ] Google Auth Platform → Branding: add `bloggerspace.in` to authorised domains and verify its
      ownership in Search Console. The OAuth callback stays on the API, so redirect URIs do not
      change.

### B. Switch the public address (one sitting)

- [ ] App Hosting: `NEXT_PUBLIC_FRONTEND_URL=https://www.bloggerspace.in`, new rollout.
- [ ] `server/.env`: `FRONTEND_URL=https://www.bloggerspace.in`,
      `BLOGGERSPACE1=https://www.bloggerspace.in`, `BLOGGERSPACE2=https://www.singhteekam.in`
      (still allowed while redirects are being set up). Deploy all three functions.
      This moves email links, sign-in redirects, cache refresh and notification links.
- [ ] Check canonical tags, `/sitemap.xml`, `/robots.txt`, `/ads.txt`, sharing previews, Google
      and GitHub sign-in, contact form, one password-reset code.
- [ ] Google Branding: home page, privacy and terms links to the new domain (may need
      re-verification). GitHub OAuth app: homepage URL.
- [ ] AI Editorial Studio: update the address in the cloud task's instructions
      (`server/editorial/worker-prompt.md`).

### C. Permanent redirects (only after B is verified)

- [ ] In `bloggerspace-next/next.config.ts`, add to `redirects()`, keeping paths and queries:

  ```ts
  { source: "/:path*", has: [{ type: "host", value: "www.singhteekam.in" }],
    destination: "https://www.bloggerspace.in/:path*", permanent: true },
  ```

  Do the same for the bare `singhteekam.in` if it serves the site. Confirm on the live host that
  the host rule matches behind App Hosting before relying on it. Never redirect other subdomains.
- [ ] Spot-check old addresses: a blog, a merged blog (two hops is expected), `/:old-slug`,
      `/signup#ref=…` (the invitation code survives a redirect), `/ads.txt`, an unsubscribe link
      (it lives on the API and is unaffected).

### D. Search, ads and measurement

- [ ] Search Console: add and verify `bloggerspace.in`; submit
      `https://www.bloggerspace.in/sitemap.xml`; then run **Change of Address** from the old
      property. Read its eligibility rules first: `singhteekam.in` also serves other subdomains.
- [ ] AdSense: add `bloggerspace.in` as a site, keep the same publisher, check `/ads.txt`, and
      request review when the site is ready. Update Privacy & messaging (consent message).
- [ ] Google Analytics: the code has no Analytics tag, so nothing changes. The site's own visit
      counts continue.
- [ ] Keep the old domain and its redirects for at least a year.

### What members will notice (tell them beforehand)

Browser storage does not move between domains: they sign in again, allow notifications again, and
**unsaved editor text kept on their device stays on the old domain**, so ask writers to save drafts.
Existing invitation links keep working through the redirect.

### Rollback

Remove the redirect rules and roll out; set the four variables back to `www.singhteekam.in` and
redeploy. Keep both domains connected in App Hosting until you are sure. Permanent redirects are
cached by browsers, which is why step C comes last.
