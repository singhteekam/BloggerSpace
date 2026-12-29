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
