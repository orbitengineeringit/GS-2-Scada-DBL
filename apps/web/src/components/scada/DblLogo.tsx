import React from 'react';
import dblMark from '../../assets/dbl-mark.webp';

interface DblLogoProps {
  className?: string;
  variant?: 'full' | 'icon-only' | 'stacked';
}

/**
 * Official Logo Component for Dilip Buildcon Limited (DBL)
 * Uses high-resolution client-provided swirl mark (/assets/dbl-swirl-logo.png)
 * and corporate brand typography matching the exact target design.
 */
export const DblLogo: React.FC<DblLogoProps> = ({ className = '', variant = 'full' }) => {
  if (variant === 'icon-only') {
    return (
      <img
        src={dblMark}
        alt="DBL Logo"
        className={`max-w-full object-contain shrink-0 ${className}`}
      />
    );
  }

  if (variant === 'stacked') {
    return (
      <div className={`flex flex-col items-center justify-center text-center max-w-full min-w-0 ${className}`}>
        <img
          src={dblMark}
          alt="Dilip Buildcon Limited"
          className="w-12 h-12 sm:w-14 sm:h-14 object-contain mx-auto shrink-0"
        />
        <span className="text-[13px] sm:text-[14px] font-bold text-slate-950 dark:text-white tracking-[0.06em] uppercase mt-1 leading-tight font-serif">
          DILIP BUILDCON LIMITED
        </span>
        <span className="text-[8px] sm:text-[9px] font-bold text-slate-600 dark:text-slate-200 tracking-[0.2em] uppercase mt-0.5 leading-tight font-sans">
          INFRASTRUCTURE & BEYOND
        </span>
      </div>
    );
  }

  // Full horizontal layout for top-left masthead (clean typography directly over sky background)
  return (
    <div className={`flex items-center gap-2 sm:gap-3 select-none max-w-full min-w-0 ${className}`}>
      <img
        src={dblMark}
        alt="Dilip Buildcon Limited"
        width={97}
        height={91}
        className="h-[34px] sm:h-[50px] w-auto object-contain shrink-0"
      />
      <div className="flex flex-col text-left justify-center min-w-0">
        <span className="text-[13px] sm:text-[17px] font-bold text-slate-950 dark:text-white tracking-[0.05em] uppercase leading-tight font-serif whitespace-nowrap">
          <span className="hidden sm:inline">DILIP BUILDCON LIMITED</span>
          <span className="sm:hidden">DBL</span>
        </span>
        <span className="hidden sm:block text-[8px] sm:text-[9.5px] font-bold text-slate-700 dark:text-slate-200 tracking-[0.22em] uppercase leading-tight font-sans mt-0.5 whitespace-nowrap">
          INFRASTRUCTURE & BEYOND
        </span>
      </div>
    </div>
  );
};
