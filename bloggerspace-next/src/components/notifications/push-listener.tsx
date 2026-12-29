"use client";

import { useEffect } from "react";
import { toast } from "sonner";

// Shows a toast when a push notification arrives while the site tab is focused
// (background notifications are handled by the service worker). No-ops cleanly
// when push isn't configured/supported.
export function PushListener() {
  useEffect(() => {
    // The messaging script is only fetched where notifications were allowed.
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
    let cleanup: (() => void) | undefined;
    import("@/lib/firebase/messaging").then(({ onForegroundMessage }) => onForegroundMessage((title, body, link) => {
      toast(title, {
        description: body,
        action: link
          ? { label: "View", onClick: () => window.open(link, "_blank", "noopener,noreferrer") }
          : undefined,
      });
    })).then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup?.();
  }, []);

  return null;
}
