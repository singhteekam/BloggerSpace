// The blogs opened in this browser and how far they were read. Only on this device: nothing is sent.
const KEY = "bs.reading";
const MAX = 20;
export const READING_CHANGED = "bs-reading";
export type Reading = {
  slug: string; title: string; category: string;
  /** 0–100 of the text. */
  percent: number;
  /** The section at the top of the screen and the distance from it, in parts of the text's height. */
  heading?: string; headingText?: string; offset?: number;
  at: number;
};

const ok = (r: unknown): r is Reading => {
  const x = r as Reading | null;
  return Boolean(x) && typeof x!.slug === "string" && typeof x!.title === "string" && Number.isFinite(x!.percent) && Number.isFinite(x!.at);
};
export function readings(): Reading[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter(ok).slice(0, MAX) : [];
  } catch { return []; }
}
function store(list: Reading[]) {
  try {
    if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
    else localStorage.removeItem(KEY);
  } catch { /* private mode or full: reading works without it */ }
  window.dispatchEvent(new Event(READING_CHANGED));
}
export const remember = (entry: Reading) => store([entry, ...readings().filter((r) => r.slug !== entry.slug)]);
export const forget = (slug: string) => store(readings().filter((r) => r.slug !== slug));
export const forgetAll = () => store([]);

/** Begun but not finished. */
export const unfinished = (r: Reading) => r.percent >= 8 && r.percent < 93;
