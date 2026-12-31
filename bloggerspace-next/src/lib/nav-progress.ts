// The bootstrap instrumentation and React tree can run in separate bundles.
const eventName = "bs:navigation-start";
export function navigationStarted(url: string) {
  window.dispatchEvent(new CustomEvent<string>(eventName, { detail: url }));
}

export function onNavigationStarted(next: (url: string) => void) {
  const receive = (event: Event) => next((event as CustomEvent<string>).detail);
  window.addEventListener(eventName, receive);
  return () => window.removeEventListener(eventName, receive);
}
