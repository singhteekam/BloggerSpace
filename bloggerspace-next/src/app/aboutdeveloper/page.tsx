import type { Metadata } from "next";
import { ProtectedImage } from "@/components/ui/protected-image";
import Link from "@/components/ui/link";
import { Mail, ExternalLink } from "lucide-react";
import { GitHubIcon, LinkedInIcon, XIcon } from "@/components/icons/brand-icons";
import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";
import { developer } from "@/lib/constants/developer";
import { pageMetadata } from "@/lib/seo/page-metadata";

export const metadata: Metadata = developer
  ? pageMetadata({
      title: `About the Developer — ${developer.name}`,
      description: `Meet ${developer.name}, the full-stack developer behind BloggerSpace. Background, skills, projects, and how to get in touch.`,
      path: "/aboutdeveloper",
    })
  : { robots: { index: false } };

const TECH_STACK = [
  "MongoDB", "Express.js", "React", "Node.js",
  "Next.js", "TypeScript", "Tailwind CSS", "REST APIs",
  "JWT Auth", "Firebase", "Git",
] as const;

const handleOf = (url: string) => url.split("/").pop() ?? "";

export default function AboutDeveloperPage() {
  // next.config.ts already sends visitors to /about while the developer is not shown.
  if (!developer) redirect("/about");

  const SOCIAL_LINKS = [
    { icon: GitHubIcon, label: "GitHub", href: developer.github, handle: handleOf(developer.github) },
    { icon: LinkedInIcon, label: "LinkedIn", href: developer.linkedin, handle: handleOf(developer.linkedin) },
    { icon: XIcon, label: "X (Twitter)", href: developer.x, handle: `@${handleOf(developer.x)}` },
    { icon: Mail, label: "Email", href: `mailto:${developer.email}`, handle: developer.email },
  ];

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="grid items-center gap-6 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-10 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-16">
        <ProtectedImage src="/brand/dev.jpeg" alt={developer.name} width={288} height={288} className="aspect-square w-32 rounded-lg object-cover sm:w-full" priority />
        <div>
          <h1 className="font-serif text-[2.25rem] font-semibold leading-[1.08] tracking-[-0.022em] sm:text-5xl">{developer.name}</h1>
          <p className="mt-2 font-semibold text-primary">Full-stack developer. Runs BloggerSpace.</p>
          <p className="mt-4 max-w-2xl text-pretty text-[1.0625rem] leading-7 text-muted-foreground">
            I&apos;m a full-stack developer from India, and I like building products that are
            fast, accessible, and useful. BloggerSpace started as a personal project to
            learn the MERN stack. It has since grown into a full platform on Next.js.
          </p>
          <Button asChild className="mt-6" variant="outline">
            <Link href={developer.url} target="_blank" rel="noopener noreferrer" aria-label={`${developer.name}'s portfolio`}>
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
