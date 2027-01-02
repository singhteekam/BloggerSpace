// What a crawler receives: status codes, redirects, sitemap, canonicals, ads.
// Run `npm run test:build` first.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test, { after, before } from "node:test";
import { createStub, FRONTEND_URL, testEnv } from "./helpers/stub-backend.mjs";

const PORT = 3055;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const AD_SCRIPT = /<script[^>]+pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js\?client=ca-pub-8423788364292375[^>]*>/g;
const stub = createStub();
let next;

const get = (path) => fetch(ORIGIN + path, { redirect: "manual" });
const status = async (path) => (await get(path)).status;
const html = async (path) => (await get(path)).text();
const adScripts = (page) => (page.match(AD_SCRIPT) ?? []).length;

before(async () => {
  assert.ok(existsSync(".next/STUB_BUILD"), "Run `npm run test:build` first.");
  await stub.start();
  next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(PORT)], { env: testEnv });
  for (let i = 0; i < 120; i++) {
    try { await fetch(`${ORIGIN}/ads.txt`); return; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  throw new Error("next start did not answer");
});
after(async () => { next?.kill(); await stub.stop(); });

test("public pages answer 200", async () => {
  for (const path of ["/", "/blogs", "/blogs?page=2", "/blogs?category=Testing", "/blogs/published-1", "/adminblogs",
    "/user/testauthor", "/community", "/community/123456/a-question", "/about", "/contact", "/guidelines",
    "/privacypolicy", "/termsandconditions", "/reviews", "/login"]) {
    assert.equal(await status(path), 200, path);
  }
});

test("missing and archived content answers a real 404", async () => {
  for (const path of ["/blogs/no-such-article", "/blogs/archived-article", "/user/nobody", "/community/1/no-such-post",
    "/blogs?page=9999", "/blogs?page=abc", "/blogs?page=0", "/blogs?category=Unknown", "/blogs?tag=unknown",
    "/no-such-page", "/no/such/page"]) {
    assert.equal(await status(path), 404, path);
  }
});

