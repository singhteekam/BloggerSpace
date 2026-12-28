import Link from "@/components/ui/link";
import { Logo } from "@/components/brand/logo";
import { footerNav } from "@/lib/constants/nav";
import { siteConfig } from "@/lib/constants/site";
import { VisitorBadge } from "./visitor-badge";

export function Footer() {
  return (
    <footer className="border-t border-border bg-muted/20">
      <div className="mx-auto max-w-6xl px-5 py-8 sm:px-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between md:gap-12">
          <div className="shrink-0">
            <Logo size={32} />
            <p className="mt-2 max-w-[34ch] text-sm leading-6 text-muted-foreground">Articles by Teekam Singh and community writers.</p>
          </div>
          <nav aria-label="Footer">
            <ul className="grid grid-cols-2 gap-x-6 sm:flex sm:flex-wrap md:justify-end">
              {footerNav.map((item) => (
                <li key={item.href}><Link href={item.href} className="inline-flex min-h-11 items-center text-sm text-muted-foreground transition-colors hover:text-foreground sm:min-h-9">{item.title}</Link></li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} {siteConfig.fullName}. All rights reserved.</p>
          <VisitorBadge />
        </div>
      </div>
    </footer>
  );
}
