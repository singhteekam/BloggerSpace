"use client";

import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { redemptionApi } from "@/lib/api/user";
import { countryName, inCountry } from "@/lib/rewards/countries";
import { rewardBody, rewardError } from "@/lib/rewards/error";
import { formatMoney, type RewardCard, type RewardProgram } from "@/lib/rewards/program";
import { cn } from "@/lib/utils/cn";

type Props = { card: RewardCard; program: RewardProgram; country: string; gems: number; onClose: () => void; onChanged: () => void };
type Price = { gems: number; minor: number };
const num = (n: number) => n.toLocaleString("en-IN");

/** Choose an amount, see the exact price and country, then confirm. The server checks every number again. */
export function RedeemDialog({ card, program, country, gems, onClose, onChanged }: Props) {
  const most = Math.min(gems, program.maxRedeemGems);
  const affordable = card.options.filter((o) => o.gems <= gems);
  const [typed, setTyped] = useState(String(most));
  const [minor, setMinor] = useState(affordable.at(-1)?.minor ?? 0);
  const [news, setNews] = useState<Price | null>(null); // a price the server sent after a change
  const [agreed, setAgreed] = useState(false);
  // One id for one decision: a second press or a resend by the network finds the first request.
  const requestId = useRef("");

  const wholeGems = /^\d{1,7}$/.test(typed) ? Number(typed) : 0;
  const shown: Price | null = news ?? (card.freeAmount
    ? wholeGems >= program.minRedeemGems && wholeGems <= most ? { gems: wholeGems, minor: wholeGems * program.gemValuePaise } : null
    : card.options.find((o) => o.minor === minor && o.gems <= gems) ?? null);
  const pick = (change: () => void) => { change(); setNews(null); setAgreed(false); requestId.current = ""; };

  const send = useMutation({
    meta: { saving: true },
    mutationFn: (price: Price) => {
      requestId.current ||= crypto.randomUUID();
      return redemptionApi.create({
        cardId: card.id, country, requestId: requestId.current,
        ...(card.freeAmount ? { gems: price.gems } : { minor: price.minor }),
        expected: { gems: price.gems, minor: price.minor },
      });
    },
    onSuccess: () => { toast.success("Request sent. We check it and write to you by email."); onChanged(); onClose(); },
    onError: (e) => {
      const { code, quote } = rewardBody(e);
      if (code === "QUOTE_CHANGED" && quote) { setNews({ gems: quote.gems, minor: quote.minor }); setAgreed(false); requestId.current = ""; }
      else if (code) onChanged();
      toast.error(rewardError(e, "The answer did not arrive. Press again: the same request is never counted twice."));
    },
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !send.isPending) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto max-sm:bottom-0 max-sm:top-auto max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:max-w-md">
        <div>
          <DialogTitle className="pr-8 font-serif text-xl">{card.name}</DialogTitle>
          <DialogDescription className="mt-1.5">You have {num(gems)} gems.</DialogDescription>
        </div>

        {card.freeAmount ? (
          <div>
            <label htmlFor="redeem-gems" className="text-sm font-medium">Gems to use</label>
            <Input id="redeem-gems" inputMode="numeric" value={typed} onChange={(e) => pick(() => setTyped(e.target.value.trim()))} aria-describedby="redeem-range" aria-invalid={!shown} className="mt-1.5" />
            <p id="redeem-range" className={cn("mt-1.5 text-sm", shown ? "text-muted-foreground" : "text-destructive")}>A whole number from {num(program.minRedeemGems)} to {num(most)}</p>
          </div>
        ) : (
          <fieldset>
            <legend className="text-sm font-medium">Amount</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {card.options.map((o) => (
                <label key={o.minor} className={cn("relative flex min-h-16 cursor-pointer flex-col justify-center rounded-xl border px-3.5 has-focus-visible:ring-2 has-focus-visible:ring-ring", o.gems > gems ? "cursor-not-allowed border-border opacity-55" : minor === o.minor ? "border-primary bg-primary/[0.07]" : "border-border")}>
                  <input type="radio" name="amount" className="sr-only" disabled={o.gems > gems} checked={minor === o.minor} onChange={() => pick(() => setMinor(o.minor))} />
                  <b className="font-semibold">{o.label}</b><span className="text-xs text-muted-foreground">{num(o.gems)} gems</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {news && <p role="alert" className="rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-sm">The price changed while you were here. Please look at it again.</p>}
        {shown && (
          <dl className="space-y-1.5 rounded-xl bg-muted p-4 text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&_dd]:text-right [&_dd]:font-semibold [&_dt]:text-muted-foreground">
            <div><dt>You receive</dt><dd>{formatMoney(shown.minor, card.currency)}</dd></div>
            {card.feeMinor > 0 && <div><dt>Fee, included in the price</dt><dd>{formatMoney(card.feeMinor, card.currency)}</dd></div>}
            <div><dt>You pay</dt><dd>{num(shown.gems)} gems</dd></div>
            <div><dt>Left afterwards</dt><dd>{num(Math.max(0, gems - shown.gems))} gems</dd></div>
            <div><dt>For use in</dt><dd>{countryName(country)}</dd></div>
          </dl>
        )}

        <label className="flex cursor-pointer items-start gap-3 text-sm leading-5">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-4.5 shrink-0 accent-(--primary)" />
          I want to use this card in {inCountry(countryName(country))}. An admin checks the request and sends the card to my account email. If it is declined, my gems come back.
        </label>
        <Button type="button" size="lg" disabled={!shown || !agreed || shown.gems > gems} busy={send.isPending} busyLabel="Sending…" onClick={() => shown && send.mutate(shown)}>
          {shown ? `Use ${num(shown.gems)} gems` : "Choose an amount"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
