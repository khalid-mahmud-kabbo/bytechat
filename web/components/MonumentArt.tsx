/** A line drawing of the National Parliament House over green hills (sidebar decoration). */
export default function MonumentArt({ className = '', tone = 'white' }: { className?: string; tone?: 'white' | 'green' }) {
  const line = tone === 'green' ? '#12a868' : '#fff';
  return (
    <svg viewBox="0 0 180 150" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="glow" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={line} stopOpacity="0.28" />
          <stop offset="1" stopColor={line} stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx="90" cy="92" rx="70" ry="52" fill="url(#glow)" />
      <path d="M0 150V112q40-26 90-8t90-4v50z" fill="#0f8a4f" opacity="0.75" />
      <path d="M0 150v-22q50-18 95-4t85-6v32z" fill="#06572f" opacity="0.9" />
      <g fill="none" stroke={line} strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" opacity="0.92">
        {/* central spire */}
        <path d="M58 122 90 14l32 108" />
        <path d="M70 122 90 52l20 70" />
        <path d="M80 122 90 90l10 32" />
        <path d="M66 84h48M62 100h56M76 66h28" />
        {/* side wings */}
        <path d="M18 122v-26h34v26M128 122v-26h34v26" />
        <circle cx="35" cy="108" r="6" />
        <circle cx="145" cy="108" r="6" />
        <path d="M18 96l17-14 17 14M128 96l17-14 17 14" />
        <path d="M30 122V112M40 122V112M140 122V112M150 122V112" />
        <path d="M10 122h160" />
      </g>
      {/* small trees */}
      <g fill="#0b6d3b">
        <circle cx="14" cy="128" r="6" /><circle cx="26" cy="130" r="5" /><circle cx="154" cy="130" r="5" /><circle cx="168" cy="128" r="6" />
      </g>
    </svg>
  );
}
