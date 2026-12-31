import { ImageResponse } from "next/og";
import { lookupBlog } from "@/lib/api/blogs";
import { readFileSync } from "fs";
import { join } from "path";
import { siteConfig, siteHost } from "@/lib/constants/site";
import { articleAuthorName } from "@/lib/utils/json-ld";

// Cache the generated card for 7 days (604800s). Without this, the uncached blog
// fetch makes the image DYNAMIC → it regenerates on every social/crawler fetch,
// burning Fast Origin Transfer. Editing a blog purges its route (incl. this image)
// on-demand, so shared cards stay correct.
// NOTE: Next 16 needs this to be a LITERAL — keep in sync with REVALIDATE.OG_IMAGE
// in lib/constants/revalidate.ts (reference table).
export const revalidate = 604800;
export const alt = "A blog on BloggerSpace";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The site's own logo, the same file as in the header.
function logoDataUri(): string {
  try {
    return `data:image/png;base64,${readFileSync(join(process.cwd(), "public/brand/logo128x128.png")).toString("base64")}`;
  } catch {
    return "";
  }
}

export default async function OgImage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { blog } = await lookupBlog(slug);
  const title = blog?.title ?? siteConfig.name;
  const author = blog ? articleAuthorName(blog) : siteConfig.name;
  const category = blog?.category ?? "";
  const logo = logoDataUri();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          padding: "60px",
          background: "linear-gradient(135deg, #0d2b2b 0%, #0b1a1a 100%)",
          fontFamily: "serif",
        }}
      >
        {/* Top brand row */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "12px",
            marginBottom: "auto",
          }}
        >
          {logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} width={60} height={60} alt="" />
          )}
          <span style={{ color: "#ffffff", fontSize: 28, fontWeight: 700 }}>
            {siteConfig.name}
          </span>
        </div>

        {/* Category badge */}
        {category && (
          <div
            style={{
              display: "flex",
              marginBottom: 20,
            }}
          >
            <span
              style={{
                background: "rgba(143,224,216,0.14)",
                border: "1px solid rgba(143,224,216,0.35)",
                color: "#8fe0d8",
                fontSize: 16,
                padding: "6px 16px",
                borderRadius: 999,
              }}
            >
              {category}
            </span>
          </div>
        )}

        {/* Title */}
        <div
          style={{
            fontSize: title.length > 60 ? 44 : 56,
            fontWeight: 700,
            color: "#E4E4E7",
            lineHeight: 1.15,
            letterSpacing: -1,
            maxWidth: 1000,
            marginBottom: 32,
          }}
        >
          {title}
        </div>

        {/* Author + site */}
        <div style={{ display: "flex", alignItems: "center", gap: 16, color: "#71717a", fontSize: 20 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              background: "#0b6e6a",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "white",
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            {author.slice(0, 2).toUpperCase()}
          </div>
          <span style={{ color: "#a1a1aa" }}>{author}</span>
          <span style={{ color: "#71807f" }}>·</span>
          <span style={{ color: "#f3b440" }}>{siteHost}</span>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
