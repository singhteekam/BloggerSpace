import { ImageResponse } from "next/og";
import { readFileSync } from "fs";
import { join } from "path";
import { siteConfig, siteHost } from "@/lib/constants/site";
import { developer } from "@/lib/constants/developer";

// Branded social-share card (Open Graph + Twitter) for the homepage and every
// route that doesn't define its own. Rendered at 1200×630 — the size WhatsApp,
// LinkedIn, X, Facebook, etc. expect for a rich link preview. Embeds the real
// brand logo (read from /public at build/request time) rather than a placeholder.
export const alt = siteConfig.fullName;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

function logoDataUri(): string {
  try {
    const bytes = readFileSync(join(process.cwd(), "public/brand/logo128x128.png"));
    return `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    return "";
  }
}

export default function OgImage() {
  const logo = logoDataUri();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px",
          background: "#0d2b2b",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        {/* Brand row — real logo + name */}
        <div style={{ display: "flex", alignItems: "center", gap: "22px" }}>
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} width={84} height={84} alt="" style={{ borderRadius: "20px" }} />
          ) : (
            <div
              style={{
                width: "84px",
                height: "84px",
                borderRadius: "20px",
                background: "#0b6e6a",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "44px",
                fontWeight: 800,
              }}
            >
              BS
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: developer ? "38px" : "46px", fontWeight: 700 }}>{siteConfig.name}</span>
            {developer && <span style={{ fontSize: "22px", color: "#9fd6d1" }}>by {developer.name}</span>}
          </div>
        </div>

        {/* Headline */}
        <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
          <div style={{ fontSize: "64px", fontWeight: 800, lineHeight: 1.1, maxWidth: "1000px" }}>
            {siteConfig.tagline}
          </div>
          <div style={{ fontSize: "28px", color: "#cfe0dd", lineHeight: 1.4, maxWidth: "980px" }}>
            Share what you&apos;ve learned, where you&apos;ve been, or how you solved a problem. Write
            about any subject you know well.
          </div>
        </div>

        {/* Footer URL */}
        <div style={{ display: "flex", alignItems: "center", fontSize: "27px", color: "#f3b440" }}>
          {siteHost}
        </div>
      </div>
    ),
    size,
  );
}
