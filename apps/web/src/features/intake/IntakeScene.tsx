import { memo, useId, useSyncExternalStore, type CSSProperties } from 'react';
import type { IntakeLiveState, IntakeSignalId } from '@dbl-scada/contracts';
import { VerticalTurbinePump } from './VerticalTurbinePump.js';
import {
  IntakeWater,
  WET_WELL_LEFT_RETURN,
  WET_WELL_PILLARS,
  WET_WELL_RIGHT_FACE,
  WET_WELL_RIGHT_RETURN,
} from './IntakeWater.js';
import {
  available,
  pressureValue,
  pumpSlots,
  pumpState,
  signalUnit,
  type PumpSlot,
  type Reading,
} from './readings.js';

const metal = 'var(--intake-metal)';
const post = 'var(--intake-post)';
const blue = 'var(--intake-paint)';
const concrete = 'var(--intake-concrete)';
const leftWellFace = 'M0 495h241l-42 31-12 154H0Z';
const wetWellRearWall = { x: 241, y: 493.7, width: 1142.4, height: 49.6 };
const headerShellOffset = 1.6;
const flowMeterCenter = 1327;
const flowMeterJoints = {
  inlet: flowMeterCenter - 44,
  outlet: flowMeterCenter + 43,
};

function Materials({ prefix }: { prefix: string }) {
  return (
    <defs>
      <linearGradient id={prefix + '-metal'} x2="0" y2="1">
        <stop stopColor="#8a959c" />
        <stop offset=".09" stopColor="#d2d9dd" />
        <stop offset=".23" stopColor="#fff" />
        <stop offset=".34" stopColor="#e1e5e7" />
        <stop offset=".48" stopColor="#aab3ba" />
        <stop offset=".60" stopColor="#95918b" />
        <stop offset=".79" stopColor="#827564" />
        <stop offset=".92" stopColor="#7f7362" />
        <stop offset="1" stopColor="#4b4e4c" />
      </linearGradient>
      <linearGradient id={prefix + '-post'}>
        <stop stopColor="#353c41" />
        <stop offset=".12" stopColor="#879095" />
        <stop offset=".3" stopColor="#f8fbfc" />
        <stop offset=".48" stopColor="#c0c5c6" />
        <stop offset=".69" stopColor="#9a9385" />
        <stop offset=".8" stopColor="#d1d5d4" />
        <stop offset="1" stopColor="#555a60" />
      </linearGradient>
      <linearGradient id={prefix + '-riser-face'}>
        <stop stopColor="#606762" />
        <stop offset=".19" stopColor="#a5a589" />
        <stop offset=".27" stopColor="#b8b8a4" />
        <stop offset=".44" stopColor="#909390" />
        <stop offset=".60" stopColor="#d2d0d6" />
        <stop offset=".69" stopColor="#ecebed" />
        <stop offset=".78" stopColor="#d6d7db" />
        <stop offset=".91" stopColor="#758a96" />
        <stop offset="1" stopColor="#4c606b" />
      </linearGradient>
      <linearGradient id={prefix + '-branch-steel'}>
        <stop stopColor="#636461" />
        <stop offset=".17" stopColor="#aaa7a3" />
        <stop offset=".38" stopColor="#a3a3a3" />
        <stop offset=".51" stopColor="#b5b3b2" />
        <stop offset=".65" stopColor="#ebeded" />
        <stop offset=".82" stopColor="#95969a" />
        <stop offset="1" stopColor="#5c6062" />
      </linearGradient>
      <linearGradient id={prefix + '-header-reflection'} x2="0" y2="1">
        <stop stopColor="#746854" stopOpacity="0" />
        <stop offset=".31" stopColor="#7b6b5f" stopOpacity=".13" />
        <stop offset=".62" stopColor="#7b7267" stopOpacity=".48" />
        <stop offset=".79" stopColor="#a49988" stopOpacity=".46" />
        <stop offset="1" stopColor="#66534a" stopOpacity=".38" />
      </linearGradient>
      <linearGradient id={prefix + '-header-collar'} x2="0" y2="1">
        <stop stopColor="#6b6b62" />
        <stop offset=".13" stopColor="#c8cdd0" />
        <stop offset=".27" stopColor="#fcfcf7" />
        <stop offset=".43" stopColor="#d0d6dc" />
        <stop offset=".66" stopColor="#8a877c" />
        <stop offset=".84" stopColor="#777165" />
        <stop offset="1" stopColor="#4d4d46" />
      </linearGradient>
      <linearGradient id={prefix + '-header-bounce'}>
        <stop stopColor="#8b7759" stopOpacity="0" />
        <stop offset=".15" stopColor="#b3a28b" stopOpacity=".27" />
        <stop offset=".29" stopColor="#413d35" stopOpacity=".22" />
        <stop offset=".45" stopColor="#ddd2bd" stopOpacity=".36" />
        <stop offset=".59" stopColor="#91806a" stopOpacity=".12" />
        <stop offset=".76" stopColor="#d6b68c" stopOpacity=".34" />
        <stop offset="1" stopColor="#8b7759" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={prefix + '-outlet-reflection'}>
        <stop stopColor="#eaab55" stopOpacity="0" />
        <stop offset=".4" stopColor="#ffca76" stopOpacity=".38" />
        <stop offset=".67" stopColor="#ffd684" stopOpacity=".68" />
        <stop offset="1" stopColor="#f2b867" stopOpacity="0" />
      </linearGradient>
      <linearGradient
        id={prefix + '-instrument-glass'}
        x1="0"
        y1="0"
        x2=".45"
        y2="1"
      >
        <stop stopColor="#b1c9c0" />
        <stop offset=".38" stopColor="#e4eae0" />
        <stop offset="1" stopColor="#a1b1a1" />
      </linearGradient>
      <linearGradient id={prefix + '-paint'}>
        <stop stopColor="#07344d" />
        <stop offset=".09" stopColor="#00648a" />
        <stop offset=".25" stopColor="#0790b9" />
        <stop offset=".46" stopColor="#19abd3" />
        <stop offset=".57" stopColor="#007ea4" />
        <stop offset=".87" stopColor="#005774" />
        <stop offset="1" stopColor="#002f49" />
      </linearGradient>
      <pattern
        id={prefix + '-concrete'}
        width="380"
        height="175"
        patternUnits="userSpaceOnUse"
      >
        <image
          href="/assets/intake-concrete.webp"
          width="380"
          height="175"
          preserveAspectRatio="none"
        />
      </pattern>
      <pattern
        id={prefix + '-well-pier-concrete'}
        y="486"
        width="490"
        height="206"
        patternUnits="userSpaceOnUse"
      >
        <image
          href="/assets/intake-concrete.webp"
          width="490"
          height="206"
          preserveAspectRatio="xMidYMid slice"
        />
      </pattern>
      <pattern
        id={prefix + '-well-wall-grain'}
        x="12"
        y="486"
        width="1030"
        height="159"
        patternUnits="userSpaceOnUse"
      >
        <image
          href="/assets/intake-concrete.webp"
          width="1030"
          height="159"
          preserveAspectRatio="none"
        />
      </pattern>
      <clipPath id={prefix + '-well-left-face'}>
        <path d={leftWellFace} />
      </clipPath>
      <clipPath id={prefix + '-well-right-face'}>
        <path d={WET_WELL_RIGHT_FACE} />
      </clipPath>
      <linearGradient id={prefix + '-well-cast-back-edge'} x2="0" y2="1">
        <stop stopColor="white" />
        <stop offset=".86" stopColor="white" stopOpacity=".98" />
        <stop offset="1" stopColor="white" stopOpacity="0" />
      </linearGradient>
      <mask
        id={prefix + '-well-cast-back'}
        maskUnits="userSpaceOnUse"
        {...wetWellRearWall}
      >
        <rect
          {...wetWellRearWall}
          fill={`url(#${prefix}-well-cast-back-edge)`}
        />
      </mask>
      <linearGradient id={prefix + '-well-cast-left-edge'}>
        <stop stopColor="white" stopOpacity="0" />
        <stop offset=".32" stopColor="white" />
        <stop offset=".86" stopColor="white" />
        <stop offset="1" stopColor="white" stopOpacity=".36" />
      </linearGradient>
      <mask
        id={prefix + '-well-cast-left'}
        maskUnits="userSpaceOnUse"
        x="108"
        y="496"
        width="123"
        height="159"
      >
        <rect
          x="108"
          y="496"
          width="123"
          height="159"
          fill={`url(#${prefix}-well-cast-left-edge)`}
        />
      </mask>
      <pattern
        id={prefix + '-well-concrete'}
        y="489"
        width="252"
        height="192"
        patternUnits="userSpaceOnUse"
      >
        {[
          '',
          'translate(252) scale(-1 1)',
          'translate(0 192) scale(1 -1)',
          'translate(252 192) scale(-1 -1)',
        ].map((transform) => (
          <image
            key={transform}
            transform={transform || undefined}
            href="/assets/intake-well-concrete.webp"
            width="126"
            height="96"
            preserveAspectRatio="none"
          />
        ))}
      </pattern>
      <pattern
        id={prefix + '-unknown'}
        width="12"
        height="12"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(32)"
      >
        <path d="M0 0v12" stroke="#a8c9c9" strokeWidth="2" opacity=".2" />
      </pattern>
      <filter id={prefix + '-grain'} x="0" y="0" width="100%" height="100%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency=".52"
          numOctaves="3"
          stitchTiles="stitch"
        />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <linearGradient id={prefix + '-bay'} x2="0.15" y2="1">
        <stop stopColor="#212725" stopOpacity=".69" />
        <stop offset=".09" stopColor="#343c37" stopOpacity=".26" />
        <stop offset=".27" stopColor="#b6baa9" stopOpacity=".28" />
        <stop offset=".48" stopColor="#a2a28c" stopOpacity=".08" />
        <stop offset="1" stopColor="#354a48" stopOpacity=".42" />
      </linearGradient>
      <linearGradient id={prefix + '-well-return'}>
        <stop stopColor="#1c2523" stopOpacity=".72" />
        <stop offset=".3" stopColor="#363832" stopOpacity=".46" />
        <stop offset=".61" stopColor="#344743" stopOpacity=".44" />
        <stop offset="1" stopColor="#183333" stopOpacity=".78" />
      </linearGradient>
      <linearGradient id={prefix + '-well-return-right'}>
        <stop stopColor="#283c3c" stopOpacity=".8" />
        <stop offset=".39" stopColor="#5d6151" stopOpacity=".45" />
        <stop offset="1" stopColor="#f1e4c7" stopOpacity=".15" />
      </linearGradient>
      <linearGradient id={prefix + '-well-pier-light'}>
        <stop stopColor="#c6c5bc" stopOpacity=".35" />
        <stop offset=".16" stopColor="#f0eee5" stopOpacity=".64" />
        <stop offset=".72" stopColor="#cbc9c0" stopOpacity=".12" />
        <stop offset="1" stopColor="#696c64" stopOpacity=".37" />
      </linearGradient>
      <linearGradient id={prefix + '-well-pier-stain'} x2=".18" y2="1">
        <stop stopColor="#4b4b42" stopOpacity=".26" />
        <stop offset=".11" stopColor="#444a42" stopOpacity="0" />
        <stop offset=".59" stopColor="#5d5245" stopOpacity=".05" />
        <stop offset=".80" stopColor="#5c583c" stopOpacity=".45" />
        <stop offset=".9" stopColor="#796e46" stopOpacity=".22" />
        <stop offset="1" stopColor="#454b3b" stopOpacity=".52" />
      </linearGradient>
      <linearGradient id={prefix + '-well-floor'} x2="0" y2="1">
        <stop stopColor="#273e3c" stopOpacity=".46" />
        <stop offset="1" stopColor="#736e5a" stopOpacity=".15" />
      </linearGradient>
      <linearGradient id={prefix + '-well-left-face-light'} x2=".12" y2="1">
        <stop stopColor="#504943" stopOpacity=".22" />
        <stop offset=".19" stopColor="#f3f1ed" stopOpacity=".14" />
        <stop offset=".57" stopColor="#e7e9e4" stopOpacity=".41" />
        <stop offset=".81" stopColor="#afa486" stopOpacity=".2" />
        <stop offset="1" stopColor="#87745a" stopOpacity=".32" />
      </linearGradient>
      <linearGradient id={prefix + '-well-left-apron-light'} x2=".79" y2="1">
        <stop stopColor="#fff5df" stopOpacity=".58" />
        <stop offset=".37" stopColor="#dbcfb7" stopOpacity=".45" />
        <stop offset="1" stopColor="#7c6c58" stopOpacity=".28" />
      </linearGradient>
      <linearGradient
        id={prefix + '-landscape-feather'}
        gradientUnits="userSpaceOnUse"
        x1="0"
        y1="365"
        x2="0"
        y2="420"
      >
        <stop stopColor="white" stopOpacity="0" />
        <stop offset="1" stopColor="white" />
      </linearGradient>
      <mask
        id={prefix + '-landscape'}
        maskUnits="userSpaceOnUse"
        x="0"
        y="116"
        width="1600"
        height="356"
      >
        <rect
          y="116"
          width="1600"
          height="356"
          fill={'url(#' + prefix + '-landscape-feather)'}
        />
      </mask>
      <linearGradient
        id={prefix + '-sky-tone'}
        gradientUnits="userSpaceOnUse"
        x1="0"
        y1="55"
        x2="0"
        y2="390"
      >
        <stop stopColor="#bbd7f2" />
        <stop offset=".33" stopColor="#dceffd" />
        <stop offset=".6" stopColor="#e5f3fd" />
        <stop offset="1" stopColor="#eaf4fc" />
      </linearGradient>
      <linearGradient id={prefix + '-shed-post-face'} x2="0" y2="1">
        <stop stopColor="#325f85" stopOpacity=".19" />
        <stop offset=".16" stopColor="#235678" stopOpacity=".28" />
        <stop offset=".24" stopColor="#053754" stopOpacity=".85" />
        <stop offset=".53" stopColor="#143b56" stopOpacity=".85" />
        <stop offset=".75" stopColor="#195078" stopOpacity=".75" />
        <stop offset="1" stopColor="#164e77" stopOpacity=".83" />
      </linearGradient>
      <linearGradient id={prefix + '-shed-post-return'}>
        <stop stopColor="#91afbf" />
        <stop offset=".35" stopColor="#567992" />
        <stop offset=".5" stopColor="#203846" />
        <stop offset="1" stopColor="#101b24" />
      </linearGradient>
    </defs>
  );
}
function RoofAndLandscape() {
  const edgeId = 'station-edge-' + useId().replace(/:/g, '');
  return (
    <g aria-hidden="true">
      <defs>
        <radialGradient id={edgeId + '-daylight'} cx=".085" cy=".46" r=".34">
          <stop stopColor="#fff" stopOpacity=".31" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <radialGradient
          id={edgeId + '-right-daylight'}
          cx=".986"
          cy=".24"
          r=".24"
        >
          <stop stopColor="#f6fbff" stopOpacity=".38" />
          <stop offset="1" stopColor="#f6fbff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={edgeId + '-left-post'} x2="0" y2="1">
          <stop stopColor="#0d3851" />
          <stop offset=".22" stopColor="#253f54" />
          <stop offset=".44" stopColor="#4a647c" />
          <stop offset=".64" stopColor="#6d869e" />
          <stop offset=".83" stopColor="#617e97" />
          <stop offset="1" stopColor="#275f85" />
        </linearGradient>
        <linearGradient id={edgeId + '-right-post'}>
          <stop stopColor="#6b97be" />
          <stop offset=".56" stopColor="#5f8db4" />
          <stop offset="1" stopColor="#416a91" />
        </linearGradient>
      </defs>
      <rect width="1600" height="470" fill="var(--intake-sky-tone)" />
      <rect width="1600" height="470" fill={`url(#${edgeId}-daylight)`} />
      <rect width="1600" height="470" fill={`url(#${edgeId}-right-daylight)`} />
      <image
        href="/assets/intake-ref-landscape.webp"
        y="116"
        width="1600"
        height="356"
        preserveAspectRatio="none"
        style={{ mask: 'var(--intake-landscape)' }}
      />
      <image
        href="/assets/intake-tree-canopies.webp"
        y="252"
        width="1600"
        height="174.3"
        preserveAspectRatio="none"
      />
      <image
        href="/assets/intake-outer-post-left.webp"
        x="62"
        y="100"
        width="60"
        height="237"
        preserveAspectRatio="none"
      />
      <svg
        x="62"
        y="337"
        width="60"
        height="130"
        viewBox="0 0 61 61"
        preserveAspectRatio="none"
        overflow="hidden"
      >
        <image
          href="/assets/intake-outer-post-left.webp"
          width="61"
          height="243"
          transform="translate(0 243) scale(1 -1)"
        />
      </svg>
      <image
        href="/assets/intake-outer-post-right.webp"
        x="1484"
        y="73"
        width="66"
        height="97"
        preserveAspectRatio="none"
      />
      <svg
        x="1484"
        y="168"
        width="66"
        height="322"
        viewBox="0 0 65 24"
        preserveAspectRatio="none"
        overflow="hidden"
      >
        <image
          href="/assets/intake-outer-post-right.webp"
          width="65"
          height="99"
          transform="translate(0 99) scale(1 -1)"
        />
      </svg>
      <path
        d="M1543 87l7-4v404l-7-2Z"
        fill={`url(#${edgeId}-right-post)`}
        opacity=".55"
      />
      <path
        d="M1549.7 88v188m-.15 7v203"
        fill="none"
        stroke="#789abb"
        strokeWidth="1.05"
        opacity=".61"
      />
      {[
        { x: 249, width: 17, faceOpacity: 0.87, returnWidth: 4 },
        { x: 613, width: 22, faceOpacity: 1, returnWidth: 6 },
        { x: 1137, width: 18, faceOpacity: 0.65, returnWidth: 3 },
      ].map(({ x, width, faceOpacity, returnWidth }) => (
        <g key={x} transform={`translate(${x} 125)`}>
          <image
            href="/assets/intake-steel-post.webp"
            width={width}
            height="343"
            preserveAspectRatio="none"
          />
          <rect
            width={width - returnWidth}
            height="343"
            fill="var(--intake-shed-post-face)"
            opacity={faceOpacity}
          />
          <rect
            x={width - returnWidth}
            width={returnWidth}
            height="343"
            fill="var(--intake-shed-post-return)"
            opacity=".9"
          />
          <path
            d="M.8 8v323"
            stroke="#9ebfce"
            strokeWidth=".75"
            opacity=".42"
          />
        </g>
      ))}
      <image
        href="/assets/intake-ref-roof.webp"
        width="1600"
        height="161.5"
        preserveAspectRatio="none"
      />
      <path
        d="M0 106l8 3-1.5 107L3.8 345l-.3 18H0Z"
        fill={`url(#${edgeId}-left-post)`}
      />
      <path
        d="M.75 110 1 211 .65 343m5.6-210-.9 54"
        fill="none"
        stroke="#a0b8c6"
        strokeWidth=".75"
        opacity=".42"
      />
      <path
        d="m8 109-1.5 107-2.7 129"
        fill="none"
        stroke="#173243"
        strokeWidth=".8"
        opacity=".53"
      />
      <path d="M0 465h1600v215H0z" fill="var(--intake-well-concrete)" />
      <path
        d="M200 487h1270l-36 193H208Z"
        fill="var(--intake-well-wall-grain)"
        opacity=".41"
      />
      <path d="M0 489h1600v191H0z" fill="var(--intake-bay)" />
      <image
        aria-hidden="true"
        pointerEvents="none"
        href="/assets/intake-well-cast-back.webp"
        {...wetWellRearWall}
        preserveAspectRatio="none"
        mask="var(--intake-well-cast-back)"
      />
      <path d="M241 648h1144l69 32H187Z" fill="var(--intake-well-concrete)" />
      <path d="M241 648h1144l69 32H187Z" fill="var(--intake-well-floor)" />
    </g>
  );
}
function RearDeckWall() {
  const deckId = 'rear-deck-' + useId().replace(/:/g, '');
  const bays = ['M108 419h210l-3 48H108Z', 'M1212 417l359 29v42l-359-21Z'];
  const openings =
    'M343 398h261v66H342ZM630 398h265v66H630ZM921 398h268v66H921Z';
  const kickWalls = [
    'M343 429h238l23 3v32H343Z',
    'M630 437h30l24-4h77v31H630Z',
  ];
  const cap = 'M108 419h208m896-2 359 29';
  const mainCable =
    'M315 466v-55q0-9 9-9h62m61 0h46m95 0h24m110 0h49m105 0h32m79 0h41m102 0h45m54 1h88';
  return (
    <g aria-hidden="true" pointerEvents="none">
      <defs>
        <linearGradient id={deckId + '-shade'} x2="0" y2="1">
          <stop stopColor="#566163" stopOpacity=".32" />
          <stop offset=".17" stopColor="#687470" stopOpacity=".26" />
          <stop offset=".37" stopColor="#9a9f8e" stopOpacity=".16" />
          <stop offset=".68" stopColor="#191e22" stopOpacity="0" />
          <stop offset="1" stopColor="#504b3b" stopOpacity=".30" />
        </linearGradient>
        <radialGradient id={deckId + '-reflected-light'}>
          <stop stopColor="#b2b88c" stopOpacity=".56" />
          <stop offset=".57" stopColor="#a5b389" stopOpacity=".35" />
          <stop offset="1" stopColor="#9baf83" stopOpacity="0" />
        </radialGradient>
        <clipPath id={deckId + '-openings'}>
          <path d={openings} />
        </clipPath>
        <linearGradient
          id={deckId + '-glass'}
          gradientUnits="userSpaceOnUse"
          x2="0"
          y1="398"
          y2="464"
        >
          <stop stopColor="#bbc3b4" stopOpacity=".12" />
          <stop offset=".24" stopColor="#b7bfbc" stopOpacity=".60" />
          <stop offset=".64" stopColor="#d8ddcb" stopOpacity=".50" />
          <stop offset="1" stopColor="#eadfa7" stopOpacity=".60" />
        </linearGradient>
        <linearGradient id={deckId + '-wall-light'} x2="0" y2="1">
          <stop stopColor="#626959" stopOpacity=".23" />
          <stop offset=".15" stopColor="#c4c1ae" stopOpacity=".42" />
          <stop offset=".64" stopColor="#dfdacf" stopOpacity=".5" />
          <stop offset="1" stopColor="#747b65" stopOpacity=".28" />
        </linearGradient>
      </defs>
      {bays.map((d) => (
        <g key={d}>
          <path d={d} fill={concrete} stroke="#949389" strokeWidth=".7" />
          <path d={d} fill={`url(#${deckId}-shade)`} />
        </g>
      ))}
      <g clipPath={`url(#${deckId}-openings)`}>
        <svg
          x="0"
          y="379"
          width="1600"
          height="88"
          viewBox="0 260 1800 90"
          preserveAspectRatio="none"
        >
          <image
            href="/assets/intake-ref-landscape.webp"
            width="1800"
            height="350"
          />
        </svg>
        <path d={openings} fill={`url(#${deckId}-glass)`} />
        {kickWalls.map((d) => (
          <g key={d}>
            <path d={d} fill={concrete} />
            <path d={d} fill={`url(#${deckId}-wall-light)`} />
          </g>
        ))}
        <path
          d="M343 429h238l23 3m26 5h30l24-4h77"
          fill="none"
          stroke="#c8c6b8"
          strokeWidth="1.3"
        />
        <path
          d="M378 432v31m97-31-.4 31m55-30v29m186-27v27"
          fill="none"
          stroke="#6e7468"
          strokeWidth=".9"
          opacity=".44"
        />
        <path
          d="M343 418h261m26 0h265m26 0h268"
          stroke="#a09f86"
          strokeWidth="1.6"
          strokeOpacity=".62"
        />
      </g>
      <path
        d="M343 461h261v8H342Zm287 0h265v8H630Zm291 0h268v8H921Z"
        fill={concrete}
        stroke="#a8a894"
        strokeWidth=".7"
      />
      <path
        d="m1212 434 77 6v29l-77-3Z"
        fill={`url(#${deckId}-reflected-light)`}
      />
      <path d={cap} fill="none" stroke="#b7b6aa" strokeWidth="1.7" />
      <path
        d={cap}
        transform="translate(0 3)"
        fill="none"
        stroke="#424a45"
        strokeWidth="1.25"
        opacity=".41"
      />
      <path d={mainCable} fill="none" stroke="#263132" strokeWidth="2.1" />
      <path
        d={mainCable}
        transform="translate(.45 -.6)"
        fill="none"
        stroke="#9caaa5"
        strokeWidth=".82"
        opacity=".69"
      />
      {pumpSlots.map(({ x }) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path
            d="M46 380v16q0 13 10 13h2q8 0 8-8v-21"
            fill="none"
            stroke="#252f31"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M45 395h3m17 6h3m-6-19h5"
            fill="none"
            stroke="#939993"
            strokeWidth="1.25"
          />
        </g>
      ))}
      <path
        d="m1227 439 230 20"
        fill="none"
        stroke="#9b9d84"
        strokeWidth="1"
        opacity=".61"
      />
    </g>
  );
}

