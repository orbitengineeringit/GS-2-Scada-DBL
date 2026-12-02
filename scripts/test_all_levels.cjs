const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function renderLevelCheck(levels = [0, 25, 50, 75, 100]) {
  const images = [];

  for (const lvl of levels) {
    const uniqueId = 'lvl_' + lvl;
    const clampedLevel = Math.max(0, Math.min(100, lvl));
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
        <clipPath id="sightTubeInner_${uniqueId}">
          <rect x="591.5" y="69.5" width="13" height="91" rx="6.5" ry="6.5" />
        </clipPath>
        <linearGradient id="sightTubeLiquid_${uniqueId}" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="#0284c7" />
          <stop offset="35%" stop-color="#0077e6" />
          <stop offset="70%" stop-color="#0ea5e9" />
          <stop offset="100%" stop-color="#38bdf8" />
        </linearGradient>
        <linearGradient id="glassBackplate_${uniqueId}" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#f1f5f9" stop-opacity="0.9" />
          <stop offset="50%" stop-color="#f8fafc" stop-opacity="0.95" />
          <stop offset="100%" stop-color="#e2e8f0" stop-opacity="0.9" />
        </linearGradient>
      </defs>

      <g id="sightTubeGroup">
        <rect x="588" y="131.5" width="3" height="3" rx="0.5" fill="#94a3b8" />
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

        <g clip-path="url(#sightTubeInner_${uniqueId})">
          ${clampedLevel > 0.5 ? `
            <rect
              x="590"
              y="${surfaceY.toFixed(2)}"
              width="16"
              height="${liquidHeight.toFixed(2)}"
              fill="url(#sightTubeLiquid_${uniqueId})"
            />
            <ellipse
              cx="598"
              cy="${(surfaceY + 0.4).toFixed(2)}"
              rx="5.8"
              ry="1.1"
              fill="#e0f2fe"
              opacity="0.8"
            />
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
        <ellipse
          cx="596.5"
          cy="71.8"
          rx="3"
          ry="1.4"
          fill="#ffffff"
          opacity="0.5"
          pointer-events="none"
        />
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

    const baseImg = await sharp('apps/web/public/assets/mimic_base_user_clean.png').toBuffer();
    const svgBuffer = Buffer.from(svg);
    const renderedSvg = await sharp(svgBuffer, { density: 144 })
      .resize(1380, 378)
      .png()
      .toBuffer();

    const compositedFull = await sharp(baseImg)
      .composite([{ input: renderedSvg, top: 0, left: 0 }])
      .png()
      .toBuffer();

    const cropped = await sharp(compositedFull)
      .extract({ left: 820, top: 70, width: 130, height: 180 })
      .png()
      .toBuffer();

    images.push(cropped);
  }

  // Save each level individual crop and also combine
  for (let i = 0; i < levels.length; i++) {
    await sharp(images[i]).toFile(`apps/web/public/assets/test_level_${levels[i]}.png`);
  }

  // Composite the 5 images horizontally: 5 * 130 = 650 x 180
  const compositeList = images.map((buf, i) => ({
    input: buf,
    left: i * 130,
    top: 0,
  }));

  await sharp({
    create: {
      width: 130 * levels.length,
      height: 180,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite(compositeList)
    .png()
    .toFile('apps/web/public/assets/test_all_levels.png');

  console.log('Saved test_all_levels.png (0%, 25%, 50%, 75%, 100%)');
}

renderLevelCheck().catch(console.error);
