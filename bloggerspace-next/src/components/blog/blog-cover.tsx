import { coverLook, type Tint } from "@/lib/blogs/look";
import { cn } from "@/lib/utils/cn";

/** A drawing from the one file that holds them all (public/brand/covers-2.svg). `whole`: never cropped; the colour fills the rest. */
export function Art({ art, tint, whole = false, className }: { art: string; tint: Tint; whole?: boolean; className?: string }) {
  return (
    <div aria-hidden="true" className={cn("cover", `tint-${tint}`, className)}>
      <svg viewBox="0 0 320 200" preserveAspectRatio={whole ? "xMidYMax meet" : "xMidYMid slice"}><use href={`/brand/covers-2.svg#${art}`} /></svg>
    </div>
  );
}

/** Our own drawing for a blog without a photo. */
export function BlogCover({ blog, whole, className }: { blog: { slug: string; title: string; category?: string }; whole?: boolean; className?: string }) {
  return <Art {...coverLook(blog)} whole={whole} className={className} />;
}

/** Larger illustrations for the rotating homepage. Fall back to the blog's normal cover. */
export function FeatureCover({ blog }: { blog: { title: string; slug: string; category: string } }) {
  const { art } = coverLook(blog);
  const shape = "aspect-[16/10] w-full rounded-2xl sm:aspect-[16/9] md:aspect-[16/11]";
  if (!["counter", "pagetree", "pipes"].includes(art)) return <BlogCover blog={blog} whole className={shape} />;
  return (
    <div aria-hidden="true" className={cn("cover dark:brightness-90", shape)}>
      <svg viewBox="0 0 640 440" preserveAspectRatio="xMidYMid slice">
        <use href={`/brand/feature-desk.svg#${art}`} />
      </svg>
    </div>
  );
}