function RearRails() {
  return (
    <g
      aria-hidden="true"
      fill="none"
      pointerEvents="none"
      strokeLinejoin="round"
    >
      <path
        d="M0 343l99 15h1158l343 28M0 366l97 16h1160l343 26"
        stroke="#494e40"
        strokeWidth="2.7"
        opacity=".84"
      />
      <path
        d="M0 342l99 15h1158l343 28"
        stroke="#c5bca1"
        strokeWidth=".95"
        opacity=".72"
      />
      <path
        d="M0 335l103 13M0 375l103 10M24 339v128m45-123v117"
        stroke="#244e66"
        strokeWidth="3.7"
      />
      <path
        d="M0 334l103 13M0 374l103 10M23 339v128m45-123v117"
        stroke="#86abb9"
        strokeWidth="1.05"
      />
      {[68, 207, 331, 466, 603, 733, 874, 1008, 1154, 1298, 1451, 1582].map(
        (x) => (
          <path
            key={x}
            d={`M${x} ${358 + Math.max(0, x - 1257) * 0.082}v89`}
            stroke="#666b51"
            strokeWidth="2"
            opacity=".73"
          />
        ),
      )}
    </g>
  );
}

function Rails() {
  const clearanceId = 'riser-clearance-' + useId().replace(/:/g, '');
  const railPaths = [
    'M0 431l19 1 25-46 54 5M44 386v85m29-83v76m26-73v79M44 428l54 1',
    'M0 449l16-13h27M14 437v36m2-3 25-26',
    'M238 389h12m31 0h44m-19-1v80m19-80v79M238 426h13m31 0h43m-54 41h54',
    'M587 470v-75m0 30h76m-76 39h76',
    'M850 470v-78q0-6 6-6h65m-71 39h71m-71 39h71',
    'M1113 470v-76m0 31h68m-68 39h68',
    'M1349 407.6 1600 416.2m-251 21.4 251 14.8m-251 15.2 251 23',
    'M1369 409.5v58m61-56v85m153-80v101',
  ];
  return (
    <g
      aria-hidden="true"
      fill="none"
      pointerEvents="none"
      strokeLinejoin="round"
      mask={`url(#${clearanceId})`}
    >
      <defs>
        <mask
          id={clearanceId}
          maskUnits="userSpaceOnUse"
          width="1600"
          height="680"
        >
          <rect width="1600" height="680" fill="white" />
          {[pumpSlots[1].riserX, pumpSlots[2].riserX].map((x) => (
            <rect
              key={x}
              x={x - 9.2}
              y="378"
              width="18.4"
              height="91"
              fill="black"
            />
          ))}
        </mask>
      </defs>
      {railPaths.map((d) => (
        <g key={d} strokeLinecap="round">
          <path d={d} stroke="#945a0b" strokeWidth="5.4" />
          <path
            d={d}
            transform="translate(-.4 -.65)"
            stroke="#f8b609"
            strokeWidth="4.25"
          />
          <path
            d={d}
            transform="translate(-.9 -1.5)"
            stroke="#fff4b5"
            strokeWidth="1.02"
            opacity=".88"
          />
        </g>
      ))}
      <path
        d="M45 408l52 2m-50 52 20 1m-27 8h9m20-7h9m220 4h16"
        stroke="#ab7e33"
        strokeWidth="2.25"
        strokeLinecap="round"
        opacity=".78"
      />
      <path
        d="M45 407l52 2m-50 52 20 1m-26 8h8m20-7h9m220 4h16"
        stroke="#f0d397"
        strokeWidth=".82"
        strokeLinecap="round"
      />
      <image
        href="/assets/intake-rail-gates.webp"
        x="479"
        y="382"
        width="862.4"
        height="94.6"
        preserveAspectRatio="none"
      />
      {[
        [1477, 385, 498],
        [1502, 386, 503],
        [1529, 388, 509],
      ].map(([x, top, foot]) => (
        <g key={x}>
          <path
            d={`M${x - 6} ${foot}h15l4 2.5h-21Z`}
            fill="#315369"
            opacity=".68"
          />
          <path d={`M${x - 4} ${top}h8v${foot - top}h-8Z`} fill="#165477" />
          <path
            d={`M${x - 2.8} ${top}v${foot - top}`}
            stroke="#659abb"
            strokeWidth="1.4"
          />
          <path
            d={`M${x + 3.5} ${top}v${foot - top}m-9 0h14`}
            stroke="#233e55"
            strokeWidth="1.4"
          />
        </g>
      ))}
      <image
        href="/assets/intake-ref-lifebuoy.webp"
        x="1370"
        y="415"
        width="52"
        height="55"
        preserveAspectRatio="none"
      />
    </g>
  );
}
function Foreground() {
  return (
    <g>
      <path d="M0 470h1414v25H0Z" fill={concrete} />
      <path d="M0 470h1414v6H0Z" fill="#e4dfd5" />
      <path d="M0 475h1414" fill="none" stroke="#f3ede3" />
      <path
        d="M144 474h230l-15 4H142Zm334 0h68l-8 4h-70Zm261 0h90l-8 4h-95Zm268 0h88l-8 4h-89Zm255 0h60l-4 4h-64Z"
        fill="#796f50"
        opacity=".42"
      />
      <path
        d="M171 482h62m37-2 36 1m166-2h22m89 2 51-1m124 3 77-1m165-1h26m69 1 33 1m111-2h40m113 8 112 21"
        fill="none"
        stroke="#e1ddd2"
        strokeWidth="1.3"
        opacity=".73"
      />
      <path d="M0 491h1414v6H0Z" fill="#44504a" opacity=".63" />
      <path
        d="M149 477l-3 13m229-13-2 13m74-13v13m216-13 2 13m73-13v13m185-13v13m68-13v13m182-13v13m72-13 2 13m113-13v13"
        fill="none"
        stroke="#7c7b70"
        strokeWidth="1.15"
        opacity=".59"
      />
      <path d="M112 467h129l2 7-8 5H106Z" fill="#464c48" opacity=".66" />
      <g fill="none" strokeLinecap="round">
        <path
          d="M115 481h110l20-3h27m-155 9h106l28-3h22"
          stroke="#555b56"
          strokeWidth="3.1"
        />
        <path
          d="M115 480h110l20-3h27m-155 9h106l28-3h22"
          stroke="#d4d7cc"
          strokeWidth="1.5"
        />
        <path d="M119 483h98m-95 6h111" stroke="#f0ece3" opacity=".74" />
        <path
          d="M116 479h3m1 6h3m104-6 6-1m-4 7 5-1"
          stroke="#989d93"
          strokeWidth="2.2"
        />
      </g>
      <image
        aria-hidden="true"
        pointerEvents="none"
        href="/assets/intake-deck-fascia.webp"
        x="121"
        y="467.7"
        width="1230.2"
        height="24.2"
        preserveAspectRatio="none"
      />
      <path d={leftWellFace} fill="var(--intake-well-wall-grain)" />
      <g clipPath="var(--intake-well-left-face)">
        <image
          href="/assets/intake-well-cast-left.webp"
          x="108"
          y="496"
          width="123"
          height="159"
          preserveAspectRatio="none"
          mask="var(--intake-well-cast-left)"
        />
      </g>
      <path d={leftWellFace} fill="var(--intake-well-left-face-light)" />
      <path d={WET_WELL_RIGHT_RETURN} fill="var(--intake-well-return-right)" />
      <svg x="1348" y="494" width="66" height="186" overflow="hidden">
        <image
          href="/assets/intake-well-cast-right-return.webp"
          width="66"
          height="188"
          preserveAspectRatio="none"
        />
      </svg>
      <path d={WET_WELL_RIGHT_FACE} fill={concrete} />
      <g clipPath="var(--intake-well-right-face)">
        <image
          href="/assets/intake-well-cast-right.webp"
          x="1414"
          y="496.5"
          width="186"
          height="184"
          preserveAspectRatio="none"
        />
      </g>
      <path
        d="M1414 494l17-7 42 2 26 4 30 5 71 7v20l-186-27.5Z"
        fill="#d0cdc5"
      />
      <image
        aria-hidden="true"
        pointerEvents="none"
        href="/assets/intake-well-right-cap.webp"
        x="1413.65"
        y="486.87"
        width="186.35"
        height="38.88"
        preserveAspectRatio="none"
      />
      <path
        d="M1414 497.5l186 27.3M1414 498.5V679"
        fill="none"
        stroke="#70695c"
        strokeWidth=".85"
        opacity=".34"
      />
      <path d={WET_WELL_LEFT_RETURN} fill="var(--intake-well-pier-concrete)" />
      <path d={WET_WELL_LEFT_RETURN} fill="var(--intake-well-return)" />
      <path d={WET_WELL_LEFT_RETURN} fill="var(--intake-well-pier-stain)" />
      <path d="M0 495h241l-14 10H0z" fill="#252f2f" opacity=".22" />
      <path
        d="M240 496l-41 30-12 150"
        fill="none"
        stroke="#e0dcca"
        opacity=".46"
        strokeWidth="1.25"
      />
      <path d="M0 659l190-31-3 52H0Z" fill="var(--intake-well-wall-grain)" />
      <path
        d="M0 659l190-31-3 52H0Z"
        fill="var(--intake-well-left-apron-light)"
      />
      <path d="M0 666l190-38-1 6L0 675Z" fill="#e6d7b9" opacity=".68" />
      <path d="M0 679l188-35-1 3-177 33Z" fill="#615646" opacity=".4" />
      <path
        d="m56 670 12 10m62-27 12 20"
        fill="none"
        stroke="#665c4a"
        strokeWidth="1.1"
        opacity=".49"
      />
      <image
        aria-hidden="true"
        pointerEvents="none"
        href="/assets/intake-left-apron-concrete.webp"
        y="498.6"
        width="233.2"
        height="181.1"
        preserveAspectRatio="none"
      />
      {WET_WELL_PILLARS.map((x) => {
        const face = `M${x} 490h31l-3 190h-31Z`;
        const right = x + 31;
        return (
          <g key={x}>
            <path d={`M${right} 490l6 10-3 180h-6Z`} fill="#6e746d" />
            <path d={face} fill="#bbb8ad" />
            <path d={face} fill="var(--intake-well-pier-concrete)" />
            <path d={face} fill="var(--intake-well-pier-light)" />
            <path d={face} fill="var(--intake-well-pier-stain)" />
            <path
              d={`M${x + 1} 493l-.9 42 .1 38-1.9 72m-.3 10-.3 12`}
              fill="none"
              stroke="#eeeadd"
              strokeWidth="1.55"
              opacity=".77"
            />
            <path
              d={`M${right - 1} 492l-.4 77-1.4 103`}
              fill="none"
              stroke="#575a4c"
              strokeWidth="1.1"
              opacity=".44"
            />
          </g>
        );
      })}
      <image
        href="/assets/intake-ref-stairs.webp"
        x="0"
        y="385.5"
        width="136"
        height="268.5"
        preserveAspectRatio="none"
      />
      <image
        href="/assets/intake-ref-cabinet.webp"
        x="122"
        y="329"
        width="124"
        height="144"
        preserveAspectRatio="none"
      />
    </g>
  );
}
function HeaderCollar({ x, widthScale }: { x: number; widthScale: number }) {
  return (
    <g
      transform={`translate(${x} ${189 + headerShellOffset}) scale(${widthScale} 1)`}
      aria-hidden="true"
      pointerEvents="none"
    >
      <path
        d="M-4.8-18.4q1.4-3.4 5.1-2.8l2.8 3.6Q8 0 3.3 18.7q-1.6 2.5-6.4 1.3l-1.8-2.2Q-.8 0-4.8-18.4Z"
        fill="var(--intake-header-collar)"
        stroke="#777971"
        strokeWidth=".66"
      />
      <path
        d="M-3.5-19.2Q2.1-.7-3.5 18.9"
        fill="none"
        stroke="#f2f0e5"
        strokeWidth=".95"
        opacity=".8"
      />
      <path
        d="M-.65-19.9Q5.7-.4.1 19.4M-5-17.6l3-1m-1.4 36.2 2.8.8"
        fill="none"
        stroke="#474b48"
        strokeWidth=".83"
        opacity=".76"
      />
      <path
        d="M-4.7-19.3h3.3m4.2 12.6h2m-2.1 19h2"
        stroke="#f8f8ee"
        strokeWidth=".83"
        opacity=".73"
      />
    </g>
  );
}
function InstrumentFace({
  id,
  reading,
}: {
  id: IntakeSignalId;
  reading: Reading;
}) {
  const fresh = available(reading);
  const display = fresh
    ? pressureValue(reading, signalUnit(id))
    : (reading?.status ?? 'UNKNOWN');
  const isFlow = id === 'flow_m3h';
  const width = isFlow ? 29 : 18;
  const height = isFlow ? 13 : 9;
  const textWidth = width - 2;
  let glass = '#dbc39a';
  if (fresh) glass = isFlow ? 'var(--intake-instrument-glass)' : '#273c3a';
  return (
    <g data-instrument-face={id} data-status={reading?.status ?? 'UNKNOWN'}>
      <rect
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        rx="1.1"
        fill={glass}
        stroke="#173a44"
        strokeWidth="1.1"
      />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="monospace"
        fontWeight="bold"
        fontSize={Math.min(height * 0.73, textWidth / (display.length * 0.62))}
        fill={fresh && !isFlow ? '#d3e3ca' : '#142e35'}
      >
        {display}
      </text>
      {fresh && (
        <rect
          key={reading?.sampledAt}
          className="intake-face-update"
          x={width / 2 - 2}
          y={height / 2 + 0.7}
          width="1.45"
          height="1.3"
          rx=".3"
          fill="#86ffcf"
        />
      )}
    </g>
  );
}
function Gauge({
  x,
  y,
  id,
  reading,
}: {
  x: number;
  y: number;
  id: IntakeSignalId;
  reading: Reading;
}) {
  const isHeader = id === 'header_pressure_bar';
  const branchOffset = id === 'pt01_bar' ? -1.2 : id === 'pt04_bar' ? 1.7 : 0;
  return (
    <g
      transform={`translate(${x + branchOffset} ${y - (isHeader ? 1.9 : 2.4)})`}
    >
      {!isHeader && (
        <g aria-hidden="true" pointerEvents="none">
          {id === 'pt01_bar' || id === 'pt02_bar' ? (
            <>
              <path
                d="M-4.6-27.5H3.3l-.6 5.7-1.4 1.2v4h-4.8v-4l-1-1.1Z"
                fill={metal}
                stroke="#59564c"
                strokeWidth=".6"
              />
              <path d="M-4.2-22.1h6.8" stroke="#3c413c" strokeWidth="1.15" />
              <path d="M-3.2-22.9h4.4" stroke="#ccc8b5" strokeWidth=".6" />
            </>
          ) : (
            <>
              {id === 'pt03_bar' && (
                <path
                  d="M-9.5-29.4v16.3q0 3.6 2.1 7.4"
                  fill="none"
                  stroke="#454842"
                  strokeWidth="1.45"
                  strokeLinecap="round"
                />
              )}
              <path
                d="M-5.8-27.2q.8-2.7 3.8-3.1h3q3 .4 4.4 2.9l-1.5 2.3-1.3 5.2-1.15 1.3v3h-3.1v-3l-1.4-1.3-1.55-5.2Z"
                fill={post}
                stroke="#59564c"
                strokeWidth=".65"
              />
              <path
                d="M-4-25.6q3.8 1.5 7.5-.2m-6.4 5.1q3.15 1.15 5.4-.25m-4.2 3.3 3.5-.1"
                fill="none"
                stroke="#4a4b45"
                strokeWidth=".95"
              />
              <path
                d="M-4-28.4q3.2-1.4 6.4-.6m-5.3 6.9q2.6 1.25 5.15-.1"
                fill="none"
                stroke="#ddd8c7"
                strokeWidth=".8"
                opacity=".89"
              />
            </>
          )}
        </g>
      )}
      <image
        href={
          isHeader
            ? '/assets/intake-header-pt.webp'
            : '/assets/intake-pressure-pt.webp'
        }
        x={isHeader ? -29.2 : -13.6}
        y={isHeader ? -21.3 : -18.5}
        width={isHeader ? 57.5 : 41.9}
        height={isHeader ? 63.4 : 42.9}
      />
      <g
        transform={
          isHeader
            ? 'translate(0 1.2) scale(.79)'
            : 'translate(0 .6) scale(.64)'
        }
      >
        <InstrumentFace id={id} reading={reading} />
      </g>
    </g>
  );
}
function FlowMeter({ reading }: { reading: Reading }) {
  return (
    <g
      transform={`translate(${flowMeterCenter} 189)`}
      data-select-signal="flow_m3h"
    >
      <image
        href="/assets/intake-meter-spools.webp"
        x="-88"
        y="-22.5"
        width="173.65"
        height="56.1"
        preserveAspectRatio="none"
        aria-hidden="true"
        pointerEvents="none"
      />
      <image
        href="/assets/intake-flow-meter-housing.webp"
        x="-54"
        y="-37"
        width="112"
        height="82.5"
      />
      <g
        transform="translate(3.5 -5.4) scale(.72 .86)"
        style={{ '--intake-instrument-glass': '#e9e9e1' } as CSSProperties}
      >
        <rect
          aria-hidden="true"
          x="-16"
          y="-7.8"
          width="32"
          height="15.6"
          rx=".8"
          fill="#f5f3e8"
          stroke="#adb8b3"
          strokeWidth=".85"
        />
        <InstrumentFace id="flow_m3h" reading={reading} />
      </g>
    </g>
  );
}
const deckEntryY = 459;
const dischargeBends = {
  'P-01': { downlegX: 350, y: 380, radius: 11.5 },
  'P-02': { downlegX: 633, y: 380, radius: 11 },
  'P-03': { downlegX: 873, y: 381, radius: 10 },
};
const eastCollarY = 407;
const dischargeTees = {
  'P-02': { asset: 'intake-discharge-tee.webp', x: 566.83, width: 42.93 },
  'P-03': { asset: 'intake-discharge-tee-p03.webp', x: 829.27, width: 48.78 },
  'P-04': { asset: 'intake-discharge-tee-p04.webp', x: 1092.68, width: 46.83 },
};

