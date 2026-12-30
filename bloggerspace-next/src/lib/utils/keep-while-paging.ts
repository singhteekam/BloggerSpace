import { hashKey, type QueryKey } from "@tanstack/react-query";

/**
 * While turning a page the old rows stay, dimmed. Another filter or search starts empty, so rows
 * of one question are never shown under another. `pageAt`: where the page number sits in the key.
 */
export function keepWhilePaging(key: QueryKey, pageAt: number) {
  const without = (k: QueryKey) => hashKey(k.filter((_, i) => i !== pageAt));
  const wanted = without(key);
  return <T,>(previous: T | undefined, query?: { queryKey: QueryKey }): T | undefined =>
    query && without(query.queryKey) === wanted ? previous : undefined;
}
