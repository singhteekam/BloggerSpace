import type { Blog } from "@/types/blog";

// Rendered on the server for readers. A draft preview cannot send an accidental referral.
export function PartnerResources({ items, preview = false }: { items: Blog["resources"]; preview?: boolean }) {
  if (!items?.length) return null;
  return (
    <aside aria-label="Recommended resources" className="mt-6 rounded-xl border border-border p-4 sm:p-5">
      <h2 className="font-semibold">Recommended resources</h2>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        Affiliate links · We may earn a commission if you buy through these links.
        {items.some((i) => i.provider === "Amazon India") &&
          " As an Amazon Associate I earn from qualifying purchases."}
      </p>
      {items.map((item) => (
        <div key={item.url} className="mt-4 flex items-start gap-3 border-t border-border pt-4">
          {item.image && (
            <>
              {/* Hosted, validated cover only. No image proxy or partner tracking pixel. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.image}
                alt=""
                loading="lazy"
                width="64"
                height="64"
                className="size-16 shrink-0 rounded-lg object-cover"
              />
            </>
          )}
          <div className="min-w-0 wrap-anywhere text-sm leading-relaxed">
            <strong>{item.title}</strong>
            <p className="mt-1">{item.description}</p>
            {preview ? (
              <span className="font-semibold text-primary">View on {item.provider} ↗</span>
            ) : (
              <a
                className="inline-block pt-2 font-semibold text-primary underline underline-offset-4"
                href={item.url}
                rel="sponsored nofollow noopener"
              >
                View on {item.provider} ↗
              </a>
            )}
          </div>
        </div>
      ))}
    </aside>
  );
}