const branchTaps = {
  'P-02': 'M8.2 251q4.6-8 14.4-7.8l12.5-.6q7.8-.3 14 2.8l17 2.3',
  'P-03': 'M8.2 252q4.8-9.6 14.4-8.8l8 2.3q8.2 4.5 15.4 2.6l4-1.1',
  'P-04': 'M8.2 252q4.6-8 13.1-7.4l6.8 1.8q6.4 1.9 16.8 1.9',
};

function branchDischargeBend(slot: PumpSlot) {
  if (slot.name === 'P-04') return `M${slot.x} ${eastCollarY}H${slot.riserX}`;
  const { downlegX, y, radius: r } = dischargeBends[slot.name];
  return `M${slot.x} ${y}H${downlegX + r}a${r} ${r} 0 0 0 -${r} ${r}V${deckEntryY}`;
}

function branchCenterline(slot: PumpSlot) {
  if (slot.name === 'P-04') return `${branchDischargeBend(slot)}V189`;
  // The hidden span only carries dash phase between the two visible legs.
  const span = dischargeBends[slot.name].downlegX - slot.riserX;
  const r = span / 2;
  return `${branchDischargeBend(slot)}a${r} ${r} 0 0 1 -${span} 0V189`;
}

function DischargeBend({
  slot,
  deckClip,
}: {
  slot: PumpSlot;
  deckClip: string;
}) {
  const fitting = branchDischargeBend(slot);
  if (slot.name === 'P-04') {
    return (
      <g fill="none">
        <path d={fitting} stroke="#393635" strokeWidth="8" />
        <path d={fitting} stroke="#956637" strokeWidth="4.8" />
        <path
          d={fitting}
          transform="translate(0 -2)"
          stroke="#edd7b2"
          strokeWidth="2"
        />
        <path
          d={`M${slot.riserX + 11} ${eastCollarY - 5}v10`}
          stroke="#514b40"
          strokeWidth="3"
        />
        <PipeInterior path={branchCenterline(slot)} />
      </g>
    );
  }
  return (
    <g fill="none">
      <path d={fitting} stroke="#1d2321" strokeWidth="8" />
      <path d={fitting} stroke="#39423f" strokeWidth="4.9" />
      <path
        d={fitting}
        transform="translate(.95 -.9)"
        stroke="#a4a896"
        strokeWidth="1.05"
        opacity=".86"
      />
      <g clipPath={deckClip} opacity=".65">
        <PipeInterior path={branchCenterline(slot)} />
      </g>
    </g>
  );
}

