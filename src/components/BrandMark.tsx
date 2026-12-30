import { useState } from 'react';
import { getSafeLogoSrc } from '../lib/format.ts';

interface BrandMarkProps {
  logoUrl: string | null;
  companyName: string;
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
}

export function BrandMark({ logoUrl, companyName, size = 'md', inverted = false }: BrandMarkProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeSrc = getSafeLogoSrc(logoUrl);
  const boxClass = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-10 w-10' : 'h-8 w-8';

  if (safeSrc && !imgFailed) {
    return (
      <img
        src={safeSrc}
        alt={`${companyName} logo`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${boxClass} shrink-0 rounded-md object-contain bg-white border border-slate-200/80`}
      />
    );
  }

  return (
    <span
      className={`${boxClass} inline-flex shrink-0 items-center justify-center rounded-md ${
        inverted ? 'bg-white/12 text-white border border-white/20' : 'bg-navy-900 text-white'
      }`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        <path d="M9 10h6" />
        <path d="M9 13h3.5" />
      </svg>
    </span>
  );
}
