import Link from "@/components/ui/link";
import { Logo } from "@/components/brand/logo";
import { MailLink } from "@/components/ui/mail-link";
import { footerNav, socialLinks } from "@/lib/constants/nav";
import { siteConfig } from "@/lib/constants/site";
import { developer } from "@/lib/constants/developer";
import { VisitorBadge } from "./visitor-badge";

const link = "inline-flex min-h-11 items-center text-[0.9375rem] text-white/75 underline-offset-4 transition-colors hover:text-white hover:underline sm:min-h-9";

/** Always dark, in both themes: the page has a clear end. */
export function Footer() {
  return (
    <footer data-site-footer className="bg-(--ink) text-white dark:border-t dark:border-border">
      <div className="mx-auto max-w-6xl px-4 pb-7 pt-10 sm:px-6 sm:pt-14">
        <div className="grid gap-9 md:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] md:gap-16">
          <div>
            <Logo size={40} className="[&_*]:!text-white" />
            <p className="mt-5 max-w-[24ch] font-serif text-[1.375rem] font-medium leading-[1.3] tracking-[-0.01em]">Personal stories and practical guides on the subjects you care about.</p>
            <MailLink address={siteConfig.contactEmail} className={`${link} mt-3`} />
            {developer && (
              <ul className="mt-3 flex flex-wrap gap-x-5" aria-label={`${developer.name} elsewhere`}>
                {socialLinks.map((s) => <li key={s.href}><a href={s.href} target="_blank" rel="noopener noreferrer me" className={link}>{s.title}</a></li>)}
              </ul>
            )}
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3">
            {footerNav.map((group) => (
              <div key={group.title}>
                <p className="text-sm font-semibold text-(--accent)">{group.title}</p>
                <ul className="mt-1.5">
                  {group.items.map((item) => <li key={item.href}><Link href={item.href} className={link}>{item.title}</Link></li>)}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <div className="mt-9 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-5 text-[0.8125rem] text-white/70">
          <p>© {new Date().getFullYear()} {siteConfig.fullName}. All rights reserved.</p>
          <VisitorBadge />
        </div>
      </div>
    </footer>
  );
}
