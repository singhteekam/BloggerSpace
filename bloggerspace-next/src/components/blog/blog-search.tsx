"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { UI } from "@/lib/constants/terms";
import { CategoryFilter } from "./category-tabs";

type Props = {
  query: string;
  titleOnly: boolean;
  topicSearch: boolean;
  categories: string[];
  tags: string[];
  selectedCategories: string[];
  selectedTags: string[];
};

export function BlogSearch({ query, titleOnly, topicSearch, categories, tags, selectedCategories, selectedTags }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [value, setValue] = useState(query);
  const [cats, setCats] = useState(selectedCategories);
  const [chosen, setChosen] = useState(selectedTags);
  function submit(q: string, category: string[], tag: string[]) {
    if (pending) return;
    const next = new URLSearchParams();
    if (q.trim()) next.set("q", q.trim());
    if (titleOnly && q.trim() && q.trim() === query) next.set("scope", "title");
    if (category.length) next.set("category", category.join(","));
    if (tag.length) next.set("tag", tag.join(","));
    const url = "/blogs" + (next.size ? "?" + next : "");
    if (url !== location.pathname + location.search) start(() => router.push(url));
  }
  // Replacing a suggested category must not leave it as an accidental title filter.
  const apply = () => {
    const replacingTopic = topicSearch && value.trim() === query && (cats.length || chosen.length);
    submit(replacingTopic ? "" : value, cats, chosen);
  };
  return (
    <form role="search" action="/blogs" aria-busy={pending}
      onSubmit={(e) => { e.preventDefault(); apply(); }}
      className="grid grid-cols-2 items-center gap-2.5 md:grid-cols-[minmax(0,1fr)_11rem_10rem_auto] lg:gap-3">
      <div className="flex h-11 min-w-0 items-center rounded-xl border border-input bg-background px-3.5 focus-within:ring-2 focus-within:ring-ring max-md:col-span-2">
        <Search className="mr-2.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input name="q" type="search" aria-label={UI.search} placeholder="Title or category" enterKeyHint="search"
          value={value} maxLength={100} onChange={(e) => setValue(e.target.value)}
          className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden" />
        {value && (
          <button type="button" aria-label="Clear search" className="-mr-3 grid size-10 place-items-center text-muted-foreground hover:text-foreground"
            onClick={() => { setValue(""); if (query) submit("", cats, chosen); }}>
            <X className="size-4" />
          </button>
        )}
      </div>
      <CategoryFilter kind="categories" options={categories} selected={cats} change={setCats} apply={apply} />
      <CategoryFilter kind="tags" options={tags} selected={chosen} change={setChosen} apply={apply} />
      <button type="submit" disabled={pending}
        className="h-11 rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-70 max-md:col-span-2 md:col-start-4">
        {pending ? "Searching…" : "Search"}
      </button>
    </form>
  );
}
