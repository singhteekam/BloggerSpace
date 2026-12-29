import { cn } from "@/lib/utils/cn";
import { coverLook } from "@/lib/blogs/look";

/** Our own drawing for a blog without a photo. One small file (public/brand/covers.svg) holds all of them. */
export function BlogCover({ blog, className }: { blog: { slug: string; title: string; category?: string }; className?: string }) {
  const { tone, art, pattern } = coverLook(blog);
  return (
    <div aria-hidden="true" className={cn("cover", `tone-${tone}`, `cover-${pattern}`, className)}>
      <svg viewBox="0 0 160 100" className="cover-art"><use href={`/brand/covers.svg#${art}`} /></svg>
    </div>
  );
}