function PipeInterior({ path }: { path: string }) {
  return (
    <g
      data-pipe-interior=""
      fill="none"
      pointerEvents="none"
      strokeLinejoin="round"
    >
      <path d={path} stroke="#264753" strokeWidth="8" opacity=".16" />
      <path d={path} stroke="#9ac9cd" strokeWidth="4.5" opacity=".23" />
      <path d={path} stroke="#d1e8e7" strokeWidth="1.1" opacity=".25" />
    </g>
  );
}

function DischargePipe({
  slot,
  deckClip,
}: {
  slot: PumpSlot;
  deckClip: string;
}) {
  const { riserX } = slot;
  if (slot.name === 'P-01') {
    return (
      <g aria-hidden="true" pointerEvents="none" fill="none">
        <path
          d={`M${riserX - 4.9} 207h9.8v254l2 5.2q-6.9 3.2-13.8 0l2-5.2Z`}
          fill="var(--intake-branch-steel)"
          stroke="#514e49"
          strokeWidth=".8"
        />
        <path
          d={`M${riserX - 5} 211v250m1.8-53h6.4m-5.7 24q4 .8 8 0`}
          stroke="#3b3b38"
          strokeWidth="1.15"
        />
        <path
          d={`M${riserX - 4.8} 207h9.6l-.55 20q-4.25 3-8.5 0Z`}
          fill="var(--intake-riser-face)"
          stroke="#535650"
          strokeWidth=".65"
        />
        <path
          d={`M${riserX - 6.3} 405q6.3 2.2 12.6 0m-12.6 3q6.3 1.8 12.6 0m-10.1 54.4q3.8 1.1 8 0`}
          stroke="#b4b0a4"
          strokeWidth="1.2"
        />
        <DischargeBend slot={slot} deckClip={deckClip} />
        <BranchPressureTube slot={slot} />
      </g>
    );
  }
  const riserRadius = 9.5;
  const riserTop = 228;
  const deckFoot = 468;
  const tee = dischargeTees[slot.name];
  return (
    <g aria-hidden="true" pointerEvents="none">
      <g transform={`translate(${riserX} 0)`}>
        <path
          d={`M${-riserRadius} ${riserTop}h${2 * riserRadius}V${deckFoot - 4}l2.4 3.6q-${riserRadius + 2.4} 3.1 -${2 * riserRadius + 4.8} 0l2.4-3.6Z`}
          fill={slot.name === 'P-04' ? post : 'var(--intake-branch-steel)'}
          stroke="#62635d"
          strokeWidth=".75"
        />
        <path
          d={`M${riserRadius * 0.34} ${riserTop + 8}v${deckFoot - riserTop - 13}`}
          fill="none"
          stroke="#eef0e9"
          strokeWidth="1.05"
          opacity=".59"
        />
        {[405, 435].map((y) => (
          <g key={y} transform={`translate(0 ${y})`}>
            <path
              d={`M${-riserRadius - 2.6} -1.8q${riserRadius + 2.6} 2.3 ${2 * riserRadius + 5.2} 0v3.2q-${riserRadius + 2.6} 2.4 -${2 * riserRadius + 5.2} 0Z`}
              fill={post}
              stroke="#655e51"
              strokeWidth=".6"
            />
            <path
              d={`M${-riserRadius - 1.6} -1.4q${riserRadius + 1.6} 2.3 ${2 * riserRadius + 3.2} 0`}
              fill="none"
              stroke="#eee7d8"
              strokeWidth=".8"
            />
          </g>
        ))}
      </g>
      <image
        href={`/assets/${tee.asset}`}
        x={tee.x}
        y="186.8"
        width={tee.width}
        height="75.54"
        preserveAspectRatio="none"
      />
      <DischargeBend slot={slot} deckClip={deckClip} />
    </g>
  );
}

