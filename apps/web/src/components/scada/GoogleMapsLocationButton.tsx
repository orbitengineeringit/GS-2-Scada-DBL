import React, { useId } from 'react';
import {
  getOhtLocationInfo,
  getOhtPrimaryName,
  type OhtLocationInput,
} from '../../features/ohts/ohtMetadata.js';

export interface GoogleMapsPinIconProps {
  className?: string;
}

/**
 * Authentic 4-color Google Maps pin SVG icon (#EA4335, #4285F4, #FBBC05, #34A853, #FFFFFF).
 * Decorative icon hidden from assistive technology; enclosing control supplies accessible label.
 */
export const GoogleMapsPinIcon: React.FC<GoogleMapsPinIconProps> = ({
  className = 'w-4 h-4 shrink-0',
}) => {
  const clipId = useId();
  const pinOutlinePath =
    'M12 2C7.86 2 4.5 5.36 4.5 9.5C4.5 11.45 5.22 13.22 6.4 14.58C8.45 16.95 11.1 19.55 11.72 21.78C11.8 22.07 12.2 22.07 12.28 21.78C12.9 19.55 15.55 16.95 17.6 14.58C18.78 13.22 19.5 11.45 19.5 9.5C19.5 5.36 16.14 2 12 2Z';

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={pinOutlinePath} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        {/* Base green tip & lower-right */}
        <path d="M12 9.5L21 12.6V23H4V16.8L12 9.5Z" fill="#34A853" />
        {/* Lower-left yellow */}
        <path d="M3 10.6L12 9.5L7.4 17.4L3 17.4V10.6Z" fill="#FBBC05" />
        {/* Top-left & crown red */}
        <path d="M3 1H16.2L12 9.5L3 11.1V1Z" fill="#EA4335" />
        {/* Top-right & right shoulder blue */}
        <path d="M15.7 1H21V13.2L12 9.5L15.7 1Z" fill="#4285F4" />
      </g>
      <circle cx="12" cy="9.5" r="3" fill="#FFFFFF" />
    </svg>
  );
};

export interface GoogleMapsLocationButtonProps {
  oht: OhtLocationInput;
  variant?: 'pill' | 'compact';
  className?: string;
  stopPropagation?: boolean;
}

/**
 * Direct external Google Maps location link for an OHT with known GPS coordinates.
 * Renders nothing when coordinates are unavailable.
 */
export const GoogleMapsLocationButton: React.FC<GoogleMapsLocationButtonProps> = ({
  oht,
  variant = 'pill',
  className = '',
  stopPropagation = false,
}) => {
  const locationInfo = getOhtLocationInfo(oht);
  if (!locationInfo) return null;

  const stationLabel =
    typeof oht === 'object' && oht !== null
      ? getOhtPrimaryName({ id: oht.id, name: oht.name ?? oht.id })
      : String(oht);

  const ariaLabel = `Open ${stationLabel} location in Google Maps (opens in new tab)`;
  const title = `Open ${stationLabel} in Google Maps (${locationInfo.latitude}, ${locationInfo.longitude})`;

  const variantClasses =
    variant === 'compact'
      ? 'min-h-[44px] min-w-[44px] lg:min-h-[34px] lg:min-w-[34px] inline-flex items-center justify-center px-2 -my-2 rounded-xl text-xs font-bold bg-slate-50/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border border-slate-200/90 dark:border-slate-700 hover:border-blue-400 dark:hover:border-sky-500 hover:text-blue-600 dark:hover:text-sky-400 hover:bg-blue-50/70 dark:hover:bg-blue-950/40 shadow-2xs transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500'
      : 'min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-[13px] font-bold bg-white dark:bg-slate-800/95 text-slate-700 dark:text-slate-100 border border-slate-200/90 dark:border-slate-700 hover:border-blue-400 dark:hover:border-sky-500 hover:text-[#0084ff] dark:hover:text-sky-400 hover:bg-blue-50/40 dark:hover:bg-slate-800 shadow-2xs transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';

  return (
    <a
      href={locationInfo.mapsUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ariaLabel}
      title={title}
      data-oht-location-link={typeof oht === 'string' ? oht : oht?.id}
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      className={`${variantClasses}${className ? ` ${className}` : ''}`}
    >
      <GoogleMapsPinIcon className={variant === 'compact' ? 'w-4 h-4 shrink-0' : 'w-[18px] h-[18px] shrink-0'} />
      {variant === 'pill' && <span>Location</span>}
    </a>
  );
};
