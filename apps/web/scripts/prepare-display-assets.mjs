// Optional regeneration only. Docker and the production app use the checked-in
// derivatives, so neither environment needs a native sharp installation.
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const output = new URL('../src/assets/', import.meta.url);
await mkdir(output, { recursive: true });
const source = (name) =>
  sharp(fileURLToPath(new URL('../public/assets/' + name, import.meta.url)));
const target = (name) => fileURLToPath(new URL(name + '.webp', output));

// Logos have fixed CSS sizes. Provide four physical pixels per CSS pixel,
// retaining the full original for displays above that density.
for (const [name, input, width] of [
  ['orbit-header', 'orbit-engineering-solutions.png', 160],
  ['orbit-login', 'orbit_logo_swirl.png', 240],
  ['dbl-mark', 'dbl_logo_swirl.png'],
  ['tank-gallery', 'gandhisagar-hero-tank-flawless.png'],
  ['tank-flow', 'mimic_base_empty_tank.png'],
  ['tank-no-flow', 'mimic_base_no_flow.png'],
  ['login-wave', 'card-water-splash-masked.png'],
]) {
  const image = source(input);
  if (width) image.resize({ width, withoutEnlargement: true });
  await image.webp({ lossless: true, effort: 5 }).toFile(target(name));
}

// Embedded backdrops while the unchanged, opaque full photos download.
for (const [name, input, width] of [
  ['sunset', 'login_bg_sunset.jpg', 160],
  ['dam', 'network-dam.webp', 128],
  ['stations', 'network-stations.webp', 128],
]) {
  await source(input)
    .resize(width)
    .blur(0.8)
    .webp({ quality: 80 })
    .toFile(target(name + '-preview'));
}
