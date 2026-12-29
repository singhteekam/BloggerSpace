"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { CHAT_BOT_NAME } from "@/lib/constants/chat";

// The chat needs a large script. Readers who never open it never download it.
const ChatPanel = dynamic(() => import("./chat-panel").then((m) => m.ChatPanel), { ssr: false });

/** Pages where people write: a floating button would lie on their text. */
const WRITING = /^\/(bloggerspace\/(newblog|community\/new)|reviewer\/blog\/)/;

export function ChatWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const [hidden, setHidden] = useState(false);

  // Out of the way when the footer is on the screen.
  useEffect(() => {
    const footer = document.querySelector("footer");
    if (!footer) return;
    const seen = new IntersectionObserver(([entry]) => setHidden(entry.isIntersecting), { threshold: 0.05 });
    seen.observe(footer);
    return () => seen.disconnect();
  }, []);

  if (WRITING.test(pathname)) return null;

  return (
    <div data-chat>
      <button
        type="button"
        onClick={() => { setUsed(true); setOpen(!open); }}
        aria-label={open ? "Close chat" : `Ask ${CHAT_BOT_NAME}`}
        aria-expanded={open}
        title={open ? undefined : `Ask ${CHAT_BOT_NAME}`}
        className={cn(
          "fixed bottom-5 right-5 z-50 flex size-12 max-sm:bottom-3 max-sm:right-3 max-sm:size-11 items-center justify-center rounded-full border border-border bg-card text-primary shadow-md transition-[transform,opacity,background-color] duration-300 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          hidden && !open && "pointer-events-none translate-y-24 opacity-0",
        )}
      >
        {open ? <X className="size-5" /> : <MessageCircle className="size-5" />}
      </button>
      {used && <ChatPanel open={open} onClose={() => setOpen(false)} />}
    </div>
  );
}
