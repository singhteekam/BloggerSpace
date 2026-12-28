import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminOnly } from "@/components/admin/kit";
import { Inbox } from "@/components/admin/moderation/inbox";
import { SECTIONS, type SectionKey } from "@/components/admin/moderation/sections";

export const metadata: Metadata = { title: "Moderation", robots: { index: false, follow: false } };
export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(SECTIONS).map((k) => ({ section: k === "all" ? [] : [k] }));

export default async function Page({ params }: { params: Promise<{ section?: string[] }> }) {
  const key = (await params).section?.join("/") || "all";
  if (!(key in SECTIONS)) notFound();
  return <Suspense><AdminOnly><Inbox key={key} section={key as SectionKey} /></AdminOnly></Suspense>;
}
