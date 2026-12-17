import React from 'react';

interface LimkoLogoProps {
  compact?: boolean;
  className?: string;
}

export const LimkoLogo: React.FC<LimkoLogoProps> = ({ compact = false, className = '' }) => {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width="30"
        height="30"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id="limkoMarkA" x1="12" y1="8" x2="54" y2="34" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A78BFA" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
          <linearGradient id="limkoMarkB" x1="14" y1="30" x2="52" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7C3AED" />
            <stop offset="100%" stopColor="#2563EB" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="14" fill="#121726" stroke="#28314A" strokeWidth="1.5" />
        <path d="M19 14L49 32L27 37L19 14Z" fill="url(#limkoMarkA)" />
        <path d="M19 14L27 37L19 50V14Z" fill="#5B21B6" />
        <path d="M19 50L27 37L49 32L19 50Z" fill="url(#limkoMarkB)" />
        <polygon points="28,26 37,32 28,38" fill="#090B11" />
      </svg>
      {!compact && (
        <span className="font-[var(--font-display)] text-[17px] font-bold tracking-tight text-slate-100">
          LIMKO <span className="limko-gradient-text">AI</span>
        </span>
      )}
    </span>
  );
};
