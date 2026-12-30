// The cover of a blog: one drawing (from a versioned SVG sprite) on one colour (.tint-* in globals.css).
// Words of the title choose a drawing, then the category, so every subject gets a fitting one.

export type Tint = "teal" | "sun" | "coral" | "sky" | "sage" | "sand" | "plum" | "ink";
type Look = [words: RegExp, art: string, tint: Tint];

const TITLE: Look[] = [
  [/form says|where did the record/i, "form", "sun"],
  [/kadane|sliding window/i, "bars", "teal"],
  [/interview experience/i, "interview", "coral"],
  [/duplicate a tab|sessionstorage/i, "tabs", "sky"],
  [/two github|wrong name on/i, "badges", "sand"],
  [/event loop/i, "wheel", "plum"],
  [/closure/i, "dolls", "sage"],
  [/who called/i, "phone", "sky"],
  [/hoisting/i, "crane", "sun"],
  [/\barrays?\b/i, "train", "sage"],
  [/keep a draft|browser storage/i, "shelf", "sand"],
  [/debug/i, "bug", "sage"],
  [/old api response|race condition/i, "planes", "sky"],
  [/permission|\broles?\b/i, "doors", "coral"],
  [/session after|login page/i, "ticket", "teal"],
  [/memory/i, "tank", "sky"],
  [/health check|heart/i, "heart", "coral"],
  [/queue/i, "belt", "sand"],
  [/\bindex(es)?\b/i, "drawers", "teal"],
  [/abort|cancel/i, "scissors", "sage"],
  [/comments? live|inside a post/i, "notes", "plum"],
  [/eaddrinuse|\bports?\b/i, "plugs", "sun"],
  [/cache/i, "fridge", "coral"],
  [/deploy|launch/i, "balloon", "sky"],
  [/retry|second order/i, "parcel", "sage"],
  [/usestate|state surprise|with a click/i, "counter", "teal"],
  [/errors get lost|leak/i, "pipes", "plum"],
  [/presses back|browser back/i, "uturn", "sun"],
  [/import and require|modules?\b/i, "puzzle", "sky"],
  [/saniti[sz]e|formatting/i, "funnel", "ink"],
  [/typing|re-?render/i, "keys", "sky"],
  [/presigned|private .*download|password/i, "keytag", "ink"],
  [/\bcors\b/i, "bridge", "sky"],
  [/debounce|throttle/i, "metronome", "coral"],
  [/invoice|twice/i, "receipts", "sage"],
  [/pagination|rows\b/i, "books", "sun"],
  [/canonical|inherit/i, "pagetree", "sand"],
  [/scenarios|quiz|questions/i, "cards", "ink"],
];

const CATEGORY: [words: RegExp, art: string][] = [
  [/interview|career|job|hiring|resume/i, "interview"],
  [/travel|place|adventure|trip|nature/i, "mountains"],
  [/food|cook|recipe/i, "bowl"],
  [/health|fitness|yoga|sport|life|garden|farm|environment|family|parent/i, "plant"],
  [/educat|learn|study|book|litera|language/i, "study"],
  [/photo|film|movie/i, "camera"],
  [/music|entertain/i, "vinyl"],
  [/communit|social|opinion|news|relation|motivat/i, "chat"],
  [/database|mongo|sql/i, "drawers"],
  [/firebase|cloud|aws|azure|devops|docker/i, "balloon"],
  [/algorithm|structure|math|financ|business/i, "bars"],
  [/code|script|java|python|react|next|node|web|program|software|git|tech|api|c\+\+/i, "terminal"],
];
export const TINTS: Tint[] = ["teal", "sun", "coral", "sky", "sage", "sand", "plum", "ink"];

function hash(s: string): number {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

export const ART = "form interview bars tabs badges wheel dolls phone crane train shelf bug planes doors ticket tank heart belt drawers scissors notes plugs fridge balloon parcel counter pipes uturn puzzle funnel keys keytag bridge metronome receipts books pagetree cards mountains bowl plant notebook terminal vinyl camera study chat".split(" ");
const isTopicArt = (art: string) => /^topic-(?:[1-9]|[1-9][0-9]|10[0-3])$/.test(art);
export const spriteFor = (art: string) => isTopicArt(art) ? "/brand/topics-1.svg" : "/brand/covers-2.svg";

export type CoverSubject = { slug: string; title: string; category?: string; cover?: string };

export function isCoverPhoto(value?: string): value is string {
  return !!value && value.length <= 320 && /^https:\/\/res\.cloudinary\.com\/[A-Za-z0-9_-]+\/image\/upload\/(?:v[0-9]+\/)?bloggerspace\/content\/[\w-]{1,128}\.(?:png|jpe?g|webp|avif|gif)$/.test(value);
}

/** Stable for one blog: the same cover on every page and every visit. */
export function coverLook(blog: CoverSubject): { art: string; tint: Tint } {
  if (typeof blog.cover === "string" && blog.cover) {
    const [art, tint] = blog.cover.split(":");
    if ((ART.includes(art) || isTopicArt(art)) && TINTS.includes(tint as Tint)) return { art, tint: tint as Tint };
  }
  const known = TITLE.find(([words]) => words.test(blog.title));
  if (known) return { art: known[1], tint: known[2] };
  return { art: CATEGORY.find(([words]) => words.test(blog.category ?? ""))?.[1] ?? "notebook", tint: TINTS[hash(blog.slug) % TINTS.length] };
}