test("the reviews page stays out of search while it is empty", async () => {
  assert.match(await html("/reviews"), /name="robots" content="noindex/);
  assert.ok(!(await html("/sitemap.xml")).includes("/reviews<"));
  assert.doesNotMatch(await html("/"), /What our users say/);
});

test("the 404 page helps, is not indexable and has no ads", async () => {
  for (const path of ["/blogs/no-such-article", "/no-such-page", "/no/such/page"]) {
    const page = await html(path);
    assert.match(page, /name="robots" content="noindex/, path);
    assert.doesNotMatch(page, /name="robots" content="index/, path);
    assert.equal(adScripts(page), 0, path);
  }
  // Unmatched URLs are fully server-rendered. When a page calls notFound(), Next
  // sends the 404 status with a shell and the browser renders the same component.
  const page = await html("/no/such/page");
  assert.match(page, /find that page/);
  for (const href of ["/blogs", "/community", "/guidelines", "/about"]) assert.ok(page.includes(`href="${href}"`), href);
});

test("a backend outage is an error, never a 404 or an empty listing", async () => {
  // New on every run: a build keeps the 404 that an earlier run ended with.
  const slug = `never-requested-${Date.now()}`;
  stub.state.down = true;
  try {
    assert.equal(await status(`/blogs/${slug}`), 500);
    assert.equal(await status(`/legacy-${slug}`), 500);
    assert.equal(await status(`/blogs?q=${slug}`), 500);
    assert.equal(await status("/"), 200, "the homepage stands without its article list");
  } finally { stub.state.down = false; }
  assert.equal(await status(`/blogs/${slug}`), 404, "the failure must not be cached");
});

test("legacy article URLs move once and permanently", async () => {
  const res = await get("/published-2");
  assert.equal(res.status, 308);
  assert.equal(new URL(res.headers.get("location"), ORIGIN).pathname, "/blogs/published-2");
  assert.equal(await status("/blogs/published-2"), 200);
  assert.equal(await status("/archived-article"), 404);
  stub.state.hits.length = 0;
  assert.equal(await status("/wp-login.php"), 404);
  assert.deepEqual(stub.state.hits.filter((h) => h.includes("wp-login")), []);
});

test("a merged blog's old addresses answer one Location, on the first request too", async () => {
  // New names on every run, so the first request is never already cached.
  for (const path of [`/blogs/merged-${Date.now()}`, `/merged-old-${Date.now()}`]) {
    for (const request of ["first", "repeat"]) {
      const res = await get(path);
      assert.equal(res.status, 308, `${path} ${request}`);
      // Two headers would read as "/blogs/published-3, /blogs/published-3".
      assert.equal(res.headers.get("location"), "/blogs/published-3", `${path} ${request}`);
    }
  }
  assert.equal(await status("/blogs/published-3"), 200);
  assert.match(await html("/blogs/published-3"), /rel="canonical" href="https:\/\/www\.bloggerspace\.in\/blogs\/published-3"/);
});

test("a blog page marks reviewed examples and lists its parts", async () => {
  const page = await html("/blogs/published-3");
  assert.equal([...page.matchAll(/class="code-block" data-run/g)].length, 1, "only the reviewed example may run");
  assert.match(page, /In this blog/);
  assert.match(page, /<h2 id="part-1">First part<\/h2>/);
});

test("a community post has one address", async () => {
  const res = await get("/community/999/a-question");
  assert.equal(res.status, 308);
  assert.equal(new URL(res.headers.get("location"), ORIGIN).pathname, "/community/123456/a-question");
});

test("canonicals and robots", async () => {
  const canonical = (page) => page.match(/<link rel="canonical" href="([^"]+)"/)?.[1].replaceAll("&amp;", "&");
  for (const [path, want] of [
    ["/", FRONTEND_URL], ["/blogs", "/blogs"], ["/blogs?page=2", "/blogs?page=2"], ["/blogs/published-1", "/blogs/published-1"],
    ["/community/123456/a-question", "/community/123456/a-question"], ["/contact", "/contact"],
  ]) {
    const got = canonical(await html(path));
    assert.equal(got?.replace(/\/$/, ""), want.startsWith("http") ? want : FRONTEND_URL + want, path);
  }
  assert.doesNotMatch(await html("/blogs?page=2"), /name="robots" content="noindex/);
  for (const path of ["/blogs?q=article", "/blogs?category=Testing"]) {
    assert.match(await html(path), /name="robots" content="noindex, follow"/, path);
  }
  assert.match((await get("/forgotpassword")).headers.get("x-robots-tag"), /noindex/);
});

test("listing pages link to each other and to articles", async () => {
  const page = await html("/blogs");
  assert.match(page, /<a[^>]+href="\/blogs\?page=2"/);
  assert.match(page, /<a[^>]+href="\/blogs\/published-1"/);
  assert.match(await html("/blogs?page=2"), /<a[^>]+href="\/blogs"[^>]*aria-label="Page 1"|<a[^>]+aria-label="Page 1"[^>]*href="\/blogs"/);
  assert.match(await html("/"), /<a[^>]+href="\/blogs\/published-1"/);
});

test("the homepage is for readers; rewards have a page for members without ads", async () => {
  const main = (await html("/")).match(/<main[\s>][\s\S]*<\/main>/)[0];
  assert.doesNotMatch(main, /role="search"/, "the one search is in the header");
  assert.doesNotMatch(main, />Write a Blog</, "the single writing action lives in the sticky header");
  for (const heading of ["Explore Categories", "Featured Blogs", "Latest Blogs"]) assert.match(main, new RegExp(`<h2[^>]*>${heading}</h2>`), heading);
  const links = [...main.matchAll(/href="(\/blogs\/[^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(links).size, links.length, "no blog is shown twice");
  // Earning is mentioned in one section near the end, never between the blogs.
  const program = main.indexOf('id="creator-program"');
  assert.ok(program > main.indexOf("Latest Blogs"), "the blogs come first");
  assert.doesNotMatch(main.slice(0, program), />[^<]*\bgems\b|gift card|apply-reviewer|Tech stack/i);
  for (const way of ["Write and Earn", "Become a Reviewer", "Refer and Earn", "Build Your Portfolio"]) assert.equal(main.split(`>${way}<`).length, 2, way);
  assert.match(main.slice(program), /never guaranteed/);
  const gems = await html("/gems");
  assert.match(gems, /name="robots" content="noindex/);
  assert.equal(adScripts(gems), 0);
  assert.match(await html("/about"), /href="\/gems"/);
});

test("the rewards page says where gift cards work and promises nothing", async () => {
  const page = (await html("/gems")).replaceAll("<!-- -->", "");
  const main = page.match(/<main[\s>][\s\S]*<\/main>/)[0];
  assert.match(main, /<b[^>]*>India<\/b><span[^>]*>from 200 gems/);
  assert.match(main, /Not available yet:<\/b> United States/);
  assert.match(main, /not being published at the moment/); // the publishing lock is on in the stub
  assert.match(main, /never guaranteed/);
  assert.match(main, /Views, clicks and ads never earn gems/);
});

test("the invitation is never part of the page that arrives, and is not prepared where it does not belong", async () => {
  for (const path of ["/", "/blogs/published-1"]) assert.doesNotMatch(await html(path), /role="dialog"/, path);
  for (const path of ["/login", "/signup", "/verify-otp", "/forgotpassword", "/gems", "/admin/login", "/bloggerspace/newblog", "/bloggerspace/settings", "/reviewer/dashboard", "/no-such-page"])
    assert.doesNotMatch(await html(path), /data-creator-invite|delaySeconds/, path);
});

test("the official address is the only one, also for search engines", async () => {
  for (const path of ["/", "/contact", "/about", "/guidelines", "/privacypolicy", "/termsandconditions"]) {
    const page = await html(path);
    assert.match(page, /mailto:bloggerspace\.in@gmail\.com/, path);
    // Cloudflare hides every address in the HTML that is not between these two comments.
    const open = page.replace(/<script\b[\s\S]*?<\/script>| placeholder="[^"]*"/g, "").replace(/<!--email_off-->[\s\S]*?<!--\/email_off-->/g, "");
    assert.doesNotMatch(open.slice(open.indexOf("<body")), /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, `${path} has an unprotected address`);
    assert.match(page, /property="og:image" content="[^"]+opengraph-image/, `${path} has a picture for sharing`);
    const others = [...page.replace(/\\u[0-9a-f]{4}/gi, " ").matchAll(/[\w.+-]+@[\w-]+\.[a-z]{2,}(?:\.[a-z]{2,})?/gi)].map((m) => m[0]).filter((a) => a !== "bloggerspace.in@gmail.com" && !/example\.|you@/.test(a));
    assert.deepEqual(others, [], path);
  }
  assert.match(await html("/"), /"contactType":"customer support","email":"bloggerspace\.in@gmail\.com"/);
});

test("a writer's page shows achievements that its blogs prove", async () => {
  const page = await html("/user/testauthor");
  assert.match(page, /First Published Blog/);
  assert.doesNotMatch(page, /Consistent Contributor|Helpful Reviewer|Featured Writer/);
});

test("the earlier admin pages for gems and redemptions lead to the rewards area", async () => {
  for (const [from, to] of [["/admin/gems", "tab=history"], ["/admin/gems?tab=referrals", "tab=referrals"], ["/admin/redemptions", "tab=requests"]]) {
    const res = await get(from);
    assert.equal(res.status, 307, from);
    assert.match(res.headers.get("location"), new RegExp(`/admin/rewards\\?${to}$`), from);
  }
});

test("one search on each page, including paginated and filtered listings", async () => {
  for (const path of ["/", "/blogs", "/blogs?page=2", "/blogs?q=Published&category=Testing", "/blogs/published-1"]) {
    const markup = (await html(path)).replace(/<script[^>]*>[\s\S]*?<\/script>/g, "");
    assert.equal((markup.match(/<input[^>]+type="search"/g) ?? []).length, 1, path);
    const header = markup.match(/<header[^>]+data-site-header[\s\S]*?<\/header>/)?.[0];
    assert.ok(header, path);
    assert.equal(header.includes('type="search"'), !/^\/blogs(?:\?|$)/.test(path), path);
  }
});

test("a category query uses one listing request and keeps pagination and title search", async () => {
  const original = stub.state.articles;
  const topics = Array.from({ length: 9 }, (_, n) => ({
    ...original[0], category: "React.js", title: `State example ${n}`,
    blogId: 20 + n, slug: `state-${n}`, _id: `topic-${n}`,
  }));
  stub.state.articles = [...original, ...topics];
  try {
    for (const q of ["React.js", "reactjs", "REACT", "React+JS"]) {
      const start = stub.state.hits.length;
      const page = await html("/blogs?q=" + q);
      assert.match(page, /Showing the React\.js category/);
      assert.equal((page.match(/href="\/blogs\/state-\d+"/g) ?? []).length, 6);
      assert.ok(page.includes(`href="/blogs?q=${q}&amp;page=2"`));
      assert.equal(stub.state.hits.slice(start).filter((h) => h === "/api/blogs/fetchallblogs").length, 1);
    }
    const next = await html("/blogs?q=React.js&page=2");
    assert.equal((next.match(/href="\/blogs\/state-\d+"/g) ?? []).length, 3);
    assert.match(next, /href="\/blogs\/state-8"/);
    assert.match(await html("/blogs?q=React.js&scope=title"), /No blogs found/);
    assert.match(await html("/blogs?q=React.js&category=Testing"), /No blogs found/);
    assert.match(await html("/blogs?q=State+example+5&category=React.js"), /href="\/blogs\/state-5"/);
  } finally { stub.state.articles = original; }
});

test("title search treats punctuation as literal text", async () => {
  const original = stub.state.articles[0];
  stub.state.articles[0] = { ...original, title: "C++ (guide)" };
  try {
    assert.match(await html("/blogs?q=C%2B%2B"), /href="\/blogs\/published-1"/);
    assert.doesNotMatch(await html("/blogs?q=Published.blog"), /href="\/blogs\/published-2"/);
  } finally { stub.state.articles[0] = original; }
});

test("a repeated response cannot repeat a card on the same results page", async () => {
  stub.state.articles.unshift(stub.state.articles[0]);
  try {
    const results = (await html("/blogs?q=Published+blog+1")).match(/<main[\s>][\s\S]*<\/main>/)[0];
    assert.equal((results.match(/href="\/blogs\/published-1"/g) ?? []).length, 1);
  } finally { stub.state.articles.shift(); }
});

test("the sitemap lists public content only", async () => {
  const xml = await html("/sitemap.xml");
  for (const path of ["/blogs/published-1", "/blogs/published-8", "/contact", "/user/testauthor", "/community/123456/a-question"]) {
    assert.ok(xml.includes(`<loc>${FRONTEND_URL}${path}</loc>`), path);
  }
  assert.doesNotMatch(xml, /archived-article|\/login|\/signup|\/forgotpassword|\/admin\/|\/bloggerspace\//);
});

test("ads.txt is served as text with our publisher", async () => {
  const res = await get("/ads.txt");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/plain/);
  assert.equal((await res.text()).trim(), "google.com, pub-8423788364292375, DIRECT, f08c47fec0942fa0");
});

test("the ad script loads once on content pages and nowhere else", async () => {
  for (const path of ["/", "/blogs/published-1"]) assert.equal(adScripts(await html(path)), 1, path);
  // Lists of links have nothing to read of their own, so they carry no ads either.
  for (const path of ["/blogs", "/adminblogs", "/login", "/signup", "/forgotpassword", "/contact", "/privacypolicy", "/admin/login", "/admin/dashboard",
    "/bloggerspace/profile", "/reviewer/dashboard", "/community", "/blogs?q=zzzz", "/no-such-page"]) {
    assert.equal(adScripts(await html(path)), 0, path);
  }
});

test("AI use is disclosed where it was recorded", async () => {
  const page = await html("/blogs/published-8");
  const note = page.search(/drafted with an AI tool|AI tools assisted/);
  assert.ok(note > page.indexOf("blog-prose") && note < page.indexOf(`aria-label="About the author"`), "between the text and the author section");
  assert.match(page, /href="\/guidelines#ai-policy"/);
  assert.doesNotMatch(await html("/blogs/published-1"), /drafted with an AI tool|AI tools assisted/);
});

test("the hosting CDN may keep content for minutes only", async () => {
  // On-demand revalidation cannot clear that CDN, so a long window would keep archived articles visible.
  for (const path of ["/", "/blogs/published-1", "/user/testauthor"]) {
    const header = (await fetch(ORIGIN + path)).headers.get("cache-control") ?? "";
    const seconds = Number(/s-maxage=(\d+)/.exec(header)?.[1] ?? 0);
    assert.ok(seconds <= 300, `${path}: ${header}`);
    assert.ok(Number(/stale-while-revalidate=(\d+)/.exec(header)?.[1] ?? 0) <= 600, `${path}: ${header}`);
  }
  // A page stored at build time comes back with every new instance.
  const stored = Object.keys(JSON.parse(readFileSync(".next/prerender-manifest.json", "utf8")).routes);
  assert.deepEqual(stored.filter((r) => r === "/" || r === "/sitemap.xml" || /^\/(blogs|user)\//.test(r)), []);
});

test("archive and restore reach every cached page", async () => {
  const revalidate = (secret = "test-secret") =>
    fetch(`${ORIGIN}/api/revalidate`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-revalidate-secret": secret },
      // The same call the backend makes in blogArchiveController.
      body: JSON.stringify({ slug: "published-3", username: "testauthor", paths: ["/", "/blogs", "/adminblogs", "/sitemap.xml"], tags: ["blog-lists"] }),
    });
  const linked = async () => {
    const out = {};
    for (const path of ["/", "/blogs", "/blogs/published-1", "/user/testauthor", "/sitemap.xml"]) out[path] = (await html(path)).includes("/blogs/published-3");
    return out;
  };
  const all = (value) => ({ "/": value, "/blogs": value, "/blogs/published-1": value, "/user/testauthor": value, "/sitemap.xml": value });
  const target = stub.state.articles.find((a) => a.slug === "published-3");

  assert.equal(await status("/blogs/published-3"), 200);
  assert.deepEqual(await linked(), all(true));
  assert.equal((await revalidate("wrong")).status, 401);

  target.status = "ARCHIVED";
  assert.equal((await revalidate()).status, 200);
  assert.equal(await status("/blogs/published-3"), 404);
  assert.equal(await status("/published-3"), 404);
  assert.deepEqual(await linked(), all(false));

  target.status = "PUBLISHED";
  await revalidate();
  assert.equal(await status("/blogs/published-3"), 200);
  assert.deepEqual(await linked(), all(true));
});

test("readers see one word for a published text: blog", async () => {
  for (const path of ["/", "/blogs", "/about", "/guidelines", "/contact", "/privacypolicy", "/termsandconditions", "/signup", "/login"]) {
    const page = await html(path);
    const words = page.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ") + [...page.matchAll(/(?:content|placeholder|aria-label|title)="([^"]*)"/g)].map((m) => m[1]).filter((v) => v !== "article").join(" ");
    assert.doesNotMatch(words, /\barticles?\b/i, path);
  }
});

test("the list of admin articles is gone while it is empty", async () => {
  const revalidate = () => fetch(`${ORIGIN}/api/revalidate`, {
    method: "POST", headers: { "content-type": "application/json", "x-revalidate-secret": "test-secret" },
    body: JSON.stringify({ slug: "published-8", paths: ["/adminblogs", "/sitemap.xml"], tags: ["blog-lists"] }),
  });
  const listed = async () => [await status("/adminblogs"), (await html("/sitemap.xml")).includes(`<loc>${FRONTEND_URL}/adminblogs</loc>`)];
  const only = stub.state.articles.find((a) => a.status === "ADMIN_PUBLISHED");
  assert.deepEqual(await listed(), [200, true]);
  only.status = "ARCHIVED";
  await revalidate();
  assert.deepEqual(await listed(), [404, false]);
  only.status = "ADMIN_PUBLISHED";
  await revalidate();
  assert.deepEqual(await listed(), [200, true]);
  assert.doesNotMatch(await html("/"), /href="\/adminblogs"/); // no menu entry, so an empty list leaves no dead link
});

// See outputFileTracingExcludes in next.config.ts: one traced file is enough to make every other
// file in public/ a 404 on Firebase App Hosting.
test("no traced file comes from public/", () => {
  const traces = readdirSync(".next/server", { recursive: true }).filter((f) => String(f).endsWith(".nft.json"));
  assert.ok(traces.length > 20);
  for (const f of traces) {
    const { files } = JSON.parse(readFileSync(`.next/server/${f}`, "utf8"));
    assert.deepEqual(files.filter((x) => /(^|\/)public\//.test(x) && !x.includes("node_modules")), [], String(f));
  }
});

test("scanner addresses get a short 404, and real pages are not caught", async () => {
  for (const path of ["/config.js", "/config.json", "/wp-login.php", "/.env", "/api/users/visitors", "/index.php", "/_vercel/insights/script.js"]) {
    const res = await get(path);
    assert.equal(res.status, 404, path);
    assert.equal(await res.text(), "Not found", path);
  }
  for (const path of ["/", "/blogs/published-1", "/ads.txt", "/robots.txt", "/sitemap.xml", "/about"]) assert.equal(await status(path), 200, path);
});

test("sharing pictures and the sitemap may be kept by the CDN", async () => {
  for (const [path, seconds] of [["/opengraph-image", 86400], ["/blogs/published-1/opengraph-image", 300], ["/sitemap.xml", 300]]) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get("cache-control"), new RegExp(`s-maxage=${seconds}`), path);
  }
});

test("discovery returns only public metadata, supports tags and keeps title-only searches separate", async () => {
  const response = await get("/api/blog-index");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /max-age=60/);
  const { rows } = await response.json();
  assert.ok(rows.some(b => b.slug === "published-8"));
  assert.ok(!rows.some(b => b.slug === "archived-article"));
  assert.equal(new Set(rows.map(b => b.slug)).size, rows.length);
  for (const b of rows) assert.ok(Object.keys(b).every(k => ["slug","title","category","tags","cover"].includes(k)));
  assert.match(await html("/blogs?q=alpha"), /href="\/blogs\/published-1"/);
  assert.match(await html("/blogs?q=alpha&scope=title"), /No blogs found/);
});

test("the brand is BloggerSpace alone: no personal name, profile or address in any public page", async () => {
  const PERSONAL = /teekam singh|singhteekam(?!\.in)|singhteekam\.in@|(?<!singh)teekam|github\.com\/singhteekam|linkedin\.com\/in\/|x\.com\/singhteekam|portfolio\./i;
  for (const path of ["/", "/blogs", "/blogs/published-1", "/about", "/contact", "/guidelines", "/termsandconditions", "/community", "/login", "/signup", "/sitemap.xml"]) {
    const found = (await html(path)).match(PERSONAL);
    assert.equal(found?.[0], undefined, path);
  }
  // Only the policy names who is responsible for members' data.
  assert.equal((await html("/privacypolicy")).match(/github\.com\/singhteekam|singhteekam\.in@|portfolio\./i), null);
});

test("the developer page is away for now, and comes back with the flag", async () => {
  for (const path of ["/aboutdeveloper", "/brand/dev.jpeg", "/brand/dev-alt.jpg"]) {
    const res = await get(path);
    assert.equal(res.status, 307, path);
    assert.match(res.headers.get("location"), /\/about$/, path);
  }
  assert.ok(!(await html("/sitemap.xml")).includes("aboutdeveloper"));
  assert.ok((await html("/about")).includes("An independent site"));
});
