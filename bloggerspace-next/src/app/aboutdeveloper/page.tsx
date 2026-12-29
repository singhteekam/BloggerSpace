import type { Metadata } from "next";
import { ProtectedImage } from "@/components/ui/protected-image";
import Link from "@/components/ui/link";
import { Mail, ExternalLink } from "lucide-react";
import { GitHubIcon, LinkedInIcon, XIcon } from "@/components/icons/brand-icons";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/lib/constants/site";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = pageMetadata({
  title: "About the Developer — Teekam Singh",
  description: `Meet ${siteConfig.author.name}, the full-stack developer behind BloggerSpace. Background, skills, projects, and how to get in touch.`,
  path: "/aboutdeveloper",
});

const TECH_STACK = [
  "MongoDB", "Express.js", "React", "Node.js",
  "Next.js", "TypeScript", "Tailwind CSS", "REST APIs",
  "JWT Auth", "Firebase", "Git",
] as const;

const SOCIAL_LINKS = [
  {
    icon: GitHubIcon,
    label: "GitHub",
    href: "https://github.com/singhteekam",
    handle: "singhteekam",
  },
  {
    icon: LinkedInIcon,
    label: "LinkedIn",
    href: "https://linkedin.com/in/singhteekam",
    handle: "singhteekam",
  },
  {
    icon: XIcon,
    label: "X (Twitter)",
    href: "https://x.com/singhteekam",
    handle: "@singhteekam",
  },
  {
    icon: Mail,
    label: "Email",
    href: `mailto:${siteConfig.author.email}`,
    handle: siteConfig.author.email,
  },
] as const;

export default function AboutDeveloperPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="grid items-center gap-6 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-10 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-16">
        <ProtectedImage src="/brand/dev.jpeg" alt="Teekam Singh" width={288} height={288} className="aspect-square w-32 rounded-lg object-cover sm:w-full" priority />
        <div>
          <h1 className="font-serif text-[2.25rem] font-semibold leading-[1.08] tracking-[-0.022em] sm:text-5xl">{siteConfig.author.name}</h1>
          <p className="mt-2 font-semibold text-primary">Full-stack developer. Runs BloggerSpace.</p>
          <p className="mt-4 max-w-2xl text-pretty text-[1.0625rem] leading-7 text-muted-foreground">
            I&apos;m a full-stack developer from India, and I like building products that are
            fast, accessible, and useful. BloggerSpace started as a personal project to
            learn the MERN stack. It has since grown into a full platform on Next.js.
          </p>
          <Button asChild className="mt-6" variant="outline">
            <Link href={siteConfig.author.url} target="_blank" rel="noopener noreferrer" aria-label="Teekam Singh's portfolio">
              Personal website
              <ExternalLink className="size-3.5" />
            </Link>
          </Button>
        </div>
      </header>

      <section className="mt-10 grid gap-4 border-t border-border pt-8 sm:mt-14 sm:pt-10 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-16">
        <h2 className="font-serif text-2xl font-semibold tracking-[-0.015em]">Built with</h2>
        <p className="font-serif text-xl leading-9 text-foreground/85 sm:text-2xl sm:leading-10">{TECH_STACK.join(", ")}.</p>
      </section>

      <section className="mt-10 grid gap-4 border-t border-border pt-8 sm:mt-14 sm:pt-10 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-16">
        <h2 className="font-serif text-2xl font-semibold tracking-[-0.015em]">Get in touch</h2>
        <ul className="grid gap-x-12 sm:grid-cols-2">
          {SOCIAL_LINKS.map(({ icon: Icon, label, href, handle }) => (
            <li key={label} className="border-b border-border">
              <Link
                href={href}
                target={href.startsWith("mailto") ? undefined : "_blank"}
                rel="noopener noreferrer"
                className="group flex min-h-14 items-center gap-3 rounded py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="size-5 shrink-0 text-primary" />
                <span className="min-w-0">
                  <span className="block font-semibold underline-offset-4 group-hover:underline">{label}</span>
                  <span className="block truncate text-sm text-muted-foreground">{handle}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
