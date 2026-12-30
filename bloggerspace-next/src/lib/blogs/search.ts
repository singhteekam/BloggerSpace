export type SearchRow = { slug: string; title: string; category: string; tags: string[]; cover?: string };
export type Catalogue = { rows: SearchRow[]; truncated: boolean };

// Resolve only whole category names from the public catalogue. Never strip
// punctuation from free text (C, C++ and C# are different searches).
export function findCategory(query: string, categories: string[]) {
  const key = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
  const term = key(query);
  return categories.find((name) => key(name) === term) ??
    categories.find((name) => {
      const category = key(name);
      if (!category.endsWith(".js")) return false;
      const base = category.slice(0, -3);
      return term === base + "js" || term === base + " js" || term === base;
    });
}

export function suggest(rows: SearchRow[], term: string, cats: string[], tags: string[], titleOnly: boolean) {
  const query = term.trim().toLowerCase();
  const selected = cats.length || tags.length;
  const category = !selected && !titleOnly ? findCategory(query, [...new Set(rows.map(r => r.category))]) : undefined;
  const hits = rows.filter(row => {
    if (category) return row.category === category;
    if (selected && !cats.includes(row.category) && !row.tags.some(t => tags.includes(t))) return false;
    return row.title.toLowerCase().includes(query) ||
      (!titleOnly && [row.category, ...row.tags].some(t => t.toLowerCase().includes(query)));
  });
  return { category, hits };
}
