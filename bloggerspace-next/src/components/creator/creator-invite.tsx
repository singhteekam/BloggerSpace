"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import type { InvitationSettings } from "@/lib/rewards/program";
import { cn } from "@/lib/utils/cn";
import { InviteCard } from "./invite-card";
import { markShown, mayInvite, waitDays } from "./invite-state";

const InviteDialog = dynamic(() => import("./invite-dialog").then((m) => m.InviteDialog), { ssr: false });

type Props = {
  place: "home" | "blog";
  settings: InvitationSettings;
  /** New blogs can become public at the moment. */
  publishingOpen: boolean;
  /** Publishing is open and at least one country can redeem. */
  earning: boolean;
  /** The question that fits the blog. */
  prompt?: string;
};

/** Something more important is on the screen, or the same message is there already. */
function busy() {
  const focused = document.activeElement;
  if (focused instanceof HTMLInputElement || focused instanceof HTMLTextAreaElement) return true;
  if (document.querySelector('.fc-consent-root, [role="dialog"], [data-chat] [aria-expanded="true"], .adsbygoogle[data-anchor-status="displayed"]')) return true;
  const section = document.getElementById("creator-program")?.getBoundingClientRect();
  return Boolean(section && section.top < window.innerHeight && section.bottom > 0);
}

/**
 * The invitation to write. It is placed on the homepage and on blogs only, so sign-in, editor, settings,
 * wallet, admin and error pages can never show it. Everything is decided in the browser.
 */
export function CreatorInvite({ place, settings, publishingOpen, earning, prompt }: Props) {
  const { user, isLoading } = useAuth();
  const [state, setState] = useState<"off" | "waiting" | "shown">("off");
  const [more, setMore] = useState(false);
  const { enabled, delaySeconds, scrollPercent, readPercent } = settings;
  // Somebody who earned gems, reviews or runs the site needs no invitation.
  const contributor = Boolean(user && ((user.gems ?? 0) > 0 || user.role !== "user"));

  useEffect(() => {
    if (!enabled || isLoading) return;
    const timer = window.setTimeout(() => setState((now) => (now === "shown" ? now : !contributor && mayInvite() ? "waiting" : "off")), 0);
    return () => window.clearTimeout(timer);
  }, [enabled, isLoading, contributor]);

  useEffect(() => {
    if (state !== "waiting") return;
    const show = () => { markShown(); setState("shown"); };
    if (place === "blog") {
      // Already in its place at the end of the text. It appears once the reader gets near.
      let frame = 0;
      const look = () => {
        frame = 0;
        const body = document.getElementById("blog-body")?.getBoundingClientRect();
        if (body && body.height > 0 && (window.innerHeight - body.top) / body.height >= readPercent / 100 && !document.querySelector(".fc-consent-root")) show();
      };
      const soon = () => { frame ||= requestAnimationFrame(look); };
      soon();
      window.addEventListener("scroll", soon, { passive: true });
      return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", soon); };
    }
    let active = 0, deepest = 0, last = Date.now();
    // The depth is noted on every scroll: somebody may look down and be back before the next second.
    const touch = () => { last = Date.now(); deepest = Math.max(deepest, window.scrollY); };
    const signs = ["scroll", "pointermove", "keydown", "touchstart"] as const;
    signs.forEach((s) => window.addEventListener(s, touch, { passive: true }));
    const timer = window.setInterval(() => {
      // Seconds count only while somebody is really reading this tab.
      if (document.hidden || Date.now() - last > 15_000) return;
      active++;
      const rest = document.documentElement.scrollHeight - window.innerHeight;
      if (active >= delaySeconds && rest > 0 && (deepest / rest) * 100 >= scrollPercent && !busy()) show();
    }, 1000);
    return () => { window.clearInterval(timer); signs.forEach((s) => window.removeEventListener(s, touch)); };
  }, [state, place, delaySeconds, scrollPercent, readPercent]);

  if (state === "off" || (place === "home" && state !== "shown")) return null;

  const from = place === "home" ? "invite-home" : "invite-blog";
  const end = (days: number) => { waitDays(days); setMore(false); setState("off"); };
  const shared = {
    title: (place === "blog" && prompt) || settings.title,
    text: settings.text,
    ctaLabel: settings.ctaLabel,
    href: `${user ? "/bloggerspace/newblog" : "/signup"}?from=${from}`,
    earning,
    onStart: () => end(settings.closeDays), // the editor itself ends invitations for good
    onLater: () => end(settings.laterDays),
  };
  return (
    <div
      data-creator-invite={state}
      className={cn(
        place === "home"
          ? "invite-in fixed bottom-3 left-3 right-[4.25rem] z-40 pb-[env(safe-area-inset-bottom,0px)] sm:bottom-5 sm:left-5 sm:right-auto sm:w-[22rem]"
          : "mt-9 transition-opacity duration-500 motion-reduce:transition-none",
        place === "blog" && state === "waiting" && "pointer-events-none opacity-0",
      )}
      inert={state === "waiting"}
    >
      <InviteCard {...shared} floating={place === "home"} onMore={() => setMore(true)} onClose={() => end(settings.closeDays)} />
      {more && <InviteDialog {...shared} title={settings.title} publishingOpen={publishingOpen} rewardsHref={`/gems?from=${from}`} onClose={() => setMore(false)} />}
    </div>
  );
}
