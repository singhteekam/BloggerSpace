import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pageMetadata } from "@/lib/seo/page-metadata";
import { selectOnce } from "@/lib/blogs/selection";
import Link from "@/components/ui/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/layout/page-header";
import { BlogCard } from "@/components/blog/blog-card";
import { BlogSearch } from "@/components/blog/blog-search";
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

type Search = { page?: string; category?: string; tag?: string; q?: string; scope?: string };
type Props = { searchParams: Promise<Search> };

/** "abc", "0", "1.5" → null: those addresses are not pages of this listing. */
function parsePage(value: string | undefined): number | null {
  if (value === undefined) return 1;
  return /^[1-9]\d{0,5}$/.test(value) ? Number(value) : null;
}

const splitList = (value?: string) => (value ? value.split(",").filter(Boolean) : []);

// Resolve only whole category names from the public catalogue. Never strip
// punctuation from free text (C, C++ and C# are different searches).
function findCategory(query: string, categories: string[]) {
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

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { page: pageStr, category, tag, q, scope } = await searchParams;
  const page = parsePage(pageStr) ?? 1;
  const isFiltered = Boolean(q?.trim() || category || tag);

  const params = new URLSearchParams({
    ...(q && { q }),
    ...(q && scope === "title" && { scope }),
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
  const { page: pageStr, category, tag, q, scope } = await searchParams;
  const page = parsePage(pageStr);
  if (page === null) notFound();

  const selectedCategories = splitList(category);
  const selectedTags = splitList(tag);
  const search = q?.trim();

  // Reuse the category list needed by the form. Make just one paginated
  // listing request, also when an exact topic has no literal title matches.
  const categoryList = fetchDistinctCategories();
  const topic = search && !selectedCategories.length && !selectedTags.length
    ? categoryList.then((names) => findCategory(search, names))
    : Promise.resolve(undefined);
  const titleOnly = scope === "title";
  const [categories, tags, match, { blogs, total, pages: totalPages }] = await Promise.all([
    categoryList,
    fetchDistinctTags(),
    topic,
    search || selectedTags.length || selectedCategories.length
      ? topic.then((name) => fetchFilteredBlogs(name && !titleOnly
          ? { category: name, page }
          : { search, tag: selectedTags, category: selectedCategories, page }))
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

  const filtered = Boolean(search || selectedCategories.length || selectedTags.length);
  return (
    <main className="mx-auto max-w-6xl px-4 pb-14 pt-7 sm:px-6 sm:pt-11">
      <header className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
        <h1 className="font-serif text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.75rem]">All Blogs</h1>
        <p className="text-sm text-muted-foreground" role="status">
          {total} {filtered ? total === 1 ? "result" : "results" : total === 1 ? "blog" : "blogs"}
          {totalPages > 1 && <> · Page {page} of {totalPages}</>}
        </p>
      </header>
      <section id="categories" aria-label="Search and filters" className="mb-7 mt-5 scroll-mt-24 rounded-2xl bg-muted p-3 sm:mb-9 sm:p-4">
        <BlogSearch
          key={JSON.stringify([page, category, tag, q, scope])}
          titleOnly={titleOnly}
          topicSearch={Boolean(match && !titleOnly)}
          categories={categories}
          tags={tags}
          selectedCategories={selectedCategories}
          selectedTags={selectedTags}
          query={search ?? ""}
        />
        {match && search ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-sm">
            <span className="wrap-anywhere text-muted-foreground">
              {titleOnly ? `Titles containing “${search}”` : `Showing the ${match} category`}
            </span>
            <Link href={`/blogs?${new URLSearchParams(titleOnly ? { q: search } : { q: search, scope: "title" })}`}
              prefetch={false} className="font-semibold text-primary underline underline-offset-4">
              {titleOnly ? `Browse ${match}` : "Search titles only"}
            </Link>
            <Link href="/blogs" className="ml-auto font-semibold text-primary underline underline-offset-4">Clear all</Link>
          </div>
        ) : filtered && blogs.length > 0 && (
          <div className="mt-3 flex items-start justify-between gap-3 px-1 text-sm">
            <span className="wrap-anywhere text-muted-foreground">
              {[search && `“${search}”`, ...selectedCategories, ...selectedTags.map((t) => "#" + t)].filter(Boolean).join(" · ")}
            </span>
            <Link href="/blogs" className="shrink-0 font-semibold text-primary underline underline-offset-4">Clear all</Link>
          </div>
        )}
      </section>

      {/* Results */}
      {blogs.length > 0 ? (
        <>
          <div className="grid grid-cols-1 gap-x-7 gap-y-5 sm:grid-cols-2 sm:gap-y-10 lg:grid-cols-3">
            {selectOnce().take(blogs, Infinity).map((blog) => (
              <BlogCard key={String(blog._id)} blog={summarise(blog, { intro: 145 })} views compact />
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-12">
              <Pagination
                page={page}
                totalPages={totalPages}
                basePath="/blogs"
                preservedParams={new URLSearchParams({ ...(q && { q }), ...(q && titleOnly && { scope: "title" }), ...(category && { category }), ...(tag && { tag }) }).toString()}
              />
            </div>
          )}
        </>
      ) : (
        <NoBlogs query={q} categories={selectedCategories} tags={selectedTags} />
      )}
    </main>
  );
}

function NoBlogs({
  query,
  categories,
  tags,
}: {
  query?: string;
  categories: string[];
  tags: string[];
}) {
  return (
    <EmptyState
      art="shelf"
      title="No blogs found"
      text={
        query
          ? `No results for "${query}". Try a different search term.`
          : tags.length
            ? `No published blogs tagged ${tags.map((t) => `"#${t}"`).join(", ")} yet.`
            : categories.length
              ? `No published blogs in ${categories.map((c) => `"${c}"`).join(", ")} yet.`
              : "No published blogs yet. Be the first to write one!"
      }
      action={<Button asChild variant="outline"><Link href="/blogs">View All Blogs</Link></Button>}
    />
  );
}
