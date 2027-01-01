import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { pathParam } from "@/lib/api/public-fetch";
import { CACHE_TAGS } from "@/lib/constants/revalidate";

// On-demand ISR revalidation, called by the backend whenever content that lives
// on a cached page changes (publish, edit, archive, delete, profile update,
// review approval). Purges the affected pages so the next request from any user
// gets fresh data — instead of waiting for the 24h background revalidate.
// Secured by a shared secret so only our backend can trigger it.
//
//   slug     → the article page + its shared data + listings/sitemap data
//   slugs    → the same for several articles at once (bulk archive)
//   username → the public profile
//   paths    → exact extra paths
//   tags     → shared fetch data (see CACHE_TAGS); unknown tags are ignored
const CALLER_TAGS: readonly string[] = [CACHE_TAGS.BLOG_INDEX, CACHE_TAGS.BLOG_LISTS, CACHE_TAGS.PROGRAM];

export async function POST(req: Request) {
  const secret = req.headers.get("x-revalidate-secret");
  if (!process.env.REVALIDATE_SECRET || secret !== process.env.REVALIDATE_SECRET) {
    return NextResponse.json({ message: "Invalid token" }, { status: 401 });
  }

  let body: { slug?: string; slugs?: string[]; username?: string; paths?: string[]; tags?: string[] } = {};
  try {
    body = await req.json();
  } catch {
    /* empty body is fine */
  }

  const revalidated: string[] = [];
  const purge = (p: string) => {
    revalidatePath(p);
    revalidated.push(p);
  };
  // expire: 0 = the next request waits for fresh data. A stale-while-revalidate
  // profile would serve a removed article once more.
  const purgeTag = (t: string) => {
    revalidateTag(t, { expire: 0 });
    revalidated.push(`tag:${t}`);
  };

  const slugs = [body.slug, ...(Array.isArray(body.slugs) ? body.slugs.slice(0, 500) : [])].filter(
    (s): s is string => typeof s === "string" && s.length > 0,
  );
  for (const slug of new Set(slugs)) {
    purge(`/blogs/${slug}`);
    purgeTag(CACHE_TAGS.blog(pathParam(slug)));
  }
  if (slugs.length) purgeTag(CACHE_TAGS.BLOG_INDEX);
  if (body.username) purge(`/user/${body.username}`);
  if (Array.isArray(body.paths)) {
    // Callers pass exactly what's affected (e.g. "/" only when a count/listing
    // actually changes), so profile/follow actions don't needlessly churn home.
    for (const p of body.paths) {
      if (typeof p === "string" && p.startsWith("/")) purge(p);
    }
  }
  if (Array.isArray(body.tags)) {
    for (const t of body.tags) {
      if (CALLER_TAGS.includes(t)) purgeTag(t);
    }
  }

  return NextResponse.json({ revalidated, now: Date.now() });
}
