"use client";

import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import Link from "@/components/ui/link";
import { CreatorArt } from "./creator-art";

type Props = {
  title: string; text: string; ctaLabel: string; href: string; rewardsHref: string;
  earning: boolean; publishingOpen: boolean;
  onStart: () => void; onLater: () => void; onClose: () => void;
};

/** Opens only after a click. In the middle on a computer, from the bottom edge on a phone. */
export function InviteDialog({ title, text, ctaLabel, href, rewardsHref, earning, publishingOpen, onStart, onLater, onClose }: Props) {
  const points = [
    "Write about topics you love",
    "Build your public writer profile",
    ...(earning ? ["Earn gems for eligible original blogs", "Redeem eligible rewards for gift cards"] : ["Get feedback from a person before anything is published"]),
  ];
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-y-auto p-0 max-sm:bottom-0 max-sm:top-auto max-sm:max-w-none max-sm:translate-y-0 max-sm:rounded-b-none sm:max-w-md">
        <div className="bg-muted px-6 pb-2 pt-6"><CreatorArt gems={earning} className="mx-auto h-32 w-auto" /></div>
        <div className="px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] pt-5">
          <p className="text-[0.6875rem] font-bold uppercase tracking-[0.13em] text-primary">BloggerSpace Creator Program</p>
          <DialogTitle className="mt-1.5 font-serif text-2xl leading-tight tracking-[-0.015em]">{title}</DialogTitle>
          <DialogDescription className="mt-2 text-[0.9375rem] leading-6">{text}</DialogDescription>
          <ul className="mt-4 space-y-2 text-[0.9375rem]">
            {points.map((p) => <li key={p} className="flex items-start gap-2.5"><Check aria-hidden="true" className="mt-1 size-4 shrink-0 text-primary" />{p}</li>)}
          </ul>
          <div className="mt-5 grid gap-2">
            <Button asChild size="lg"><Link href={href} onClick={onStart}>{ctaLabel}<ArrowRight className="size-4" /></Link></Button>
            <div className="grid grid-cols-2 gap-2">
              <Button asChild variant="outline"><Link href={rewardsHref} onClick={onClose}>{earning ? "Explore Rewards" : "How it works"}</Link></Button>
              <Button type="button" variant="ghost" onClick={onLater}>Maybe Later</Button>
            </div>
          </div>
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            {publishingOpen
              ? "Submitting a blog does not guarantee publication or gems. Rewards depend on eligibility, editorial review, publication and availability in your country."
              : "New blogs are not being published at the moment. You can write and submit one; it stays private until it has been reviewed and publishing opens again."}
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
