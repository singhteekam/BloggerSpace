import {
  BarChart3, Bookmark, CalendarDays, Files, Gem, Gift, HeartPulse, KeyRound, LayoutDashboard, Mail, MessageSquare, PenLine, PenTool, Settings, ShieldCheck,
  Sparkles, Star, UserRound, Users, Wrench, type LucideIcon,
} from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon };
export const adminNav: { label: string; items: Item[] }[] = [
  { label: "", items: [{ href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard }] },
  {
    label: "Editorial",
    items: [
      { href: "/admin/ai-editorial", label: "AI Editorial Studio", icon: Sparkles },
      { href: "/admin/content-quality", label: "Blog Library", icon: Files },
      { href: "/admin/publish", label: "Publishing Planner", icon: CalendarDays },
      { href: "/admin/authors", label: "Authors", icon: PenTool },
      { href: "/admin/site-health", label: "SEO and site health", icon: HeartPulse },
    ],
  },
  {
    label: "Submissions",
    items: [
      { href: "/admin/manage/blogs", label: "Member blogs", icon: ShieldCheck },
      { href: "/admin/manage/adminblogs", label: "Admin blogs", icon: PenLine },
      { href: "/admin/savedblogs", label: "Saved blogs", icon: Bookmark },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/admin/manage/team", label: "Team and members", icon: Users },
      { href: "/admin/manage/community", label: "Community", icon: MessageSquare },
      { href: "/admin/reviews", label: "Site reviews", icon: Star },
      { href: "/admin/gems", label: "Gems", icon: Gem },
      { href: "/admin/redemptions", label: "Redemptions", icon: Gift },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
      { href: "/admin/newsletter", label: "Newsletter", icon: Mail },
      { href: "/admin/manage/maintenance", label: "Maintenance", icon: Wrench },
      { href: "/admin/settings", label: "Settings", icon: Settings },
    ],
  },
];
export const accountNav: Item[] = [
  { href: "/admin/profile", label: "My profile", icon: UserRound },
  { href: "/admin/changepassword", label: "Change password", icon: KeyRound },
];

export const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

// Pages below a menu entry, for the breadcrumb.
const CHILDREN: [RegExp, string][] = [
  [/^\/admin\/content-quality\/.+/, "Review"], [/^\/admin\/authors\/.+/, "Author"], [/^\/admin\/manage\/team\/.+/, "Member"],
];
const LOOSE: Record<string, string> = { "/admin/maintenance": "Maintenance mode", "/admin/adminblogs/write": "Write", "/admin/adminblogs/edit": "Edit admin blog", "/admin/blogs/edit": "Edit blog" };

export function breadcrumb(pathname: string): { label: string; href?: string }[] {
  for (const g of adminNav) {
    const item = g.items.find((i) => isActive(pathname, i.href));
    if (!item) continue;
    const child = CHILDREN.find(([re]) => re.test(pathname))?.[1];
    return [...(g.label ? [{ label: g.label }] : []), { label: item.label, href: child ? item.href : undefined }, ...(child ? [{ label: child }] : [])];
  }
  const label = accountNav.find((i) => i.href === pathname)?.label ?? Object.entries(LOOSE).find(([p]) => pathname.startsWith(p))?.[1];
  return label ? [{ label }] : [];
}
