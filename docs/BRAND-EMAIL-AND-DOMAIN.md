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

**The official address is `bloggerspace.in@gmail.com`** (since 2 January 2027). It is the default in
`server/utils/brand.js` and `bloggerspace-next/src/lib/constants/site.ts`, so an empty variable means this address:
replies, the contact form, admin notices and every printed address. A filled variable wins. The *sender* is always
`EMAIL`, because Gmail only sends as the account that signed in.

## 2. Sending from the official mailbox

Until this is done, mail is sent by the earlier account with the name BloggerSpace, and replies go to the official
address. Nothing is broken in between.

1. Sign in to `bloggerspace.in@gmail.com`. Google Account → Security → turn on **2-Step Verification**.
2. Open <https://myaccount.google.com/apppasswords>, create one called "BloggerSpace server" and copy the 16 letters.
3. In `server/.env` on your computer (never commit it, never paste it into a chat) change two lines:
   `EMAIL=bloggerspace.in@gmail.com` and `PASS=` the 16 letters without spaces. Keep a note of the old two values.
   If `MAIL_REPLY_TO`, `CONTACT_EMAIL` or `ADMIN_NOTIFICATION_EMAIL` hold an older address, empty them.
4. Deploy the two functions that send email, from `server/`, with Node 22:

   ```
   firebase deploy --only functions:bloggerspacebackend2,functions:editorialQueueTick --project bloggerspace-backend
   ```

5. Check: ask for a password reset for your own account, and send yourself one message through `/contact`.
   If mail does not arrive, put the two old values back and deploy again.

A Gmail account can send to about 500 recipients a day. For another provider set `SMTP_HOST` and `SMTP_PORT` too, and
SPF, DKIM and DMARC for the domain. Sign-in with Google and the admin sign-in do not depend on any of this.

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
  The DNS is at Cloudflare since 2 January 2027, with the proxy on. Both addresses answer and the
  redirect keeps the path.
- `FRONTEND_URL` (all three functions) and `NEXT_PUBLIC_FRONTEND_URL` (App Hosting) point to the new
  address. Email links, sign-in returns, cache refresh, notification links, canonical tags and the
  sitemap follow them.
- `REVIEWER_PANEL_URL=https://www.bloggerspace.in/reviewer`.
- The old address stays in the API's allowed origins (`BLOGGERSPACE1`), so it works again if it is
  ever reconnected.
- The Google and GitHub sign-in callbacks are on the API, so the consoles needed no change for
  sign-in.

### Open

- [ ] `singhteekam.in` now shows the portfolio, so old blog links there answer 404. A Redirect Rule in
      Cloudflare for `/blogs/*` only (301, path kept) would bring those readers here. The older plan:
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
