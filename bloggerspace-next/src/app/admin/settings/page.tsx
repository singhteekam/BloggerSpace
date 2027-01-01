"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import {
  Save, Settings as SettingsIcon, BookOpen, ChevronRight, PenLine,
  ShieldCheck, Bell, BarChart3,
} from "lucide-react";
import { useRequireAdmin } from "@/hooks/use-require-admin";
import { adminConfigApi, type AdminConfigDoc, type AdminConfigUpdatePayload } from "@/lib/api/admin";
import { InvitationTab } from "@/components/admin/rewards/invitation";
import { NotificationSettings } from "@/components/admin/notification-settings";
import Link from "@/components/ui/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { LoadError, loadFailed } from "@/components/ui/load-error";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

type FormState = AdminConfigUpdatePayload;

export default function AdminSettingsPage() {
  const { user, isLoading: authLoading } = useRequireAdmin();
  if (authLoading) return <PageSkeleton />;
  if (!user) return null;
  return <SettingsForm adminId={user._id} />;
}

function SettingsForm({ adminId }: { adminId: string }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<FormState>({});

  const query = useQuery({
    queryKey: ["admin-config", adminId],
    queryFn: () => adminConfigApi.get(adminId).then((r) => r.data),
  });
  const { data: config, isLoading } = query;

  // Initialise form once when the config arrives.
  useEffect(() => {
    if (config && Object.keys(form).length === 0) {
      setForm(toForm(config));
    }
  }, [config]); // eslint-disable-line react-hooks/exhaustive-deps

  const mutation = useMutation({
    mutationFn: (payload: AdminConfigUpdatePayload) =>
      adminConfigApi.update(adminId, payload).then((r) => r.data),
    onSuccess: (next) => {
      qc.setQueryData(["admin-config", adminId], next);
      setForm(toForm(next));
      toast.success("Settings saved.");
    },
    onError: (err) => {
      toast.error(
        isAxiosError(err)
          ? (err.response?.data?.message ?? "Failed to save settings.")
          : "Failed to save settings.",
      );
    },
  });

  // The analytics master switch saves immediately (independent of the batched form).
  const analyticsMutation = useMutation({
    mutationFn: (enabled: boolean) =>
      adminConfigApi.update(adminId, { analyticsEnabled: enabled }).then((r) => r.data),
    onSuccess: (next) => {
      qc.setQueryData(["admin-config", adminId], next);
      toast.success(next.analyticsEnabled ? "Visitor analytics enabled." : "Visitor analytics turned off.");
    },
    onError: () => toast.error("Couldn't update analytics setting."),
  });

  const alertsMutation = useMutation({
    mutationFn: (on: boolean) => adminConfigApi.update(adminId, { moderationAlerts: on }).then((r) => r.data),
    onSuccess: (next) => {
      qc.setQueryData(["admin-config", adminId], next);
      toast.success(next.moderationAlerts === false ? "Review emails are off." : "Review emails are on.");
    },
    onError: () => toast.error("Couldn't update this setting."),
  });

  if (loadFailed(query)) return <main className="mx-auto max-w-2xl px-4 py-12"><LoadError query={query} what="the settings" /></main>;
  if (isLoading || !config) return <PageSkeleton />;

  const dirty = JSON.stringify(toForm(config)) !== JSON.stringify(form);

  const setNum = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value === "" ? "" : Number(e.target.value);
    setForm((f) => ({ ...f, [key]: val as number }));
  };

  const handleSave = () => {
    const changed: AdminConfigUpdatePayload = {};
    const base = toForm(config);
    for (const k of Object.keys(form) as (keyof FormState)[]) {
      if (form[k] !== base[k]) (changed as Record<string, unknown>)[k] = form[k];
    }
    if (Object.keys(changed).length === 0) {
      toast.info("Nothing to save.");
      return;
    }
    mutation.mutate(changed);
  };

  const analyticsOn = config.analyticsEnabled !== false;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* Header */}
      <div className="mb-8 flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <SettingsIcon className="size-5" />
        </div>
        <div>
          <h1 className="font-serif text-2xl font-semibold tracking-tight">Platform settings</h1>
          <p className="text-sm text-muted-foreground">
            Invitation to write, scoring, security, notifications and analytics.
          </p>
        </div>
      </div>

      <Link href="/admin/rewards?tab=gems" className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-4 py-3.5 text-sm transition-colors hover:border-primary/50"><span><b className="font-semibold">Gems, gift cards and budget</b><span className="block text-muted-foreground">These settings are in Rewards.</span></span><ChevronRight aria-hidden="true" className="size-4 text-primary" /></Link>

      <Tabs defaultValue="invitations">
        <div className="overflow-x-auto [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
          <TabsList className="mb-6 flex w-max gap-1">
            <TabsTrigger value="invitations"><PenLine className="mr-1.5 size-3.5" />Invitation</TabsTrigger>
            <TabsTrigger value="scoring"><BookOpen className="mr-1.5 size-3.5" />Scoring</TabsTrigger>
            <TabsTrigger value="security"><ShieldCheck className="mr-1.5 size-3.5" />Security</TabsTrigger>
            <TabsTrigger value="notifications"><Bell className="mr-1.5 size-3.5" />Notifications</TabsTrigger>
            <TabsTrigger value="analytics"><BarChart3 className="mr-1.5 size-3.5" />Analytics</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="invitations"><InvitationTab /></TabsContent>

        {/* ── Scoring ── */}
        <TabsContent value="scoring">
          <Section icon={<BookOpen className="size-4" />} title="Scoring">
            <Field label="Max blog score" hint="Upper bound when admin assigns a blog score">
              <Input type="number" min={1} value={form.maxBlogScore ?? ""} onChange={setNum("maxBlogScore")} />
            </Field>
          </Section>
        </TabsContent>

        {/* ── Security & Re-verification ── */}
        <TabsContent value="security">
          <Section icon={<ShieldCheck className="size-4" />} title="Security & Re-verification">
            <Field
              label="Re-verification period (days)"
              hint="Email/password users must re-verify via OTP after this many days. Google/GitHub users auto-refresh on login."
            >
              <Input type="number" min={1} value={form.reverificationPeriodDays ?? ""} onChange={setNum("reverificationPeriodDays")} />
            </Field>
          </Section>
        </TabsContent>

        {/* ── Notifications (self-contained, own save) ── */}
        <TabsContent value="notifications" className="space-y-4">
          <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-card p-5">
            <div>
              <p id="moderation-alerts" className="text-sm font-medium text-foreground">Emails about the review inbox</p>
              <p className="mt-0.5 text-xs text-muted-foreground">At most one email an hour while something waits for your decision. Reports arrive sooner.</p>
            </div>
            <button type="button" role="switch" aria-labelledby="moderation-alerts" aria-checked={config.moderationAlerts !== false} disabled={alertsMutation.isPending} onClick={() => alertsMutation.mutate(config.moderationAlerts === false)} className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${config.moderationAlerts !== false ? "bg-primary" : "bg-muted-foreground/30"}`}>
              <span className={`inline-block size-4 transform rounded-full bg-white transition-transform ${config.moderationAlerts !== false ? "translate-x-6" : "translate-x-1"}`} />
            </button>
          </div>
          <NotificationSettings adminId={adminId} />
        </TabsContent>

        {/* ── Analytics (immediate toggle) ── */}
        <TabsContent value="analytics">
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <BarChart3 className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium text-foreground">Visitor analytics</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Master switch for page-view tracking. When off, no visits are recorded — this
                    stops the Firebase function invocations + Mongo writes used by analytics. Takes
                    effect within ~30 seconds. Existing data is kept and the Analytics dashboard
                    still works; only new tracking pauses.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={analyticsOn}
                disabled={analyticsMutation.isPending}
                onClick={() => analyticsMutation.mutate(!analyticsOn)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${
                  analyticsOn ? "bg-primary" : "bg-muted-foreground/30"
                }`}
              >
                <span
                  className={`inline-block size-4 transform rounded-full bg-white transition-transform ${
                    analyticsOn ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <Separator className="my-8" />

      {/* Save bar — applies to the batched config fields (Scoring / Security) */}
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs text-muted-foreground">
          {dirty ? "Unsaved changes" : "Up to date"}
          {config.updatedAt && <> &middot; last updated {new Date(config.updatedAt).toLocaleString()}</>}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" onClick={() => setForm(toForm(config))} disabled={!dirty || mutation.isPending}>
            Discard
          </Button>
          <Button onClick={handleSave} disabled={!dirty || mutation.isPending} className="gap-1.5" busy={mutation.isPending} busyLabel="Saving…">
            <Save className="size-4" />
            Save changes
          </Button>
        </div>
      </div>
    </main>
  );
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="mb-4 flex items-center gap-2">
        <div className="flex size-7 items-center justify-center rounded-md bg-primary/10 text-primary">
          {icon}
        </div>
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

// Extract the BATCHED editable fields for form state. analyticsEnabled is handled
// separately by its own immediate toggle, so it's intentionally excluded here.
function toForm(c: AdminConfigDoc): FormState {
  return {
    maxBlogScore: c.maxBlogScore,
    reverificationPeriodDays: c.reverificationPeriodDays,
  };
}

function PageSkeleton() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-12 space-y-6" aria-busy="true">
      <span role="status" className="sr-only">Loading</span>
      <Skeleton className="h-10 w-72" />
      <Skeleton className="h-10 w-full rounded-lg" />
      {[0, 1, 2].map((i) => <Skeleton key={i} className="h-48 rounded-xl" />)}
    </main>
  );
}
