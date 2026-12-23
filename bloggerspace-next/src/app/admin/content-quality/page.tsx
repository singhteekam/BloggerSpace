import { redirect } from "next/navigation";
import { studioHref } from "@/lib/api/editorial";

// The list of blogs is a section of the studio now. Old links keep their filters.
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) if (typeof v === "string" && k !== "tab") p.set(k, v);
  redirect(studioHref("library", p.toString()));
}
