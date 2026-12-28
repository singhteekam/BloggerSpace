"use client";

import Link from "@/components/ui/link";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRequireAdmin } from "@/hooks/use-require-admin";
import type { EditorialStatus } from "@/lib/api/editorial";
import { cn } from "@/lib/utils/cn";

// Building blocks shared by the admin pages.

export const num = (n: number) => n.toLocaleString("en-IN");

/** Renders its children only for a signed-in admin. */
export function AdminOnly({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useRequireAdmin();
  if (isLoading) return <div className="space-y-4 p-4 sm:p-6"><Skeleton className="h-9 w-64" /><Skeleton className="h-64 w-full" /></div>;
  return user?.role === "Admin" ? children : null;
}

export function Page({ title, intro, actions, children }: { title: string; intro?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
          {intro && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{intro}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </main>
  );
}

export function Panel({ title, aside, className, children }: { title?: string; aside?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5", className)}>
      {(title || aside) && <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">{title && <h2 className="text-sm font-semibold">{title}</h2>}{aside && <div className="text-xs text-muted-foreground">{aside}</div>}</div>}
      {children}
    </section>
  );
}

// Full rows on wide screens, so no empty cell is left over.
const STAT_COLUMNS: Record<number, string> = { 3: "sm:grid-cols-3", 4: "sm:grid-cols-4", 5: "sm:grid-cols-5", 6: "sm:grid-cols-3 xl:grid-cols-6", 8: "sm:grid-cols-4" };

/** A row of figures in one frame. `value` undefined shows a placeholder. */
export function Stats({ items }: { items: { label: string; value?: React.ReactNode; hint?: string; href?: string }[] }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-card", STAT_COLUMNS[items.length])}>
      {items.map((s) => (
        <div key={s.label} className="relative flex flex-col-reverse justify-end bg-card p-4 outline outline-border has-[a:hover]:bg-muted">
          {s.hint && <dd className="mt-1 text-xs text-muted-foreground">{s.hint}</dd>}
          <dt className="text-xs text-muted-foreground">{s.href ? <Link href={s.href} className="after:absolute after:inset-0">{s.label}</Link> : s.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums tracking-tight">{s.value ?? <Skeleton className="h-8 w-14" />}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const percent = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div role="progressbar" aria-label={label} aria-valuetext={`${num(value)} of ${num(max)}`} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max} className="h-2 w-full overflow-hidden rounded-full bg-chart/15">
      <div className="h-full rounded-full bg-chart transition-[width] duration-500" style={{ width: `${percent}%` }} />
    </div>
  );
}

/** One series over time. Each column shows its value on hover, focus and to screen readers. */
export function Bars({ data, unit, empty }: { data: { label: string; value: number; target?: number | null }[]; unit: string; empty: string }) {
  const max = Math.max(...data.map((d) => Math.max(d.value, d.target ?? 0)), 0);
  if (!data.some((d) => d.value)) return <p className="py-8 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <figure>
      <ul className="flex h-32 items-end gap-0.5 border-b border-border">
        {data.map((d, i) => (
          <li key={d.label} tabIndex={0} aria-label={`${d.label}: ${num(d.value)}${d.target ? ` of ${num(d.target)} planned` : ""} ${unit}`} className="group relative flex h-full flex-1 items-end justify-center focus-visible:outline-none">
            <span className="w-full max-w-6 rounded-t bg-chart transition-opacity group-hover:opacity-75 group-focus-visible:opacity-75" style={{ height: d.value ? `max(3px, ${(d.value / max) * 100}%)` : 0 }} />
            {d.target ? <span aria-hidden="true" className="absolute inset-x-0 mx-auto h-0.5 max-w-7 bg-foreground/60" style={{ bottom: `${(d.target / max) * 100}%` }} /> : null}
            <span aria-hidden="true" className={cn("pointer-events-none absolute -top-1 z-10 hidden -translate-y-full whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs shadow-sm group-hover:block group-focus-visible:block", i < data.length / 3 ? "left-0" : i > (data.length * 2) / 3 && "right-0")}>
              <b className="tabular-nums">{num(d.value)}</b>{d.target ? ` of ${num(d.target)}` : ""} {unit} <span className="text-muted-foreground">{d.label}</span>
            </span>
          </li>
        ))}
      </ul>
      <figcaption className="mt-1.5 flex justify-between text-xs text-muted-foreground"><span>{data[0].label}</span><span>Highest {num(max)}</span><span>{data[data.length - 1].label}</span></figcaption>
    </figure>
  );
}

const EDITORIAL: Record<EditorialStatus, [label: string, variant: NonNullable<BadgeProps["variant"]>]> = {
  NOT_STARTED: ["Pending", "outline"], QUEUED: ["Queued", "secondary"], IN_PROGRESS: ["Processing", "default"], AI_IMPROVED: ["Needs a fact check", "warning"],
  READY_FOR_REVIEW: ["Ready for review", "default"], NEEDS_ATTENTION: ["Partially improved", "warning"], TECHNICAL_REVIEW: ["Needs technical review", "warning"],
  AUTHOR_APPROVAL_REQUIRED: ["Needs author confirmation", "warning"], MERGE_SUGGESTED: ["Merge candidate", "secondary"], DUPLICATE: ["Duplicate", "secondary"],
  KEEP_ARCHIVED: ["Not suitable", "outline"], FAILED: ["Failed", "destructive"], APPROVED: ["Approved", "success"],
};
export const EDITORIAL_OPTIONS = Object.entries(EDITORIAL).map(([v, [l]]) => [v, l] as [string, string]);
export function EditorialBadge({ value, className }: { value: EditorialStatus; className?: string }) {
  const [label, variant] = EDITORIAL[value] ?? EDITORIAL.NOT_STARTED;
  return <Badge variant={variant} className={cn("whitespace-nowrap", className)}>{label}</Badge>;
}

export function ErrorBox({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
      {message}<Button variant="outline" size="sm" onClick={retry}>Try again</Button>
    </div>
  );
}
export const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">{children}</p>;
