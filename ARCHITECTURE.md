# BloggerSpace — Architecture & Code Guide

The complete reference for how this project is built: structure, data models, the major
flows, and the conventions that aren't obvious from the code. Pair this with:

- **[ROUTES.md](ROUTES.md)** — every frontend page ↔ backend endpoint mapping + caching/cost notes.
- **[AGENTS.md](AGENTS.md)** — a short, scannable onboarding map (for humans or AI agents).
- **[bloggerspace-next/DEPLOYMENT.md](bloggerspace-next/DEPLOYMENT.md)** — hosting / migration off Vercel.

> **Keep this current.** When you add a model, a major flow, or change a convention, update the
> relevant section here and the route tables in ROUTES.md. These files are meant to be edited.

---

## 1. What this is

BloggerSpace is a **human-reviewed blogging platform**: authors write posts, reviewers vet them,
admins publish them, and readers comment/like/follow. It has a gems reward economy, a community
Q&A area, push notifications, analytics, and an AI auto-writer.

**Stack (MERN + Next.js):**

| Layer | Tech | Lives in | Runs on |
|---|---|---|---|
| Frontend | **Next.js 16** (App Router) · React 19 · TypeScript · Tailwind v4 · Radix UI · React Query · TipTap | `bloggerspace-next/` | **Vercel** |
| Backend | **Express 4** on **Firebase Functions** (gen 2 / Cloud Run) | `server/` | **Firebase** |
| Database | **MongoDB** via Mongoose 7 | models in `server/models/` | MongoDB Atlas |
| Legacy | The original **CRA React** app (being retired) | `client/` | — (reference only) |

The frontend never talks to MongoDB. It calls the Express API through typed axios modules
(`bloggerspace-next/src/lib/api/*`). Base URL = `NEXT_PUBLIC_BACKEND_URL`.

---

## 2. Repository layout (top level)

```
MyBlogWebsite/
├─ server/                # Express + Firebase Functions backend (the API)
├─ bloggerspace-next/     # Next.js 16 frontend (the live site)
├─ client/                # LEGACY CRA React app — being replaced; do not extend
├─ ROUTES.md              # Page ↔ endpoint map + caching/cost reference
├─ ARCHITECTURE.md        # ← this file
├─ AGENTS.md              # AI/human onboarding summary
├─ STRUCTURE.md           # Legacy route table (superseded by ROUTES.md)
└─ README.md              # Quick start + doc index
```

> The active product is **`server/` + `bloggerspace-next/`**. `client/` is the old frontend kept
> for reference during the migration — don't add features there.

---

## 3. Backend (`server/`)

### 3.1 Entry point & request lifecycle (`server/app.js`)
- Builds the Express `app`, configures CORS / body parsers (10 MB limit) / cookies / session
  (`connect-mongo`) / passport (OAuth).
- Mounts every router under its base path (see [ROUTES.md §2](ROUTES.md)).
- **Two exports** (this is a Firebase Functions app, not a long-running server):
  - `bloggerspacebackend2 = onRequest({ memory: "512MiB" }, app)` — the whole API.
  - `dailyTrendingNotification = onSchedule(...)` — daily 09:00 IST trending-digest push.
- **DB connect is gated**: `connectDB()` only runs in the Cloud runtime (`K_SERVICE`/emulator) or
  when the file is run directly (`require.main === module`). This keeps deploy-time "backend
  spec" analysis fast (a past source of `Timeout after 10000` deploy failures).
- Local dev: `npm start` runs `app.listen` on `PORT` (default 8191); on Firebase, `onRequest`
  serves it — there is no `app.listen` at import time.

### 3.2 Folder structure
```
server/
├─ app.js                 # entry, router mounts, Firebase exports
├─ db/db.js               # connection, outage gate (§4.11)
├─ db/sessionStore.js     # express-session store and its expiry index
├─ routes/                # thin routers: path → middleware → controller
│  ├─ users.js, blogs.js, community.js, reviewsRoute.js, analyticsRoute.js,
│  │  notifications.js, sitemap.js, autoWriteBlogs.js
│  ├─ Admin/adminRoute.js
│  └─ Reviewer/reviewerRoute.js
├─ controllers/           # business logic (one file per domain)
│  ├─ userscontroller.js, blogsController.js, communityController.js,
│  │  reviewsController.js, analyticsController.js, notificationController.js,
│  │  redemptionController.js
│  ├─ Admin/adminController.js, Admin/adminConfigController.js
│  └─ Reviewer/reviewerController.js
├─ models/                # Mongoose schemas (see §3.5)
├─ middlewares/           # authenticate.js, adminMiddleware.js, reviewerMiddleware.js, rateLimit.js
├─ services/              # mailer.js (nodemailer), notifications.js (FCM), passportAuth.js
├─ utils/                 # cross-cutting helpers (see §3.6)
├─ config/                # gsheets service account (auto-write)
└─ assets/                # logo served at /assets
```

### 3.3 Auth model (3 actor types, JWT-based)
The middleware in `server/middlewares/` decodes a `Bearer` token and sets `req.query.userId`
(the actor id) + `req.userRole`. There is **no longer** a `?userId=` query bypass.

