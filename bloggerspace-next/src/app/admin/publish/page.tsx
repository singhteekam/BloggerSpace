import { redirect } from "next/navigation";
import { studioHref } from "@/lib/api/editorial";

// Publishing moved into the studio. The old address still works.
export default function Page() {
  redirect(studioHref("planner"));
}
