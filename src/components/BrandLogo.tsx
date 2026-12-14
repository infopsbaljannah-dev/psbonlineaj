import React from 'react';

interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-9 w-9' }: BrandLogoProps) {
  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-stone-200/90 bg-white p-1 shadow-xs dark:border-stone-700 ${className}`}
    >
      <img
        src="/assets/aistudio/logo-AJ-rapor_c08ed6e7.png"
        alt="Logo Sekolah IAS Al-Jannah"
        className="h-full w-full object-contain"
      />
    </div>
  );
}
