import { keepAddresses } from "@/lib/utils/keep-addresses";

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** A mail address people can read and click. See keepAddresses for why it is written as HTML. */
export function MailLink({ address, className = "" }: { address: string; className?: string }) {
  const a = escape(address);
  return <span className="contents" dangerouslySetInnerHTML={{ __html: keepAddresses(`<a href="mailto:${a}" class="${escape(className)}">${a}</a>`) }} />;
}
