import type { Metadata } from "next";
import { AdminOnly } from "@/components/admin/kit";
import { EmailActivity } from "@/components/admin/moderation/email-activity";

export const metadata: Metadata = { title: "Email activity", robots: { index: false, follow: false } };
export default function Page() {
  return <AdminOnly><EmailActivity /></AdminOnly>;
}
