import { getOrThrow } from "@/lib/api/public-fetch";
import { CACHE_TAGS, REVALIDATE } from "@/lib/constants/revalidate";
import type { PublicProgram } from "@/lib/rewards/program";

/**
 * Read by the website's server and shared by all visitors, so it adds no request to a page view.
 * The pages stand without it: then they show no invitation and no numbers.
 */
export async function fetchRewardProgram(): Promise<PublicProgram | null> {
  try {
    return await getOrThrow<PublicProgram>("/api/users/reward-program", { revalidate: REVALIDATE.PROGRAM, tags: [CACHE_TAGS.PROGRAM] });
  } catch {
    return null;
  }
}
