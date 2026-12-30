const Catalogue = require("../models/AffiliateCatalogue");
const { validCover } = require("../utils/blogCover");
const { BlogLifecycleError } = require("../utils/blogLifecycle");
const { revalidate } = require("../utils/revalidate");
const { PUBLIC_STATUSES } = require("../utils/publicBlog");

const hosts = new Map([
  ["Amazon India", ["www.amazon.in", "amazon.in"]],
  ["Udemy", ["www.udemy.com", "udemy.com", "udemy.pxf.io"]],
  ["Hostinger", ["www.hostinger.com", "hostinger.com", "hostinger.in", "www.hostinger.in"]],
]);
const fail = (message) => {
  throw new BlogLifecycleError(400, "invalid_affiliate_record", message);
};
function field(value, max) {
  if (typeof value !== "string" || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value))
    fail("Complete all required fields and check their length.");
  return value.trim();
}
function list(values, max, size) {
  if (!Array.isArray(values) || values.length > max) fail("Too many targets.");
  return [...new Set(values.map((v) => field(v, size)))].sort();
}
function date(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  )
    fail("Use a valid YYYY-MM-DD date.");
  return value;
}
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

function product(row) {
  if (
    !row ||
    typeof row.enabled !== "boolean" ||
    typeof row.code !== "string" ||
    !/^[a-z][a-z0-9_-]{1,39}$/.test(row.code)
  )
    fail("Use a short lowercase link code starting with a letter.");
  const { code, provider, enabled } = row;
  const url = field(row.url, 1200);
  let u;
  try {
    u = new URL(url);
  } catch {
    fail("Enter the full partner link.");
  }
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    !hosts.get(provider)?.includes(u.hostname) ||
    /[\\\s]/.test(url)
  ) {
    fail("Use a full HTTPS link on the selected partner’s domain.");
  }
  if (provider === "Amazon India" && !u.searchParams.get("tag")?.trim())
    fail("Use the full Amazon India partner URL including your tag.");
  const image = row.image ?? "";
  if (typeof image !== "string" || (image && (!image.startsWith("https://") || !validCover(image))))
    fail("Use a BloggerSpace upload or leave the image blank.");
  const slugs = list(row.slugs, 50, 400);
  const categories = list(row.categories, 10, 100);
  if (!slugs.length && !categories.length) fail("Select at least one blog or category.");
  return {
    code,
    provider,
    url,
    title: field(row.title, 100),
    description: field(row.description, 240),
    image,
    slugs,
    categories,
    enabled,
    expires: row.expires === "" ? "" : date(row.expires),
  };
}

function cleanCatalogue(body, before) {
  if (typeof body.enabled !== "boolean" || !Array.isArray(body.products) || body.products.length > 60)
    fail("Use at most 60 partner links.");
  const products = body.products.map(product);
  if (
    new Set(products.map((p) => p.code)).size !== products.length ||
    new Set(products.map((p) => p.url)).size !== products.length
  )
    fail("This code or link is already in use.");
  for (const old of before.products) {
    const entry = products.find((p) => p.code === old.code);
    if (!entry || entry.provider !== old.provider || entry.url !== old.url)
      fail("Pause old links and create a new code for a different URL. This preserves reporting history.");
  }
  return { products, enabled: body.enabled };
}
function mergeReports(input, previous, products) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 500) fail("Upload 1–500 daily totals at a time.");
  const allowed = new Set(products.map((p) => p.code));
  const key = (r) => r.code + ":" + r.date;
  const rows = new Map(previous.map((r) => [key(r), r]));
  const seen = new Set();
  const limit = today();
  for (const r of input) {
    if (!allowed.has(r?.code) || date(r.date) > limit)
      fail("Check link codes and dates. Future dates are not allowed.");
    const { code, date: day, clicks, orders, confirmedPaise, pendingPaise } = r;
    if (
      ![clicks, orders, confirmedPaise, pendingPaise].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 1e11)
    )
      fail("Counts and paise must be non-negative integers.");
    if (seen.has(key(r))) fail("Combine duplicate dates for the same link into a single row first.");
    seen.add(key(r));
    rows.set(key(r), { code, date: day, clicks, orders, confirmedPaise, pendingPaise });
  }
  if (rows.size > 5000)
    fail("The 5,000-row report limit has been reached. Export the ledger before increasing capacity.");
  return [...rows.values()].sort((a, b) => b.date.localeCompare(a.date) || a.code.localeCompare(b.code));
}

// A disabled link can always be removed from display, even with publishing locked.
// Keep existing positions stable so a reorder cannot silently change a recommendation.
function changes(before, after) {
  const live = (c) => (c.enabled ? c.products.filter((p) => p.enabled) : []);
  const old = live(before),
    current = live(after);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const added = current.filter((p) => !old.some((q) => same(p, q)));
  const removed = old.filter((p) => !current.some((q) => same(p, q)));
  if (after.enabled && !current.some((p) => !p.expires || p.expires >= today()) && !before.enabled)
    fail("Mark a current link as ready first.");
  const oldOrder = before.products.map((p) => p.code);
  if (oldOrder.some((code, i) => after.products[i]?.code !== code)) fail("Keep existing link codes in order.");
  return { needsUnlock: added.length > 0 || (after.enabled && !before.enabled), affected: [...added, ...removed] };
}

async function affectedSlugs(affected) {
  if (!affected.length) return [];
  const slugs = [...new Set(affected.flatMap((p) => p.slugs))];
  const categories = [...new Set(affected.flatMap((p) => p.categories))];
  // Resolve the target list from actual public rows before requesting cache invalidation.
  const matches = await require("../models/Blog")
    .find({ status: { $in: PUBLIC_STATUSES }, $or: [{ slug: { $in: slugs } }, { category: { $in: categories } }] })
    .select("slug")
    .lean();
  return [...new Set(matches.map((m) => m.slug))];
}
function invalidate(slugs) {
  for (let i = 0; i < slugs.length; i += 500) revalidate({ slugs: slugs.slice(i, i + 500) });
}

const publicReads = () => process.env.AFFILIATE_PUBLIC_READS === "true";

async function recommendationsFor(blog) {
  if (!publicReads()) return [];
  try {
    // Only inside the existing blog detail fetch. No extra browser request or click endpoint.
    const config = await Catalogue.findOne({ _id: "links", enabled: true }).select("products").lean();
    if (!config) return [];
    const now = today();
    const eligible = config.products.filter((p) => p.enabled && (!p.expires || p.expires >= now));
    const exact = (p) => p.slugs.includes(blog.slug);
    return [...eligible.filter(exact), ...eligible.filter((p) => !exact(p) && p.categories.includes(blog.category))]
      .slice(0, 2)
      .map(product)
      .map(({ title, description, image, url, provider }) => ({ title, description, image, url, provider }));
  } catch {
    // An optional placement must never prevent a reader opening the blog.
    return [];
  }
}
module.exports = {
  publicReads,
  cleanCatalogue,
  mergeReports,
  changes,
  affectedSlugs,
  invalidate,
  recommendationsFor,
};
