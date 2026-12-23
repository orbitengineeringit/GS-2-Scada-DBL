import React from 'react';
import mark from '../../assets/orbit-login.webp';

interface OrbitLogoProps {
  className?: string;
}

/**
 * Official Logo Component for Orbit Engineering Solutions
 * Uses client-provided high-resolution emblem (/assets/orbit-logo-raw.png)
 * and corporate brand typography matching the exact target design.
 */
export const OrbitLogo: React.FC<OrbitLogoProps> = ({ className = 'h-10' }) => {
  return (
    <div className={`flex items-center gap-1.5 sm:gap-2.5 select-none max-w-full min-w-0 ${className}`}>
      {/* Official Orbit Logo Graphic */}
      <img
        src={mark}
        srcSet={`${mark} 4x, /assets/orbit_logo_swirl.png 14x`}
        width={853}
        height={548}
        alt="Orbit Engineering Solutions"
        className="h-[26px] sm:h-[38px] w-auto object-contain shrink-0"
      />

      {/* Orbit Typography */}
      <div className="flex flex-col text-left justify-center min-w-0">
        <div className="flex items-start leading-none">
          <span className="text-[14px] sm:text-[20px] font-black text-[#002868] dark:text-white tracking-wider leading-none font-sans whitespace-nowrap">
            ORBIT
            <span className="text-[8px] sm:text-[10px] font-bold ml-0.5 leading-none">
              ®
            </span>
          </span>
        </div>
        <span className="hidden sm:block text-[7.5px] sm:text-[8.5px] font-black text-[#002868] dark:text-sky-100 tracking-[0.16em] uppercase mt-0.5 leading-none font-sans whitespace-nowrap">
          ENGINEERING SOLUTIONS
        </span>
      </div>
    </div>
  );
};
