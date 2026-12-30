import { formatDate } from "@/lib/utils/html";
import { articleAuthorName } from "@/lib/utils/json-ld";
import type { Blog } from "@/types/blog";

/** What a card needs to know about a blog. `minutes` is 0 and `intro` empty when the text was not read. */
export type BlogSummary = { id: string; cover?: string; slug: string; title: string; category: string; author: string; date: string; minutes: number; views: number; intro: string };

// An editorial short title for cards only. Keep the blog itself, metadata,
// URL, attribution and any later author revision intact.
function cardTitle(blog: Blog) {
  if (blog.slug === "interview-experience-tcs-entry-level-job-for-engineer-first-job-experience-100-genuine-feedback" &&
      blog.title.trim() === "Interview experience @ TCS || Entry Level Job for Engineer || First Job Experience || 100% Genuine Feedback") {
    return "My first TCS interview as an entry-level engineer";
  }
  return blog.title;
}

/** Everything except what comes from the packed text, so it also works in the browser. */
export const plainSummary = (blog: Blog): BlogSummary => ({
  id: String(blog._id), cover: blog.cover, slug: blog.slug, title: cardTitle(blog), category: blog.category, author: articleAuthorName(blog),
  date: formatDate(blog.createdAt || blog.lastUpdatedAt), minutes: 0, views: blog.blogViews ?? 0, intro: "",
});
