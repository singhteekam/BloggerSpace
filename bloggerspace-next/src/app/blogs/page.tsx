import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { FileText, Search } from "lucide-react";
import { BlogCard } from "@/components/blog/blog-card";
import { BlogSearch } from "@/components/blog/blog-search";
import { CategoryTiles } from "@/components/blog/category-tiles";
import { CategoryTabs } from "@/components/blog/category-tabs";
import { Pagination } from "@/components/blog/pagination";
import { summarise } from "@/lib/blogs/summary";
import {
  fetchBlogs,
  fetchFilteredBlogs,
  fetchDistinctCategories,
  fetchDistinctTags,
} from "@/lib/api/blogs";

// Search params make every URL unique — ISR would create a cache entry per
// query/tag/category combination. SSR is cheaper and gives always-fresh results.
export const dynamic = "force-dynamic";

type Search = { page?: string; category?: string; tag?: string; q?: string };
type Props = { searchParams: Promise<Search> };

/** "abc", "0", "1.5" → null: those addresses are not pages of this listing. */
function parsePage(value: string | undefined): number | null {
  if (value === undefined) return 1;
  return /^[1-9]\d{0,5}$/.test(value) ? Number(value) : null;
}

const splitList = (value?: string) => (value ? value.split(",").filter(Boolean) : []);

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { page: pageStr, category, tag, q } = await searchParams;
  const page = parsePage(pageStr) ?? 1;
  const isFiltered = Boolean(q?.trim() || category || tag);

  const params = new URLSearchParams({
    ...(q && { q }),
    ...(category && { category }),
    ...(tag && { tag }),
    ...(page > 1 && { page: String(page) }),
  }).toString();

  const base = pageMetadata({
    title: page > 1 ? `Browse Blogs – Page ${page}` : "Browse Blogs",
    description:
      "Browse blogs on BloggerSpace by Teekam Singh and its community of writers. Search, or filter by category and tag.",
    // Every page is its own canonical: pointing page 2 at page 1 hides the
    // blogs that are only linked from page 2.
    path: params ? `/blogs?${params}` : "/blogs",
  });

  // Search and filter views re-list the same blogs. They stay crawlable
  // (follow) so the blogs are found, but are not separate search results.
  return isFiltered ? { ...base, robots: { index: false, follow: true } } : base;
}

export default async function BlogsPage({ searchParams }: Props) {
  const { page: pageStr, category, tag, q } = await searchParams;
  const page = parsePage(pageStr);
  if (page === null) notFound();

  const selectedCategories = splitList(category);
  const selectedTags = splitList(tag);
  const search = q?.trim();

  // A failed listing request throws: an outage must not look like "no blogs".
  const [categories, tags, { blogs, total, pages: totalPages }] = await Promise.all([
    fetchDistinctCategories(),
    fetchDistinctTags(),
    search || selectedTags.length || selectedCategories.length
      ? fetchFilteredBlogs({
          search,
          tag: selectedTags.length ? selectedTags : undefined,
          category: selectedCategories.length ? selectedCategories : undefined,
          page,
        })
      : fetchBlogs(page),
  ]);

  if (blogs.length === 0) {
    // Past the last page, or a category/tag that no public blog uses.
    // An empty text search or filter combination is a normal answer, not a 404.
    const unknown = (selected: string[], known: string[]) =>
      known.length > 0 &&
      selected.some((s) => !known.some((k) => k.trim().toLowerCase() === s.trim().toLowerCase()));
    if (page > 1 || unknown(selectedCategories, categories) || unknown(selectedTags, tags)) notFound();
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-9 sm:px-6 sm:py-12">
      {/* Header */}
      <div className="mb-6">
        <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">
          Browse Blogs
        </h1>
        <p className="mt-2 text-muted-foreground">Guides, stories and ideas by Teekam Singh and community writers.</p>
      </div>

      {categories.length > 0 && (
        <section id="categories" aria-label="Categories" className="mb-8 scroll-mt-24">
          <CategoryTiles categories={categories.map((name) => ({ name }))} active={selectedCategories} />
        </section>
      )}

      {/* Filters */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <BlogSearch
          initialValue={q ?? ""}
          preservedParams={new URLSearchParams({ ...(category && { category }), ...(tag && { tag }) }).toString()}
        />
        <CategoryTabs
          categories={categories}
          tags={tags}
          defaultCategory={category ?? ""}
          defaultTag={tag ?? ""}
          currentSearch={q ?? ""}
        />
      </div>

      {/* Active filter banner */}
      {q && (total > 0 || blogs.length > 0) && (
        <div className="mb-5 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{total}</span>{" "}
            result{total !== 1 ? "s" : ""} for{" "}
            <span className="font-medium text-foreground">&ldquo;{q}&rdquo;</span>
            {totalPages > 1 && (
              <> &mdash; page <span className="font-medium text-foreground">{page}</span> of{" "}
              <span className="font-medium text-foreground">{totalPages}</span></>
            )}
          </p>
        </div>
      )}

      {(selectedCategories.length > 0 || selectedTags.length > 0) && (
        <div className="mb-5">
          <p className="text-sm text-muted-foreground">
            Showing blogs
            {selectedCategories.length > 0 && (
              <> in <span className="font-medium text-foreground">{selectedCategories.join(", ")}</span></>
            )}
            {selectedCategories.length > 0 && selectedTags.length > 0 && " · "}
            {selectedTags.length > 0 && (
              <>tagged <span className="font-medium text-foreground">{selectedTags.map((t) => `#${t}`).join(", ")}</span></>
            )}
            {total > 0 && <> — {total} blog{total !== 1 ? "s" : ""}</>}
          </p>
        </div>
      )}

      {/* Results */}
      {blogs.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {blogs.map((blog) => (
              <BlogCard key={String(blog._id)} blog={summarise(blog, { intro: 130 })} views />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-10">
              <Pagination
                page={page}
                totalPages={totalPages}
                basePath="/blogs"
                preservedParams={new URLSearchParams({ ...(q && { q }), ...(category && { category }), ...(tag && { tag }) }).toString()}
              />
            </div>
          )}
        </>
      ) : (
        <EmptyState query={q} categories={selectedCategories} tags={selectedTags} />
      )}
    </main>
  );
}

function EmptyState({
  query,
  categories,
  tags,
}: {
  query?: string;
  categories: string[];
  tags: string[];
}) {
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <FileText className="size-6" />
      </div>
      <h2 className="font-serif text-xl font-semibold">No blogs found</h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        {query
          ? `No results for "${query}". Try a different search term.`
          : tags.length
            ? `No published blogs tagged ${tags.map((t) => `"#${t}"`).join(", ")} yet.`
            : categories.length
              ? `No published blogs in ${categories.map((c) => `"${c}"`).join(", ")} yet.`
              : "No published blogs yet. Be the first to write one!"}
      </p>
    </div>
  );
}
