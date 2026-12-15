export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="qm-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a5b4fc" />
          <stop offset="1" stopColor="#3b82f6" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="8" fill="#0d0d14" />
      <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="url(#qm-logo)" strokeOpacity="0.45" />
      <ellipse cx="15" cy="10" rx="7" ry="2.8" fill="none" stroke="url(#qm-logo)" strokeWidth="2" />
      <path d="M8 10v11c0 1.55 3.13 2.8 7 2.8M22 10v4.5" fill="none" stroke="url(#qm-logo)" strokeWidth="2" strokeLinecap="round" />
      <path d="M8 15.5c0 1.55 3.13 2.8 7 2.8" fill="none" stroke="url(#qm-logo)" strokeWidth="2" strokeLinecap="round" />
      <path d="M22.5 17.5l1.05 2.45 2.45 1.05-2.45 1.05-1.05 2.45-1.05-2.45-2.45-1.05 2.45-1.05z" fill="#c7d2fe" />
    </svg>
  )
}
