import React from "react";

// CreditSim logo: a "C" (credit) with rising bars (debt going down, score going up).
export function LogoIcon({ size = 36 }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label="CreditSim logo">
      <defs>
        <linearGradient id="cs-logo-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1d4ed8" /><stop offset="1" stopColor="#0b1f4d" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill="url(#cs-logo-grad)" />
      <path d="M47.3 20.7A20 20 0 1 0 47.3 43.3" fill="none" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" />
      <rect x="26" y="33" width="4.5" height="9" rx="1.5" fill="#38bdf8" />
      <rect x="32.5" y="27" width="4.5" height="15" rx="1.5" fill="#38bdf8" />
      <rect x="39" y="20" width="4.5" height="22" rx="1.5" fill="#e0f2fe" />
    </svg>
  );
}

export function LogoWord({ dark = false }) {
  return (
    <span className="logo-word">
      <span style={{ color: dark ? "#ffffff" : "#0b1f4d" }}>Credit</span>
      <span style={{ color: dark ? "#7dd3fc" : "#1d4ed8" }}>Sim</span>
    </span>
  );
}
