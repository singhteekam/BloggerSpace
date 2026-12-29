// The short fade on every page change. Plain CSS: the server-rendered page is visible at once,
// without waiting for a script.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>;
}
