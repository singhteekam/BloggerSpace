import Link from "@/components/ui/link";
import { Logo } from "@/components/brand/logo";
import { footerNav, socialLinks } from "@/lib/constants/nav";
import { siteConfig } from "@/lib/constants/site";
import { VisitorBadge } from "./visitor-badge";

const link = "inline-flex min-h-11 items-center text-sm text-muted-foreground transition-colors hover:text-foreground sm:min-h-9";

export function Footer() {
  return (
    <footer data-site-footer className="border-t border-border bg-muted/40">
      <div className="mx-auto max-w-6xl px-4 pb-7 pt-10 sm:px-6 sm:pt-12">
        <div className="grid gap-9 md:grid-cols-[minmax(0,1.3fr)_minmax(0,2fr)] md:gap-14">
          <div>
            <Logo size={36} />
            <p className="mt-3.5 max-w-[36ch] text-sm leading-6 text-muted-foreground">Practical guides, personal stories and fresh perspectives by Teekam Singh and community writers.</p>
            <ul className="mt-2 flex flex-wrap gap-x-5" aria-label="Teekam Singh elsewhere">
              {socialLinks.map((s) => <li key={s.href}><a href={s.href} target="_blank" rel="noopener noreferrer me" className={link}>{s.title}</a></li>)}
            </ul>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3">
            {footerNav.map((group) => (
              <div key={group.title}>
                <p className="text-sm font-semibold">{group.title}</p>
                <ul className="mt-1.5">
                  {group.items.map((item) => <li key={item.href}><Link href={item.href} className={link}>{item.title}</Link></li>)}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mt-9 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-xs text-muted-foreground">
          <p>© {new Date().getFullYear()} {siteConfig.fullName}. All rights reserved.</p>
          <VisitorBadge />
        </div>
      </div>
    </footer>
  );
}
