"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

const CHANGED = "bs-stored";
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(CHANGED, cb);
  return () => { window.removeEventListener("storage", cb); window.removeEventListener(CHANGED, cb); };
}
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };

/** A small setting kept in this browser. The server and the first render use `initial`. */
export function useStored<T>(key: string, initial: T) {
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const value = useMemo<T>(() => { try { return raw === null ? initial : JSON.parse(raw); } catch { return initial; } }, [raw, initial]);
  const save = useCallback((next: T) => {
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode: nothing is remembered */ }
    window.dispatchEvent(new Event(CHANGED));
  }, [key]);
  return [value, save] as const;
}
