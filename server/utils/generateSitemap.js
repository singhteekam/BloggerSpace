// generateSitemap.js
const { SitemapStream, streamToPromise } = require("sitemap");
const Blog = require("../models/Blog");
const Community = require("../models/Community");
const { PUBLIC_STATUSES } = require("./publicBlog");
const { siteUrl } = require("./brand");

const SITE_URL = siteUrl();

// The sitemap search engines read is the frontend's own (bloggerspace-next/src/app/sitemap.ts).
// This copy must list the same kind of addresses: canonical content pages only.
const STATIC_LINKS = [
  `${SITE_URL}/blogs`,
  `${SITE_URL}/community`,
  `${SITE_URL}/guidelines`,
  `${SITE_URL}/adminblogs`,
  ...(process.env.SHOW_DEVELOPER === "true" ? [`${SITE_URL}/aboutdeveloper`] : []),
  `${SITE_URL}/about`,
  `${SITE_URL}/contact`,
  `${SITE_URL}/privacypolicy`,
  `${SITE_URL}/termsandconditions`,
];

/**
 * Builds the sitemap XML from the database and returns it as a Buffer.
 * No disk writes, no external calls — safe for Firebase Functions.
 */
async function generateSitemapXML() {
  const [blogs, communityPosts] = await Promise.all([
    Blog.find({ status: { $in: PUBLIC_STATUSES } }).select("slug").lean(),
    Community.find({ communityPostStatus: "PUBLISHED" }).select("communityPostId communityPostSlug").lean(),
  ]);

  const sitemapStream = new SitemapStream({ hostname: SITE_URL });

  sitemapStream.write({ url: SITE_URL, priority: 1.0 });
  STATIC_LINKS.forEach((url) => sitemapStream.write({ url, priority: 0.8 }));
  blogs.forEach((blog) => sitemapStream.write({ url: `/blogs/${blog.slug}`, priority: 0.8 }));
  communityPosts.forEach((post) =>
    sitemapStream.write({
      url: `/community/${post.communityPostId}/${post.communityPostSlug}`,
      priority: 0.7,
    })
  );

  sitemapStream.end();
  return streamToPromise(sitemapStream);
}

/**
 * Generates XML and uploads to GitHub as a backup copy.
 * Used by the admin "Update Sitemap" action.
 * GitHub upload failure is non-fatal — the sitemap is always served dynamically.
 */
async function generateSitemap() {
  const xml = await generateSitemapXML();
  try {
    const { uploadSitemapToGitHub } = require("./uploadToGitHub");
    await uploadSitemapToGitHub(xml.toString("utf-8"));
    console.log("Sitemap uploaded to GitHub.");
  } catch (err) {
    console.warn("GitHub sitemap upload skipped:", err.message);
  }
}

module.exports = generateSitemap;
module.exports.generateSitemapXML = generateSitemapXML;
