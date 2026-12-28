import { inflateSync } from "node:zlib";
import { formatDate, htmlToText, readingMinutes } from "@/lib/utils/html";
import { articleAuthorName } from "@/lib/utils/json-ld";
import type { Blog } from "@/types/blog";

// Server only: it unpacks article text, so the browser gets a few finished words per article.

/** What a list needs to know about an article. */
export type ArticleSummary = { id: string; slug: string; title: string; category: string; author: string; date: string; minutes: number; views: number; excerpt: string };

/** List endpoints send the text packed (zlib, base64). Anything unreadable becomes "". */
function unpack(content: string): string {
  if (!content || content.includes("<")) return content ?? "";
  try {
    return inflateSync(Buffer.from(content, "base64")).toString("utf8");
  } catch {
    return "";
  }
}

const ENTITY: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…" };
const decode = (s: string) => s.replace(/&(?:#(\d+)|([a-z]+));/gi, (all, dec, name) => (dec ? String.fromCodePoint(Number(dec)) : (ENTITY[String(name).toLowerCase()] ?? all)));

export function summarise(blog: Blog, excerptLength = 0): ArticleSummary {
  const html = unpack(blog.content);
  // Code, tables and headings make no sense as a teaser.
  const text = excerptLength ? htmlToText(decode(html.replace(/<(pre|table|h[1-6])[\s>][\s\S]*?<\/\1>/g, " ")), 800).replace(/\s+([.,;:!?)])/g, "$1") : "";
  return {
    id: String(blog._id), slug: blog.slug, title: blog.title, category: blog.category, author: articleAuthorName(blog),
    date: formatDate(blog.createdAt || blog.lastUpdatedAt), minutes: readingMinutes(html), views: blog.blogViews ?? 0,
    excerpt: text.length > excerptLength ? `${text.slice(0, text.lastIndexOf(" ", excerptLength)).replace(/[\s,;:.]+$/, "")}…` : text,
  };
}
