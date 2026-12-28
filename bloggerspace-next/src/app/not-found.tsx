import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { BookOpen, Compass, Home, Info, Mail, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata: Metadata = {
  title: "Page not found",
  description: "This page does not exist or is no longer available.",
  // Next adds "noindex" itself; without this the layout's "index, follow" is sent too.
  robots: { index: false, follow: true },
};

const LINKS = [
  { href: "/blogs", title: "All articles", text: "Browse by category or tag", icon: Compass },
  { href: "/community", title: "Community", text: "Questions and discussions", icon: Users },
  { href: "/guidelines", title: "Editorial guidelines", text: "How articles are reviewed", icon: BookOpen },
  { href: "/about", title: "About BloggerSpace", text: "What this site is", icon: Info },
];

export default function NotFound() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col items-center gap-6 px-6 py-20 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.3em] text-muted-foreground">
        Error 404
      </p>
      <h1 className="font-serif text-4xl font-semibold tracking-tight sm:text-5xl">
        We couldn&apos;t find that page
      </h1>
      <p className="max-w-md text-sm leading-6 text-muted-foreground">
        The address may be mistyped, or the article may no longer be available. Search for it, or
        pick up from one of the pages below.
      </p>

      {/* A plain GET form: works without JavaScript. */}
      <form action="/blogs" method="get" role="search" className="flex w-full max-w-md gap-2">
        <Input name="q" type="search" required placeholder="Search articles…" aria-label="Search articles" />
        <Button type="submit">
          <Search className="size-4" />
          Search
        </Button>
      </form>

      <ul className="grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2">
        {LINKS.map(({ href, title, text, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="flex h-full items-start gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/50"
            >
              <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>
                <span className="block text-sm font-medium text-foreground">{title}</span>
                <span className="block text-xs text-muted-foreground">{text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button asChild variant="outline">
          <Link href="/">
            <Home className="size-4" />
            Home
          </Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href="/contact">
            <Mail className="size-4" />
            Report a broken link
          </Link>
        </Button>
      </div>
    </main>
  );
}
