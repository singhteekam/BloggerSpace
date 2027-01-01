import { cn } from "@/lib/utils/cn";

const Gem = ({ x, y, size, delay }: { x: number; y: number; size: number; delay: string }) => (
  <g className="float-gem" style={{ animationDelay: delay }}>
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-9-6 H9 L14 1 L0 16 L-14 1 Z" fill="var(--primary)" />
      <path d="M-9-6 L-5 1 L0-6 L5 1 L9-6 M-14 1 H14 M-5 1 L0 16 L5 1" fill="none" stroke="var(--card)" strokeWidth="1.3" strokeLinejoin="round" opacity="0.75" />
    </g>
  </g>
);

/** An open notebook, a pen and three slowly floating gems. Part of the page, so nothing is downloaded. */
export function CreatorArt({ className, gems = true }: { className?: string; gems?: boolean }) {
  return (
    <svg viewBox="0 0 240 150" aria-hidden="true" className={cn("block", className)}>
      <ellipse cx="120" cy="134" rx="92" ry="9" fill="var(--foreground)" opacity="0.07" />
      <path d="M120 52 C98 38 62 38 36 46 V122 C62 114 98 114 120 128 Z" fill="var(--card)" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M120 52 C142 38 178 38 204 46 V122 C178 114 142 114 120 128 Z" fill="var(--card)" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M50 62 C68 57 90 58 106 65 M50 76 C68 71 90 72 106 79 M50 90 C64 86 78 86 90 89" fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" opacity="0.4" />
      <path d="M134 65 C146 59 160 57 172 58" fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinecap="round" opacity="0.4" />
      <path className="draw-line" pathLength="1" d="M134 84 C146 78 152 90 162 83 S176 78 180 80" fill="none" stroke="var(--accent)" strokeWidth="3.5" strokeLinecap="round" />
      <g transform="translate(181 80) rotate(38)">
        <path d="M0 0 L-5-12 V-52 H5 V-12 Z" fill="var(--accent)" />
        <path d="M0 0 L-5-12 H5 Z" fill="var(--foreground)" />
        <path d="M-5-46 H5" stroke="var(--foreground)" strokeWidth="2.5" opacity="0.55" />
      </g>
      {gems && <><Gem x={40} y={24} size={0.85} delay="0s" /><Gem x={92} y={16} size={0.6} delay="-1.6s" /><Gem x={146} y={22} size={0.75} delay="-2.9s" /></>}
    </svg>
  );
}
