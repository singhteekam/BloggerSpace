import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { env } from "@/lib/env";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const MAX_SIZE_MB = 10;
const PER_WINDOW = 40;
const WINDOW_MS = 10 * 60_000;

const no = (status: number, error: string) => NextResponse.json({ error }, { status });

// Sessions that were checked a moment ago, with how many pictures they sent. Per instance.
const sessions = new Map<string, { until: number; used: number }>();

/** Only signed-in members and admins may upload. The backend decides, this app has no key for tokens. */
async function mayUpload(req: NextRequest): Promise<"yes" | "no" | "later"> {
  const header = req.headers.get("authorization") ?? "";
  if (!/^Bearer \S+$/.test(header)) return "no";
  const id = createHash("sha256").update(header).digest("hex");
  const known = sessions.get(id);
  if (known && known.until > Date.now()) return ++known.used > PER_WINDOW ? "later" : "yes";
  const res = await fetch(`${env.NEXT_PUBLIC_BACKEND_URL}/api/users/session`, { headers: { authorization: header }, cache: "no-store" });
  if (!res.ok) return "no";
  if (sessions.size > 500) sessions.clear();
  sessions.set(id, { until: Date.now() + WINDOW_MS, used: 1 });
  return "yes";
}

/** Looks at the first bytes. The name and the type that the browser sends can say anything. */
function isPicture(b: Buffer): boolean {
  const ascii = (from: number, to: number) => b.toString("latin1", from, to);
  return ascii(1, 4) === "PNG" || (b[0] === 0xff && b[1] === 0xd8) || ascii(0, 4) === "GIF8" || (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") || /^ftypavi[fs]/.test(ascii(4, 12));
}

export async function POST(req: NextRequest) {
  try {
    const allowed = await mayUpload(req);
    if (allowed === "no") return no(401, "Please sign in again to upload pictures.");
    if (allowed === "later") return no(429, "Too many pictures at once. Try again in a few minutes.");
    if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY) return no(503, "Picture upload is not set up.");
    if (Number(req.headers.get("content-length") ?? 0) > (MAX_SIZE_MB + 1) * 1024 * 1024) return no(413, `The picture is larger than ${MAX_SIZE_MB} MB.`);

    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) return no(400, "No picture was sent.");
    if (file.size > MAX_SIZE_MB * 1024 * 1024) return no(413, `The picture is larger than ${MAX_SIZE_MB} MB.`);
    const buffer = Buffer.from(await file.arrayBuffer());
    if (!isPicture(buffer)) return no(415, "Use a PNG, JPEG, WebP, GIF or AVIF picture.");

    const result = await new Promise<{ secure_url: string }>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          // The same picture gets the same name, so a second upload takes no extra space.
          { folder: "bloggerspace/content", public_id: createHash("sha256").update(buffer).digest("hex").slice(0, 32), overwrite: false, resource_type: "image", transformation: [{ quality: "auto", fetch_format: "auto" }] },
          (err, done) => (err || !done ? reject(err ?? new Error("Upload failed")) : resolve(done as { secure_url: string })),
        )
        .end(buffer);
    });
    return NextResponse.json({ url: result.secure_url });
  } catch (err) {
    console.error("Picture upload failed:", (err as Error)?.message ?? "unknown");
    return no(500, "The upload failed. Please try again.");
  }
}
