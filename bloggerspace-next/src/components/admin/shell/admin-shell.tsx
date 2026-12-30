"use client";

import { Fragment, Suspense, useState } from "react";
import Link from "@/components/ui/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, House, LogOut, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useAuth } from "@/contexts/auth-context";
import { useStored } from "@/hooks/use-stored";
import { mayLeaveDrafts } from "@/lib/drafts/local-drafts";
import { cn } from "@/lib/utils/cn";
import { accountNav, adminNav, activeItem, breadcrumb } from "./nav";

/** Sidebar, top bar and breadcrumb of every admin page. `data-admin` also switches the colours, see globals.css. */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useStored("bs-admin-sidebar", false);
  if (pathname === "/admin/login") return children;

  const crumbs = breadcrumb(pathname);

  return (
    <div data-admin className="flex min-h-dvh">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-card focus:px-3 focus:py-2 focus:text-sm focus:shadow">Skip to content</a>
      <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-card lg:flex", collapsed ? "w-16" : "w-56")}>
        <div className={cn("flex h-14 shrink-0 items-center border-b border-border", collapsed ? "justify-center" : "justify-between px-4")}>
          {!collapsed && <Link href="/" prefetch={false} aria-label="BloggerSpace homepage"><Logo size={28} /></Link>}
          <Button variant="ghost" size="icon" className="size-8 text-muted-foreground" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}</Button>
        </div>
        <Suspense><Menus pathname={pathname} collapsed={collapsed} /></Suspense>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header data-site-header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/95 px-3 backdrop-blur sm:px-5">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu"><Menu className="size-5" /></Button></SheetTrigger>
            <SheetContent side="left" className="flex w-72 max-w-[85vw] flex-col p-0" aria-describedby={undefined}>
              <SheetTitle className="flex h-14 shrink-0 items-center border-b border-border px-4"><Link href="/" prefetch={false} aria-label="BloggerSpace homepage" onClick={() => setOpen(false)}><Logo size={28} /></Link><span className="sr-only">Admin menu</span></SheetTitle>
              <Suspense><Menus pathname={pathname} onNavigate={() => setOpen(false)} /></Suspense>
            </SheetContent>
          </Sheet>
          <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
            <ol className="flex items-center gap-1.5 text-sm">
              {crumbs.map((c, i) => (
                <Fragment key={c.label}>
                  {i > 0 && <ChevronRight aria-hidden="true" className={cn("size-3.5 shrink-0 text-muted-foreground", i < crumbs.length - 1 && "hidden sm:block", i === 1 && crumbs.length === 2 && "hidden sm:block")} />}
                  <li className={cn("truncate", i < crumbs.length - 1 ? "text-muted-foreground" : "font-medium", i === 0 && crumbs.length > 1 && "hidden sm:block")} aria-current={i === crumbs.length - 1 ? "page" : undefined}>
                    {c.href ? <Link href={c.href} className="hover:text-foreground">{c.label}</Link> : c.label}
                  </li>
                </Fragment>
              ))}
            </ol>
          </nav>
          <Button asChild variant="ghost" size="sm" className="hidden gap-1.5 sm:inline-flex"><Link href="/" prefetch={false} aria-label="Open the public site" title="Open the public site"><House />Public site</Link></Button>
          <ThemeToggle />
          {user && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="Account menu" className="flex size-9 items-center justify-center rounded-full bg-primary/12 text-xs font-semibold text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {(user.fullName ?? "A").split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase()}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {accountNav.map((i) => <DropdownMenuItem key={i.href} asChild><Link href={i.href} className="flex items-center gap-2"><i.icon className="size-3.5" />{i.label}</Link></DropdownMenuItem>)}
                <DropdownMenuItem asChild className="sm:hidden"><Link href="/" prefetch={false} className="flex items-center gap-2"><House className="size-3.5" />Public site</Link></DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={async () => { if (!(await mayLeaveDrafts(user?._id))) return; logout(); router.push("/admin/login"); }}><LogOut className="size-3.5" />Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </header>
        <div id="admin-main" className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

const NONE: string[] = [];
function Menus({ pathname, collapsed = false, onNavigate }: { pathname: string; collapsed?: boolean; onNavigate?: () => void }) {
  const active = activeItem(pathname);
  // Each group remembers the admin’s choice, including the group of the open page.
  const [closed, setClosed] = useStored("bs-admin-groups-v2", NONE);
  return (
    <nav aria-label="Admin" className="flex-1 space-y-2 overflow-y-auto px-2 py-2">
      {adminNav.map((g) => {
        const shown = collapsed || !closed.includes(g.label);
        return (
          <div key={g.label}>
            {collapsed ? <hr className="mx-3 mb-2 border-border" /> : (
              <button type="button" aria-expanded={shown} onClick={() => setClosed(closed.includes(g.label) ? closed.filter((x) => x !== g.label) : [...closed, g.label])} className="mb-0.5 flex min-h-9 lg:min-h-7 w-full items-center justify-between rounded-lg px-3 text-[11px] font-semibold tracking-[0.08em] uppercase text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {g.label}<ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform", !shown && "-rotate-90")} />
              </button>
            )}
            {shown && (
              <ul className="space-y-px">
                {g.items.map((i) => (
                  <li key={i.href}>
                    <Link
                      href={i.href} onClick={onNavigate} aria-current={i === active ? "page" : undefined} title={collapsed ? i.label : undefined} prefetch={false}
                      className={cn("flex min-h-10 items-center gap-3 rounded-lg px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-[34px]", collapsed && "justify-center px-0", i === active ? "bg-primary/12 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
                    >
                      <i.icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className={collapsed ? "sr-only" : undefined}>{i.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}
