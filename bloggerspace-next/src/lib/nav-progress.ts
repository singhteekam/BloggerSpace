// The router reports a started navigation (instrumentation-client.ts); the bar at the top listens.
type Listener = (url: string) => void;
let listener: Listener | null = null;

export const navigationStarted = (url: string) => listener?.(url);

export function onNavigationStarted(next: Listener) {
  listener = next;
  return () => { if (listener === next) listener = null; };
}
