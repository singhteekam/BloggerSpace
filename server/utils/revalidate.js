const axios = require("axios");
const logger = require("./Logging/logs");

// Fire-and-forget on-demand ISR revalidation. Tells the Next.js frontend to purge
// the relevant cached pages so published/edited/removed content is live for ALL
// users on their next request — without waiting for the 24h background window.
// Best-effort: never blocks or throws into the caller, so a frontend hiccup can
// never break a publish/edit/delete.
//
//   revalidate({ slug, username, paths, tags })
//     slug     → purges /blogs/<slug>
//     slugs    → the same for several articles (bulk archive)
//     username → purges /user/<username>
//     paths    → extra explicit paths (e.g. ["/adminblogs", "/reviews"])
//     tags     → shared fetch data, e.g. ["blog-lists"] for related / most-viewed lists
//   Only what the caller names is purged ("/" included).
function revalidate({ slug, slugs = [], username, paths = [], tags = [] } = {}) {
  const base = process.env.FRONTEND_URL;
  const secret = process.env.REVALIDATE_SECRET;
  if (!base || !secret) return; // not configured — skip silently

  axios
    .post(
      `${base.replace(/\/$/, "")}/api/revalidate`,
      { slug, slugs, username, paths, tags },
      { headers: { "x-revalidate-secret": secret }, timeout: 5000 },
    )
    .then((r) => logger.debug("Revalidated: " + JSON.stringify(r.data?.revalidated ?? [])))
    .catch((err) => logger.error("revalidate failed: " + (err.message || err)));
}

module.exports = { revalidate };
