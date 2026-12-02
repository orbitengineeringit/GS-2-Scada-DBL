const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function compareSideBySide() {
  const targetImg = path.resolve(__dirname, '../apps/web/public/assets/extracted_card_from_target.png');
  const targetCrop = await sharp(targetImg)
    .extract({ left: 575, top: 45, width: 85, height: 130 })
    .toBuffer();

  const tubeX = 591;
  const tubeWidth = 14;
  const tubeBottomTickY = 158;
  const tubeTopTickY = 74;
  const tubeSpanPx = tubeBottomTickY - tubeTopTickY;
  const tubeBottomApexY = 161;
  const clampedLevel = 49.7;
  const tubeLiquidMeniscusY = tubeBottomTickY - (clampedLevel / 100) * tubeSpanPx;
  const tubeLiquidHeight = Math.max(0, tubeBottomApexY - tubeLiquidMeniscusY);

  const tubeScaleMarks = [
    { pct: 100, y: 74, label: '100%' },
    { pct: 75, y: 95, label: '75%' },
    { pct: 50, y: 116, label: '50%' },
    { pct: 25, y: 137, label: '25%' },
    { pct: 0, y: 158, label: '0%' },
  ];

  const currentSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" width="958" height="262" viewBox="0 0 958 262">
    <rect width="958" height="262" fill="#ffffff" />
    <defs>
      <linearGradient id="gaugeLiquidGrad" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stop-color="#0066cc" />
        <stop offset="50%" stop-color="#0084ff" />
        <stop offset="100%" stop-color="#38bdf8" />
      </linearGradient>
      <linearGradient id="glassBackplate" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#f1f5f9" stop-opacity="0.9" />
        <stop offset="50%" stop-color="#f8fafc" stop-opacity="0.95" />
        <stop offset="100%" stop-color="#e2e8f0" stop-opacity="0.9" />
      </linearGradient>
      <clipPath id="tubeClip">
        <rect x="${tubeX}" y="61" width="${tubeWidth}" height="100" rx="7" />
      </clipPath>
    </defs>
    <!-- Ladder mounting bracket -->
    <line x1="578" y1="133" x2="${tubeX}" y2="133" stroke="#cbd5e1" stroke-width="1.2" stroke-linecap="round" />
    
    <!-- Translucent glass tube background -->
    <rect x="${tubeX}" y="61" width="${tubeWidth}" height="100" rx="7" fill="url(#glassBackplate)" />
    
    <!-- Liquid fill -->
    <g clip-path="url(#tubeClip)">
      <rect x="${tubeX}" y="${tubeLiquidMeniscusY}" width="${tubeWidth}" height="${tubeLiquidHeight}" fill="url(#gaugeLiquidGrad)" opacity="0.95" />
      <line x1="${tubeX + 1}" y1="${tubeLiquidMeniscusY}" x2="${tubeX + tubeWidth - 1}" y2="${tubeLiquidMeniscusY}" stroke="#7dd3fc" stroke-width="1" opacity="0.9" />
      <!-- Specular glass reflection highlight along left edge -->
      <rect x="${tubeX + 1.2}" y="65" width="1.5" height="92" rx="0.75" fill="#ffffff" opacity="0.4" />
    </g>
    
    <!-- Outer glass tube border -->
    <rect x="${tubeX}" y="61" width="${tubeWidth}" height="100" rx="7" fill="none" stroke="#cbd5e1" stroke-width="1.2" />
    
    <!-- Ticks & percentage labels -->
    ${tubeScaleMarks.map(mark => `
      <line x1="${tubeX + tubeWidth}" y1="${mark.y}" x2="${tubeX + tubeWidth + 4}" y2="${mark.y}" stroke="#cbd5e1" stroke-width="1.1" stroke-linecap="round" />
      <text x="${tubeX + tubeWidth + 8}" y="${mark.y}" dominant-baseline="central" fill="#64748b" font-size="8.8" font-weight="500" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" letter-spacing="-0.02em">${mark.label}</text>
    `).join('')}
  </svg>
  `;

  const renderedCurrent = await sharp(Buffer.from(currentSvg))
    .extract({ left: 575, top: 45, width: 85, height: 130 })
    .toBuffer();

  const comparison = await sharp({
    create: {
      width: 85 * 2 + 10,
      height: 130,
      channels: 4,
      background: { r: 240, g: 240, b: 240, alpha: 1 }
    }
  })
  .composite([
    { input: targetCrop, left: 0, top: 0 },
    { input: renderedCurrent, left: 95, top: 0 }
  ])
  .png()
  .toFile(path.resolve(__dirname, '../apps/web/public/assets/target_vs_current_tube_comparison_v3.png'));

  console.log('Saved target_vs_current_tube_comparison_v3.png');
}

compareSideBySide().catch(console.error);
