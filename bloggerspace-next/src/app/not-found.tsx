import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Home, Mail, Search } from "lucide-react";
import { Art } from "@/components/blog/blog-cover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata: Metadata = {
  title: "Page not found",
  description: "This page does not exist or is no longer available.",
  // Next adds "noindex" itself; without this the layout's "index, follow" is sent too.
  robots: { index: false, follow: true },
};

const LINKS = [
  { href: "/blogs", title: "All Blogs", text: "Browse by category or tag" },
  { href: "/community", title: "Community", text: "Questions and discussions" },
  { href: "/guidelines", title: "Editorial guidelines", text: "How blogs are reviewed" },
  { href: "/about", title: "About BloggerSpace", text: "What this site is" },
];

export default function NotFound() {
  return (
    <main className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 sm:py-16 lg:grid-cols-2 lg:gap-16">
      <Art art="uturn" tint="sun" className="rounded-lg max-lg:max-w-xs" />
      <div>
      <h1 className="text-balance font-serif text-[2.25rem] font-semibold leading-[1.08] tracking-[-0.022em] sm:text-5xl">
        We couldn&apos;t find that page
      </h1>
      <p className="mt-4 max-w-md text-base leading-7 text-muted-foreground">
        The address may be mistyped, or the blog may no longer be available. Search for it, or
        pick up from one of the pages below.
      </p>

      {/* A plain GET form: works without JavaScript. */}
      <form action="/blogs" method="get" role="search" className="mt-6 flex w-full max-w-md gap-2">
        <Input name="q" type="search" required placeholder="Search blogs…" aria-label="Search blogs" />
        <Button type="submit">
          <Search className="size-4" />
          Search
        </Button>
      </form>

      <ul className="mt-7 grid gap-x-8 border-t border-border sm:grid-cols-2">
        {LINKS.map(({ href, title, text }) => (
          <li key={href} className="border-b border-border">
            <Link href={href} className="group block rounded py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="block font-serif text-lg font-semibold underline-offset-4 group-hover:underline">{title}</span>
              <span className="block text-sm text-muted-foreground">{text}</span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex flex-wrap gap-2">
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
      </div>
    </main>
  );
}
