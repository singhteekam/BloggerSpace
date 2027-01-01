import { ArrowRight, Check, Gem, Star } from "lucide-react";
import type { Metadata } from "next";
import { CreatorArt } from "@/components/creator/creator-art";
import { WriteButton } from "@/components/creator/write-button";
import { MemberWallet } from "@/components/rewards/member-wallet";
import { RewardCalculator } from "@/components/rewards/reward-calculator";
import { Button } from "@/components/ui/button";
import Link from "@/components/ui/link";
import { Referrals } from "@/components/user/referrals";
import { fetchRewardProgram } from "@/lib/api/reward-program";
import { cardsIn, formatMoney, smallestReward, type PublicProgram } from "@/lib/rewards/program";
import { pageMetadata } from "@/lib/seo/page-metadata";

// From cached data (REVALIDATE.PROGRAM). A page stored at build time would bring back old values
// with each new instance.
export const dynamic = "force-dynamic";

// Information for members, so it stays out of search results and shows no ads.
export const metadata: Metadata = {
  ...pageMetadata({ title: "Earn by writing blogs | Gems and rewards", description: "How writers and reviewers earn gems on BloggerSpace, what gems are worth, and where gift cards are available.", path: "/gems" }),
  robots: { index: false, follow: true },
};

const num = (n: number) => n.toLocaleString("en-IN");
const h2 = "font-serif text-[1.375rem] font-semibold leading-tight tracking-[-0.015em] sm:text-[1.75rem]";
const STEPS = [
  ["Write and submit", "Pick a subject you know. Your draft goes to a reviewer."],
  ["Get it published", "An admin decides after the review. Not every draft is published."],
  ["Earn gems", "An admin may award gems to you and to the reviewer."],
  ["Request a reward", "With enough gems you can ask for a gift card for your country."],
];

function faqs(p: PublicProgram | null): [string, string][] {
  const open = p?.countries.filter((c) => c.available).map((c) => c.name) ?? [];
  return [
    ["Does every blog earn gems?", "No. A blog has to be published first, and an admin decides how many gems it gets, if any. Views, clicks and ads never earn gems."],
    ["Why can a request be declined?", "For example when the country does not match the account, when gems came from copied work, or when the account is not in good standing. You always see the reason, and the gems go back to your balance."],
    ["How long does a request take?", "A person checks every request and sends the card by email. There is no fixed time."],
    ...(p ? [["How often can I redeem?", `One request at a time${p.redemptionCooldownDays ? `, and ${p.redemptionCooldownDays} ${p.redemptionCooldownDays === 1 ? "day" : "days"} after a card was sent` : ""}. You need at least ${num(p.minRedeemGems)} gems; a card can need more.`] as [string, string]] : []),
    ["I live somewhere else. Can I still earn?", `Yes, gems work the same everywhere. ${open.length ? `Gift cards are open in ${open.join(", ")} right now.` : "Gift cards are not open in any country right now."} Your gems stay in your balance until your country opens, but we cannot promise that it will.`],
    ["Can gems be paid out as money?", "No. Gems are not money. They cannot be sold, sent to someone else or paid out in cash."],
    ["What if the gem value changes?", "A new value applies to new requests only. The amount you confirmed in a request stays as it is."],
  ];
}

