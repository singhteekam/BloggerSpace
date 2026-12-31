import Link from "@/components/ui/link";
import {
  ShieldCheck, Pencil, MessageSquare,
  CheckCircle2, TrendingUp, Gift,
} from "lucide-react";
import { UI } from "@/lib/constants/terms";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  WRITER_BULLETS, REVIEWER_BULLETS, SCORE_BREAKDOWN_CARDS,
} from "@/lib/constants/home";
import { Referrals } from "@/components/user/referrals";
import { GemsProfileCard } from "./gems-profile-card";
import { AuthCtaButton } from "./auth-cta-button";

export function GemsSection() {
  return (
    <section className="py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">

        {/* Header */}
        <div className="mb-10 max-w-2xl">
          <h1 className="font-serif text-[2rem] font-semibold leading-[1.1] tracking-[-0.022em] sm:text-[2.75rem]">
            Earn by writing blogs
          </h1>
          <p className="mt-3 text-[1.0625rem] leading-7 text-muted-foreground">
            Original blogs can earn gems after review and publication. Reviewers can earn gems too. Your scores appear on your public profile. You can ask to exchange gems for a gift card.
          </p>
        </div>

        <div className="mb-8 -mt-4 flex flex-wrap gap-3">
          <AuthCtaButton label={UI.write} size="lg" className="group" arrowClassName="size-4" />
          <Button asChild size="lg" variant="outline"><Link href="#refer">Refer &amp; Earn</Link></Button>
          <Button asChild size="lg" variant="ghost"><Link href="/guidelines">Writing guidelines</Link></Button>
        </div>
        {/* ── Row 1: Writer path | Reviewer path | Profile mockup ── */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 mb-6">

          {/* Writer path */}
          <div className="h-full">
            <div className="h-full rounded-lg">
              <Card className="flex h-full flex-col p-6 transition-colors ">
                <div className="mb-4 flex items-center gap-3">
                  <div className="inline-flex size-10 items-center justify-center rounded-xl bg-primary/10">
                    <Pencil className="size-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-serif text-lg font-semibold">As a Writer</h3>
                    <p className="text-xs text-muted-foreground">Write · Publish · Earn</p>
                  </div>
                </div>

                <ul className="mb-5 flex-1 space-y-2.5 text-sm text-muted-foreground">
                  {WRITER_BULLETS.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
                      {item}
                    </li>
                  ))}
                </ul>

                {/* Creator score callout */}
                <div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <TrendingUp className="size-3.5 text-warning" />
                    <span className="text-xs font-semibold text-warning">Creator Score</span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
                    The sum of all your blog quality scores — shown publicly on your profile.
                  </p>
                </div>
              </Card>
            </div>
          </div>

          {/* Reviewer path */}
          <div className="h-full">
            <div className="h-full rounded-lg">
              <Card className="flex h-full flex-col p-6 transition-colors ">
                <div className="mb-4 flex items-center gap-3">
                  <div className="inline-flex size-10 items-center justify-center rounded-xl bg-primary/10">
                    <ShieldCheck className="size-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-serif text-lg font-semibold">As a Reviewer</h3>
                    <p className="text-xs text-muted-foreground">Review · Score · Build rep</p>
                  </div>
                </div>

                <ul className="mb-5 flex-1 space-y-2.5 text-sm text-muted-foreground">
                  {REVIEWER_BULLETS.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-primary" />
                      {item}
                    </li>
                  ))}
                </ul>

                {/* Reviewer score callout */}
                <div className="rounded-lg border border-info/30 bg-info/10 px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <MessageSquare className="size-3.5 text-info" />
                    <span className="text-xs font-semibold text-info">Reviewer Score</span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
                    Your average review quality (e.g. ★ 8.4 from 5 reviews) — shown publicly on your profile.
                  </p>
                </div>
              </Card>
            </div>
          </div>

          {/* Profile card — real data when logged in, earnings showcase otherwise */}
          <div className="h-full">
            <div className="h-full rounded-lg">
              <GemsProfileCard />
            </div>
          </div>
        </div>

        {/* ── Row 2: Score breakdown strip ── */}
        <div>
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {SCORE_BREAKDOWN_CARDS.map(({ icon: Icon, iconClassName, bg, title, body }) => (
              <div key={title} className="flex gap-4 rounded-xl border border-border bg-card p-4">
                <div className={`mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg ${bg}`}>
                  <Icon className={iconClassName} />
                </div>
                <div>
                  <p className="mb-1 text-sm font-semibold">{title}</p>
                  <p className="text-xs leading-5 text-muted-foreground">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Row 3: Redemption banner ── */}
        <div>
          <div className="mb-10 flex flex-col items-center gap-5 rounded-lg border border-success/30 bg-success/10 p-6 sm:flex-row">
            <div className="inline-flex size-14 shrink-0 items-center justify-center rounded-lg bg-success/15">
              <Gift className="size-7 text-success" />
            </div>
            <div className="flex-1 text-center sm:text-left">
              <h3 className="font-serif text-lg font-semibold text-foreground">
                Exchange gems for a gift card
              </h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Ask for an <strong>Amazon Pay</strong> or <strong>Flipkart gift card</strong> from your profile. An admin checks each request before sending it.
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/bloggerspace/profile#balance">View wallet</Link>
            </Button>
          </div>
        </div>

        <Referrals />

        {/* CTAs */}
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <Button asChild size="lg" variant="outline">
            <Link href="/bloggerspace/apply-reviewer">
              <ShieldCheck className="size-4" />
              Apply as reviewer
            </Link>
          </Button>
        </div>

      </div>
    </section>
  );
}
