import Link from "@/components/ui/link";
import {
  Atom, BookOpen, Braces, BriefcaseBusiness, CircleDot, Cloud, Database,
  GitBranch, Globe, Hexagon, Network, Compass, CookingPot, Camera, Leaf,
} from "lucide-react";

export type CategoryCount = { name: string; count?: number };

const symbols = new Map([
  ["react.js", Atom], ["next.js", CircleDot], ["node.js", Hexagon], ["javascript", Braces],
  ["mongodb", Database], ["firebase", Cloud], ["git", GitBranch], ["web development", Globe],
  ["data structures and algorithms", Network], ["interview experience", BriefcaseBusiness],
  ["travel", Compass], ["food", CookingPot], ["photography", Camera], ["lifestyle", Leaf],
]);

export function CategoryIndex({ categories }: { categories: CategoryCount[] }) {
  return (
    <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
      {categories.map(({ name, count }) => {
        const Icon = symbols.get(name.toLowerCase()) ?? BookOpen;
        return (
          <li key={name}>
            <Link
              prefetch={false}
              href={`/blogs?category=${encodeURIComponent(name)}`}
              aria-label={count === undefined ? undefined : `${name}, ${count} ${count === 1 ? "blog" : "blogs"}`}
              className="group flex h-full min-h-14 items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-2.5 text-sm font-semibold transition-colors hover:border-primary/50 hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring sm:gap-3 sm:px-3.5"
            >
              <Icon className="size-[1.125rem] shrink-0 text-primary" strokeWidth={1.8} aria-hidden="true" />
              <span className="min-w-0 wrap-anywhere leading-tight">{name}</span>
              {count !== undefined && <span aria-hidden="true" className="ml-auto text-xs font-medium tabular-nums text-muted-foreground">{count}</span>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
