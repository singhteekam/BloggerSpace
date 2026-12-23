// ─────────────────────────────────────────────────────────────────────────────
// ISR / REVALIDATION REFERENCE — the one place that documents every cache window.
//
// All values are SECONDS. These windows are the main lever for Vercel cost:
//   • Longer window  → a page re-generates less often → FEWER "ISR Writes" and
//     LESS "Fast Origin Transfer" (each regeneration re-renders on compute and
//     ships the fresh HTML from origin → CDN).
//   • Shorter window → fresher background data, but more writes + origin transfer.
//
// The effective window of a page is the SHORTEST one of its route and its fetches.
//
// Inside Next these windows do not delay content edits: the backend fires on-demand
// revalidation (revalidatePath via /api/revalidate) on publish / edit / discard /
// follow / review, which purges the affected page IMMEDIATELY. The hosting CDN is not
// purged by that, see `CDN` below.
//
// ── TWO KINDS OF WINDOWS ─────────────────────────────────────────────────────
// 1) FETCH-LEVEL (imported below, single source of truth): set on `fetch(..., {
//    next: { revalidate } })`. Change them HERE and they take effect everywhere.
//      → PROFILE  (used in lib/api/user.ts → fetchPublicProfile)
//      → SITEMAP  (used in app/sitemap.ts)
//      → CONTENT  (used in lib/api/blogs.ts and lib/api/reviews.ts)
//
// 2) ROUTE-LEVEL (`export const revalidate` in a page): Next 16 requires these to
//    be a LITERAL number — an imported constant is rejected ("Invalid segment
//    configuration export"). They are documented here for reference but MUST be
//    edited as a literal in their own file. Keep the two in sync:
//      → BLOG_DETAIL  → app/blogs/[slug]/page.tsx          `export const revalidate = 604800`
//      → HOME         → app/page.tsx                        `export const revalidate = 604800`
//      → OG_IMAGE     → app/blogs/[slug]/opengraph-image.tsx `export const revalidate = 604800`
// ─────────────────────────────────────────────────────────────────────────────

const DAY = 86400; // 24h, in seconds

// Firebase App Hosting puts a CDN in front of the site. It keeps a page for this long, and
// on-demand revalidation cannot clear it: with a 24h window, archived articles, the homepage
// and the sitemap stayed old for a day. So everything a visitor or crawler sees uses this.
const CDN = 300; // 5 minutes, in seconds

export const REVALIDATE = {
  // ── FETCH-LEVEL — imported & live (change here, applies everywhere) ──────────

  /**
   * Public author profile `/user/[username]` first page (fetchPublicProfile).
   * The author's blog list pages in further client-side.
   */
  PROFILE: CDN,

  /** Articles, listings, counts and reviews (lib/api/blogs.ts, lib/api/reviews.ts). */
  CONTENT: CDN,

  /**
   * `sitemap.xml` data fetches (all blog slugs / authors / community).
   */
  SITEMAP: CDN,

  // ── ROUTE-LEVEL — reference only (edit the LITERAL in the page file too) ─────

  /**
   * Blog detail `/blogs/[slug]` — the primary SEO surface (~2000 pages). 7 days.
   * Publishes/edits purge the exact page on-demand (instant), so this long window
   * only affects untouched pages → the single biggest ISR-Write + Origin-Transfer
   * saving. SEO unaffected.  ⚠️ Also set in app/blogs/[slug]/page.tsx.
   */
  BLOG_DETAIL: 7 * DAY,

  /**
   * Homepage `/` shell. 7 days. Only the blog COUNT is server-cached here — the
   * per-user "Your Profile" card and Recommended blogs are CLIENT-rendered (always
   * live). We no longer purge `/` on content actions.  ⚠️ Also set in app/page.tsx.
   */
  HOME: 7 * DAY,

  /**
   * OG share images (`opengraph-image`). 7 days — each is generated once then
   * served from the CDN (big Origin-Transfer saver across ~2000 blogs). Edits purge
   * the route (incl. the image) on-demand.  ⚠️ Also set in app/blogs/[slug]/opengraph-image.tsx.
   */
  OG_IMAGE: 7 * DAY,
} as const;

/**
 * Fetch tags the backend can expire on demand (POST /api/revalidate). Needed where
 * one response is reused by many pages, so purging a single path is not enough.
 */
export const CACHE_TAGS = {
  /** One article's data, shared by its page, its OG card and the legacy redirect. URL-encoded slug. */
  blog: (encodedSlug: string) => `blog:${encodedSlug}`.slice(0, 256),
  /** Listings, categories, tags, sitemap. Expired whenever any article changes. */
  BLOG_INDEX: "blog-index",
  /**
   * "Trending" and "Related" lists inside every article page. Expiring this
   * refreshes ALL article pages, so only archive/restore does it: a removed
   * article must not stay linked from the others.
   */
  BLOG_LISTS: "blog-lists",
} as const;
