import {
  Atom, Braces, Briefcase, BookOpen, Camera, ChartLine, CloudUpload, Compass, Database, Dumbbell, Flame, GitBranch, GraduationCap, HeartHandshake, Leaf, Layers, MessagesSquare, Music,
  Palette, PenLine, Server, Smartphone, Utensils, type LucideIcon,
} from "lucide-react";

// How a category looks: a colour, an icon and a picture. It works for any subject, also for
// categories that nobody has written in yet. Colours are .tone-* in globals.css.

export type Tone = "indigo" | "sky" | "teal" | "green" | "amber" | "coral" | "rose" | "violet";
type Look = { tone: Tone; icon: LucideIcon; art: string };

const RULES: [RegExp, Look][] = [
  [/interview|career|job|hiring|resume/i, { tone: "coral", icon: Briefcase, art: "talk" }],
  [/react|preact/i, { tone: "sky", icon: Atom, art: "window" }],
  [/next\.?js|web|html|css|front/i, { tone: "violet", icon: Layers, art: "window" }],
  [/node|express|back.?end|api|server/i, { tone: "green", icon: Server, art: "code" }],
  [/mongo|sql|database|data(?! struct)/i, { tone: "teal", icon: Database, art: "data" }],
  [/javascript|typescript|python|java|c\+\+|programming/i, { tone: "amber", icon: Braces, art: "code" }],
  [/algorithm|structure|array|math/i, { tone: "indigo", icon: ChartLine, art: "bars" }],
  [/firebase|cloud|aws|azure|devops|docker/i, { tone: "coral", icon: CloudUpload, art: "cloud" }],
  [/\bgit/i, { tone: "rose", icon: GitBranch, art: "branch" }],
  [/mobile|android|ios|app/i, { tone: "sky", icon: Smartphone, art: "window" }],
  [/travel|place|adventure|trip/i, { tone: "teal", icon: Compass, art: "travel" }],
  [/food|cook|recipe/i, { tone: "coral", icon: Utensils, art: "food" }],
  [/health|fitness|yoga|sport/i, { tone: "green", icon: Dumbbell, art: "life" }],
  [/family|parent|relation|life|personal|motivat/i, { tone: "rose", icon: HeartHandshake, art: "life" }],
  [/educat|learn|study|book|litera|language/i, { tone: "indigo", icon: GraduationCap, art: "write" }],
  [/nature|environment|garden|farm/i, { tone: "green", icon: Leaf, art: "life" }],
  [/photo|film|movie/i, { tone: "violet", icon: Camera, art: "travel" }],
  [/music/i, { tone: "rose", icon: Music, art: "life" }],
  [/art|design|craft/i, { tone: "violet", icon: Palette, art: "write" }],
  [/cultur|histor|religio|spirit/i, { tone: "amber", icon: Flame, art: "travel" }],
  [/communit|social|opinion|news/i, { tone: "sky", icon: MessagesSquare, art: "talk" }],
  [/story|fiction|poem|poetry/i, { tone: "violet", icon: BookOpen, art: "write" }],
];
const OTHER: Look = { tone: "indigo", icon: PenLine, art: "write" };

export const categoryLook = (category = ""): Look => RULES.find(([re]) => re.test(category))?.[1] ?? OTHER;

// Many blogs share a category. Words of the title choose a closer picture, so a row does not look the same.
const TITLE: [RegExp, string][] = [
  [/kadane|sliding window|array|sort/i, "bars"], [/interview|scenario/i, "talk"], [/permission|login|session|private|presigned|secur|cors|sanitis/i, "lock"],
  [/canonical|twice|second|duplicate|again|old .*response|retry/i, "twice"], [/event loop|back|refresh|closure|abort|re-render/i, "loop"],
  [/load|memory|cpu|health|slow|throttle/i, "load"], [/index|pagination|record|mongodb|storage|cache|keep a draft/i, "data"],
  [/github|git\b|commit/i, "branch"], [/deploy|port\b/i, "cloud"], [/react|screen|page|tab|form/i, "window"],
];

function hash(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** Stable for one blog: the same picture on every page and every visit. */
export function coverLook(blog: { slug: string; title: string; category?: string }) {
  const look = categoryLook(blog.category);
  const art = look.art === "code" || look.art === "window" ? (TITLE.find(([re]) => re.test(blog.title))?.[1] ?? look.art) : look.art;
  return { tone: look.tone, art, pattern: hash(blog.slug) % 4 };
}