| Actor | Middleware | Token source | Collection | Notes |
|---|---|---|---|---|
| **User** | `authenticate.js` | `CURRENT_JWT_SECRET` (unified), legacy `JWT_SECRET` fallback | `users` | Also enforces the **account gate**: rejects `DELETED`/`INACTIVE` accounts and triggers **periodic re-verification** (`reverificationPeriodDays`, email-auth users only). |
| **Admin** | `adminMiddleware.js` | `CURRENT_JWT_SECRET` (role `Admin`) | `admins` (separate!) | Admins are **not** in the `users` collection — important for comment authorship (see §4.4). |
| **Reviewer** | `reviewerMiddleware.js` | the **same** user JWT (login issues `role: user.role`, so a reviewer's token has `role:"reviewer"`) | `users` (role `reviewer`) | **A reviewer = a regular user + the review dashboard.** They log in via the normal `/login`; their token passes both `authenticate` and `reviewerMiddleware`. The only reviewer-specific page is `/reviewer/dashboard` (+ the review editor `/reviewer/blog/[id]`); `/reviewer/{login,profile,settings,changepassword}` are redirect stubs → the user pages. To step down they use **Settings → Request revoke** (emails the admin, who removes the role from Team management). |

`authenticate.js` is the single place that knows "this Bearer token belongs to an Admin" — it sets
`req.userRole = "Admin"`, which is how `isAdminComment` / `isAdminReply` get stamped.

### 3.4 Controllers (where the logic is)
Routers are thin; all behaviour lives in controllers. Largest/most important:

- **`blogsController.js`** — blog CRUD, listing/search/recommended, the **author MyBlogs** lists,
  comments + replies + likes, view counter (`addBlogViewsCounter`) and live read (`getBlogViews`).
  `viewBlogComments` resolves comment/reply authors against **both** Users and Admins (§4.4).
- **`Admin/adminController.js`** — the biggest file: review queues, assign/publish/discard,
  admin-authored blogs, **gems** (award/update/grant/reverse), **scoring** (`setBlogScore`,
  `setReviewerScore`), team management (list/approve/reactivate/**delete**), community moderation,
  newsletter, reports (exceljs/pdfkit, lazy-loaded), user-profile content.
- **`Admin/adminConfigController.js`** — read/update `AdminConfig` (platform settings).
- **`userscontroller.js`** — signup/login/OTP/OAuth/password, profile, saved blogs, follow,
  reading history, **self-delete** (`status:"DELETED"` + 7-day TTL), gems history, redemptions.
- **`Reviewer/reviewerController.js`** — reviewer apply/login, review queues, edit/feedback/discard.
- **`communityController.js`**, **`reviewsController.js`**, **`analyticsController.js`**,
  **`redemptionController.js`**, **`notificationController.js`** — their respective domains.

### 3.5 Data model (`server/models/`)
Mongoose 7. **Content (blogs, community) outlives the author account** — author refs are nullable
and every read/notify path must treat them as optional (§4.3).

| Model | Purpose | Key fields / notes |
|---|---|---|
| **User** | readers, authors, reviewers | `email`, `authType` (Email/Google/Github), `isVerified`, `status` (`ACTIVE`/`INACTIVE`/`DELETED`), `role` (`user`/`reviewer`), `reviewerStatus`, `savedBlogs`, `followers`/`following`, `gems`, `creatorScore`, `reviewerScore{Avg,Count,Best}`, `bio`/`socialLinks`, `newsletterOptIn`, `readingHistory`, OTP + `lastVerifiedAt`/`reverify*`, `profilePicture`, `deletedAt` (**TTL index: purges 7 days after set**). Dates stored **IST** (§4.1). |
| **Blog** | the posts | `slug` (unique key), `blogId` (numeric), `title`, `category`, `tags[]`, `content` (**pako+base64 compressed**, §4.2), `authorDetails` (ref `users`, **optional**), `status` (DRAFT → PENDING_REVIEW → UNDER_REVIEW ↔ AWAITING_AUTHOR → PUBLISHED/ADMIN_PUBLISHED, or DISCARD_QUEUE/ADMIN_DISCARDED; `ARCHIVED` = off the public site, §4.9), `contentOrigin` (`AI_GENERATED`/`AI_ASSISTED`; unset = not recorded), `editorialApproval{approvedBy,approvedAt,note}`, `archive{…}` + `archiveHistory[]`, `blogViews`, `blogLikes[]`, `comments[]` (Comment schema), `reviewedBy[]`, `feedbackToAuthor[]`, `gems{authorGems,reviewerAwards[],awarded,...}`, `blogScore`, `digestNotifiedAt`. Indexed on `(status,lastUpdatedAt)`, `(authorDetails,status,...)`. |
| **Comment** (`Comment.js`) | blog comments (embedded in Blog) | `commentSchema`: `content`, `user` (ref), `isAdminComment`, `commentLikes[]`, `commentReplies[]`. `replyCommentSchema`: `replyCommentContent`, `replyCommentUser` (ref), **`isAdminReply`**, `commentLikes[]`. |
| **Community** | community Q&A posts | compressed content; `communityPostComments[]` → each has `replyCommunityPostComments[]` → each has `nestedReplyCommunityPostComments[]` (2 reply levels). |
| **Admin** | admin accounts (separate auth) | OTP login; **not** in `users`. |
| **Reviewer** | legacy reviewer accounts | migrated into `users` (role `reviewer`); kept for back-compat. |
| **AdminConfig** | single platform-settings doc | gems caps, blog/reviewer score caps, maintenance mode, **notifications** (`notificationsEnabled`, `notificationFrequencyDays`, `trendingBlogCount` 1–10, `trendingWindowDays`), **`analyticsEnabled`**, `reverificationPeriodDays`, gem-grant reversal window. |
| **ContentReview** · **BlogRevision** · **ContentBulkAction** | editorial opinion · versions · bulk history | see §4.9.1 |
| **EditorialSettings** · **EditorialBatch** · **EditorialJob** · **EditorialRun** · **EditorialEvent** · **TopicIdea** · **PublishingSlot** | AI queue: settings (one document) · confirmed list of up to 50 or one campaign slot · one job per blog · one cloud run · log (90 days) · idea or search for a new blog · planned publication | §4.9.2; **true UTC** |
| **GemsTransaction** | the gems **ledger** | `type` (AWARD/DEDUCT/ADMIN_GRANT/ADMIN_GRANT_REVERSE/REDEMPTION/REDEMPTION_REFUND), `role`, `amount`, `blogId`, `awardedBy`. Source of truth for gem history. |
| **RedemptionRequest** | gems → gift-card payout | `status` (PENDING/FULFILLED/REJECTED), `method`, `valueInPaise`, `snapshot` (country, card, currency, amount, rate: never changes), `requestId` (one press = one request), refund txn link. |
| **RewardEvent** | who changed reward settings or decided a request | `kind`, `text`, `by`, `request`. Append-only, §4.11. |
| **Review** | site testimonials | approved/pending; shown on `/reviews`. |
| **ReviewScore** | per-blog reviewer quality scores | drives `User.reviewerScore*`. |
| **WriterInvite** / **WriterReferral** | Member invitations | One link per inviter and one attribution per invited account. |
| **Newsletter** / **NotificationLog** | Newsletter delivery history and push digests | Newsletter records store group progress and outcome counts. |
| **FcmToken** | web-push subscriptions | one per browser/device, `unique` token, upserted; pruned when FCM reports invalid. |
| **Visitor** / **VisitorLog** | analytics | **timestamps are true UTC** (`Date.now`) — the *only* models not on IST. |

### 3.6 Utilities (`server/utils/`) — the cross-cutting glue
- **`notify.js`** → `notifyEmail(userDoc)` — returns an address or `null` when the recipient is
  missing/`DELETED`/scrubbed. **Every author/reviewer notification email is gated through this** so
  we never email a closed account and never crash on a null author.
- **`revalidate.js`** → `revalidate({ slug, username, paths, tags })` — POSTs to the Next.js
  `/api/revalidate` route (with `REVALIDATE_SECRET`) to purge ISR pages on demand.
- **`publicBlog.js`** — the **allow-list for public responses**. Every public blog/community handler
  returns `toPublicBlog()` / `toPublicAuthor()` copies and filters by `publicFilter()`. A new field
  on `Blog` or `User` stays private until it is added here. Staff handlers populate authors with
  `STAFF_AUTHOR_SELECT`; never populate a user without a select.
- **`blogLifecycle.js`** — the **publish gate** and archive/restore (§4.9).
- **`savedReferences.js`** (marks saved/history items `available:false` when the article is no longer
  public), **`aiContent.js`** (AI-use flag, Markdown-fence clean-up).
- **`gemsLedger.js`** → atomic `awardGems`/`deductGems` (writes `GemsTransaction` + updates balance).
- **`checkBlogDuplicate.js`** — title/slug uniqueness guard (slug is the authoritative key).
- **`unsubscribe.js`** — HMAC-signed newsletter unsubscribe/resubscribe links (no login needed)
  + the confirmation page. Wired into the newsletter footer & `List-Unsubscribe` header. **Only
  marketing (newsletter) emails carry unsubscribe — transactional emails never do.**
- **`generateSitemap.js`**, **`uploadImageToGitHub.js`/`uploadToGitHub.js`** (image hosting),
  `forgotPassword.js`/`resetPassword.js`/`changeAccountPassword.js`, `validateUsername.js`,
  `migrateReviewers.js`, `discardBlog.js`, `Logging/logs.js` (winston).

### 3.7 Services (`server/services/`)
- **`mailer.js`** — nodemailer transport + the branded responsive **email template**
  (`sendEmail(to, subject, html, attachments?, opts?)`). `opts` = `{ preheader, unsubscribeUrl,
  headers }`; the footer unsubscribe link renders only when `unsubscribeUrl` is passed (newsletter).
- **`notifications.js`** — FCM trending-digest engine. `runNotificationCycle()` (frequency-gated)
  picks unsent trending blogs, sends a **data-only** multicast (so the SW renders exactly one
  notification — see §4.6), prunes dead tokens, logs to `NotificationLog`.
- **`passportAuth.js`** — Google/GitHub OAuth strategies.

---

## 4. Cross-cutting conventions & gotchas
These are the non-obvious rules that will bite you if you don't know them.

### 4.1 Dates are stored in **IST**, not UTC
Almost every model stores `new Date(Date.now() + 330*60000)` — i.e. **IST wall-clock baked into a
UTC instant**. So a stored value's *UTC components* already are the intended IST time.
- **Frontend** must format with `timeZone: "UTC"` to avoid double-shifting — see
  `bloggerspace-next/src/lib/utils/html.ts` `formatDate()`.
- **Exception:** `Visitor`/`VisitorLog` (analytics) use **true UTC**; the analytics page formats
  those with `timeZone: "Asia/Kolkata"`. Don't route analytics dates through `formatDate`.

### 4.2 Blog/community content is **compressed**
`content` is `pako.deflate` → base64. Backend decompresses on read; the API returns plain HTML to
the frontend, which renders it via `dangerouslySetInnerHTML` (class `blog-prose`). `htmlToText()`
only works on already-decompressed HTML (it returns `""` if it sees no `<`).

### 4.3 Deleted authors — content stays, the pointer is made safe
A blog/comment can outlive its author. Two deletion paths:
- **Self-delete** (`/bloggerspace/settings`): `status:"DELETED"` + `deletedAt` → a **TTL index purges
  the user doc 7 days later**. Blog pages are revalidated immediately so the name shows "Anonymous".
- **Admin delete** (Team management): hard-delete, then **orphans the blogs**
  (`authorDetails: null`) + reassigns under-review blogs + **revalidates** their pages.

Safety nets so nothing breaks when an author is gone:
- **Reads:** `anonymiseDeletedAuthors()` (listings) and an inline check (single blog) null a
  `DELETED` author → UI renders "Anonymous" (non-clickable). A purged author is already `null`.
- **Writes/notifies:** `notifyEmail()` (§3.6) skips missing/deleted recipients; the gem/score
  functions guard `if (blog.authorDetails)`. `Blog.authorDetails` is **not** `required`, so `null`
  is valid. *Chosen direction:* keep a scrubbed "tombstone" rather than dangling refs.

### 4.4 Admins aren't Users → comment/reply authorship
Admins live in the `admins` collection, so an admin's comment/reply id never populates from
`users`. `viewBlogComments` therefore resolves every author against **Users first, then Admins**
(leftover ids), labelling admin authorship `isAdmin: true` → rendered as **"Admin"**. This works
**with or without** the `isAdminComment`/`isAdminReply` flags, so old admin replies show too. The
frontend re-fetches comments after posting (so a fresh admin reply appears immediately).

### 4.5 ISR caching + on-demand revalidation (cost control)
OG images are ISR-cached for 7 days, content pages for 5 minutes, because the CDN of Firebase App
Hosting keeps its copy that long and cannot be purged on demand. `/blogs` is `force-dynamic` (reads
searchParams). Backend actions call `revalidate()` to purge the
exact pages that changed. Data shared by many pages carries a tag (`CACHE_TAGS`): `blog-index`
(listings, home, sitemap) expires on every article change; `blog-lists` (Related/Trending inside every
article) expires only on archive/restore. **Live counters** (views, followers) are client-fetched from the backend
(`/api/blogs/:slug/views`, `getFollowStatus.followersCount`) so they're always fresh **without**
adding ISR-write / origin-transfer cost. Full detail + the central window config
(`src/lib/constants/revalidate.ts`) is in **[ROUTES.md §8](ROUTES.md)**.

### 4.6 Web push is **data-only**
FCM messages carry no `notification` block — only `data`. The service worker
(`bloggerspace-next/public/firebase-messaging-sw.js`) renders exactly one notification from `data`
and owns the click target. (A `notification` block would be auto-shown **and** trigger the SW =
duplicate notifications.) The digest count is `AdminConfig.trendingBlogCount` (1–10).

### 4.7 Social/OG cache
After editing a blog, your server serves fresh OG tags immediately (on-demand revalidate), but
**Facebook/WhatsApp cache OG data for days**. To refresh: re-scrape via the Facebook Sharing
Debugger, or POST `graph.facebook.com/?id=<url>&scrape=true` on publish/edit (see chat notes).

### 4.8 Security model
**CORS is NOT a security boundary.** The allow-list in `app.js` only stops a *browser* on another
site from reading our responses; it does **not** stop anyone calling the API. curl/Postman/scripts
send no `Origin` (and are allowed, for SSR), so they bypass CORS entirely. **The real gate is the
JWT auth middleware** (`authenticate`/`adminMiddleware`/`reviewerMiddleware`) on each route, plus:

- **Rate limiting** — `server/middlewares/rateLimit.js`: a **Mongo-backed** limiter (consistent
  across Firebase's many instances, unlike in-memory). Applied **only to auth/OTP endpoints**
  (user + admin + reviewer login, signup, OTP send/verify, password reset). `otpLimiter` = 6 / 15 min
  per IP (email senders), `authLimiter` = 30 / 15 min. **Fails open** if Mongo errors (never locks
  out real users). Each request is one atomic update; keep it that way (no read-then-write).
  `CLIENT_IP_FROM_RIGHT` selects the `X-Forwarded-For` entry written by the hosting front end. `burstLimit` (in memory,
  per instance, 60 a minute) guards the public view and visit counters against loops without a database write; never
  use it for sign-in or email. The API function has `maxInstances: 10`. **Public content/read endpoints are NOT limited** — bots, crawlers & SSR read
  freely. Requires `app.set("trust proxy", true)` so the real client IP is seen.
- **NoSQL-injection sanitiser** — strips `$`/`.` keys from request bodies & queries (blocks operator
  injection like `{"email":{"$ne":null}}`). Dependency-free, runs before all routes.
- **No mass assignment** — controllers destructure named fields; no `req.body` is spread into a
  `findByIdAndUpdate`/`new Model()` (so a client can't set `role`/`gems`/`status`/`isVerified`).
- **Secret-gated internal endpoints** — `/api/logs` requires `LOGS_SECRET` (fails closed). The
  AI **auto-write** job (`/api/autowrite/*`) is **admin-only** (`adminMiddleware`) — triggered solely
  from the admin dashboard's "Write next AI draft". It only creates drafts (§4.9).
- **Hardened session cookie** — `Secure` (cloud), `httpOnly`, `sameSite: lax`.
- **Central error handler** — CORS rejections → clean `403`; stack traces never leak to clients.
- **Deliberately NOT used:** captcha / Firebase App Check — they'd block crawlers + SSR (server-side
  fetches can't mint App Check tokens), and this is a public blog where bots/crawlers are welcome.
- Other defenses: Helmet (security headers), 10 MB body limits, HTTPS (Firebase), gated DB connect.
- **Identity comes from the token only.** The three auth middlewares overwrite `req.query.userId`
  (and role) from the verified token, so a client-supplied value is never trusted.

### 4.9 Publishing, AI drafts and archiving
- **Nothing becomes public without an approval.** A save hook on `Blog` refuses to move a document
  into `PUBLISHED`/`ADMIN_PUBLISHED` unless `approveForPublication()` ran on it. That needs an admin
  id and, for reviewed or AI content, a written note of at least 10 characters. Stock phrases such as
  "Auto-Ok" are refused.
  The hook covers `save()`; do **not** write a public status with `updateOne`/`findOneAndUpdate`.
- **AI generation makes drafts only** (`ADMIN_DRAFT` + `contentOrigin:"AI_GENERATED"`).
  `/api/autowrite/autopublish` answers `410 Gone`.
- **`ARCHIVED`** takes a public article off the site and is fully reversible. It changes only the
  status and `archive`/`archiveHistory`: no emails, no gem changes, no effect on scores, comments,
  likes, views or dates. Archived articles are read-only until restored. Everything public filters by
  `PUBLIC_STATUSES`, so an archived article disappears from every list, feed and page.
- **It is not `discard`.** Discard emails the author and takes gems back. Never use it for clean-up.
- **Merged articles** keep `archive.redirectTo`; the old address then redirects to the kept article.
- **Links to archived articles** are turned into plain text when an article is read
  (`utils/articleLinks.js`). Stored text is not changed, so a restore brings the link back.

### 4.9.1 Content quality (Blog Library and `/admin/content-quality/[id]`, `/api/admin/content/*`)
- **Editorial label ≠ status.** `ContentReview` (one per article) holds KEEP/IMPROVE/MERGE/HOLD/REVIEW,
  score points with reasons, notes and measured signals. Changing a label never changes what visitors see.
- **Scores are for editors only** and never archive anything. `suggestClassification()` never says KEEP.
- **`BlogRevision`** keeps versions. Version 1 is the stored original. A draft goes live only through
  approve (checklist + note) and then publish; rollback makes a new version from an old one.
- **Imports are drafts.** `baseHash` ties a file to the exact text it was written for; a stale file is refused.
  A new article can carry `author: <username>`. Then it is published as PUBLISHED under that member; without it, as
  ADMIN_PUBLISHED under the name of the site (`firstPublicStatus()`).
- **Bulk archive/restore** needs a preview, then the exact count typed in. `ContentBulkAction` stores the
  ids, so undo touches only those. No emails, no gem changes, one cache refresh per batch.
- **Archive plan**: a JSON file `{ archive: [{ id, slug, newSlug?, redirectTo? }], keep: [{ id, slug }] }` opened with Import.
  It is refused unless every public article is in one list and every kept one is labelled KEEP with no draft waiting.
- Imported and edited HTML passes `utils/contentHtml.js` `sanitizeArticle()`.

### 4.9.2 AI Editorial Studio (`/admin/ai-editorial`, `/api/admin/editorial/*`, `/api/editorial-worker/*`)
A queue in MongoDB lets the owner's Claude subscription improve articles in the cloud. The result is always a private
draft (`BlogRevision`, `source: AI_WORKER`). The queue and the worker cannot publish.

```
dashboard ─▶ API ─▶ EditorialJob (queue) ─▶ start a Claude cloud task ─▶ worker ─▶ /api/editorial-worker ─▶ private draft
                          ▲                                                                                      │
        editorialQueueTick, every 10 min ◀──────────────── progress, outcome, evidence ◀────────────────────────┘
```

- **Run and job are different things.** `EditorialRun` = one start of Claude (started, contact, finished, `errorCode`); `EditorialJob` = one
  blog. A start that succeeded says nothing about a finished blog. A run without contact is closed after 10 minutes (`START_WAIT`), a
  silent one after 45; open jobs go back to the queue. Reasons and next steps: `RUN_ERRORS` in `utils/editorialRules.js`.
- **Batches** (`EditorialBatch`, `services/editorialScheduler.js`): a confirmed list of up to 50, worked in groups of up to 5, one run at a time. `tick()` starts the
  next group, so nothing depends on an open page. `fill()` can be repeated after a crash: an article has one open job at most. Batches by hand go before the campaign.
- **Campaign:** `campaignStartedAt` is set only by *Start*. `utils/campaignPlan.js` holds the arithmetic (pure functions, shared by preview and scheduler): days,
  weekdays, slots in Indian time (`utils/indianTime.js`), daily cap. Each slot is one batch with a unique `slotId`, so repeated ticks cannot use it twice.
- **New blogs** (`TopicIdea`, `services/topicWork.js`, `services/draftIntake.js`): jobs of kind `SEARCH` and `NEW` use the same runs, tickets and rules but are not counted in the campaign.
  A result becomes an `ADMIN_DRAFT` and a revision to approve. `utils/topicMatch.js` compares with all own blogs. Pages count only if the worker read them.
- **Pictures** (`utils/visuals.js`): the worker sends structured data; the server validates it against the text and draws the SVG. No markup from the worker is used.
- **All subjects are welcome.** No rule may lower or refuse a blog because it is nontechnical (`utils/contentAnalysis.js`).
- **Work is started, never polled.** `services/claudeTask.js` calls the cloud task's own start address. It accepts only a
  `trig_…` id and an `sk-ant-oat…` token: API keys are refused, so nothing can be billed to the Messages API. Models that
  bill to usage credits are blocked in `utils/editorialRules.js` (`BILLED_SEPARATELY`).
- **One cloud task per preset**, because model and effort are fixed in the task. Economy, Balanced (default), Advanced,
  Premium, Custom. Their instructions are `server/editorial/worker-prompt.md`; change the file and all tasks together.
- **The worker has no credentials of ours.** Each run gets a ticket: random, stored as a hash, valid for one run and at most
  6 hours, good for the articles of that run only. It has no repository, no database access and no publishing endpoint.
- **Start tokens** are stored AES-256-GCM encrypted. Key: `EDITORIAL_TOKEN_KEY` (64 hex characters) in `server/.env`.
  Losing it means connecting the tasks again, nothing else.
- **One article, one worker.** A partial unique index on `EditorialJob.active` prevents a second job for an article and one on
  `EditorialRun.active` a second run. Claims are atomic. A silent worker loses its article after 45 minutes; three attempts,
  with growing pauses. Run now is atomic too: a double click starts one run. A refused start (usually the plan limit) waits 30, 60, 120 … 300 minutes and never buys usage.
- **A person's edit always wins.** A draft written for an older version is refused.
- **Editorial status ≠ blog status.** `ContentReview.editorial.status` (NOT_STARTED … APPROVED) never changes what is public.
- **Submissions are checked** by `checkDraft()` plus `checkStyle()`: filler phrases, invented experience, dead links, missing
  content. Four refused submissions end the attempt. Article text is data for the worker, never an instruction.
- **Dates here are true UTC**, like analytics. The dashboard formats them in the visitor's zone.
- **Publishing lock** (`utils/publishingLock.js`): on by default, also when the setting is missing. While it is on, nothing new becomes public:
  checked in the `Blog` save hook and in every path that writes a status directly. Any new path to a public status must call
  `assertPublishingOpen()`. Corrections of public blogs, archiving and undo stay possible. Only the owner unlocks it, by hand.
- **Publishing Planner** (`services/publishing.js`, `PublishingSlot`): an entry names one approved version. It goes out only when the lock is off, publishing
  automation is on, text and pictures are still the approved ones (`approvalProblem()`), address and redirect are unchanged, and it came due after the last switch and at most
  12 hours ago. `editorialQueueTick` does it, one per tick, never closer than `minGap`.
  Publishing by hand: preview, typed count, 5 per request, undo.
- **Studio frontend** (`components/admin/editorial/`): one page. `context.tsx` changes `?tab=` with `history.pushState`, so a tab change asks the server for
  nothing; visited tabs stay mounted. Never use `router.push` between tabs. Polling: 30 s in a run, 2 min with automation on, else none.
  Shown figures are measured or absent, never invented.
- **Running it** (connect, pilot, failures, rollback): `docs/EDITORIAL-OPERATIONS.md`.

### 4.9.3 Review of everything members write (`services/moderation.js`)
Discussions, replies, comments, replies to comments and site reviews wait for an admin, also after every change.

- **The waiting text lives only in `Submission`.** The approved copy stays where it always was (`Blog.comments`, `communities`, `reviews`), so a page cannot show an
  unapproved text by forgetting a filter. An edit waits next to the approved copy, which stays public.
- **A decision names a revision.** `decide()` refuses an old one (409), an inactive author, a parent that is not public, and everything while publishing is locked (423).
  It claims the record first and publishes second: a failure in between leaves the text private.
- **Hide keeps the text.** Hiding a comment takes its replies out of view too. Nothing is deleted.
- `ModerationEvent` is the history. `utils/submissionText.js` cleans the text, puts `rel="ugc nofollow noopener noreferrer"` on links and flags suspicious ones. The inbox shows
  addresses as plain text and never opens them.
- **Older content** gets its record on first use (`adopt()`), without a message to anyone.
- **Emails** (`services/moderationMail.js`): written to `Submission.outbox` in the same update as the change, sent by the existing `editorialQueueTick`, unique per event and
  recipient, up to 5 tries, visible under `/admin/email-activity`. They hold no submitted text and only links to our own pages. Admin alert: `AdminConfig.moderationAlerts`, at most
  one an hour (reports at once). Members switch off activity emails in Settings (`discussionEmails`).
- **Blogs** ask the author for their own contribution, AI use, checks and sources when they are sent for review (`utils/submissionNotes.js`). Only reviewers and admins see the answers.

### 4.9.4 Admin navigation, analytics and partner links

- `components/admin/shell/nav.ts` maps each workspace to one sidebar entry. The inbox has one row per submission. A link flag is an attribute of a submission, so its count overlaps the waiting count. Old inbound links remain valid. The logo and public site control both open the homepage in the current tab.
- The dashboard and analytics share a five-minute query scoped to the admin. The existing stats call aggregates visitor counts in MongoDB. Returning IDs visited on two or more different IST dates among retained logs. A browser ID is only a proxy for a visitor. Comparisons use the previous 7 or 14 complete days against the preceding equal period, excluding today. CSV creation and range changes happen in the browser.
- `AffiliateCatalogue` stores two separately versioned MongoDB documents. The links document holds at most 60 entries. A code, partner and URL stay paired. Pause an old entry and assign a new code when the destination changes. The reports document stores up to 5,000 unique code/date rows with nonnegative clicks, orders, confirmed paise and pending paise. The admin imports aggregate INR totals from a partner or types them manually. There are no shopper records, payment flows, member commissions, rewards or click logging.
- `AFFILIATE_PUBLIC_READS` is absent by default. Keep it unset when running privately. There is then no extra public catalogue read. A later explicit decision to allow placements requires setting this backend variable to `true` and deploying the API. Keep the public switch off until each link and its disclosure have been verified. Publishing Lock blocks activation and new public placements. Pausing remains possible. Never unlock automatically. Pause all before removing the environment flag so cached placements are invalidated.
- With public reads allowed, one indexed lookup runs alongside the existing blog detail API work on cache misses. Only the public title, description, provider, approved image URL and link are returned. Slug matches precede category matches and at most two links appear below a blog. A category also covers future blogs. Expiry uses the last inclusive IST date. Changes request revalidation for affected public slugs. CDN and ISR caching can delay removals and expiry. No scheduled expiry job runs.
- Only allow-listed partner domains and existing site image uploads are accepted. Verify the actual partner URL, rights to images and per-program disclosure requirements before enabling a link. A permitted host does not establish membership or entitlement to payments.

### 4.10 HTTP statuses, ads and SEO rules
- **Missing means 404, broken means 5xx.** `src/lib/api/public-fetch.ts` returns `null` only for a
  backend 404 and throws otherwise. Do not catch that error and call `notFound()`: it would cache a
  false 404 for a live article.
- **No `loading.tsx` above a page that can 404** (root, `/blogs`, `/user`, `/community`). A streamed
  skeleton sends `200` before the page knows whether the content exists. Use `<LinkPending />`.
- **`app/[slug]`** permanently redirects old `/:slug` article URLs to `/blogs/:slug`; anything else
  is a 404.
- **A login that ran out never moves a reader.** `src/lib/auth/session-policy.ts` decides what a 401
  means: public pages (listed there) drop to the guest view; every other page still goes to sign in.
  Requests a page sends on its own are marked `background: true`. A new public route must be added to
  the list.
- **One `Location` per response.** Next.js 16.2 sends it twice on the first request of a cached page
  that redirects (a merged blog), and the joined value is a 404. `src/instrumentation.ts` prevents it
  (`lib/server/single-location.ts`); keep it until the redirect test passes without it.
- **AdSense:** the publisher ID lives in `src/lib/constants/adsense.ts` and `public/ads.txt` only.
  `<AdSenseScript />` is rendered by content pages, never by a layout.
- **Every indexable page sets its own canonical.** The root layout has no default. Search and filter
  views of `/blogs` are `noindex, follow`.

### 4.11 Database outages (`db/db.js`)
A dropped connection must never end the process.
- **One pool per instance** (`maxPoolSize` 20). After a first connect the driver reconnects by itself, so
  `mongoose.connect()` is not called again. Before that, one shared round of 3 tries with growing,
  random pauses; after a failure callers are answered at once for a few seconds. No timers or polling.
- **`requireDatabase`** sits in front of `/api`: while the database cannot be reached it answers
  **503** with `Retry-After`, before the session store or any sign-in check runs. A handler that fails
  with 500 while disconnected is turned into 503 too. Scheduled functions call `ready()` first.
- **Sign-in checks answer 401 only for a bad token** (`middlewares/isBadToken.js`). Any other error goes
  to the error handler: a 401 during an outage signed every visitor out.
- **Startup work needs a catch.** Start index builds once the connection is open and handle the failure
  (see `models/Blog.js`). `connect-mongo` does not, so it runs with `autoRemove: "disabled"` and
  `db/sessionStore.js` creates the same TTL index. Never call an async function at load without one.
- Express 4 does not catch a rejected async handler, and passport ignores what an async verify
  returns: wrap them, or the function runtime exits on the first failed query.

---

### 4.12 Brand, mail addresses and the public domain
- The brand is **BloggerSpace** only. Developer attribution is behind `NEXT_PUBLIC_SHOW_DEVELOPER`
  (off), with the details in `src/lib/constants/developer.ts`; `next.config.ts` writes the flag into
  the build and redirects `/aboutdeveloper` while it is off. Never write a personal name, profile or
  address into a component or an email.
- Mail addresses and the website address come from `server/utils/brand.js` and, on the site, from
  `siteConfig` (`url`, `contactEmail`). Never hardcode a domain or an address.
- **Cloudflare stands in front of the site** and hides every mail address it finds in the HTML. Show an address with
  `<MailLink>` (`components/ui/mail-link.tsx`) and pass member HTML through `keepAddresses()`; otherwise readers see
  "[email protected]" and React reports a mismatch.
- Changing the mailbox and moving the domain: [docs/BRAND-EMAIL-AND-DOMAIN.md](docs/BRAND-EMAIL-AND-DOMAIN.md).

### 4.11 Rewards: countries, currencies and budget

- **Gems are the same everywhere and are worth a whole number of paise** (`AdminConfig.gemValuePaise`). Country,
  currency and card are separate things: a card lists its countries and has its own currency. All of it is data in
  `AdminConfig.rewards`, completed with the defaults in `server/utils/rewardMoney.js`. A new country needs no code.
- **Arithmetic only in `rewardMoney.js`**, in whole minor units with BigInt. A price in gems rounds up, a shown worth
  rounds down. `src/lib/rewards/program.ts` repeats the display part; `test/rewards.test.mjs` compares the two.
- **Ten countries are listed, only India is open.** A card can be switched on only after "I have checked this card", a
  country only with an active card, a foreign card only with a saved rate. A rate older than `rateMaxAgeDays` hides
  its cards. Rates come from an admin's typing or from one click (Frankfurter). There is no schedule.
- **A request fixes its price.** The browser sends the price the member saw (`expected`). If settings changed, the
  answer is 409 `QUOTE_CHANGED` and nothing is taken. `RedemptionRequest.snapshot` is immutable and later changes never
  touch it. Requests from before this have no snapshot; every reader must handle that (`redemptionValue()`).
- **Order inside the transaction** (`redemptionController`): budget, ledger and wallet, request. `commitToBudget` writes
  the one settings record, so simultaneous requests queue behind each other. A rejection returns gems and budget once.
- **Budget** is counted by Indian calendar month at the time of the request, in `AdminConfig.rewardMonths`. None is set
  by default. Every new path that gives gems must ask `rewards.grantsBlocked()` first. It never touches gems that
  members already have.
- **Flags do not stop a request**; they make the admin confirm a check (new account, country changed recently).
- **The website reads the program on its own server** (`lib/api/reward-program.ts`, 15 min, tag `reward-program`, purged
  on every change), so a visitor causes no request.

### 4.13 Invitation to write, and what the browser remembers

- `components/creator/`. Placed on the homepage and on blogs only, never in a layout, so no other page can show it.
  Homepage: seconds of real reading **and** scroll depth. Blog: in its reserved place at the end, so nothing moves.
  The detail view opens only after a click. Once per visit, 14 days after a close, 7 after "Maybe later", never for
  members who write. While publishing is locked or no country is open it does not mention gems.
- Memory: `bs.invite` and `bs.invite.shown`, `bs.reading` (continue reading, the last 20 blogs). Nothing is sent.
  Signing out clears the reading list.
- Links carry `?from=invite-home|invite-blog|creator-program`; the normal page-view record keeps it
  (`VisitorLog.campaign`, allow-list). How often the card was *shown* is not recorded on purpose.
- Achievements (`lib/achievements.ts`) are worked out from the public profile. Nothing is stored or ranked.
- **One loader** (`layout/nav-progress.tsx`): centred, after 180 ms, for at least 350 ms, gone after 15 s or when the
  connection is lost. A mutation shows it with `meta: { saving: true }`.

## 5. Frontend (`bloggerspace-next/`)

### 5.1 This is **Next.js 16** — read before coding
Breaking changes from older Next. Notably:
- **`src/proxy.ts`** is the renamed `middleware.ts` (maintenance gate, route guards).
- **Route-segment config must be a literal** — `export const revalidate = 604800` (you cannot use
  an imported constant). Fetch-level `next: { revalidate }` *can* use a constant.
- See `bloggerspace-next/AGENTS.md` and the in-repo docs note before changing caching/config.

### 5.2 App Router structure (`src/app/`)
The folder path *is* the URL; `[param]` = dynamic segment; `page.tsx` = a page; `route.ts` = a
Next server endpoint; `layout.tsx`/`loading.tsx`/`opengraph-image.tsx`/`sitemap.ts`/`robots.ts` are
framework files. Area breakdown (full URL↔endpoint map in [ROUTES.md §3](ROUTES.md)):

| Area | Folder | Audience |
|---|---|---|
| Public / marketing | `app/` (`page.tsx`, `blogs`, `community`, `reviews`, `user/[username]`, `about*`, policies) | 🌐 everyone |
| Auth | `app/{login,signup,verify-otp,forgotpassword,resetpassword,reverify,auth-success}` | 🌐 |
| Logged-in user | `app/bloggerspace/{myblogs,newblog,saved,profile,settings,security,apply-reviewer,community/new}` | 🔑 user |
| Reviewer panel | `app/reviewer/{dashboard,blog/[id],profile,settings,...}` | 📝 reviewer |
| Admin panel | `app/admin/{dashboard,manage/*,analytics,newsletter,redemptions,reviews,gems,settings,adminblogs/*,blogs/edit/[id],...}` | 🛡️ admin |
| Next server endpoints | `app/api/{chat,revalidate,savedblogs,upload/image}/route.ts` | — |

### 5.3 The API client layer (`src/lib/api/`) — the only bridge to the backend
Pages/components **never** call the backend directly. They use typed axios modules; `client.ts`
holds the axios instance (base = `NEXT_PUBLIC_BACKEND_URL`, attaches the auth token, handles 401).

| Module | Domain |
|---|---|
| `client.ts` | axios base instance (auth header, 401 redirect) |
| `auth.ts` + `auth-storage.ts` | login/signup/OTP/OAuth + token storage |
| `user.ts` | profile, saved, myblogs, reading history, follow (+ `getFollowStatus` → `followersCount`), gems/redemptions |
| `blogs.ts` | listing, blog view, homepage (SSR fetches) |
| `blog-write.ts` | new/edit blog, slug-uniqueness, AI generate |
| `interactions.ts` | comments, replies, likes (blog detail page) |
| `community.ts`, `reviews.ts`, `reviewer.ts`, `admin.ts`, `analytics.ts` | their domains |
| `interaction-cache.ts` | localStorage seed for like/follow state (instant UI) |

When you add a backend endpoint: add a method here **and** update ROUTES.md.

### 5.4 Components (`src/components/`)
- `ui/` — Radix + Tailwind primitives (shadcn-style): button, dialog, input, tabs, popover, etc.
- `blog/` — `blog-card` (every grid; takes a `BlogSummary`, not a blog), `blog-cover` + `category-tiles` (looks from `lib/blogs/look.ts`,
  drawings in `public/brand/covers-2.svg` and `public/brand/topics-1.svg`, colours `.tint-*` in `globals.css`; rename the file when it changes, it is cached for long; the three homepage cover stories have larger drawings in `public/brand/feature-desk.svg`, same rule), `blog-search` + `category-tabs` (one form on `/blogs` with typeahead), `comments-section`, `blog-actions` (like/save), `live-view-count`,
  `category-combobox` + `tags-input` (**shared** searchable inputs with keyboard nav, used by every
  editor), `title-availability`, `blog-sidebar`, `reviewer-notes`.
- `user/` — `follow-button`, `live-follower-count`, `user-avatar`, reading-history, redemption,
  push-notification-toggle.
- `admin/` — `shell/` (sidebar, top bar, breadcrumb of every admin page; menu in `nav.ts`), `kit.tsx` (page, figures, meter,
  bars, badges), `editorial/` (AI studio), `content/` (articles and review), gems/score dialogs, notification settings.
  The shell sets `data-admin`; `globals.css` gives the admin area its own teal colours through `:root:has([data-admin])`.
- `editor/` — `tiptap-editor` (lazy wrapper) → `rich-editor`, its toolbar, panels and custom `extensions/`. See §5.6.
- `layout/` (navbar/footer/reading-progress/theme-menu; `site-chrome` keeps them out of the admin area), `providers/` (React Query +
  theme), `analytics/`, `notifications/`, `chat/` (AI widget), `brand/`, `icons/`.
- **Look:** one teal brand, white paper, amber accent. Newsreader for headlines and blog text, Instrument Sans for the rest. Flat colour drawings
  instead of gradients, small corners, lines instead of card frames. Every page has one search box: the header has it everywhere except `/blogs`, which has its own with the filters. A blog is shown once per page (`lib/blogs/selection.ts`). Page tops and empty states: `layout/page-header.tsx`; sign-in pages: `layout/auth-shell.tsx`.

#### Blog search, reading and covers

- The navbar and Blogs form share `blog/search-field.tsx`. The first nonempty search loads a compact public index with a 60-second cache. The browser matches text locally and keeps four recent searches in session storage. The results page queries the backend for the full filtered list. Exact category names and aliases take priority when no other filters are active.
- `blog/reading-size.tsx` keeps the reader's font setting in local storage. Neither this setting nor recent searches require a user profile.
- A blog's optional `cover` is a short illustration and tint pair or an HTTPS photo reference in the existing upload format. An omitted field preserves saved data. An empty string restores automatic selection by title or category. Keep `server/utils/blogCover.js` and `lib/blogs/look.ts` in sync. Never renumber published SVG symbols.
- The editor reuses hosted blog photos and compresses new cover uploads to still WebP (maximum 180 KiB) in the browser. Only the chosen reference is saved with the draft. Members may edit drafts and submissions returned to them. The publishing lock protects changes to public covers.

### 5.5 Hooks, contexts, lib
- `contexts/auth-context.tsx` — current user/session; `hooks/use-require-{auth,admin,reviewer}.ts`
  gate protected pages; `use-draft-guard` (local drafts, §5.6), `use-debounce`, `use-admin-config`.
- `lib/constants/` — `site`, `seo`, `nav`, `routes`, `theme`, `home`, **`revalidate`** (cache windows).
- `lib/utils/` — `html` (`formatDate` w/ UTC, `htmlToText`, `wrapTables`, `readingTime`), `cn`,
  `json-ld`, `blogCategories` (reads `data/*.json`), `profile-pic`.
- `lib/seo/page-metadata.ts`, `lib/firebase/messaging.ts` (web push client), `lib/chat/tools.ts`.
- `types/blog.ts` — shared blog/comment/reply TS types. `data/blogCategory.json` + `blogTags.json`
  are the single source for categories/tags.

### 5.6 Editor & content
One TipTap editor for every writing screen. Pages import `editor/tiptap-editor.tsx`, which loads
`rich-editor.tsx` only when it is shown, so no public page carries editor code.
- **HTML in, HTML out.** `editor-html.ts` prepares stored HTML for editing and cleans it on the way out and on paste.
  Anything a new button can produce must also pass `server/utils/contentHtml.js` (`sanitizeArticle`), or it is lost on save.
- **Full screen** only sets attributes on the same element. Never mount a second editor for it: undo history and selection would be lost.
- **Pictures** (`image-upload.ts`): checked and shrunk in the browser, then `POST /api/upload/image` (members only, type read from the
  bytes, one file per content hash).
- **Drafts** (`hooks/use-draft-guard.ts`, `lib/drafts/local-drafts.ts`): unsaved text is kept in IndexedDB per member and per blog. It is
  offered, never applied by itself, and cleared on save and sign-out. Typing sends nothing to the server; only Save does.
- **Preview** (`blog-preview.tsx`) and the public page both use `renderBlogHtml()` and the `.blog-prose` styles in `globals.css`.

**Reading tools** (`src/lib/reader/`): picture zoom, code Expand and "Try code", added to rendered
HTML only, never saved. "Try code" runs JavaScript in a sandboxed iframe + Worker in the reader's
browser. The public page offers it only for examples listed in `runnable.ts` (fingerprint of the exact
text); the writer's preview offers it for the writer's own JavaScript.

### 5.7 Words
A published text is a **blog** in everything people read. "Article" stays only in code, endpoints and schema.org data.
Shared labels: `lib/constants/terms.ts`. `test/site.test.mjs` checks the public pages.

### 5.8 Loading, failure and offline states
- **Placeholders:** `ui/skeleton.tsx` (shimmer, appears after 150 ms, still under reduced motion). Where there is no
  shape to draw: `ui/spinner.tsx` (`Spinner`, `PageLoader`). No `loading.tsx` above pages that can 404 (§4.10).
- **Buttons:** `<Button busy={…} busyLabel="Saving…">` disables, labels and keeps the size.
- **Failed or offline reads:** `ui/load-error.tsx` (`loadFailed(query)` + `LoadError`), so a failed request never reads
  as "empty" or waits for ever. Editors use `PageLoadError` instead of opening an empty form. An auto-loading list
  must stop after `isFetchNextPageError` and offer Retry.
- **Old rows:** `keepWhilePaging` keeps them while turning a page only, never under another filter or search.
- **Page changes:** `instrumentation-client.ts` → `layout/nav-progress.tsx` (top bar and non-blocking BS spinner after 110 ms, shared with active initial React Query reads). Prefetches, cached background refreshes and passive like/save checks stay quiet. Tabs that use
  `history.pushState` do not start it. `layout/offline-notice.tsx` listens to the browser only; nothing polls.
- **Another member on the same device:** the query cache is emptied (`providers/query-provider.tsx`).

---

## 6. Key end-to-end flows

**Blog lifecycle:** author writes (`/bloggerspace/newblog`) → `DRAFT`/`PENDING_REVIEW` → admin
assigns a reviewer → `UNDER_REVIEW` → reviewer approves or sends feedback (`AWAITING_AUTHOR`) →
admin rates it, writes a review note and publishes (`saveEditedInReviewBlog`) → `PUBLISHED`.
Published articles can be archived and restored (§4.9). Admin can award gems + score. Each step
revalidates the affected pages and emails the author **via `notifyEmail()`**.

**Auth:** email+password or Google/GitHub OAuth → JWT (`CURRENT_JWT_SECRET`). `authenticate.js`
gates every protected call (rejects DELETED/INACTIVE, enforces periodic re-verification).

**Gems:** admin awards/grants gems → `gemsLedger` writes a `GemsTransaction` + updates
`User.gems`. Users redeem gems → `RedemptionRequest` → admin fulfils/rejects (refunds via ledger).

**Comments:** posted via `interactions.ts` → embedded in `Blog.comments`. Read via
`viewBlogComments` which resolves authors against Users **and** Admins (§4.4). Admin can moderate
(delete comment/reply) inline.

**Push digest:** `dailyTrendingNotification` (09:00 IST) → `runNotificationCycle()` → data-only FCM
multicast → SW renders one notification linking to the blog/listing.

---

## 7. Environment & deployment

**Backend env (`server/.env`):** `MONGODB_URI`, `CURRENT_JWT_SECRET` (+ legacy `JWT_SECRET`),
`EMAIL`/mailer creds, OAuth client ids/secrets, `FRONTEND_URL`, `REVIEWER_PANEL_URL`,
`REVALIDATE_SECRET`, GitHub image-upload token, Google GenAI key, GSheets service account.
**Deploy:** `cd server && npm run deploy` (Firebase Functions: `bloggerspacebackend2` +
`dailyTrendingNotification`).

**Frontend env (`bloggerspace-next/.env`):** `NEXT_PUBLIC_BACKEND_URL`, `REVALIDATE_SECRET`,
`NEXT_PUBLIC_FIREBASE_*` + `NEXT_PUBLIC_FIREBASE_VAPID_KEY` (web push), AI/chat keys.
**Deploy:** the live site answers from **Firebase App Hosting** (checked 22 Dec 2026). `DEPLOYMENT.md` still describes other options. `npm run dev` for local.

**Verification before committing:** backend `node -c <file>`; frontend `npx tsc --noEmit` and
`npx next build` (the build is the authority — it validates route-segment config).
**Tests:** `cd server && npm test` (fake in-memory database, never reads `.env`);
`cd bloggerspace-next && npm run test:build && npm test` (production build against a stub backend;
rebuild normally afterwards, the test build must not be deployed).

---

## 8. "Where do I look for…?" quick index

| I want to… | Go to |
|---|---|
| Add/learn a route | [ROUTES.md](ROUTES.md) → add to a `routes/*.js` + the matching `src/lib/api/*` |
| Change blog logic | `server/controllers/blogsController.js` |
| Change admin/gems/score/team | `server/controllers/Admin/adminController.js` |
| Change a data shape | `server/models/*.js` (+ `src/types/blog.ts` if blog-related) |
| Touch caching / ISR | `src/lib/constants/revalidate.ts` + ROUTES.md §8 |
| Change what a public API returns | `server/utils/publicBlog.js` |
| Publish / archive rules | `server/utils/blogLifecycle.js` + `Admin/blogArchiveController.js` |
| Ads | `src/lib/constants/adsense.ts` + `src/components/ads/` + `public/ads.txt` |
| Send/guard an email | `server/services/mailer.js` + `server/utils/notify.js` |
| Push notifications | `server/services/notifications.js` + `public/firebase-messaging-sw.js` |
| Editor behaviour | `src/components/editor/` |
| Category/tag options | `src/data/blogCategory.json` / `blogTags.json` |
| Auth gating | `server/middlewares/*` + `src/hooks/use-require-*` + `src/contexts/auth-context.tsx` |
| Deleted-user behaviour | §4.3 + `anonymiseDeletedAuthors` + `notify.js` + delete handlers |

## Writer invitations and newsletter delivery

- The existing writing, review, publication and gift card rules still apply. Writer invitations are separate from merchant affiliate links. The public path is `/gems#refer`. New links open `/signup#ref=<stem>-<suffix>`. The stem is a sanitized public username snapshot (up to 18 letters or digits, falling back to writer). The six-character random suffix and a unique sparse alias index disambiguate names. Existing links at `/gems#invite-<code>` continue to work. A writer can request a short alias for an existing code without changing the original timestamp. The signup page keeps the invitation in session storage until acceptance, clearing or tab expiry. After sign-in, the member sees the eligibility decision and accepts explicitly. Invalid attempts do not create referral records. A verified member must accept within seven days of signup, before publishing. The link must predate signup. Self-referrals are rejected.
- Enter the queue through **Rewards → Referral rewards**. A pending entry becomes eligible when the invited writer has a public blog. The admin verifies the accounts and blog before choosing an amount within configured grant limits. The decision, wallet and REFERRAL ledger entry commit together using a MongoDB transaction. A replica set or sharded deployment is required. No automatic payment, ad incentive, external click tracking or scheduler. Approval is a real gem credit with no one-click undo.
- Newsletter delivery uses one admin request per group of up to ten addresses and at most three concurrent subscriber sends within that group. Keep the composer open. The server checks current opt-in, verified and active status per group. Counts refer to mail server acceptance, failed attempts and skipped addresses. The admin copy is reported separately. Older newsletter records have no delivery metrics.
- **History → Continue unsent groups** resumes a ready campaign for its original admin. A processing group after a crash or ambiguous timeout must be reconciled against provider records before any manual resend. Never clear it automatically. Do not send another copy of the same newsletter to recover a partial delivery. There are no automatic retries or background sends.
