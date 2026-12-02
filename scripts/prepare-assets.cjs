const fs = require('fs');
const path = require('path');
const sharp = require(path.resolve(__dirname, '../apps/web/node_modules/sharp'));

async function main() {
  const targetCardPath = 'apps/web/public/assets/inspect-target-card.png';
  
  // 1. Extract water wave from the bottom of inspect-target-card.png
  // Card in inspect-target-card is roughly 300 wide, bottom is around y=435
  const cardMeta = await sharp(targetCardPath).metadata();
  console.log('inspect-target-card metadata:', cardMeta);

  // The card has width 310, height 445.
  // Let's create an SVG mask of a rounded rectangle with rounded bottom corners (rx=28, ry=28)
  // splashing area is from top=345 to 440 (height 95).
  // The card starts at left=5, right=305 (width 300).
  const startX = 12;
  const cardWidth = 292;
  const startY = 360;
  const splashHeight = 79;
  const totalCardHeight = 434;
  const maskY = -(totalCardHeight - splashHeight);

  const roundedCardMask = Buffer.from(`
    <svg width="${cardWidth}" height="${splashHeight}">
      <defs>
        <linearGradient id="topFade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="20%" stop-color="#ffffff" stop-opacity="0.8" />
          <stop offset="35%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="1" />
        </linearGradient>
        <mask id="cardCornerMask">
          <rect x="0" y="${maskY}" width="${cardWidth}" height="${totalCardHeight}" rx="28" ry="28" fill="#ffffff" />
        </mask>
      </defs>
      <rect x="0" y="0" width="${cardWidth}" height="${splashHeight}" fill="url(#topFade)" mask="url(#cardCornerMask)" />
    </svg>
  `);

  await sharp(targetCardPath)
    .extract({ left: startX, top: startY, width: cardWidth, height: splashHeight })
    .composite([{ input: roundedCardMask, blend: 'dest-in' }])
    .png()
    .toFile('apps/web/public/assets/card-water-splash-masked.png');

  console.log('card-water-splash-masked.png updated with exact dimensions');
}

main().catch(console.error);
