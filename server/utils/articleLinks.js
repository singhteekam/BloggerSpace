// Links between our own articles, corrected when an article is read. Archiving an
// article must not leave dead links in the ones that remain, and rewriting stored text
// for that would make archiving irreversible. So nothing is saved: restore the target
// and the link is back.
const { PUBLIC_STATUSES } = require("./publicBlog");
const { ownSlug } = require("./contentAnalysis");

const ANCHOR = /<a\b([^>]*?)\bhref\s*=\s*(["'])(.*?)\2([^>]*)>([\s\S]*?)<\/a>/gi;

async function resolveArticleLinks(Blog, html) {
  const slugs = [...new Set([...html.matchAll(ANCHOR)].map((m) => ownSlug(m[3])).filter(Boolean))];
  if (!slugs.length) return html;
  const found = await Blog.find({ slug: { $in: slugs } }).select("slug status").lean();
  const isOpen = new Map(found.map((b) => [b.slug, PUBLIC_STATUSES.includes(b.status)]));
  return html.replace(ANCHOR, (whole, before, quote, href, after, label) => {
    const slug = ownSlug(href);
    if (!slug) return whole;
    // Not an article we know: only "/blogs/…" addresses are certain to be dead.
    if (!isOpen.has(slug)) return /\/blogs\/[^/]+/.test(href) ? label : whole;
    // Older addresses (app., bloggerspace.) now point straight at the current page.
    return isOpen.get(slug) ? `<a${before}href=${quote}/blogs/${encodeURIComponent(slug)}${quote}${after}>${label}</a>` : label;
  });
}

// Where a merged article moved to, or null. Follows at most three moves.
async function findRedirect(Blog, slug) {
  let next = slug;
  for (let i = 0; i < 3; i++) {
    const blog = await Blog.findOne({ slug: next }).select("status archive").lean();
    if (!blog) return null;
    if (PUBLIC_STATUSES.includes(blog.status)) return next === slug ? null : next;
    next = blog.status === "ARCHIVED" ? blog.archive?.redirectTo : null;
    if (!next || next === slug) return null;
  }
  return null;
}

module.exports = { resolveArticleLinks, findRedirect };
