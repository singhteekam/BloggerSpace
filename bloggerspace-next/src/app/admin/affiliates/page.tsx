"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, CirclePause, ShieldCheck, Link2, ChartNoAxesCombined } from "lucide-react";
import { toast } from "sonner";
import { AdminOnly, Page, Panel, ErrorBox } from "@/components/admin/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { affiliates, istToday, reportError, type PartnerLink } from "@/lib/api/affiliates";
import { LinkEditor } from "./link-editor";
import { Reports } from "./reports";

export default function AffiliatesPage() {
  return (
    <AdminOnly>
      <Workspace />
    </AdminOnly>
  );
}

function Workspace() {
  const { user } = useAuth();
  const admin = user!._id;
  const key = ["affiliate-catalogue", admin];
  const client = useQueryClient();
  const query = useQuery({
    queryKey: key,
    queryFn: affiliates.catalogue,
    staleTime: 300_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [view, switchView] = useState<"links" | "reports">("links");
  const [editing, edit] = useState<PartnerLink | "new" | null>(null);
  const save = useMutation({
    mutationFn: affiliates.save,
    onSuccess: (data) => {
      client.setQueryData(key, data);
      edit(null);
      toast.success("Link settings saved");
    },
  });
  if (query.isError)
    return (
      <Page title="Affiliates">
        <ErrorBox message="Could not load partner links" retry={() => query.refetch()} />
      </Page>
    );
  if (!query.data)
    return (
      <Page title="Affiliates">
        <div role="status" aria-busy="true" className="space-y-3"><span className="sr-only">Loading partner links</span><Skeleton className="h-10 w-full max-w-sm" /><Skeleton className="h-24 rounded-xl" /><Skeleton className="h-24 rounded-xl" /></div>
      </Page>
    );
  const { products, enabled, revision, publicReads } = query.data;
  const today = istToday();
  const expired = (p: PartnerLink) => !!p.expires && p.expires < today;
  const ready = products.filter((p) => p.enabled && !expired(p)).length;
  const busy = save.isPending;
  function change(p: PartnerLink) {
    const next = products.some((a) => a.code === p.code)
      ? products.map((a) => (a.code === p.code ? p : a))
      : [...products, p];
    save.mutate({ revision, products: next, enabled: enabled && next.some((r) => r.enabled && !expired(r)) });
  }
  function toggle(p: PartnerLink) {
    if (enabled && !p.enabled && !window.confirm("Show this resource on matching public blogs?")) return;
    change({ ...p, enabled: !p.enabled });
  }
  return (
    <Page
      title="Affiliates"
      intro="Manage partner links and reconcile commissions with partner reports."
      actions={
        !editing &&
        view === "links" && (
          <Button
            disabled={busy || products.length >= 60}
            onClick={() => {
              save.reset();
              edit("new");
            }}
          >
            <Plus />
            Add link
          </Button>
        )
      }
    >
      {save.isError && (
        <p className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive" role="alert">
          {String(reportError(save.error))}
        </p>
      )}
      {editing ? (
        <LinkEditor
          original={editing === "new" ? undefined : editing}
          cancel={() => {
            save.reset();
            edit(null);
          }}
          save={change}
          busy={busy}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5">
            <div className="flex min-w-0 items-start gap-3">
              {enabled ? (
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
              ) : (
                <CirclePause className="mt-0.5 size-5 shrink-0 text-primary" />
              )}
              <div>
                <h2 className="font-semibold">
                  {enabled && publicReads ? "Public recommendations on" : "Public recommendations off"}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {ready} ready · {products.length} saved.{" "}
                  {!publicReads
                    ? "Public lookups are disabled on the server. You can prepare links and reports privately."
                    : enabled
                      ? "Cached pages may take time to update."
                      : "Publishing must be unlocked to turn this on."}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              disabled={busy || ((!ready || !publicReads) && !enabled)}
              onClick={() => {
                if (
                  enabled ||
                  window.confirm("Show all ready links on matching public blogs with an affiliate disclosure?")
                )
                  save.mutate({ revision, products, enabled: !enabled });
              }}
            >
              {enabled ? "Pause all" : "Turn on recommendations"}
            </Button>
          </div>
          <div aria-label="Affiliate views" role="group" className="flex gap-1 border-b border-border">
            {(["links", "reports"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                className="flex min-h-11 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-semibold text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary"
                onClick={() => switchView(v)}
              >
                {v === "links" ? (
                  <>
                    <Link2 className="size-4" />
                    Partner links
                  </>
                ) : (
                  <>
                    <ChartNoAxesCombined className="size-4" />
                    Reports
                  </>
                )}
              </button>
            ))}
          </div>
          {!products.length ? (
            <Panel title="Get started with a partner">
              <ol className="grid gap-5 sm:grid-cols-3">
                {[
                  [
                    "Choose a program",
                    "Apply directly to Amazon India, Udemy or Hostinger. Use your approved publisher account to get a tracking link.",
                  ],
                  [
                    "Choose a useful resource",
                    "Add its link to a relevant blog or category. Preview the disclosure, save paused and review it before going live.",
                  ],
                  [
                    "Check your earnings",
                    "Import daily INR totals from the partner. BloggerSpace never counts a click as a sale.",
                  ],
                ].map(([title, description], i) => (
                  <li key={title} className="border-t border-border pt-4">
                    <span className="inline-flex size-7 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary">
                      {i + 1}
                    </span>
                    <h3 className="mb-1 mt-3 text-sm font-semibold">{title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
                  </li>
                ))}
              </ol>
              {view === "reports" && (
                <Button variant="outline" className="mt-5" onClick={() => switchView("links")}>
                  Back to partner links
                </Button>
              )}
            </Panel>
          ) : view === "reports" ? (
            <Reports products={products} admin={admin} />
          ) : (
            <Panel title="Link library" aside="Blog matches come first · up to two links per blog">
              <ul className="divide-y divide-border">
                {products.map((p) => (
                  <li key={p.code} className="flex flex-wrap items-center justify-between gap-3 py-4">
                    <div className="min-w-0 flex-1 basis-56 wrap-anywhere">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="rounded-full bg-muted px-2 py-1 font-semibold text-foreground">
                          {expired(p)
                            ? "Expired"
                            : !p.enabled
                              ? "Paused"
                              : enabled && publicReads
                                ? "Enabled"
                                : "Ready"}
                        </span>
                        {p.provider} · {p.code}
                      </div>
                      <h3 className="mt-2 font-semibold">{p.title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {p.slugs.length} {p.slugs.length === 1 ? "blog" : "blogs"} · {p.categories.length}{" "}
                        {p.categories.length === 1 ? "category" : "categories"}{" "}
                        {p.expires && " · Through " + p.expires}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          save.reset();
                          edit(p);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={busy || (!p.enabled && expired(p))}
                        onClick={() => toggle(p)}
                      >
                        {p.enabled ? "Pause" : enabled ? "Enable" : "Mark ready"}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </Page>
  );
}
