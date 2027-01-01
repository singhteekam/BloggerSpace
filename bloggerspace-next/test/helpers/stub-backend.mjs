// Synthetic stand-in for the Express backend. The frontend tests build and run
// against it, so they never touch the real API or real data.
import http from "node:http";
import { createRequire } from "node:module";

const money = createRequire(import.meta.url)("../../../server/utils/rewardMoney.js"); // pure: no database, no network

export const STUB_PORT = 5055;
export const STUB_URL = `http://127.0.0.1:${STUB_PORT}`;
export const FRONTEND_URL = "https://www.bloggerspace.in";

const author = { _id: "a1", fullName: "Test Author", userName: "testauthor" };

function article(n, extra = {}) {
  return {
    _id: `id${n}`,
    blogId: n,
    slug: `published-${n}`,
    title: `Published blog ${n}`,
    category: "Testing",
    tags: ["alpha"],
    content: `<p>Synthetic body of blog ${n}.</p>`,
    status: "PUBLISHED",
    authorDetails: author,
    blogViews: n,
    blogLikes: [],
    comments: [],
    createdAt: "2026-01-01T10:00:00.000Z",
    lastUpdatedAt: "2026-01-02T10:00:00.000Z",
    ...extra,
  };
}

export function createStub() {
  const state = {
    down: false,
    publishingOpen: false,
    hits: [],
    articles: [
      ...Array.from({ length: 7 }, (_, i) => article(i + 1, i === 2 ? {
        // Headings, one example that was reviewed (by its exact text) and one that was not.
        content: '<h2>First part</h2><p>Synthetic body of blog 3.</p><img src="/brand/logo128x128.png" alt="A synthetic picture"><h2>Second part</h2><h3>Detail</h3>'
          + '<pre><code class="language-javascript">const none = [];\nconsole.log(none.every((x) =&gt; x &gt; 100), none.some((x) =&gt; x &gt; 100));</code></pre>'
          + '<pre><code class="language-javascript">console.log("not reviewed");</code></pre>',
      } : {})),
      article(8, { status: "ADMIN_PUBLISHED", contentOrigin: "AI_GENERATED" }),
      article(9, { slug: "archived-article", title: "Archived blog", status: "ARCHIVED" }),
    ],
  };
  const live = () => state.articles.filter((a) => a.status !== "ARCHIVED");
  const post = {
    _id: "c1",
    communityPostId: 123456,
    communityPostSlug: "a-question",
    communityPostTopic: "A synthetic question",
    communityPostContent: "<p>Question text.</p>",
    communityPostAuthor: author,
    communityPostComments: [],
    lastUpdatedAt: "2026-01-02T10:00:00.000Z",
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, STUB_URL);
    const path = decodeURIComponent(url.pathname);
    state.hits.push(path);
    // A browser on the test site calls the stub from another port.
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    const send = (status, body) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (state.down) return send(503, { message: "down" });
    // Member-only reads and writes, for a login that has run out.
    if (req.headers.authorization === "Bearer expired" && /^\/api\/users\/(savedblogs|reading-history|userinfo)$/.test(path))
      return send(401, { message: "Authentication required. Please sign in." });

    const page = Number(url.searchParams.get("page") ?? 1);
    const limit = Number(url.searchParams.get("limit") ?? 6);
    const slice = (list) => list.slice((page - 1) * limit, page * limit);
    const paged = (list) => ({ blogs: slice(list), total: list.length, page, pages: Math.ceil(list.length / limit) });

    if (path === "/api/blogs/allblogs") return send(200, paged(live()));
    if (path === "/api/blogs/adminpublished")
      return send(200, paged(live().filter((a) => a.status === "ADMIN_PUBLISHED")));
    if (path === "/api/blogs/fetchallblogs") {
      const query = url.searchParams.get("search");
      const broad = url.searchParams.get("scope") === "all";
      const titlePattern = query && !broad ? new RegExp(query, "i") : null;
      const cat = url.searchParams.get("category")?.toLowerCase();
      const tag = url.searchParams.get("tag")?.toLowerCase();
      const found = live().filter(
        (a) =>
          (!broad || [a.title, a.category, ...a.tags].some(v => v.toLowerCase().includes(query.toLowerCase()))) &&
          (!titlePattern || titlePattern.test(a.title)) &&
          (!cat || a.category.toLowerCase() === cat) &&
          (!tag || a.tags.includes(tag)),
      );
      const p = paged(found);
      return send(200, { blogs: p.blogs, totalCount: p.total, currentPage: page, totalPages: p.pages });
    }
    if (path === "/api/blogs/categories") return send(200, { categories: ["Testing", "React.js"] });
    if (path === "/api/blogs/tags") return send(200, { tags: ["alpha"] });
    if (path === "/api/blogs/topviewedblogs") return send(200, live());
    if (path === "/api/blogs/sitemap")
      return send(200, live().map(({ slug, lastUpdatedAt }) => ({ slug, lastUpdatedAt })));
    if (path === "/api/blogs/authors/sitemap") return send(200, [{ userName: author.userName }]);
    if (path === "/api/community/sitemap") return send(200, [post]);
    if (path === "/api/community/communityposts") return send(200, { posts: [post], total: 1, page: 1, pages: 1 });
    if (path === "/api/community/post/a-question") return send(200, post);
    if (path === "/api/users/reward-program")
      return send(200, {
        ...money.publicProgram(money.resolve({})), publishingOpen: state.publishingOpen,
        invitation: { enabled: true, delaySeconds: 30, scrollPercent: 50, readPercent: 80, closeDays: 14, laterDays: 7, title: "Your knowledge is worth sharing.", text: "Share what you know.", ctaLabel: "Start Writing" },
      });
    if (path === "/api/reviews/approved") return send(200, { reviews: [], total: 0, pages: 0 });
    if (path === "/api/users/profile/testauthor")
      return send(200, {
        ...author, email: "t***@example.test", isVerified: true, followersCount: 0, followingCount: 0,
        isFollowing: false, blogs: live().slice(0, 6), blogsTotal: live().length, blogsPageSize: 12,
        createdAt: "2026-01-01T10:00:00.000Z",
      });
    if (/^\/api\/blogs\/\d+\/related$/.test(path)) return send(200, live());
    const detail = path.match(/^\/api\/blogs\/([^/]+)$/);
    if (detail) {
      const blog = live().find((a) => a.slug === detail[1]);
      if (blog) return send(200, { blog, alreadyLiked: false });
      // Any "merged-..." address stands for a blog that was folded into another one.
      const redirectTo = detail[1].startsWith("merged-") ? "published-3" : undefined;
      return send(404, { message: "Blog not found", redirectTo });
    }
    return send(404, { message: "Not found" });
  });

  return {
    state,
    start: () => new Promise((ok, fail) => server.once("error", fail).listen(STUB_PORT, "127.0.0.1", ok)),
    stop: () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }),
  };
}

/** Overrides every value from .env that could reach a real service. */
export const testEnv = {
  ...process.env,
  NEXT_PUBLIC_BACKEND_URL: STUB_URL,
  NEXT_PUBLIC_FRONTEND_URL: FRONTEND_URL,
  REVALIDATE_SECRET: "test-secret",
  MAINTENANCE_MODE: "false",
  GOOGLE_GENERATIVE_AI_API_KEY: "",
  NEXT_TELEMETRY_DISABLED: "1",
  VERCEL: "",
};
