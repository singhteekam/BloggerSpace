import { inflateSync } from "node:zlib";
import { htmlToText, readingMinutes } from "@/lib/utils/html";
import type { Blog } from "@/types/blog";
import { plainSummary, type BlogSummary } from "./plain-summary";

// Server only: it unpacks the stored text, so the browser gets a few finished words per blog.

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

/** Whole sentences from the opening, never a cut one. Nothing at all if the first is longer than `max`. */
export function opening(html: string, max: number): string {
  // Code, tables and headings make no sense as a teaser.
  const text = htmlToText(decode(html.replace(/<(pre|table|h[1-6])[\s>][\s\S]*?<\/\1>/g, " ")), 900).replace(/\s+([.,;:!?)])/g, "$1");
  let out = "";
  for (const [sentence] of text.matchAll(/[^.!?।]+(?:[.!?।]+(?=\s|$)|[.!?](?=\S)[^.!?।]*)+["”’)]*\s*/g)) {
    if ((out + sentence).trim().length > max) break;
    out += sentence;
  }
  return out.trim();
}

/** `note` is a summary written by hand. It wins over the opening of the text. */
export function summarise(blog: Blog, { intro = 0, note = "" }: { intro?: number; note?: string } = {}): BlogSummary {
  const html = unpack(blog.content);
  return { ...plainSummary(blog), minutes: readingMinutes(html), intro: note || (intro ? opening(html, intro) : "") };
}
