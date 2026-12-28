"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { apiMessage } from "@/lib/api/content";
import { submissionsApi, type Target } from "@/lib/api/moderation";

/** Opens the editor for an own public text. */
export function useEditOwn() {
  const router = useRouter();
  return async (target: Target) => {
    try {
      const { id } = await submissionsApi.open(target);
      router.push(`/bloggerspace/submissions?edit=${id}`);
    } catch (err) {
      toast.error(apiMessage(err));
    }
  };
}
