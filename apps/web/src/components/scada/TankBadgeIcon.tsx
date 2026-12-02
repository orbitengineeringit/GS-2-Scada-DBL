import React, { useId } from 'react';

export const TankBadgeIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => {
  const uid = useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={`max-w-full shrink-0 ${className}`}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <defs>
        {/* 3D Cylinder metallic/water gradient */}
        <linearGradient id={`canisterBodyGrad_${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#2563eb" />
          <stop offset="25%" stopColor="#3b82f6" />
          <stop offset="65%" stopColor="#1d4ed8" />
          <stop offset="100%" stopColor="#1e40af" />
        </linearGradient>
        {/* Top outer rim */}
        <linearGradient id={`canisterRimGrad_${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#bfdbfe" />
          <stop offset="100%" stopColor="#60a5fa" />
        </linearGradient>
        {/* Water inside top rim */}
        <linearGradient id={`canisterWaterGrad_${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>

      {/* Cylinder Body */}
      <path
        d="M7 11 C7 9 11 7.5 16 7.5 C21 7.5 25 9 25 11 V21.5 C25 24 21 25.5 16 25.5 C11 25.5 7 24 7 21.5 Z"
        fill={`url(#canisterBodyGrad_${uid})`}
      />

      {/* Front 3D specular highlight */}
      <path
        d="M10.5 11.2 V22.8 C12 23.6 14 24 15.5 24.1 V11.2 Z"
        fill="#ffffff"
        opacity="0.25"
      />

      {/* Top Rim */}
      <ellipse cx="16" cy="11" rx="9" ry="3.8" fill={`url(#canisterRimGrad_${uid})`} stroke="#93c5fd" strokeWidth="0.6" />

      {/* Water inside top rim */}
      <ellipse cx="16" cy="11" rx="6.8" ry="2.6" fill={`url(#canisterWaterGrad_${uid})`} />

      {/* Specular reflection on water surface */}
      <ellipse cx="14.5" cy="10.5" rx="3.2" ry="1.1" fill="#ffffff" opacity="0.45" />
    </svg>
  );
};
