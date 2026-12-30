import { navigationStarted } from "@/lib/nav-progress";

/** Next.js calls this for links, `router.push` and back or forward. Not for `history.pushState`. */
export function onRouterTransitionStart(url: string) {
  navigationStarted(url);
}
