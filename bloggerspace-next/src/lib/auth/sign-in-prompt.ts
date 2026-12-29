import { toast } from "sonner";

/**
 * Offers to sign in without leaving the page. It opens in a new tab, so the reading position and
 * anything typed stay here, and this tab notices the new login by itself.
 */
export function promptSignIn(message: string, href = "/login") {
  toast.error(message, { id: "sign-in", action: { label: "Sign in", onClick: () => { window.open(href, "_blank", "noopener"); } } });
}
