import {
  Archive, BarChart3, Bookmark, BookOpenCheck, CalendarDays, CircleCheck, FileClock, Files, Flag, Gem, Gift, HeartPulse, History, Inbox, KeyRound, LayoutDashboard, Link2, ListChecks, Mail,
  MailCheck, MessageSquare, MessagesSquare, PenLine, PenTool, Settings, Sparkles, Star, UserRound, UserRoundCheck, Users, Wrench, type LucideIcon,
} from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon };
const studio = (tab: string, query = "") => `/admin/ai-editorial?tab=${tab}${query && `&${query}`}`;
export const adminNav: { label: string; items: Item[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/admin/analytics", label: "Visitors", icon: BarChart3 },
    ],
  },
  {
    label: "Content",
    items: [
      { href: studio("library"), label: "All blogs", icon: Files },
      { href: studio("library", "status=PUBLISHED"), label: "Published", icon: CircleCheck },
      { href: studio("library", "status=DRAFT"), label: "Drafts", icon: FileClock },
      { href: studio("library", "status=ARCHIVED"), label: "Archived", icon: Archive },
      { href: studio("library", "classification=IMPROVE"), label: "Needs improvement", icon: PenTool },
      { href: studio("library", "editorial=AUTHOR_APPROVAL_REQUIRED"), label: "Author confirmation", icon: UserRoundCheck },
      { href: "/admin/manage/blogs", label: "Member blogs", icon: Inbox },
      { href: "/admin/manage/adminblogs", label: "Admin blogs", icon: PenLine },
      { href: "/admin/savedblogs", label: "Saved blogs", icon: Bookmark },
    ],
  },
  {
    label: "Moderation",
    items: [
      { href: "/admin/moderation", label: "Unified inbox", icon: Inbox },
      { href: "/admin/moderation/community", label: "Community posts", icon: MessagesSquare },
      { href: "/admin/moderation/comments", label: "Comments and replies", icon: MessageSquare },
      { href: "/admin/moderation/reviews", label: "Website reviews", icon: Star },
      { href: "/admin/moderation/reported", label: "Reported content", icon: Flag },
      { href: "/admin/moderation/links", label: "Suspicious links", icon: Link2 },
    ],
  },
  {
    label: "Editorial",
    items: [
      { href: "/admin/ai-editorial", label: "AI Editorial Studio", icon: Sparkles },
      { href: studio("review"), label: "Review Center", icon: BookOpenCheck },
      { href: studio("planner"), label: "Publishing Planner", icon: CalendarDays },
      { href: studio("library", "flag=issues"), label: "Quality audit", icon: ListChecks },
      { href: studio("activity"), label: "Activity history", icon: History },
    ],
  },
  {
    label: "Management",
    items: [
      { href: "/admin/authors", label: "Authors", icon: PenTool },
      { href: "/admin/manage/team", label: "Team and members", icon: Users },
      { href: "/admin/gems", label: "Gems", icon: Gem },
      { href: "/admin/redemptions", label: "Redemptions", icon: Gift },
      { href: "/admin/email-activity", label: "Email activity", icon: MailCheck },
      { href: "/admin/newsletter", label: "Newsletter", icon: Mail },
      { href: "/admin/site-health", label: "Site health", icon: HeartPulse },
      { href: "/admin/manage/maintenance", label: "Maintenance", icon: Wrench },
      { href: "/admin/settings", label: "Settings", icon: Settings },
    ],
  },
];
export const accountNav: Item[] = [
  { href: "/admin/profile", label: "My profile", icon: UserRound },
  { href: "/admin/changepassword", label: "Change password", icon: KeyRound },
];

// How well a menu entry fits the address: 0 is no match, the highest fit is the open page.
function fit(href: string, pathname: string, params: URLSearchParams): number {
  const [path, query = ""] = href.split("?");
  if (pathname !== path && !pathname.startsWith(`${path}/`)) return 0;
  const wanted = [...new URLSearchParams(query)];
  return wanted.every(([k, v]) => params.get(k) === v) ? path.length + wanted.length * 100 : 0;
}
/** Older addresses that belong to a menu entry with another address. */
const HOME: Record<string, string> = { "/admin/reviews": "/admin/moderation/reviews", "/admin/manage/community": "/admin/moderation/community" };
export function activeItem(address: string, params = new URLSearchParams()): Item | undefined {
  const pathname = HOME[address] ?? address;
  let best: Item | undefined, top = 0;
  for (const g of adminNav) for (const i of g.items) { const f = fit(i.href, pathname, params); if (f > top) { top = f; best = i; } }
  return best;
}

// Pages below a menu entry, for the breadcrumb.
const CHILDREN: [RegExp, string][] = [
  [/^\/admin\/content-quality\/.+/, "Review"], [/^\/admin\/authors\/.+/, "Author"], [/^\/admin\/manage\/team\/.+/, "Member"],
];
const LOOSE: Record<string, string> = { "/admin/maintenance": "Maintenance mode", "/admin/adminblogs/write": "Write", "/admin/adminblogs/edit": "Edit admin blog", "/admin/blogs/edit": "Edit blog" };

export function breadcrumb(pathname: string): { label: string; href?: string }[] {
  const item = activeItem(pathname);
  if (item) {
    const child = CHILDREN.find(([re]) => re.test(pathname))?.[1];
    const group = adminNav.find((g) => g.items.includes(item))!;
    return [{ label: group.label }, { label: item.label, href: child ? item.href : undefined }, ...(child ? [{ label: child }] : [])];
  }
  const label = accountNav.find((i) => i.href === pathname)?.label ?? Object.entries(LOOSE).find(([p]) => pathname.startsWith(p))?.[1];
  return label ? [{ label }] : [];
}
