import type { Blog } from "@/types/blog";

/** A fresh selector per render. Reserve a blog immediately so even a repeated
 * entry in the same response cannot fill two slots. Never merge by title. */
export function selectOnce(exclude: string[] = []) {
  const shown = new Set(exclude);
  function take(list: Blog[], limit: number) {
    const picked: Blog[] = [];
    for (const blog of list) {
      if (picked.length >= limit) break;
      if (!blog.slug || shown.has(blog.slug)) continue;
      shown.add(blog.slug);
      picked.push(blog);
    }
    return picked;
  }
  return { take, shown };
}
