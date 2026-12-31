/**
 * What a rejected sign-in means for the page somebody is on. Reading a blog never needs an account,
 * so a login that has run out must not move a reader away from it.
 */

// Pages anybody may read. A page that is not listed keeps the strict rule: go and sign in.
const PUBLIC_PAGES = /^\/(?:$|(?:blogs|user|community)(?:\/|$)|(?:about|aboutdeveloper|gems|adminblogs|contact|guidelines|privacypolicy|reviews|termsandconditions)\/?$)/;

export const isPublicPage = (path: string) => PUBLIC_PAGES.test(path);

export type SessionDecision =
  | "ignore" // an answer to an older login, or to no login at all
  | "sign-in-page" // a page for members
  | "stay" // the page asked on its own: show the guest view, say nothing
  | "ask"; // the person pressed something: stay, and offer to sign in

export function sessionDecision(r: {
  sentToken: string | null | undefined;
  currentToken: string | null;
  page: string;
  method?: string;
  background?: boolean;
}): SessionDecision {
  if (!r.sentToken || r.sentToken !== r.currentToken) return "ignore";
  if (!isPublicPage(r.page)) return "sign-in-page";
  return r.background || (r.method ?? "get").toLowerCase() === "get" ? "stay" : "ask";
}
