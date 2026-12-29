import { formatDate } from "@/lib/utils/html";
import { articleAuthorName } from "@/lib/utils/json-ld";
import type { Blog } from "@/types/blog";

/** What a card needs to know about a blog. `minutes` is 0 and `intro` empty when the text was not read. */
export type BlogSummary = { id: string; slug: string; title: string; category: string; author: string; date: string; minutes: number; views: number; intro: string };

/** Everything except what comes from the packed text, so it also works in the browser. */
export const plainSummary = (blog: Blog): BlogSummary => ({
  id: String(blog._id), slug: blog.slug, title: blog.title, category: blog.category, author: articleAuthorName(blog),
  date: formatDate(blog.createdAt || blog.lastUpdatedAt), minutes: 0, views: blog.blogViews ?? 0, intro: "",
});
