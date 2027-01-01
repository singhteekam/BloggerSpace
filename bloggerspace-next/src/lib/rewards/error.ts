import { isAxiosError } from "axios";

type Body = { error?: unknown; code?: string; quote?: { gems: number; minor: number; label: string } };
export const rewardBody = (e: unknown): Body => (isAxiosError(e) && e.response?.data && typeof e.response.data === "object" ? (e.response.data as Body) : {});
/** The server's own sentence, which says what to do next. */
export function rewardError(e: unknown, fallback: string) {
  const text = rewardBody(e).error;
  return typeof text === "string" && text ? text : fallback;
}