export default async function GemsPage() {
  const program = await fetchRewardProgram();
  return (
    <main className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
      <header className="grid items-center gap-x-12 pt-8 sm:grid-cols-[minmax(0,1fr)_16rem] sm:pt-10 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div>
          <h1 className="font-serif text-[2rem] font-semibold leading-[1.1] tracking-[-0.022em] sm:text-[2.75rem]">Earn by writing blogs</h1>
          <p className="mt-3 max-w-[56ch] text-[1.0625rem] leading-7 text-muted-foreground">Good blogs and careful reviews can earn gems. Collect them and ask for a gift card where one is available.</p>
          <div className="mt-5 flex flex-wrap gap-3"><WriteButton size="lg" /><Button asChild size="lg" variant="outline"><Link href="#refer">Refer &amp; Earn</Link></Button></div>
        </div>
        <CreatorArt className="w-full max-sm:hidden" />
      </header>
      {program && !program.publishingOpen && <p className="mt-6 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-[0.9375rem] leading-6">New blogs are not being published at the moment. You can still write and submit one; gems are only awarded after publication.</p>}

      <MemberWallet className="mt-9" />

      <section id="how" aria-labelledby="how-title" className="scroll-mt-24 pt-11">
        <h2 id="how-title" className={h2}>How it works</h2>
        <ol className="mt-5 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="border-t-2 border-primary pt-3">
              <span className="text-sm font-semibold text-primary">{i + 1}</span>
              <h3 className="font-serif text-lg font-semibold">{title}</h3>
              <p className="mt-1 text-[0.9375rem] leading-6 text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {program && (
        <section aria-label="Value and countries" className="grid items-start gap-5 pt-11 lg:grid-cols-2">
          <RewardCalculator program={{ gemValuePaise: program.gemValuePaise, minRedeemGems: program.minRedeemGems, maxRedeemGems: program.maxRedeemGems, countries: program.countries, currencies: program.currencies }} />
          <div className="rounded-2xl border border-border p-5 sm:p-6">
            <h2 className="font-serif text-xl font-semibold">Where you can redeem</h2>
            {program.redemptionsPaused && <p className="mt-2 text-sm text-warning">New redemptions are paused for now.</p>}
            <ul className="mt-3 divide-y divide-border">
              {program.countries.filter((c) => c.available).map((c) => {
                const from = smallestReward(program, c.code);
                return (
                  <li key={c.code} className="py-3">
                    <p className="flex flex-wrap items-baseline justify-between gap-x-4"><b className="font-semibold">{c.name}</b>{from !== null && <span className="text-sm text-muted-foreground">from {num(from)} gems</span>}</p>
                    <p className="mt-0.5 text-sm leading-6 text-muted-foreground">{cardsIn(program, c.code).map((k) => k.name).join(" · ") || "No card at the moment"}</p>
                  </li>
                );
              })}
            </ul>
            {program.countries.some((c) => !c.available) && (
              <p className="border-t border-border pt-3 text-sm leading-6 text-muted-foreground"><b className="font-semibold text-foreground">Not available yet:</b> {program.countries.filter((c) => !c.available).map((c) => c.name).join(", ")}.</p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">1 gem is worth {formatMoney(program.gemValuePaise, "INR")}. Other currencies use the saved exchange rate.</p>
          </div>
        </section>
      )}

      <section aria-labelledby="score-title" className="pt-11">
        <h2 id="score-title" className={h2}>Gems and scores are different things</h2>
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div className="rounded-2xl bg-primary/[0.07] p-5 sm:p-6">
            <h3 className="flex items-center gap-2.5 font-serif text-xl font-semibold"><Gem aria-hidden="true" className="size-5 text-primary" />Gems</h3>
            <p className="mt-2 leading-7 text-muted-foreground">Private, and you can use them for rewards. An admin awards them after publication. They are taken back if the blog is removed for breaking the rules.</p>
          </div>
          <div className="rounded-2xl bg-accent/15 p-5 sm:p-6">
            <h3 className="flex items-center gap-2.5 font-serif text-xl font-semibold"><Star aria-hidden="true" className="size-5 text-warning" />Creator Score</h3>
            <p className="mt-2 leading-7 text-muted-foreground">Public, on your profile. It adds up the quality scores of your blogs, 0 to 10 each. It cannot be spent and does not decide your gems.</p>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-[0.9375rem]">
          <b className="font-semibold">What we look at:</b>
          {["Your own work and experience", "Correct and complete", "Clear to read", "Useful to someone"].map((t) => <span key={t} className="inline-flex items-center gap-1.5"><Check aria-hidden="true" className="size-4 text-primary" />{t}</span>)}
          <Link href="/guidelines" className="inline-flex min-h-10 items-center gap-1.5 font-semibold text-primary underline-offset-4 hover:underline">Writing guidelines <ArrowRight aria-hidden="true" className="size-4" /></Link>
        </div>
      </section>

      <div className="pt-11"><Referrals /></div>

      <section aria-labelledby="faq-title" className="pt-3">
        <h2 id="faq-title" className={h2}>Questions</h2>
        <div className="mt-4 max-w-3xl divide-y divide-border border-y border-border">
          {faqs(program).map(([q, a]) => (
            <details key={q} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">{q}<span aria-hidden="true" className="text-xl font-normal text-primary transition-transform group-open:rotate-45">+</span></summary>
              <p className="pb-4 leading-7 text-muted-foreground">{a}</p>
            </details>
          ))}
        </div>
        <p className="mt-4 text-sm leading-6 text-muted-foreground">Publication and gems are never guaranteed. See the <Link href="/termsandconditions" className="text-primary underline underline-offset-4">terms for gems and rewards</Link>. Reviewing interests you? <Link href="/bloggerspace/apply-reviewer" className="text-primary underline underline-offset-4">Apply as a reviewer</Link>.</p>
      </section>
    </main>
  );
}
