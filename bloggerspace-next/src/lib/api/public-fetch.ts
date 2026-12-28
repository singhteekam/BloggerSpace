const BASE = process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:5000";

/** The backend could not answer. NOT the same thing as "this does not exist". */
export class BackendUnavailableError extends Error {
  constructor(path: string, reason: string) {
    super(`Backend request failed (${reason}): ${path}`);
    this.name = "BackendUnavailableError";
  }
}

/**
 * Encode a route param for a backend URL. Next passes page params still
 * percent-encoded when they hold non-ASCII text, so decode first: encoding twice
 * would ask the backend for a slug that does not exist.
 */
export function pathParam(value: string): string {
  try {
    return encodeURIComponent(decodeURIComponent(value));
  } catch {
    return encodeURIComponent(value);
  }
}

type FetchOptions = { revalidate?: number; tags?: string[]; noStore?: boolean };

/**
 * GET a public resource where "missing" matters.
 *
 *   200            → the parsed body
 *   404            → null, so the page can call notFound()
 *   anything else  → throws, so the page answers 5xx (or keeps its last good copy)
 *
 * Treating an outage as "missing" would publish a false 404 for a live article
 * and cache it for the whole ISR window.
 */
export async function getOrNull<T>(path: string, opts: FetchOptions = {}): Promise<T | null> {
  return (await getWithMissing<T, unknown>(path, opts)).data;
}

/** The same, and what the backend says about a missing resource (its 404 body). */
export async function getWithMissing<T, M>(path: string, opts: FetchOptions = {}): Promise<{ data: T | null; missing?: M | null }> {
  let res: Response;
  try {
    res = await fetch(
      `${BASE}${path}`,
      opts.noStore ? { cache: "no-store" } : { next: { revalidate: opts.revalidate, tags: opts.tags } },
    );
  } catch (error) {
    throw new BackendUnavailableError(path, error instanceof Error ? error.message : "network");
  }
  if (res.status === 404) return { data: null, missing: (await res.json().catch(() => null)) as M | null };
  if (!res.ok) throw new BackendUnavailableError(path, `HTTP ${res.status}`);
  return { data: (await res.json()) as T };
}

/** Same, for endpoints that always exist: a 404 here is a fault too. */
export async function getOrThrow<T>(path: string, opts: FetchOptions = {}): Promise<T> {
  const data = await getOrNull<T>(path, opts);
  if (data === null) throw new BackendUnavailableError(path, "HTTP 404");
  return data;
}
