import { developer } from "./developer";
import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Home,
  LayoutGrid,
  Info,
  Users,
  Bookmark,
  User as UserIcon,
  Settings,
  Lock,
  LayoutDashboard,
  ShieldCheck,
  Mail,
  Gift,
  MessageSquare,
  BarChart2,
  Wrench,
  ListChecks,
  Sparkles,
} from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon?: LucideIcon;
  description?: string;
};

export const primaryNav: NavItem[] = [
  { title: "Home", href: "/", icon: Home },
  { title: "Blogs", href: "/blogs", icon: BookOpen },
  { title: "Categories", href: "/#categories", icon: LayoutGrid },
  { title: "Community", href: "/community", icon: Users },
  { title: "Earn", href: "/gems", icon: Gift },
  { title: "About", href: "/about", icon: Info },
];

/** Regular user dropdown items */
export const userMenuNav: NavItem[] = [
  { title: "My Profile", href: "/bloggerspace/profile", icon: UserIcon },
  { title: "Refer & Earn", href: "/gems#refer", icon: Gift },
  { title: "My Blogs", href: "/bloggerspace/myblogs", icon: BookOpen },
  { title: "My Submissions", href: "/bloggerspace/submissions", icon: MessageSquare },
  { title: "Saved Blogs", href: "/bloggerspace/saved", icon: Bookmark },
  { title: "Settings", href: "/bloggerspace/settings", icon: Settings },
  { title: "Change Password", href: "/bloggerspace/security", icon: Lock },
];

/** Reviewer dropdown items */
// A reviewer is just a regular user + the review dashboard, so every link below the
// dashboard points to the standard user pages (no separate reviewer profile/settings).
export const reviewerMenuNav: NavItem[] = [
  { title: "Dashboard", href: "/reviewer/dashboard", icon: LayoutDashboard },
  { title: "My Profile", href: "/bloggerspace/profile", icon: UserIcon },
  { title: "Refer & Earn", href: "/gems#refer", icon: Gift },
  { title: "My Blogs", href: "/bloggerspace/myblogs", icon: BookOpen },
  { title: "My Submissions", href: "/bloggerspace/submissions", icon: MessageSquare },
  { title: "Settings", href: "/bloggerspace/settings", icon: Settings },
  { title: "Change Password", href: "/bloggerspace/security", icon: Lock },
];

/** Admin dropdown items */
export const adminMenuNav: NavItem[] = [
  { title: "Admin Panel", href: "/admin/dashboard", icon: ShieldCheck },
  { title: "AI Editorial Studio", href: "/admin/ai-editorial", icon: Sparkles },
  { title: "Blog Library", href: "/admin/content-quality", icon: ListChecks },
  { title: "Analytics",   href: "/admin/analytics",  icon: BarChart2 },
  { title: "Redemptions", href: "/admin/redemptions", icon: Gift },
  { title: "Moderation", href: "/admin/moderation", icon: MessageSquare },
  { title: "Newsletter", href: "/admin/newsletter", icon: Mail },
  { title: "Saved Blogs", href: "/admin/savedblogs", icon: Bookmark },
  { title: "My Profile", href: "/admin/profile", icon: UserIcon },
  { title: "Maintenance", href: "/admin/maintenance", icon: Wrench },
  { title: "Settings", href: "/admin/settings", icon: Settings },
  { title: "Change Password", href: "/admin/changepassword", icon: Lock },
];

export const footerNav: { title: string; items: { title: string; href: string }[] }[] = [
  { title: "Read", items: [{ title: "Blogs", href: "/blogs" }, { title: "Categories", href: "/#categories" }, { title: "Community", href: "/community" }] },
  { title: "About", items: [{ title: "About", href: "/about" }, ...(developer ? [{ title: "Who runs the site", href: "/aboutdeveloper" }] : []), { title: "Contact", href: "/contact" }, { title: "Earn by writing", href: "/gems" }, { title: "Refer & Earn", href: "/gems#refer" }] },
  { title: "Policies", items: [{ title: "Editorial Guidelines", href: "/guidelines" }, { title: "AI policy", href: "/guidelines#ai-policy" }, { title: "Privacy Policy", href: "/privacypolicy" }, { title: "Terms and Conditions", href: "/termsandconditions" }] },
];

/** The same profiles as on /aboutdeveloper. Empty while the developer is not shown. */
export const socialLinks = developer
  ? [
      { title: "GitHub", href: developer.github },
      { title: "LinkedIn", href: developer.linkedin },
      { title: "X", href: developer.x },
    ]
  : [];
