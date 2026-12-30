"use client";

import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Panel } from "@/components/admin/kit";
import { useUnsaved } from "@/components/admin/editorial/context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PartnerResources } from "@/components/partner-resources";
import { providers, type PartnerLink } from "@/lib/api/affiliates";

const empty: PartnerLink = {
  code: "",
  provider: "Amazon India",
  title: "",
  description: "",
  url: "",
  image: "",
  expires: "",
  enabled: false,
  slugs: [],
  categories: [],
};
type Choice = { slug: string; title: string; category: string };
const selectStyle =
  "block mt-1 h-11 rounded-lg w-full min-w-0 bg-background px-3 border border-input text-base sm:text-sm";
async function index() {
  const res = await fetch("/api/blog-index", { credentials: "omit" });
  if (!res.ok) throw new Error("Blog list unavailable");
  return (await res.json()) as { rows: Choice[]; truncated: boolean };
}

export function LinkEditor({
  original,
  cancel,
  save,
  busy,
}: {
  original?: PartnerLink;
  cancel: () => void;
  save: (link: PartnerLink) => void;
  busy: boolean;
}) {
  const [item, set] = useState(original ?? empty);
  useUnsaved(JSON.stringify(item) !== JSON.stringify(original ?? empty), "This partner link is not saved yet. Leave without saving?");
  const library = useQuery({
    queryKey: ["partner-blog-choices"],
    queryFn: index,
    staleTime: 300_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const rows = library.data?.rows ?? [];
  const patch = (value: Partial<PartnerLink>) => set((current) => ({ ...current, ...value }));
  const selected = item.categories.length + item.slugs.length;
  function choose(key: "categories" | "slugs", title: string, options: [string, string][]) {
    return (
      <div className="min-w-0">
        <label>
          {title}
          <select
            className={selectStyle}
            value=""
            disabled={library.isPending || library.isError || item[key].length >= (key === "slugs" ? 50 : 10)}
            onChange={(e) => patch({ [key]: [...item[key], e.currentTarget.value] })}
          >
            <option value="" disabled>
              {library.isPending ? "Loading…" : "Choose " + title.toLowerCase()}
            </option>
            {options.map(([value, label]) => (
              <option key={value} value={value} disabled={item[key].includes(value)}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="mt-2 flex flex-wrap gap-1">
          {item[key].map((value) => {
            const label = options.find((o) => o[0] === value)?.[1] || value;
            return (
              <button
                type="button"
                key={value}
                className="flex min-h-9 max-w-full items-center gap-1 rounded-lg bg-muted px-2 text-xs"
                aria-label={"Remove " + label}
                onClick={() => patch({ [key]: item[key].filter((v) => v !== value) })}
              >
                <span className="truncate">{label}</span>
                <X className="size-3 shrink-0" />
              </button>
            );
          })}
        </div>
      </div>
    );
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    // Editing always takes the placement offline pending explicit review.
    if (item.enabled && !window.confirm("Save changes and pause this link? You can enable it again after review."))
      return;
    save({ ...item, enabled: false });
  }
  const preview =
    /^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/(?:v\d+\/)?bloggerspace\/content\/[\w-]+\.(?:png|jpe?g|webp|avif|gif)$/.test(
      item.image,
    );
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <Panel title={original ? "Edit link" : "Add a partner link"}>
        <form onSubmit={submit} className="space-y-4 text-sm [&_input]:mt-1">
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              Partner
              <select
                value={item.provider}
                disabled={!!original}
                className={selectStyle}
                onChange={(e) => patch({ provider: e.target.value as PartnerLink["provider"] })}
              >
                {providers.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label>
              Link code
              <Input
                disabled={!!original}
                required
                maxLength={40}
                value={item.code}
                pattern="[a-z][a-z0-9_\-]{1,39}"
                placeholder="react-guide"
                onChange={(e) => patch({ code: e.target.value.toLowerCase() })}
              />
            </label>
          </div>
          <label className="block">
            Full affiliate URL
            <Input
              type="url"
              required
              maxLength={1200}
              disabled={!!original}
              placeholder="https://…"
              value={item.url}
              onChange={(e) => patch({ url: e.target.value })}
            />
          </label>
          <p className="text-xs leading-5 text-muted-foreground">
            Use a link issued by your approved partner account.{" "}
            {item.provider === "Amazon India" && "Use the full amazon.in link with your tag. "}The code is for
            matching reports. Saving fixes the URL, partner and code for this entry.
          </p>
          <label className="block">
            Resource title
            <Input required maxLength={100} value={item.title} onChange={(e) => patch({ title: e.target.value })} />
          </label>
          <label className="block">
            Why recommend it?
            <textarea
              className="mt-1 block w-full rounded-lg border border-input bg-background p-3 text-base sm:text-sm"
              rows={3}
              required
              maxLength={240}
              value={item.description}
              onChange={(e) => patch({ description: e.target.value })}
            />
          </label>
          <label className="block">
            Image URL (optional)
            <Input
              type="url"
              placeholder="Existing BloggerSpace Cloudinary upload"
              maxLength={320}
              value={item.image}
              onChange={(e) => patch({ image: e.target.value })}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Only use an image you have permission to display. Leave blank to keep the blog lighter.
          </p>
          <label className="block">
            Last active date in IST (optional)
            <Input type="date" value={item.expires} onChange={(e) => patch({ expires: e.target.value })} />
          </label>
          <fieldset className="min-w-0 space-y-3 border-t border-border pt-3">
            <legend className="pr-2 font-medium">Where should it appear?</legend>
            <p className="text-xs text-muted-foreground">
              Choose blogs, categories, or both. A category includes future public blogs too.
            </p>
            {library.isError && (
              <Button type="button" variant="outline" onClick={() => library.refetch()}>
                Retry blog list
              </Button>
            )}
            {library.data?.truncated && <p className="text-xs">Only the most recent blogs are shown.</p>}
            {choose(
              "slugs",
              "Blog",
              rows.map((b) => [b.slug, b.title]),
            )}
            {choose(
              "categories",
              "Category",
              [...new Set(rows.map((b) => b.category).filter(Boolean))].sort().map((c) => [c, c]),
            )}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!selected || busy}>
              {busy ? "Saving…" : "Save paused"}
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>
              Cancel
            </Button>
          </div>
        </form>
      </Panel>
      <div className="min-w-0">
        <Panel title="Reader preview" aside="Links disabled" className="lg:sticky lg:top-24">
          <PartnerResources
            preview
            items={[
              {
                ...item,
                image: preview ? item.image : "",
                title: item.title || "Resource title",
                description: item.description || "Describe how this helps the reader.",
              },
            ]}
          />
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            Up to two links appear below a blog. Blog selections take priority over categories. No change is made to
            the writer’s text.
          </p>
        </Panel>
      </div>
    </div>
  );
}
