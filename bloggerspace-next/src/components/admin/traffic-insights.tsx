"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import type { AnalyticsData } from "@/lib/api/analytics";
import { exportMetrics } from "@/lib/utils/metrics-export";
import { Button } from "@/components/ui/button";
import { Stats, Panel, num } from "./kit";

const pct = (value: number, total: number) => (total ? ((value * 100) / total).toFixed(1) + "%" : "—");

export function TrafficInsights({ data }: { data: AnalyticsData }) {
  const [days, setDays] = useState(7);
  const { timeline, summary, countries } = data;
  // Today is a partial day. Use two complete, equally long windows ending yesterday.
  const recent = timeline.slice(-days - 1, -1);
  const previous = timeline.slice(-days * 2 - 1, -days - 1);
  const total = recent.reduce((n, row) => n + row.views, 0);
  const before = previous.reduce((n, row) => n + row.views, 0);
  const best = recent.reduce((top, row) => (!top || top.views < row.views ? row : top), recent[0]);
  const change = before ? (total > before ? "+" : "") + pct(total - before, before) : "—";
  const csv = () =>
    exportMetrics("traffic-" + days + "d", [
      ["IST date", "Window", "Views", "Distinct browser IDs that day"],
      ...[previous, recent].flatMap((group, index) =>
        group.map((day) => [day.date, index ? "Latest" : "Previous", day.views, day.visitors]),
      ),
    ]);
  return (
    <section className="mb-7 space-y-4" aria-label="Audience insights">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold">Traffic comparison</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {recent[0]?.date} – {recent.at(-1)?.date} · compared with the preceding {days} days
          </p>
        </div>
        <div className="flex gap-2">
          <div className="flex rounded-lg bg-muted p-1">
            {[7, 14].map((n) => (
              <button
                key={n}
                aria-pressed={n === days}
                onClick={() => setDays(n)}
                className="rounded-md px-3 py-1.5 text-xs font-medium aria-pressed:bg-card aria-pressed:text-primary aria-pressed:shadow-sm"
              >
                {n} days
              </button>
            ))}
          </div>
          <Button variant="outline" onClick={csv}>
            <Download />
            CSV
          </Button>
        </div>
      </div>
      <Stats
        items={[
          { label: "Views", value: num(total), hint: "Previous " + num(before) },
          { label: "View growth", value: change, hint: before ? "vs previous period" : "No previous views" },
          {
            label: "Views per day",
            value: recent.length ? (total / recent.length).toFixed(1) : "—",
            hint: "Complete days",
          },
          {
            label: "Best day",
            value: best?.views ? num(best.views) : "—",
            hint: best?.views ? best.date : "No data",
          },
        ]}
      />
      <div className="grid gap-3 md:grid-cols-2">
        <Panel title="Returning audience" aside="Last 90 days">
          <div className="flex gap-5 text-sm">
            <p>
              <strong className="block text-2xl tabular-nums">
                {summary.repeatVisitors == null ? "—" : pct(summary.repeatVisitors, summary.totalUnique)}
              </strong>
              Repeat rate
            </p>
            <p>
              <strong className="block text-2xl tabular-nums">
                {summary.identifiedViews != null && summary.totalUnique
                  ? (summary.identifiedViews / summary.totalUnique).toFixed(2)
                  : "—"}
              </strong>
              Views per ID
            </p>
          </div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            {summary.repeatVisitors == null
              ? "Repeat data unavailable."
              : num(summary.repeatVisitors) + " browser IDs visited on two or more IST dates."}{" "}
            Views without an ID are excluded.
          </p>
        </Panel>
        <Panel title="Top countries" aside="Share of 90-day views">
          {countries.length ? (
            <ul className="space-y-2">
              {countries.slice(0, 5).map(({ country, count }) => (
                <li className="flex items-center gap-3 text-xs tabular-nums" key={country}>
                  <span className="w-10 truncate">{country}</span>
                  <span className="h-1.5 flex-1 rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full bg-primary"
                      style={{ width: pct(count, summary.totalViews) }}
                    />
                  </span>
                  <b>{num(count)}</b>
                  <span className="w-14 text-right text-muted-foreground">{pct(count, summary.totalViews)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Country information is unavailable for these visits.</p>
          )}
        </Panel>
      </div>
    </section>
  );
}
