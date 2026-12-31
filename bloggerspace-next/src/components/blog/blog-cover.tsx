import { CoverPhoto } from "./cover-photo";
import { coverLook, spriteFor, isCoverPhoto, type CoverSubject, type Tint } from "@/lib/blogs/look";
import { cn } from "@/lib/utils/cn";

// Stable per subject. Never animate a member photo or fetch another image.
function motion(art:string) {
  let n=0;
  for(const ch of art)n=(n*31+ch.charCodeAt(0))%4;
  return ["rise","tilt","settle","slide"][n];
}

/** Only request the sprite used by this drawing. `whole`: never cropped; the colour fills the rest. */
export function Art({ art, tint, whole = false, className }: { art: string; tint: Tint; whole?: boolean; className?: string }) {
  return (
    <div aria-hidden="true" data-art-motion={motion(art)} className={cn("cover", `tint-${tint}`, className)}>
      <svg viewBox="0 0 320 200" preserveAspectRatio={whole ? "xMidYMax meet" : "xMidYMid slice"}><use href={`${spriteFor(art)}#${art}`} /></svg>
    </div>
  );
}

/** Our own drawing for a blog without a photo. */
export function BlogCover({ blog, whole, className }: { blog: CoverSubject; whole?: boolean; className?: string }) {
  const fallback = <Art {...coverLook(blog)} whole={whole} className={className} />;
  return isCoverPhoto(blog.cover) ? <CoverPhoto key={blog.cover} url={blog.cover} className={className} priority={whole}>{fallback}</CoverPhoto> : fallback;
}

/** Larger illustrations for the rotating homepage. Fall back to the blog's normal cover. */
export function FeatureCover({ blog }: { blog: CoverSubject }) {
  const { art } = coverLook(blog);
  const shape = "aspect-[16/10] w-full rounded-2xl sm:aspect-[16/9] md:aspect-[16/11]";
  if (blog.cover || !["counter", "pagetree", "pipes"].includes(art)) return <BlogCover blog={blog} whole className={shape} />;
  return (
    <div aria-hidden="true" data-art-motion={motion(art)} className={cn("cover dark:brightness-90", shape)}>
      <svg viewBox="0 0 640 440" preserveAspectRatio="xMidYMid slice">
        <use href={`/brand/feature-desk.svg#${art}`} />
      </svg>
    </div>
  );
}
