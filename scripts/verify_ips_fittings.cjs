/* Run after verify_ips.cjs with its 1672 x 941 light desktop captures.
   Check for a white gap across the full throat of each pump connection. */
const { createRequire } = require('node:module');
const path = require('node:path');
const sharp = createRequire(
  path.resolve(__dirname, '../apps/web/package.json'),
)('sharp');
const root =
  process.env.IPS_QA_OUTPUT || path.resolve(__dirname, '../docs/evidence/ips');
async function check(id) {
  const { data, info } = await sharp(
    path.join(root, 'ips-' + id + '-desktop.png'),
  )
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== 1672) throw Error('Unexpected screenshot scale');
  const pumps =
    id === 4
      ? [617, 822, 1028, 1233, 1439].map((x) => [x, 606])
      : [1, 3, 6, 8].includes(id)
        ? [
            [650, 616],
            [967, 616],
            [1269, 616],
          ]
        : [
            [850, 491],
            [850, 701],
          ];
  function white(x, y) {
    const k = (y * info.width + x) * info.channels;
    return Math.min(data[k], data[k + 1], data[k + 2]) > 246;
  }
  for (const [x, y] of pumps) {
    for (let d = -46; d <= -10; d++) {
      const gaps = Array.from({ length: 17 }, (_, i) => i - 8);
      if (gaps.every((i) => white(x + i, y + d)))
        throw Error('IPS-' + id + ' discharge gap at ' + [x, y + d]);
      if (gaps.every((i) => white(x + d, y + i)))
        throw Error('IPS-' + id + ' suction gap at ' + [x + d, y]);
    }
  }
  // Trace independent screen-space landmarks across the headers, tees and bends.
  const paths =
    id === 4
      ? [
          [
            [497, 669],
            [1374, 669],
            [1395, 661],
            [1395, 628],
            [1404, 610],
            [1438, 606],
          ],
          [
            [617, 586],
            [617, 430],
            [624, 416],
            [642, 411],
            [1580, 411],
          ],
          [
            [1233, 586],
            [1233, 505],
            [1241, 490],
            [1255, 487],
            [1580, 487],
          ],
          ...[822, 1028, 1439].map((x) => [
            [x, 586],
            [x, x === 1439 ? 487 : 411],
          ]),
          ...[617, 822, 1028, 1233].map((x) => [
            [x - 43, 669],
            [x - 43, 628],
            [x - 36, 612],
            [x - 16, 606],
          ]),
        ]
      : pumps.length === 3
        ? [
            [
              [480, 692],
              [1188, 692],
              [1206, 685],
              [1212, 666],
            ],
            [
              [650, 580],
              [650, 477],
              [657, 460],
              [674, 454],
              [1540, 454],
            ],
            [
              [967, 580],
              [967, 454],
            ],
            [
              [1269, 580],
              [1269, 454],
            ],
            ...[588, 909, 1212].map((x) => [
              [x, x === 1212 ? 666 : 692],
              [x, 640],
              [x + 7, 623],
              [x + 26, 616],
              [x + 38, 616],
            ]),
          ]
        : [
            [
              [478, 692],
              [545, 692],
              [565, 685],
              [570, 667],
              [570, 613],
              [577, 596],
              [595, 588],
              [764, 588],
            ],
            [
              [836, 491],
              [801, 491],
              [781, 498],
              [775, 517],
              [775, 677],
              [781, 695],
              [799, 701],
              [836, 701],
            ],
            [
              [850, 462],
              [850, 414],
              [857, 397],
              [874, 390],
              [1550, 390],
            ],
            [
              [850, 672],
              [850, 654],
              [857, 637],
              [874, 630],
              [1146, 630],
              [1164, 624],
              [1170, 606],
              [1170, 401],
            ],
          ];
  for (const points of paths) {
    for (let i = 1; i < points.length; i++) {
      const [x, y] = points[i - 1],
        dx = points[i][0] - x,
        dy = points[i][1] - y;
      const size = Math.ceil(Math.hypot(dx, dy));
      for (let j = 0; j <= size; j++) {
        const a = Math.round(x + (dx * j) / size),
          b = Math.round(y + (dy * j) / size);
        if (
          Array.from({ length: 15 }, (_, k) => k - 7).every((k) =>
            white(
              a + Math.round((k * dy) / size),
              b - Math.round((k * dx) / size),
            ),
          )
        )
          throw Error('IPS-' + id + ' pipe gap ' + [a, b]);
      }
    }
  }
  console.log('IPS-' + id, pumps.length * 2, 'joints checked');
}
Promise.all([1, 3, 4, 6, 7.1, 8, 12, 17, 18, 20].map(check)).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
