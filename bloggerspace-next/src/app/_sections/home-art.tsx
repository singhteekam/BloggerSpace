/** Reading, writing and passing it on. Drawn for this page; the colours follow the theme. */
export function HomeArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 480 372" aria-hidden="true" className={className} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <ellipse cx="240" cy="346" rx="196" ry="14" fill="var(--soft)" opacity=".45" />
      {/* the line of a thought, from the pen to the reader */}
      <path d="M404 128C372 44 300 18 232 40S108 62 74 128" stroke="var(--main)" strokeWidth="3" strokeDasharray="2 11" opacity=".55" />

      {/* a place */}
      <g transform="rotate(-7 122 172)">
        <rect x="56" y="112" width="132" height="116" rx="14" fill="var(--paper)" stroke="var(--edge)" strokeWidth="2" />
        <path d="M66 126a8 8 0 0 1 8-8h96a8 8 0 0 1 8 8v52H66z" fill="var(--soft)" />
        <circle cx="152" cy="138" r="10" fill="var(--warm)" />
        <path d="M66 178l30-34 20 22 12-13 50 25z" fill="var(--leaf)" />
        <path d="M66 178l30-34 14 15-18 19z" fill="var(--main)" opacity=".85" />
        <path d="M70 196h70M70 210h44" stroke="var(--edge)" strokeWidth="6" />
      </g>
      {/* a story */}
      <g transform="rotate(4 246 116)">
        <rect x="182" y="66" width="132" height="104" rx="14" fill="var(--main)" />
        <path d="M204 104c0-10 5-16 14-18l3 6c-5 2-7 5-7 9h8v14h-18zM228 104c0-10 5-16 14-18l3 6c-5 2-7 5-7 9h8v14h-18z" fill="var(--paper)" />
        <path d="M204 134h88M204 148h56" stroke="var(--paper)" strokeWidth="6" opacity=".6" />
      </g>
      {/* an answer */}
      <g transform="rotate(6 348 206)">
        <path d="M300 172a14 14 0 0 1 14-14h72a14 14 0 0 1 14 14v44a14 14 0 0 1-14 14h-38l-20 17v-17h-14a14 14 0 0 1-14-14z" fill="var(--paper)" stroke="var(--edge)" strokeWidth="2" />
        <path d="M350 214c-22-13-24-22-20-30 4-7 14-7 20 2 6-9 16-9 20-2 4 8 2 17-20 30z" fill="var(--blush)" />
      </g>

      {/* the open book */}
      <path d="M64 262c56-20 120-18 176 10v72c-56-26-120-28-176-10z" fill="var(--deep)" />
      <path d="M416 262c-56-20-120-18-176 10v72c56-26 120-28 176-10z" fill="var(--deep)" />
      <path d="M74 250c54-18 114-14 166 14v68c-52-25-112-28-166-13z" fill="var(--paper)" stroke="var(--edge)" strokeWidth="2" />
      <path d="M406 250c-54-18-114-14-166 14v68c52-25 112-28 166-13z" fill="var(--paper)" stroke="var(--edge)" strokeWidth="2" />
      <path d="M96 266c38-10 78-8 118 6M96 282c38-10 78-8 118 6M96 298c26-7 52-7 78-2" stroke="var(--edge)" strokeWidth="5" />
      <path d="M266 272c40-14 80-16 118-6M266 288c26-9 52-13 78-13" stroke="var(--edge)" strokeWidth="5" />
      <path d="M266 304c18-6 34-9 52-11" stroke="var(--main)" strokeWidth="5" />
      <path d="M240 264v68" stroke="var(--edge)" strokeWidth="3" />

      {/* the pen */}
      <g transform="rotate(38 372 228)">
        <path d="M362 126h22v132l-11 24-11-24z" fill="var(--warm)" />
        <path d="M373 126h11v132l-11 24z" fill="var(--blush)" opacity=".55" />
        <path d="M362 258h22l-11 24z" fill="var(--paper)" />
        <path d="M369 272.500h8l-4 9.500z" fill="var(--deep)" />
        <rect x="362" y="112" width="22" height="18" rx="5" fill="var(--main)" />
      </g>
      {/* a plant on the desk */}
      <path d="M22 300h44l-5 42H27z" fill="var(--blush)" />
      <path d="M44 300v-44" stroke="var(--leaf)" strokeWidth="4" />
      <path d="M44 276c-2-18-14-26-30-26 0 16 12 27 30 26zM44 262c2-18 12-28 28-29 1 17-10 29-28 29z" fill="var(--leaf)" />
    </svg>
  );
}
