import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminOnly } from "@/components/admin/kit";
import { Studio } from "@/components/admin/editorial/studio";

export const metadata: Metadata = { title: "AI Editorial Studio", robots: { index: false, follow: false } };

export default function Page() {
  return <Suspense><AdminOnly><Studio /></AdminOnly></Suspense>;
}
