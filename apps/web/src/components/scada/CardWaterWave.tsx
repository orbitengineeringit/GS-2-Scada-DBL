import React from 'react';

/**
 * Realistic Crystal-Blue Water Wave Ribbon & Droplets Component for the Login Card.
 * Uses the exact precision-masked water wave asset with translucent crest, bubbles,
 * and seamless curved corner clipping matching the target mockup.
 */
export const CardWaterWave: React.FC<{ className?: string }> = ({ className = '' }) => {
  return (
    <div className={`relative w-full max-w-full overflow-hidden select-none pointer-events-none ${className}`}>
      <img
        src="/assets/card-water-splash-masked.png"
        alt=""
        aria-hidden="true"
        className="w-full max-w-full h-auto object-cover block dark:invert dark:hue-rotate-180 dark:mix-blend-screen"
      />
    </div>
  );
};
