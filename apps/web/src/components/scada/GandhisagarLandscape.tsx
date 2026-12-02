import React, { useId } from 'react';

/**
 * High-Detail Industrial SVG Scenery of Gandhisagar Dam, Intake Well,
 * Connecting Pipeline with Animated Cyan Flow Chevrons, and the OHMBR Elevated Water Reservoir.
 * Replicates the exact visual composition in pure vector code.
 */
export const GandhisagarLandscape: React.FC = () => {
  const uid = useId().replace(/:/g, '');
  return (
    <div className="absolute inset-0 w-full h-full overflow-hidden select-none pointer-events-none" aria-hidden="true">
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="xMidYMid slice"
        className="w-full h-full block"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <style>{`
            @media (prefers-reduced-motion: reduce) {
              .water-cascade-shimmer,
              .pipeline-arrow-flow {
                animation: none !important;
              }
            }
          `}</style>
          {/* Sunset Sky Gradient */}
          <linearGradient id={`sunsetSky_${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1C2E4A" />
            <stop offset="30%" stopColor="#2E4A78" />
            <stop offset="55%" stopColor="#5B6888" />
            <stop offset="70%" stopColor="#C97342" />
            <stop offset="85%" stopColor="#E99745" />
            <stop offset="100%" stopColor="#F4BE6C" />
          </linearGradient>

          {/* Golden Sun Flare */}
          <radialGradient id={`sunGlow_${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFFBEB" stopOpacity="1" />
            <stop offset="25%" stopColor="#FEF08A" stopOpacity="0.9" />
            <stop offset="55%" stopColor="#F59E0B" stopOpacity="0.6" />
            <stop offset="85%" stopColor="#EA580C" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#EA580C" stopOpacity="0" />
          </radialGradient>

          {/* Lake Water Surface */}
          <linearGradient id={`lakeWater_${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1E3A8A" />
            <stop offset="30%" stopColor="#172554" />
            <stop offset="70%" stopColor="#0B132B" />
            <stop offset="100%" stopColor="#070E1E" />
          </linearGradient>

          {/* Sun Track Reflection on Lake */}
          <linearGradient id={`sunReflection_${uid}`} x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.85" />
            <stop offset="40%" stopColor="#F59E0B" stopOpacity="0.6" />
            <stop offset="80%" stopColor="#D97706" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#B45309" stopOpacity="0" />
          </linearGradient>

          {/* Concrete Dam Wall Gradient */}
          <linearGradient id={`damConcrete_${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#475569" />
            <stop offset="35%" stopColor="#64748B" />
            <stop offset="70%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#64748B" />
          </linearGradient>

          {/* Water Chute Cascade (Foam) */}
          <linearGradient id={`waterCascadeGrad_${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#93C5FD" stopOpacity="0.9" />
            <stop offset="40%" stopColor="#E0F2FE" stopOpacity="0.95" />
            <stop offset="80%" stopColor="#FFFFFF" stopOpacity="0.98" />
            <stop offset="100%" stopColor="#BAE6FD" stopOpacity="0.9" />
          </linearGradient>

          {/* Blue Industrial Pipeline Metallic Gradient */}
          <linearGradient id={`bluePipeGrad_${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="25%" stopColor="#2563EB" />
            <stop offset="60%" stopColor="#1D4ED8" />
            <stop offset="85%" stopColor="#1E40AF" />
            <stop offset="100%" stopColor="#172554" />
          </linearGradient>

          {/* Metallic Pipe Collar Ring */}
          <linearGradient id={`pipeRing_${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#93C5FD" />
            <stop offset="50%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>

          {/* OHMBR Tank Steel Body Cylindrical Shading */}
          <linearGradient id={`tankBodyGrad_${uid}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#64748B" />
            <stop offset="20%" stopColor="#94A3B8" />
            <stop offset="50%" stopColor="#CBD5E1" />
            <stop offset="75%" stopColor="#E2E8F0" />
            <stop offset="90%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>

          {/* Intake Well Building Wall */}
          <linearGradient id={`pumpHouseWall_${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#D97706" />
            <stop offset="40%" stopColor="#B45309" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>

          {/* Glowing Floodlight Filter */}
          <filter id={`lightGlow_${uid}`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* Glowing Cyan Arrow Filter */}
          <filter id={`cyanGlow_${uid}`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* 1. SUNSET SKY */}
        <rect width="1920" height="700" fill={`url(#sunsetSky_${uid})`} />

        {/* Distant Sunset Clouds */}
        <path
          d="M0 320 Q 280 300, 560 315 T 1120 290 T 1680 330 T 1920 310 L 1920 450 L 0 450 Z"
          fill="#D97706"
          opacity="0.35"
        />
        <path
          d="M200 240 Q 600 220, 1000 250 T 1800 230 L 1920 270 L 1920 340 L 0 340 Z"
          fill="#F59E0B"
          opacity="0.25"
        />

        {/* 2. GLOWING SETTING SUN OVER RIGHT MOUNTAIN RIDGE */}
        <g transform="translate(1560, 250)">
          {/* Outer Sun Corona */}
          <circle cx="0" cy="0" r="160" fill={`url(#sunGlow_${uid})`} opacity="0.6" />
          <circle cx="0" cy="0" r="90" fill={`url(#sunGlow_${uid})`} opacity="0.85" />
          {/* Intense Sun Disc */}
          <circle cx="0" cy="0" r="38" fill="#FFFBEB" filter={`url(#lightGlow_${uid})`} />
        </g>

        {/* 3. DISTANT MOUNTAIN RANGES (Vindhya Hills) */}
        {/* Layer 1 - Deep Background Hills */}
        <path
          d="M0 450 Q 220 380, 480 410 T 960 370 T 1440 390 T 1920 380 L 1920 620 L 0 620 Z"
          fill="#2C3D5A"
          opacity="0.8"
        />
        {/* Layer 2 - Midground Hills with Warm Rim Highlight */}
        <path
          d="M0 480 Q 300 420, 650 460 T 1300 430 T 1920 460 L 1920 650 L 0 650 Z"
          fill="#1E2E48"
          opacity="0.95"
        />
        {/* Layer 3 - Closer Foreground Ridges */}
        <path
          d="M0 520 Q 380 470, 750 510 T 1500 480 T 1920 520 L 1920 700 L 0 700 Z"
          fill="#131F33"
        />

        {/* 4. GANDHISAGAR RESERVOIR WATER SURFACE */}
        <rect x="0" y="520" width="1920" height="560" fill={`url(#lakeWater_${uid})`} />

        {/* Golden Sunset Reflection Track on Lake */}
        <polygon
          points="1560,520 1420,1080 1780,1080 1620,520"
          fill={`url(#sunReflection_${uid})`}
          opacity="0.55"
        />
        {/* Subtle Horizontal Water Ripples */}
        {Array.from({ length: 18 }).map((_, i) => (
          <ellipse
            key={i}
            cx={1540 + ((i * 37) % 120) - 60}
            cy={540 + i * 26}
            rx={90 + i * 18}
            ry={2.5 + i * 0.4}
            fill="#FEF08A"
            opacity={0.35 - i * 0.015}
          />
        ))}

        {/* 5. GANDHISAGAR DAM STRUCTURE (LEFT SIDE) */}
        <g>
          {/* Main Curved Dam Gravity Wall Base */}
          <path
            d="M 20 420 L 720 440 L 710 680 L 20 740 Z"
            fill={`url(#damConcrete_${uid})`}
            stroke="#334155"
            strokeWidth="3"
          />

          {/* Dam Crest Roadway on Top */}
          <polygon points="20,410 730,430 730,442 20,422" fill="#1E293B" />
          {/* Crest Roadway Handrails & Safety Wall */}
          <line x1="20" y1="408" x2="730" y2="428" stroke="#E2E8F0" strokeWidth="2.5" />

          {/* Roadway Lamp Posts with Glowing Yellow Lights */}
          {[60, 140, 220, 300, 380, 460, 540, 620, 700].map((x, idx) => (
            <g key={idx} transform={`translate(${x}, ${412 + idx * 2.2})`}>
              <line x1="0" y1="0" x2="0" y2="-18" stroke="#94A3B8" strokeWidth="2" />
              <circle cx="0" cy="-19" r="3.5" fill="#FEF08A" filter={`url(#lightGlow_${uid})`} />
              <circle cx="0" cy="-19" r="1.5" fill="#FFFFFF" />
            </g>
          ))}

          {/* 7 Spillway Chutes & Churning Foaming Cascades */}
          {[120, 195, 270, 345, 420, 495, 570].map((gateX, i) => (
            <g key={i}>
              {/* Spillway Pier Dividers */}
              <rect x={gateX - 8} y={426 + i * 2} width="16" height="42" fill="#334155" rx="3" />
              <rect x={gateX - 5} y={428 + i * 2} width="10" height="38" fill="#64748B" rx="2" />

              {/* Rushing Spillway Water Shoot */}
              <path
                d={`M ${gateX + 8} ${446 + i * 2} 
                    L ${gateX + 70} ${448 + i * 2} 
                    L ${gateX + 80} 690 
                    L ${gateX} 685 Z`}
                fill={`url(#waterCascadeGrad_${uid})`}
                opacity="0.92"
                className="water-cascade-shimmer motion-reduce:animate-none"
              />

              {/* Water Wave Texture Strokes in Chute */}
              <line
                x1={gateX + 22}
                y1={460 + i * 2}
                x2={gateX + 26}
                y2="675"
                stroke="#FFFFFF"
                strokeWidth="2.5"
                strokeDasharray="12 6"
                opacity="0.85"
              />
              <line
                x1={gateX + 48}
                y1={462 + i * 2}
                x2={gateX + 54}
                y2="678"
                stroke="#E0F2FE"
                strokeWidth="2"
                strokeDasharray="8 8"
                opacity="0.8"
              />
            </g>
          ))}

          {/* Foaming Stilling Basin at Foot of Dam */}
          <ellipse cx="380" cy="695" rx="340" ry="28" fill="#FFFFFF" opacity="0.65" filter={`url(#lightGlow_${uid})`} />
          <ellipse cx="380" cy="700" rx="310" ry="18" fill="#BAE6FD" opacity="0.8" />

          {/* GANDHISAGAR Sign Board on Dam Wall */}
          <g transform="translate(340, 350)">
            {/* Blue Sign Badge with White Border */}
            <rect
              x="0"
              y="0"
              width="180"
              height="36"
              rx="8"
              fill="#1D4ED8"
              stroke="#60A5FA"
              strokeWidth="2.5"
              filter={`url(#cyanGlow_${uid})`}
            />
            {/* Dam / Water Wave Icon */}
            <path
              d="M 16 24 C 20 16, 24 16, 28 24 C 32 16, 36 16, 40 24"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Bold Text: GANDHISAGAR */}
            <text
              x="52"
              y="24"
              fill="#FFFFFF"
              fontSize="16"
              fontWeight="900"
              fontFamily="system-ui, -apple-system, sans-serif"
              letterSpacing="1.5"
            >
              GANDHISAGAR
            </text>
          </g>
        </g>

        {/* 6. INTAKE WELL & PUMP STATION (LOWER LEFT FOREGROUND) */}
        <g transform="translate(30, 630)">
          {/* Concrete Intake Foundation Basin */}
          <polygon points="20,160 520,160 490,390 10,390" fill="#1E293B" stroke="#475569" strokeWidth="3" />

          {/* Sluice Water Intake Channels with Active Blue Water */}
          {[50, 150, 250].map((cx, i) => (
            <g key={i}>
              <rect x={cx} y="220" width="70" height="150" fill="#0284C7" rx="6" />
              {/* Sluice Trash Rack Bars */}
              {Array.from({ length: 6 }).map((_, j) => (
                <line
                  key={j}
                  x1={cx + 10 + j * 10}
                  y1="222"
                  x2={cx + 10 + j * 10}
                  y2="368"
                  stroke="#38BDF8"
                  strokeWidth="2.5"
                  opacity="0.85"
                />
              ))}
              {/* Foaming Water in Channel */}
              <ellipse cx={cx + 35} cy="290" rx="30" ry="12" fill="#E0F2FE" opacity="0.6" />
            </g>
          ))}

          {/* Pump House Building */}
          <rect x="70" y="60" width="260" height="120" rx="6" fill={`url(#pumpHouseWall_${uid})`} stroke="#78350F" strokeWidth="3" />
          {/* Roof Parapet */}
          <polygon points="60,60 340,60 330,45 70,45" fill="#451A03" />

          {/* Glowing Control Room Windows */}
          <rect x="95" y="80" width="55" height="50" rx="4" fill="#FEF08A" stroke="#78350F" strokeWidth="2" filter={`url(#lightGlow_${uid})`} />
          <rect x="175" y="80" width="55" height="50" rx="4" fill="#FEF08A" stroke="#78350F" strokeWidth="2" filter={`url(#lightGlow_${uid})`} />
          <rect x="255" y="80" width="55" height="50" rx="4" fill="#FEF08A" stroke="#78350F" strokeWidth="2" filter={`url(#lightGlow_${uid})`} />

          {/* Window Cross Mullions */}
          <line x1="122" y1="80" x2="122" y2="130" stroke="#78350F" strokeWidth="2" />
          <line x1="95" y1="105" x2="150" y2="105" stroke="#78350F" strokeWidth="2" />
          <line x1="202" y1="80" x2="202" y2="130" stroke="#78350F" strokeWidth="2" />
          <line x1="175" y1="105" x2="230" y2="105" stroke="#78350F" strokeWidth="2" />
          <line x1="282" y1="80" x2="282" y2="130" stroke="#78350F" strokeWidth="2" />
          <line x1="255" y1="105" x2="310" y2="105" stroke="#78350F" strokeWidth="2" />

          {/* External Access Gantry & Safety Railing */}
          <line x1="20" y1="180" x2="500" y2="180" stroke="#CBD5E1" strokeWidth="4" />
          {Array.from({ length: 16 }).map((_, i) => (
            <line key={i} x1={30 + i * 30} y1="180" x2={30 + i * 30} y2="210" stroke="#94A3B8" strokeWidth="2" />
          ))}

          {/* INTAKE WELL Sign Board */}
          <g transform="translate(100, 0)">
            <rect
              x="0"
              y="0"
              width="175"
              height="36"
              rx="8"
              fill="#1D4ED8"
              stroke="#60A5FA"
              strokeWidth="2.5"
              filter={`url(#cyanGlow_${uid})`}
            />
            {/* Water Pump Icon */}
            <circle cx="24" cy="18" r="8" fill="none" stroke="#FFFFFF" strokeWidth="2.5" />
            <line x1="24" y1="10" x2="24" y2="26" stroke="#FFFFFF" strokeWidth="2" />
            <line x1="16" y1="18" x2="32" y2="18" stroke="#FFFFFF" strokeWidth="2" />
            {/* Bold Text: INTAKE WELL */}
            <text
              x="44"
              y="24"
              fill="#FFFFFF"
              fontSize="16"
              fontWeight="900"
              fontFamily="system-ui, -apple-system, sans-serif"
              letterSpacing="1.5"
            >
              INTAKE WELL
            </text>
          </g>
        </g>

        {/* 7. GIANT OHMBR ELEVATED WATER RESERVOIR TANK (RIGHT SIDE) */}
        <g transform="translate(1420, 520)">
          {/* Ground Footings & Foundation Pedestals */}
          <polygon points="30,440 430,440 460,490 0,490" fill="#1E293B" />

          {/* Concrete / Steel Staging Framework (8 Structural Pier Columns) */}
          {[50, 100, 160, 220, 280, 340, 390].map((colX, i) => (
            <g key={i}>
              {/* Vertical Column */}
              <rect x={colX} y="220" width="18" height="230" fill="#64748B" stroke="#334155" strokeWidth="1.5" />
              {/* Highlight */}
              <line x1={colX + 4} y1="220" x2={colX + 4} y2="450" stroke="#94A3B8" strokeWidth="2" />
            </g>
          ))}

          {/* Diagonal Cross Bracings between Columns */}
          <line x1="60" y1="260" x2="390" y2="410" stroke="#475569" strokeWidth="5" />
          <line x1="390" y1="260" x2="60" y2="410" stroke="#475569" strokeWidth="5" />
          <line x1="60" y1="330" x2="390" y2="330" stroke="#334155" strokeWidth="6" />

          {/* Center Vertical Inflow/Outflow High-Pressure Riser Pipe */}
          <rect x="210" y="220" width="40" height="230" fill={`url(#bluePipeGrad_${uid})`} stroke="#1E40AF" strokeWidth="2" />
          {/* Flanged Joint Rings on Riser Pipe */}
          <rect x="204" y="280" width="52" height="12" rx="3" fill={`url(#pipeRing_${uid})`} />
          <rect x="204" y="370" width="52" height="12" rx="3" fill={`url(#pipeRing_${uid})`} />

          {/* Giant Cylindrical Water Tank Body */}
          <rect
            x="30"
            y="50"
            width="400"
            height="180"
            rx="12"
            fill={`url(#tankBodyGrad_${uid})`}
            stroke="#475569"
            strokeWidth="3"
          />

          {/* Tank Horizontal Stiffener Rings */}
          <line x1="30" y1="100" x2="430" y2="100" stroke="#475569" strokeWidth="3" opacity="0.6" />
          <line x1="30" y1="150" x2="430" y2="150" stroke="#475569" strokeWidth="3" opacity="0.6" />
          <line x1="30" y1="190" x2="430" y2="190" stroke="#334155" strokeWidth="4" />

          {/* Vertical Tank Plate Seams */}
          {[110, 190, 270, 350].map((sx, i) => (
            <line key={i} x1={sx} y1="50" x2={sx} y2="230" stroke="#475569" strokeWidth="1.5" opacity="0.4" />
          ))}

          {/* Top Conical / Domed Roof */}
          <path
            d="M 20 54 Q 230 15, 440 54 L 430 50 Q 230 18, 30 50 Z"
            fill="#CBD5E1"
            stroke="#475569"
            strokeWidth="2"
          />
          {/* Roof Center Air Vent Dome */}
          <ellipse cx="230" cy="20" rx="28" ry="10" fill="#94A3B8" stroke="#334155" strokeWidth="2" />
          <line x1="230" y1="10" x2="230" y2="0" stroke="#64748B" strokeWidth="3" />
          <circle cx="230" cy="-2" r="4" fill="#E2E8F0" />

          {/* Perimeter Top Walkway Handrail */}
          <line x1="20" y1="38" x2="440" y2="38" stroke="#94A3B8" strokeWidth="3" />
          {Array.from({ length: 15 }).map((_, i) => (
            <line key={i} x1={25 + i * 28} y1="38" x2={25 + i * 28} y2="52" stroke="#64748B" strokeWidth="2" />
          ))}

          {/* External Caged Ladder on Right Side */}
          <line x1="418" y1="40" x2="418" y2="440" stroke="#94A3B8" strokeWidth="2.5" />
          <line x1="428" y1="40" x2="428" y2="440" stroke="#94A3B8" strokeWidth="2.5" />
          {Array.from({ length: 24 }).map((_, i) => (
            <line key={i} x1="418" y1={45 + i * 16} x2="428" y2={45 + i * 16} stroke="#CBD5E1" strokeWidth="1.5" />
          ))}

          {/* Landscaped Green Trees around Base */}
          <g opacity="0.9">
            <circle cx="20" cy="450" r="38" fill="#15803D" />
            <circle cx="0" cy="460" r="32" fill="#166534" />
            <circle cx="440" cy="455" r="42" fill="#15803D" />
            <circle cx="470" cy="465" r="34" fill="#14532D" />
          </g>

          {/* OHMBR Sign Board */}
          <g transform="translate(240, -15)">
            <rect
              x="0"
              y="0"
              width="150"
              height="36"
              rx="8"
              fill="#1D4ED8"
              stroke="#60A5FA"
              strokeWidth="2.5"
              filter={`url(#cyanGlow_${uid})`}
            />
            {/* Water Tank Icon */}
            <path
              d="M 16 26 L 16 14 Q 24 10, 32 14 L 32 26 Z"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            {/* Bold Text: OHMBR */}
            <text
              x="42"
              y="24"
              fill="#FFFFFF"
              fontSize="16"
              fontWeight="900"
              fontFamily="system-ui, -apple-system, sans-serif"
              letterSpacing="1.5"
            >
              OHMBR
            </text>
          </g>
        </g>

        {/* 8. MAIN BLUE CONNECTING WATER PIPELINE WITH ANIMATED CYAN FLOW CHEVRONS */}
        <g>
          {/* Ground Support Pedestals under Pipeline */}
          {[520, 720, 920, 1120, 1320, 1500].map((sx, i) => (
            <g key={i}>
              <polygon
                points={`${sx - 20},930 ${sx + 20},930 ${sx + 30},980 ${sx - 30},980`}
                fill="#334155"
                stroke="#1E293B"
                strokeWidth="2"
              />
              {/* Clamp Saddle */}
              <path
                d={`M ${sx - 25} 930 Q ${sx} 900, ${sx + 25} 930`}
                fill="none"
                stroke="#64748B"
                strokeWidth="6"
              />
            </g>
          ))}

          {/* Main Continuous Blue Cylindrical Pipeline */}
          <path
            d="M 440 920 C 600 920, 800 950, 1000 950 C 1200 950, 1400 920, 1650 920"
            fill="none"
            stroke={`url(#bluePipeGrad_${uid})`}
            strokeWidth="56"
            strokeLinecap="round"
          />

          {/* Pipe Top Specular Highlight Reflection Line */}
          <path
            d="M 440 904 C 600 904, 800 934, 1000 934 C 1200 934, 1400 904, 1650 904"
            fill="none"
            stroke="#93C5FD"
            strokeWidth="6"
            strokeLinecap="round"
            opacity="0.8"
          />

          {/* Flanged Expansion Collar Rings along Pipe */}
          {[560, 820, 1080, 1340].map((fx, i) => (
            <g key={i}>
              <rect
                x={fx - 10}
                y={fx > 700 && fx < 1200 ? 918 : 888}
                width="20"
                height="64"
                rx="4"
                fill={`url(#pipeRing_${uid})`}
                stroke="#1E40AF"
                strokeWidth="2"
              />
            </g>
          ))}

          {/* Glowing Animated Cyan Directional Flow Chevrons (>>>) */}
          <g className="pipeline-arrow-flow motion-reduce:animate-none" filter={`url(#cyanGlow_${uid})`}>
            {[
              { x: 500, y: 920 },
              { x: 580, y: 924 },
              { x: 660, y: 932 },
              { x: 740, y: 942 },
              { x: 820, y: 950 },
              { x: 900, y: 950 },
              { x: 980, y: 950 },
              { x: 1060, y: 950 },
              { x: 1140, y: 945 },
              { x: 1220, y: 936 },
              { x: 1300, y: 928 },
              { x: 1380, y: 920 },
              { x: 1460, y: 920 },
              { x: 1540, y: 920 },
            ].map((pt, i) => (
              <path
                key={i}
                d={`M ${pt.x} ${pt.y - 12} L ${pt.x + 16} ${pt.y} L ${pt.x} ${pt.y + 12}`}
                fill="none"
                stroke="#38BDF8"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
};
