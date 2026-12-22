import { ScrollReveal } from "@/components/animated/scroll-reveal";
import { HOMEPAGE_STATS, type HomeStats } from "@/lib/constants/home";

export function StatsSection({ stats }: { stats: HomeStats }) {
  const known = HOMEPAGE_STATS.filter(({ key }) => stats[key] > 0);
  if (known.length === 0) return null;

  return (
    <section className="border-y border-border bg-muted/30 py-10">
      <div className="mx-auto max-w-5xl px-6">
        <div className="flex flex-wrap justify-center gap-x-16 gap-y-6">
          {known.map(({ label, key, icon: Icon }) => (
            <ScrollReveal key={label} className="min-w-28 text-center">
              <div className="mx-auto mb-2 inline-flex size-10 items-center justify-center rounded-xl bg-primary/10">
                <Icon className="size-5 text-primary" />
              </div>
              <p className="font-serif text-3xl font-semibold text-foreground">
                {stats[key].toLocaleString("en-IN")}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{label}</p>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}
