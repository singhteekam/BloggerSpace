import { NextRequest, NextResponse } from "next/server";

// Maintenance mode is controlled by the MAINTENANCE_MODE environment variable
// (set it to "true" in your hosting/Vercel env to take the public site down).
// This is read at the edge with zero network/DB calls — no more polling the
// backend on every request.
function isMaintenanceMode(): boolean {
  return process.env.MAINTENANCE_MODE === "true";
}

// Private / non-content routes that must NOT appear in Google's index: the admin
// + reviewer panels, the logged-in user dashboard, token-gated/transient auth
// flow pages, and the maintenance screen. We emit an X-Robots-Tag header for
// these (works for every route, incl. client pages that can't export `robots`).
const NOINDEX_PREFIXES = [
  "/admin",
  "/reviewer",
  "/bloggerspace",
  "/login", // forms only, nothing to read
  "/signup",
  "/forgotpassword", // account utility screen, no content
  "/resetpassword", // needs a reset token in the URL
  "/verify-otp", // transient verification step
  "/reverify", // transient re-verification step
  "/auth-success", // transient OAuth landing/redirect
  "/maintenance",
];

function shouldNoindex(pathname: string): boolean {
  return NOINDEX_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

// Addresses that only scanners and an old copy of the site still ask for. They get a few bytes
// instead of a whole rendered "page not found". Everybody gets the same answer.
const PROBE = /^\/(?:config\.(?:js|json)$|wp-|wordpress\/|cgi-bin\/|\.git|\.env|_vercel\/|api\/users\/visitors$)/i;
const PROBE_FILE = /\.(?:php|asp|aspx|env|ini|sql|bak)$/i;
// Sections whose addresses are made from members' words, so a file-like ending proves nothing.
const HAS_SLUGS = /^\/(?:blogs|community|user|search)\//;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PROBE.test(pathname) || (PROBE_FILE.test(pathname) && !HAS_SLUGS.test(pathname))) {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
    });
  }
  const inMaintenance = isMaintenanceMode();

  // Decide the response (maintenance routing) first, then tag noindex routes.
  let response: NextResponse;

  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname === "/favicon.ico" ||
    // Crawler files must stay readable during maintenance: a redirected ads.txt
    // reads as a missing one.
    pathname === "/ads.txt" ||
    pathname === "/robots.txt" ||
    pathname === "/sitemap.xml"
  ) {
    // Admin panel + Next.js internals + API always pass (admins keep full access).
    response = NextResponse.next();
  } else if (pathname.startsWith("/maintenance")) {
    // Only reachable WHILE maintenance is on; otherwise redirect home.
    response = inMaintenance
      ? NextResponse.next()
      : NextResponse.redirect(new URL("/", request.url));
  } else if (inMaintenance) {
    // Everything else is blocked during maintenance.
    response = NextResponse.redirect(new URL("/maintenance", request.url));
  } else {
    response = NextResponse.next();
  }

  if (shouldNoindex(pathname)) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return response;
}

export const config = {
  // Run on all routes except static files and images
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
