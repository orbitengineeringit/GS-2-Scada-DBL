const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function renderTestSightTube(levelPercent = 49.3) {
  const uniqueId = 'test';
  const clampedLevel = Math.max(0, Math.min(100, levelPercent));
  const tubeSpanPx = 84;
  const tubeBottomY = 158;
  const surfaceY = tubeBottomY - (clampedLevel / 100) * tubeSpanPx;
  const liquidHeight = Math.max(0, 162 - surfaceY);

  const ticks = [
    { label: '100%', y: 74, major: true },
    { label: '75%', y: 95, major: false },
    { label: '50%', y: 116, major: true },
    { label: '25%', y: 137, major: false },
    { label: '0%', y: 158, major: true },
  ];

  const svg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="958" height="262" viewBox="0 0 958 262">
    <defs>
      <!-- Inner capsule clipping path for liquid fill -->
      <clipPath id="sightTubeInner_${uniqueId}">
        <rect x="591.5" y="69.5" width="13" height="91" rx="6.5" ry="6.5" />
      </clipPath>

      <!-- Authentic water liquid gradient -->
      <linearGradient id="sightTubeLiquid_${uniqueId}" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stop-color="#0284c7" />
        <stop offset="35%" stop-color="#0077e6" />
        <stop offset="70%" stop-color="#0ea5e9" />
        <stop offset="100%" stop-color="#38bdf8" />
      </linearGradient>

      <!-- Translucent glass backplate subtle gradient -->
      <linearGradient id="glassBackplate_${uniqueId}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#f1f5f9" stop-opacity="0.9" />
        <stop offset="50%" stop-color="#f8fafc" stop-opacity="0.95" />
        <stop offset="100%" stop-color="#e2e8f0" stop-opacity="0.9" />
      </linearGradient>
    </defs>

    <!-- SIGHT TUBE ASSEMBLY -->
    <g id="sightTubeGroup">
      <!-- Ladder mounting collar connector (x: 588 to 591, y: 131 to 135) -->
      <rect x="588" y="131.5" width="3" height="3" rx="0.5" fill="#94a3b8" />

      <!-- Frosted glass backplate inside tube -->
      <rect
        x="590"
        y="68"
        width="16"
        height="94"
        rx="8"
        ry="8"
        fill="url(#glassBackplate_${uniqueId})"
        stroke="#cbd5e1"
        stroke-width="1.2"
      />

      <!-- Dynamic Liquid Fill clipped strictly inside inner chamber -->
      <g clip-path="url(#sightTubeInner_${uniqueId})">
        ${clampedLevel > 0 ? `
          <!-- Liquid volume -->
          <rect
            x="590"
            y="${surfaceY.toFixed(2)}"
            width="16"
            height="${liquidHeight.toFixed(2)}"
            fill="url(#sightTubeLiquid_${uniqueId})"
          />

          <!-- Meniscus liquid surface reflection -->
          <ellipse
            cx="598"
            cy="${(surfaceY + 0.4).toFixed(2)}"
            rx="5.8"
            ry="1.1"
            fill="#e0f2fe"
            opacity="0.8"
          />

          <!-- Crisp surface reflection line -->
          <line
            x1="592.5"
            y1="${surfaceY.toFixed(2)}"
            x2="603.5"
            y2="${surfaceY.toFixed(2)}"
            stroke="#ffffff"
            stroke-width="0.9"
            stroke-linecap="round"
            opacity="0.95"
          />
        ` : ''}
      </g>

      <!-- Specular cylindrical glass reflection highlight along left edge -->
      <rect
        x="592.2"
        y="72"
        width="1.8"
        height="85"
        rx="0.9"
        fill="#ffffff"
        opacity="0.45"
        pointer-events="none"
      />

      <!-- Top dome glass reflection -->
      <ellipse
        cx="596.5"
        cy="71.8"
        rx="3"
        ry="1.4"
        fill="#ffffff"
        opacity="0.5"
        pointer-events="none"
      />

      <!-- Crisp outer glass capsule contour -->
      <rect
        x="590"
        y="68"
        width="16"
        height="94"
        rx="8"
        ry="8"
        fill="none"
        stroke="#94a3b8"
        stroke-width="1.2"
        opacity="0.85"
      />

      <!-- Scale ticks & percentage labels -->
      ${ticks.map(t => `
        <line
          x1="606"
          y1="${t.y}"
          x2="${t.major ? 612 : 610}"
          y2="${t.y}"
          stroke="#94a3b8"
          stroke-width="${t.major ? '1.2' : '1.0'}"
          stroke-linecap="round"
        />
        <text
          x="615"
          y="${t.y}"
          dominant-baseline="central"
          font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          font-size="8.5"
          font-weight="600"
          fill="#64748b"
          letter-spacing="-0.02em"
        >${t.label}</text>
      `).join('')}
    </g>
  </svg>
  `;

  // Composite over the newly cleaned mimic image at 1380x378!
  const baseImg = await sharp('apps/web/public/assets/mimic_base_user_clean.png').toBuffer();

  // Convert 958x262 SVG to 1380x378
  const svgBuffer = Buffer.from(svg);
  const renderedSvg = await sharp(svgBuffer, { density: 144 })
    .resize(1380, 378)
    .png()
    .toBuffer();

  const composited = await sharp(baseImg)
    .composite([{ input: renderedSvg, top: 0, left: 0 }])
    .toBuffer();

  // Crop around the sight tube at 1380x378: x: 820..950, y: 70..270
  await sharp(composited)
    .extract({ left: 820, top: 70, width: 150, height: 200 })
    .toFile('apps/web/public/assets/test_rendered_sight_tube.png');

  console.log('Saved test_rendered_sight_tube.png');
}

renderTestSightTube(49.3).catch(console.error);
