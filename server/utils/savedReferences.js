const Blog = require("../models/Blog");
const { PUBLIC_STATUSES } = require("./publicBlog");

// Saved blogs and reading history store a copy of { slug, title, … }. The article may
// later be archived or unpublished. Keep the reader's entry, but tell the UI whether
// it can still be opened, so it never links to a 404.
async function withAvailability(items) {
  const slugs = [...new Set((items ?? []).map((i) => i?.slug).filter(Boolean))];
  if (!slugs.length) return items ?? [];
  const live = await Blog.find({ slug: { $in: slugs }, status: { $in: PUBLIC_STATUSES } }).select("slug cover").lean();
  const liveSlugs = new Map(live.map((b) => [b.slug, b.cover]));
  return items.map((i) => ({ ...i, cover: liveSlugs.get(i.slug), available: liveSlugs.has(i.slug) }));
}

module.exports = { withAvailability };