function branchLength(slot: PumpSlot) {
  if (slot.name === 'P-04') return slot.x - slot.riserX + eastCollarY - 189;
  const { downlegX, y, radius } = dischargeBends[slot.name];
  const head = slot.x - downlegX - radius;
  const downleg = deckEntryY - y - radius;
  const turns = (Math.PI * (radius + downlegX - slot.riserX)) / 2;
  return head + turns + downleg + (deckEntryY - 189);
}

function BranchPressureTube({ slot }: { slot: PumpSlot }) {
  const { riserX, pressureX } = slot;
  if (slot.name === 'P-01') {
    const curve = `M${riserX - 6} 326V263q0-17 12-17 8 0 13 2l6 2h${pressureX - riserX - 28}`;
    return (
      <g fill="none" pointerEvents="none" aria-hidden="true">
        <path d={curve} stroke="#252926" strokeWidth="3.25" />
        <path
          d={`M${riserX - 7.05} 325V263q0-17 13-17 9 0 14 2l6 1h${pressureX - riserX - 28}`}
          stroke="#a4a299"
          strokeWidth=".8"
          opacity=".78"
        />
        <path
          d={`M${riserX - 6.5} 303h1.7m-1.8-20h1.8M${pressureX - 6} 249h3.7`}
          stroke="#d4cfb9"
          strokeWidth="1.2"
        />
      </g>
    );
  }
  const curve = branchTaps[slot.name];
  return (
    <g
      transform={`translate(${riserX} 0)`}
      fill="none"
      pointerEvents="none"
      aria-hidden="true"
    >
      <path d={curve} stroke="#262d2a" strokeWidth="4.2" />
      <path d={curve} stroke="#55594f" strokeWidth="2.45" />
      <path
        d={curve}
        transform="translate(0 -.9)"
        stroke="#c5c4b6"
        strokeWidth=".82"
      />
    </g>
  );
}

