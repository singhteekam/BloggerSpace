"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteLocalDraft, deleteOldLocalDrafts, draftKey, fingerprint, getLocalDraft, putLocalDraft, type LocalDraft } from "@/lib/drafts/local-drafts";

type Options<T> = {
  userId: string | undefined;
  /** Which text this is, such as "blog:123" or "blog:new". */
  scope: string;
  /** Everything the writer can lose. */
  value: T;
  /** False while the stored version is still loading. */
  ready: boolean;
  onRestore: (value: T) => void;
};

const LEAVE = "You have unsaved changes. A copy stays on this device. Leave this page?";

/**
 * Protects unsaved writing: keeps a copy in this browser a moment after typing stops, offers it
 * again after a refresh or a crash, and warns before the page is left. It never contacts the server.
 */
export function useDraftGuard<T>({ userId, scope, value, ready, onRestore }: Options<T>) {
  const key = userId ? draftKey(userId, scope) : null;
  const print = useMemo(() => fingerprint(value), [value]);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<(LocalDraft<T> & { outdated: boolean }) | null>(null);
  const [localAt, setLocalAt] = useState<number | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const checkedKey = useRef<string | null>(null);

  const dirty = baseline !== null && print !== baseline;
  const now = useRef({ key, print, value, dirty, baseline, blocked: false });
  now.current = { key, print, value, dirty, baseline, blocked: recovery !== null };

  // Once per text, when the stored version is on the screen.
  useEffect(() => {
    if (!key || !userId || !ready || checkedKey.current === key) return;
    checkedKey.current = key;
    const base = now.current.print;
    setBaseline(base);
    let live = true;
    void deleteOldLocalDrafts(userId).then(() => getLocalDraft<T>(key)).then((found) => {
      if (!live || !found) return;
      if (fingerprint(found.value) === base) void deleteLocalDraft(key); // it was saved after all
      else setRecovery({ ...found, outdated: found.base !== base });
    });
    return () => { live = false; checkedKey.current = null; };
  }, [key, userId, ready]);

  const keep = useCallback(async () => {
    const c = now.current;
    if (!c.key || !c.dirty || c.blocked || c.baseline === null) return;
    const at = Date.now();
    const ok = await putLocalDraft({ key: c.key, userId: c.key.split("|")[0], savedAt: at, base: c.baseline, value: c.value });
    // Saved on the server in the meantime: the copy is not needed any more.
    if (now.current.key === c.key && !now.current.dirty) void deleteLocalDraft(c.key);
    else setLocalAt(ok ? at : null);
  }, []);

  useEffect(() => {
    if (!dirty) {
      if (baseline !== null && key && !recovery) { void deleteLocalDraft(key); setLocalAt(null); }
      return;
    }
    const t = setTimeout(() => void keep(), 1200);
    return () => clearTimeout(t);
  // `recovery` is left out: answering the question must not remove the copy by itself.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [print, dirty, keep]);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") void keep(); };
    const onUnload = (e: BeforeUnloadEvent) => { if (now.current.dirty) { void keep(); e.preventDefault(); } };
    // The router has no way to hold a navigation, so links on the page are asked first.
    const onClick = (e: MouseEvent) => {
      if (!now.current.dirty || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.closest(".tiptap")) return;
      const to = new URL(a.href, location.href);
      if (!/^https?:$/.test(to.protocol) || (to.pathname === location.pathname && to.search === location.search)) return;
      void keep();
      if (!window.confirm(LEAVE)) { e.preventDefault(); e.stopPropagation(); }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
      void keep(); // the back button: keep the last words too
    };
  }, [keep]);

  /** Call after the server has stored `value` (the one that was sent, not what was typed since). */
  const saved = useCallback((value: T, nextScope?: string) => {
    const c = now.current;
    const base = fingerprint(value);
    if (c.key) void deleteLocalDraft(c.key);
    if (nextScope && c.key) checkedKey.current = draftKey(c.key.split("|")[0], nextScope);
    now.current = { ...c, baseline: base, dirty: c.print !== base };
    setBaseline(base);
    setSavedAt(Date.now());
    setLocalAt(null);
  }, []);

  const restore = () => {
    if (!recovery) return;
    onRestore(recovery.value);
    setLocalAt(recovery.savedAt);
    setRecovery(null);
  };
  const discard = () => {
    if (key) void deleteLocalDraft(key);
    setRecovery(null);
  };

  return { dirty, savedAt, localAt, recovery, restore, discard, saved };
}

export type DraftGuard = Pick<ReturnType<typeof useDraftGuard>, "dirty" | "savedAt" | "localAt">;
