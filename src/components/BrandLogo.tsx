import React from 'react';

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-9 w-9' }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="48" height="48" rx="12" className="fill-emerald-800 dark:fill-emerald-700" />
      <rect
        x="3"
        y="3"
        width="42"
        height="42"
        rx="9.5"
        className="stroke-amber-400/70"
        strokeWidth="1.5"
      />
      {/* Open Book & Arch Emblem */}
      <path
        d="M24 11L32 16.5V21C32 27.5 28.6 32.8 24 35.5C19.4 32.8 16 27.5 16 21V16.5L24 11Z"
        className="fill-emerald-950/30 stroke-amber-300"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M17.5 26.5C19.6 25.5 22 25.8 24 27.2C26 25.8 28.4 25.5 30.5 26.5"
        className="stroke-white"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M24 16V27.2"
        className="stroke-amber-300"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle cx="24" cy="14" r="1.5" className="fill-amber-300" />
    </svg>
  );
}
