# Brand, mailbox and domain

BloggerSpace is the only public brand. This page says how to change the mailbox, how to bring the
developer attribution back, and what the move to `www.bloggerspace.in` changed. **The live address
is `www.bloggerspace.in` since 1 January 2027.** The old domain is not connected to the site.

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

## 4. The move to www.bloggerspace.in

### Done

- App Hosting serves `www.bloggerspace.in`; `bloggerspace.in` is to redirect to it (301).
  DNS is at GoDaddy.
- `FRONTEND_URL` (all three functions) and `NEXT_PUBLIC_FRONTEND_URL` (App Hosting) point to the new
  address. Email links, sign-in returns, cache refresh, notification links, canonical tags and the
  sitemap follow them.
- `REVIEWER_PANEL_URL=https://www.bloggerspace.in/reviewer`.
- The old address stays in the API's allowed origins (`BLOGGERSPACE1`), so it works again if it is
  ever reconnected.
- The Google and GitHub sign-in callbacks are on the API, so the consoles needed no change for
  sign-in.

### Open

- [ ] Redirect the old domain in **Cloudflare** (it hosts the DNS): turn on the proxy for `@` and
      `www`, then add a Redirect Rule for those two hostnames only, to
      `concat("https://www.bloggerspace.in", http.request.uri.path)`, keeping the query string,
      status **302**. It must stay temporary: a portfolio will take over `singhteekam.in` later, and
      browsers remember a 301. When it does, narrow the rule to BloggerSpace paths (`/blogs`,
      `/community` and so on); those can then become 301.
- [ ] Google Auth Platform → Branding: authorised domain, home page, privacy and terms links (may
      need re-verification). GitHub OAuth app: homepage URL.
- [ ] Search Console: verify `bloggerspace.in`, submit `/sitemap.xml`, and run **Change of Address**
      once the old blog paths redirect permanently.
- [ ] AdSense: add `bloggerspace.in` as a site with the same publisher, then update the consent
      message. Request review only when ready.
- [ ] AI Editorial Studio: change the address in `server/editorial/worker-prompt.md` **and** in the
      cloud tasks, together.

### What members will notice

Browser storage does not move between domains: they sign in again, allow notifications again, and
unsaved editor text kept on their device stays with the old address.

### Rollback

Set `FRONTEND_URL` and `NEXT_PUBLIC_FRONTEND_URL` back, redeploy the functions and roll out the
website, reconnect the old domain in App Hosting and remove the Cloudflare rule.
