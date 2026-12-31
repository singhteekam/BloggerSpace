import {
  BarChart3, Bookmark, Gem, Gift, HeartPulse, Inbox, KeyRound, LayoutDashboard, Link2,
  MailCheck, Mail, PenLine, PenTool, Settings, Sparkles, UserRound, Users, Wrench, FileCheck2,
  type LucideIcon,
} from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon };

// One destination per workspace. Status, risk and content type are local filters.
export const adminNav: { label: string; items: Item[] }[] = [
  { label: "Overview", items: [
    { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/admin/analytics", label: "Analytics", icon: BarChart3 },
    { href: "/admin/moderation", label: "Review inbox", icon: Inbox },
  ] },
  { label: "Publishing", items: [
    { href: "/admin/ai-editorial", label: "Editorial Studio", icon: Sparkles },
    { href: "/admin/manage/blogs", label: "Member submissions", icon: FileCheck2 },
    { href: "/admin/manage/adminblogs", label: "Admin blogs", icon: PenLine },
    { href: "/admin/savedblogs", label: "Saved blogs", icon: Bookmark },
  ] },
  { label: "People & rewards", items: [
    { href: "/admin/authors", label: "Authors", icon: PenTool },
    { href: "/admin/manage/team", label: "Team and members", icon: Users },
    { href: "/admin/gems", label: "Gems & referrals", icon: Gem },
    { href: "/admin/redemptions", label: "Redemptions", icon: Gift },
  ] },
  { label: "Growth", items: [
    { href: "/admin/affiliates", label: "Affiliates", icon: Link2 },
    { href: "/admin/newsletter", label: "Newsletter", icon: Mail },
    { href: "/admin/email-activity", label: "Email activity", icon: MailCheck },
  ] },
  { label: "System", items: [
    { href: "/admin/site-health", label: "Site health", icon: HeartPulse },
    { href: "/admin/maintenance", label: "Maintenance", icon: Wrench },
    { href: "/admin/settings", label: "Settings", icon: Settings },
  ] },
];
export const accountNav: Item[] = [
  { href: "/admin/profile", label: "My profile", icon: UserRound },
  { href: "/admin/changepassword", label: "Change password", icon: KeyRound },
];

const children: [string, string, string][] = [
  ["/admin/reviews", "/admin/moderation", "All site reviews"],
  ["/admin/manage/community", "/admin/moderation", "All discussions"],
  ["/admin/content-quality", "/admin/ai-editorial", "Blog review"],
  ["/admin/publish", "/admin/ai-editorial", "Publishing planner"],
  ["/admin/manage/maintenance", "/admin/maintenance", "Reviewer migration"],
  ["/admin/adminblogs/write", "/admin/manage/adminblogs", "Write"],
  ["/admin/adminblogs/edit", "/admin/manage/adminblogs", "Edit"],
  ["/admin/blogs/edit", "/admin/manage/blogs", "Edit"],
];
const matches = (path: string, base: string) => path === base || path.startsWith(base + "/");
const parent = (path: string) => children.find(([prefix]) => matches(path, prefix));
export function activeItem(path: string) {
  const address = parent(path)?.[1] ?? path;
  return adminNav.flatMap(g => g.items).find(i => matches(address, i.href));
}
export function breadcrumb(path: string): { label: string; href?: string }[] {
  const item = activeItem(path);
  if (!item) {
    const account = accountNav.find(i => i.href === path);
    return account ? [{ label: account.label }] : [];
  }
  const child = parent(path)?.[2] ?? (path.startsWith("/admin/authors/") ? "Author" :
    path.startsWith("/admin/manage/team/") ? "Member" : "");
  const group = adminNav.find(g => g.items.includes(item))!;
  return [{ label: group.label }, { label: item.label, href: child ? item.href : undefined }, ...(child ? [{ label: child }] : [])];
}
