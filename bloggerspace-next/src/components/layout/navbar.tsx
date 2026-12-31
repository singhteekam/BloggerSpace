"use client";

import { pendingInvite,rememberInvite } from "@/lib/auth/invitation";
import { useState, useEffect } from "react";
import Link from "@/components/ui/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, Pencil, LogOut, User } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/logo";
import { NavSearch } from "@/components/layout/nav-search";
import { ThemeMenu } from "@/components/layout/theme-menu";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTrigger,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { primaryNav, userMenuNav, reviewerMenuNav, adminMenuNav } from "@/lib/constants/nav";
import { UI } from "@/lib/constants/terms";
import { useAuth } from "@/contexts/auth-context";
import { mayLeaveDrafts } from "@/lib/drafts/local-drafts";
import { cn } from "@/lib/utils/cn";

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading, logout } = useAuth();

  const handleLogout = async () => {
    if (!(await mayLeaveDrafts(user?._id))) return;
    logout();
    toast.success("Signed out successfully.");
    router.push("/");
  };

  // Category navigation jumps to the topic index on the homepage.
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  const initials = user?.fullName
    ? user.fullName.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase()
    : "?";

  const normalizedRole = user?.role?.toLowerCase();
  // Reviewers retain full user writing privileges — only admin is excluded from /bloggerspace/newblog
  const isRegularUser = !user || normalizedRole !== "admin";

  const menuNav =
    normalizedRole === "reviewer"
      ? reviewerMenuNav
      : normalizedRole === "admin"
        ? adminMenuNav
        : userMenuNav;

  const roleLabel =
    normalizedRole === "reviewer" ? "Reviewer" : normalizedRole === "admin" ? "Admin" : null;

  return (
    <header
      data-site-header
      className="sticky top-0 z-50 w-full border-b border-border bg-background"
    >
      <div className="mx-auto flex h-15 max-w-6xl items-center gap-1 px-4 max-[360px]:px-2.5 sm:h-18 sm:px-6">
        {/* Logo */}
        <Link href="/" aria-label="Go to BloggerSpace home" className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Logo size={36} className="max-[359px]:[&>img]:hidden max-[400px]:gap-1.5 max-[400px]:[&>img]:size-8" />
        </Link>

        {/* Desktop nav links */}
        <nav className="ml-3 hidden h-full items-stretch gap-3 lg:flex xl:ml-9 xl:gap-7" aria-label="Primary">
          {primaryNav.slice(1).map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex items-center border-b-2 border-transparent pt-0.5 text-[0.9375rem] font-medium transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active && "border-primary text-primary",
                )}
              >
                {item.title}
              </Link>
            );
          })}
        </nav>

        {/* Right: theme + auth */}
        <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
          {pathname !== "/blogs" && <NavSearch key={`search-${pathname}`} />}
          <ThemeMenu className="max-sm:hidden" />

          {/* Desktop auth — hidden during hydration to prevent flash */}
          {!isLoading && (
            <div className="hidden items-center gap-2 lg:flex">
              {user ? (
                <>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary ring-2 ring-primary/20 transition-opacity hover:opacity-80"
                        aria-label="User menu"
                      >
                        {initials}
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-52">
                      <div className="px-2 py-1.5">
                        <p className="truncate text-sm font-medium">{user.fullName}</p>
                        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                        {roleLabel && (
                          <p className="mt-0.5 text-xs font-medium text-primary">{roleLabel}</p>
                        )}
                      </div>
                      <DropdownMenuSeparator />
                      {menuNav.map((item) => (
                        <DropdownMenuItem key={item.href} asChild>
                          <Link href={item.href} className="flex items-center gap-2">
                            {item.icon && <item.icon className="size-3.5" />}
                            {item.title}
                          </Link>
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={handleLogout}
                        className="text-destructive focus:text-destructive"
                      >
                        <LogOut className="size-3.5" />
                        Sign out
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : (
                <>
                  <Button asChild variant="ghost" size="sm" className="px-3 text-sm">
                    <Link href="/login">Sign In</Link>
                  </Button>
                </>
              )}
            </div>
          )}

          {/* A single writing action for every viewport. */}
          {!isLoading && isRegularUser && (
            <Button asChild size="sm" className="h-10 rounded-full px-3 text-sm lg:ml-1 lg:px-5">
              <Link href={user ? "/bloggerspace/newblog" : "/signup"} aria-label={UI.write}><Pencil className="size-3.5 max-[360px]:hidden" /><span className="lg:hidden">Write</span><span className="max-lg:hidden">{UI.write}</span></Link>
            </Button>
          )}

          {/* Mobile hamburger */}
          <Sheet key={`menu-${pathname}`}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="-mr-2 lg:hidden" aria-label="Open menu">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>

            <SheetContent side="right" className="flex w-72 flex-col overflow-hidden">
              <SheetTitle className="sr-only">Navigation menu</SheetTitle>

              <div className="mb-2 mt-1">
                <Logo size={32} />
              </div>

              <Separator />

              {/* User info strip */}
              {user && (
                <div className="mt-3 flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                    {initials}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{user.fullName}</p>
                    <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                    {roleLabel && (
                      <p className="text-xs font-medium text-primary">{roleLabel}</p>
                    )}
                  </div>
                </div>
              )}

              <nav className="mt-3 flex flex-1 flex-col gap-1 overflow-y-auto min-h-0" aria-label="Mobile navigation">
                {primaryNav.map((item) => (
                  <SheetClose asChild key={item.href}>
                    <Link
                      href={item.href}
                      className={cn(
                        "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-[0.9375rem] font-medium transition-colors",
                        isActive(item.href)
                          ? "bg-primary/10 text-primary"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {item.icon && <item.icon className="size-4 shrink-0" />}
                      {item.title}
                    </Link>
                  </SheetClose>
                ))}
                {user && (
                  <>
                    <Separator className="my-1" />
                    {menuNav.map((item) => (
                      <SheetClose asChild key={item.href}>
                        <Link
                          href={item.href}
                          className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          {item.icon && <item.icon className="size-4 shrink-0" />}
                          {item.title}
                        </Link>
                      </SheetClose>
                    ))}
                  </>
                )}
              </nav>

              <div className="mt-auto flex flex-col gap-2 pt-4">
                <Separator className="mb-1" />
                <div className="mb-1 flex items-center justify-between px-3 text-sm font-medium text-muted-foreground">Theme<ThemeToggle /></div>
                {user ? (
                  <Button variant="outline" className="w-full" onClick={handleLogout}>
                    <LogOut className="size-4" />
                    Sign out
                  </Button>
                ) : (
                  <>
                    <Button asChild variant="outline" className="w-full">
                      <Link href="/login">
                        <User className="size-4" />
                        Sign In
                      </Link>
                    </Button>
                    <Button asChild className="w-full"><Link href="/signup">Create account</Link></Button>
                  </>
                )}
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
      {user && user.role !== "Admin" && pathname !== "/gems" && <PendingInvitation />}
    </header>
  );
}

function PendingInvitation() {
  const [pending, setPending] = useState(false);
  useEffect(() => {
    try {
      if (pendingInvite()) {
        queueMicrotask(() => setPending(true));
      }
    } catch { /* Private browsing can block storage. */ }
  }, []);
  if (!pending) return null;
  return <div className="flex items-center justify-center gap-3 bg-primary/10 p-2 text-xs">
    <Link className="font-semibold underline" href="/gems#refer">Finish accepting your writer invitation</Link>
    <button onClick={() => {
      rememberInvite("");
      setPending(false);
    }}>Dismiss</button>
  </div>;
}