function syncTravel(path: SVGPathElement | null) {
  // A newly active segment must join the animation already crossing its tee.
  for (const animation of path?.getAnimations() ?? []) {
    animation.startTime = 0;
  }
}

function FlowPath({
  path,
  rate,
  arrow,
  distance,
}: {
  distance: number;
  path: string;
  rate: number | null;
  arrow: [number, number, number];
}) {
  if (rate === null || rate === 0) return null;
  return (
    <g
      fill="none"
      pointerEvents="none"
      data-flow-direction={rate > 0 ? 'forward' : 'reverse'}
    >
      <path
        d={path}
        stroke="#085574"
        strokeWidth="8"
        opacity=".38"
        strokeLinejoin="round"
      />
      <path
        d={path}
        className={'intake-flow-motion' + (rate < 0 ? ' reverse' : '')}
        ref={syncTravel}
        style={
          {
            '--pipe-phase': distance % 37,
            '--pipe-end': (distance % 37) - 37,
          } as CSSProperties
        }
        stroke="#76eeff"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="10 27"
      />
      <path
        className="intake-flow-chevron"
        d="M-5 -4 0 0-5 4"
        transform={`translate(${arrow[0]} ${arrow[1]}) rotate(${arrow[2] + (rate < 0 ? 180 : 0)})`}
        stroke="#e0ffff"
        strokeWidth="2.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}
const StationShell = memo(function StationShell() {
  return (
    <>
      <RoofAndLandscape />
      <RearDeckWall />
      <RearRails />
      <image
        aria-hidden="true"
        pointerEvents="none"
        href="/assets/intake-flow-meter-pedestal.webp"
        x="1327.8"
        y="216.8"
        width="26.3"
        height="251.8"
        preserveAspectRatio="none"
      />
    </>
  );
});

const motionQuery = '(prefers-reduced-motion: no-preference)';

function subscribeToMotionPreference(onChange: () => void) {
  const preference = window.matchMedia(motionQuery);
  preference.addEventListener('change', onChange);
  return () => preference.removeEventListener('change', onChange);
}

export function IntakeScene({
  state,
  focus,
  onSelect,
}: {
  state: IntakeLiveState | null;
  focus?: IntakeSignalId;
  onSelect?: (id: IntakeSignalId) => void;
}) {
  const prefix = 'station-' + useId().replace(/:/g, '');
  const deckClipId = prefix + '-deck-entry';
  const deckClip = `url(#${deckClipId})`;
  const animateImpeller = useSyncExternalStore(
    subscribeToMotionPreference,
    () => window.matchMedia(motionQuery).matches,
    () => false,
  );
  const materials = Object.fromEntries(
    [
      'metal',
      'post',
      'riser-face',
      'branch-steel',
      'header-reflection',
      'header-collar',
      'header-bounce',
      'outlet-reflection',
      'instrument-glass',
      'paint',
      'concrete',
      'well-concrete',
      'well-pier-concrete',
      'well-wall-grain',
      'well-left-face',
      'well-right-face',
      'well-cast-back',
      'well-cast-left',
      'unknown',
      'grain',
      'bay',
      'well-return',
      'well-return-right',
      'well-pier-light',
      'well-pier-stain',
      'well-floor',
      'well-left-face-light',
      'well-left-apron-light',
      'landscape',
      'sky-tone',
      'shed-post-face',
      'shed-post-return',
    ].map((name) => ['--intake-' + name, 'url(#' + prefix + '-' + name + ')']),
  ) as CSSProperties;
  const slot = pumpSlots.find((slot) =>
    [slot.run, slot.trip, slot.flow, slot.pressure].some((id) => id === focus),
  );
  let view = '0 0 1600 680';
  if (slot) view = slot.x - 150 + ' 145 260 524';
  else if (focus === 'well_level_pct') view = '1110 465 450 215';
  else if (focus === 'header_pressure_bar') view = '825 83 188 160';
  else if (focus) view = '1228 139 205 100';
  const flow = state?.signals.flow_m3h;
  const headerRate =
    available(flow) &&
    typeof flow?.value === 'number' &&
    state?.flowDirection !== 'unconfirmed'
      ? flow.value * (state?.flowDirection === 'away_from_wtp' ? -1 : 1)
      : null;
  // Walk back from the header meter. A tee's upstream flow is its downstream
  // flow minus measured branch inflow. Require a common sampling instant.
  let segmentRate = headerRate;
  const routes = [...pumpSlots].reverse().map((slot, index, slots) => {
    const sample = state?.signals[slot.flow];
    const rate =
      available(sample) && typeof sample?.value === 'number'
        ? sample.value
        : null;
    const end = index === 0 ? flowMeterJoints.inlet : slots[index - 1].riserX;
    const start = slot.riserX;
    const header = state?.manifoldConfirmed ? segmentRate : null;
    segmentRate =
      header !== null && rate !== null && sample?.sampledAt === flow?.sampledAt
        ? header - rate
        : null;
    return { slot, rate, start, end, header };
  });
  return (
    <svg
      style={materials}
      viewBox={view}
      aria-hidden="true"
      className="intake-scene-svg"
      data-pump-focus={slot ? true : undefined}
      onClick={
        onSelect
          ? (event) => {
              const target = (event.target as Element).closest<SVGElement>(
                '[data-select-signal]',
              );
              if (target?.dataset.selectSignal)
                onSelect(target.dataset.selectSignal as IntakeSignalId);
            }
          : undefined
      }
      preserveAspectRatio={focus ? 'xMidYMid meet' : 'none'}
    >
      <Materials prefix={prefix} />
      <clipPath id={deckClipId}>
        <rect width="1600" height={deckEntryY} />
      </clipPath>
      <StationShell />
      <IntakeWater state={state} layer="surface" />
      <Foreground />
      <path
        d="M277 413V242.5q0-50 47-50h1290"
        fill="none"
        stroke="#545d5e"
        strokeWidth="39"
      />
      <image
        href="/assets/intake-header-riser-steel.webp"
        x="256.5"
        y="239"
        width="43"
        height="179"
        preserveAspectRatio="none"
      />
      <image
        href="/assets/intake-gallery-return-elbow.webp"
        x="247.8"
        y="396"
        width="67.2"
        height="74"
        preserveAspectRatio="none"
      />
      <g transform={`translate(0 ${headerShellOffset})`}>
        <path
          d="M277 241q0-52 48-52h1288"
          fill="none"
          stroke={metal}
          strokeWidth="36"
        />
        <image
          href="/assets/intake-header-steel.webp"
          x="324"
          y="173"
          width="1276"
          height="35"
          preserveAspectRatio="none"
        />
        <path
          d="M325 191h1275v17H325Z"
          fill="var(--intake-header-reflection)"
        />
        <path
          d="M346 194q201 3 429 1t441 0q221-1 384 3v7q-197-3-384-1t-457-1q-176 3-413 0Z"
          fill="var(--intake-header-bounce)"
        />
        <path
          d="M1374 200q57 1 113-2t103 0l12 2v5q-69-3-115 .3t-113-.3Z"
          fill="var(--intake-outlet-reflection)"
        />
        {[503, 824, 1437].map((x) => (
          <g key={x} fill="none">
            <path d={`M${x} 174q3 16 0 33`} stroke="#504d42" opacity=".42" />
            <path
              d={`M${x + 1.4} 174q3 16 0 33`}
              stroke="#eeebe0"
              opacity=".65"
            />
          </g>
        ))}
        <image
          href="/assets/intake-header-elbow.webp"
          x="243.5"
          y="159"
          width="116"
          height="113.4"
          preserveAspectRatio="none"
        />
      </g>
      <path
        d="M277 404V251"
        fill="none"
        stroke="#f5f8fb"
        strokeWidth="3"
        opacity=".42"
      />
      <PipeInterior path="M309 452H294Q277 452 277 435V239Q277 189 324 189H1600" />
      <HeaderCollar x={655} widthScale={0.74} />
      <HeaderCollar x={1027} widthScale={1.04} />
      <HeaderCollar x={1149} widthScale={0.9} />
      <image
        aria-hidden="true"
        pointerEvents="none"
        href="/assets/intake-header-outlet-saddle.webp"
        x="1468.3"
        y="198.4"
        width="72.2"
        height="49.4"
        preserveAspectRatio="none"
      />
      {pumpSlots.map((slot) => (
        <g key={slot.name}>
          {slot.name !== 'P-01' && <BranchPressureTube slot={slot} />}
          <DischargePipe slot={slot} deckClip={deckClip} />
          <g data-select-signal={slot.pressure}>
            <Gauge
              x={slot.pressureX}
              y={236}
              id={slot.pressure}
              reading={state?.signals[slot.pressure]}
            />
          </g>
        </g>
      ))}
      <g data-select-signal="header_pressure_bar">
        <Gauge
          x={913}
          y={139}
          id="header_pressure_bar"
          reading={state?.signals.header_pressure_bar}
        />
      </g>
      <FlowMeter reading={flow} />
      {routes.map(({ slot, rate, start, end, header }) => (
        <g key={slot.name} data-branch={slot.name}>
          <g clipPath={deckClip}>
            <FlowPath
              path={branchCenterline(slot)}
              distance={start - branchLength(slot)}
              rate={rate}
              arrow={[start, 300, -90]}
            />
          </g>
          <FlowPath
            path={'M' + start + ' 189H' + end}
            distance={start}
            rate={header}
            arrow={[(start + end) / 2, 189, 0]}
          />
        </g>
      ))}
      <FlowPath
        path={`M${flowMeterJoints.outlet} 189H1600`}
        distance={flowMeterJoints.outlet}
        rate={headerRate}
        arrow={[1450, 189, 0]}
      />
      <Rails />
      {pumpSlots.map((pump) => (
        <g key={pump.name} data-select-signal={pump.run}>
          <VerticalTurbinePump
            x={pump.x}
            strainerXOffset={pump.strainerXOffset}
            running={pumpState(state, pump) === 'RUN'}
            animateImpeller={animateImpeller}
            detail={slot?.name === pump.name}
          />
        </g>
      ))}
      <IntakeWater state={state} layer="submerged" />
      <IntakeWater state={state} layer="caption" />
      <rect
        width="1600"
        height="680"
        filter="var(--intake-grain)"
        opacity=".085"
        pointerEvents="none"
      />
    </svg>
  );
}
