// The home page hero picture, drawn as SVG and rasterized with sharp. Flaw 6 serves it as a
// 1600×900 PNG without compression (about 4.3 MB); otherwise it is a ~60 KB WebP.
import sharp from 'sharp';

export const HERO_WIDTH = 1600;
export const HERO_HEIGHT = 900;

function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function ridge(rand: () => number, baseY: number, amplitude: number, step: number): string {
  const points: string[] = [`0,${HERO_HEIGHT}`];
  let y = baseY;
  for (let x = 0; x <= HERO_WIDTH + step; x += step) {
    y = Math.max(baseY - amplitude, Math.min(baseY + amplitude * 0.4, y + (rand() - 0.5) * amplitude * 0.6));
    points.push(`${x},${Math.round(y)}`);
  }
  points.push(`${HERO_WIDTH},${HERO_HEIGHT}`);
  return points.join(' ');
}

function pine(x: number, base: number, h: number): string {
  const trunk = h * 0.12;
  const tiers = [
    { top: base - h, bottom: base - h * 0.56, half: h * 0.16 },
    { top: base - h * 0.75, bottom: base - h * 0.34, half: h * 0.23 },
    { top: base - h * 0.5, bottom: base - trunk, half: h * 0.3 },
  ];
  const shapes = tiers.map((t) => `<polygon points="${x},${t.top} ${x + t.half},${t.bottom} ${x - t.half},${t.bottom}"/>`);
  shapes.push(`<rect x="${x - h * 0.025}" y="${base - trunk}" width="${h * 0.05}" height="${trunk}"/>`);
  return shapes.join('');
}

function forest(rand: () => number, baseY: number, minH: number, maxH: number, count: number): string {
  const trees: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = Math.round((i / count) * (HERO_WIDTH + 120) - 60 + rand() * 40);
    const h = minH + rand() * (maxH - minH);
    trees.push(pine(x, baseY + rand() * 30, h));
  }
  return trees.join('');
}

export function heroSvg(): string {
  const rand = random(20261208);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${HERO_WIDTH}" height="${HERO_HEIGHT}" viewBox="0 0 ${HERO_WIDTH} ${HERO_HEIGHT}">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#9cc3d5"/>
      <stop offset="0.55" stop-color="#f3d7b6"/>
      <stop offset="1" stop-color="#f7e6cf"/>
    </linearGradient>
    <radialGradient id="sun" cx="0.68" cy="0.5" r="0.35">
      <stop offset="0" stop-color="#fff4da" stop-opacity="1"/>
      <stop offset="0.25" stop-color="#ffe2b0" stop-opacity="0.75"/>
      <stop offset="1" stop-color="#ffe2b0" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="mist" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="0.5" stop-color="#ffffff" stop-opacity="0.55"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#sky)"/>
  <rect width="100%" height="100%" fill="url(#sun)"/>
  <circle cx="${HERO_WIDTH * 0.68}" cy="${HERO_HEIGHT * 0.47}" r="46" fill="#fff8e8"/>
  <polygon points="${ridge(rand, 470, 120, 40)}" fill="#a9b9c4"/>
  <rect y="430" width="100%" height="140" fill="url(#mist)"/>
  <polygon points="${ridge(rand, 560, 90, 32)}" fill="#7f978f"/>
  <g fill="#5f7d6d" opacity="0.9">${forest(rand, 610, 70, 120, 46)}</g>
  <rect y="560" width="100%" height="120" fill="url(#mist)"/>
  <polygon points="${ridge(rand, 690, 50, 28)}" fill="#3d5e4c"/>
  <g fill="#2a4a3a">${forest(rand, 760, 130, 210, 30)}</g>
  <g fill="#173426">${forest(rand, 900, 220, 340, 16)}</g>
</svg>`;
}

const cache = globalThis as unknown as { __pinecrestHero?: { png?: Promise<Buffer>; webp?: Promise<Buffer> } };

function slot() {
  if (!cache.__pinecrestHero) cache.__pinecrestHero = {};
  return cache.__pinecrestHero;
}

/** Flaw 6: the same picture as an uncompressed PNG with film grain (about 4.3 MB). */
export function heroPng(): Promise<Buffer> {
  const s = slot();
  s.png ??= (async () => {
    const { data, info } = await sharp(Buffer.from(heroSvg())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const rand = random(7);
    for (let i = 0; i < data.length; i++) {
      const v = data[i]! + Math.round((rand() - 0.5) * 16);
      data[i] = v < 0 ? 0 : v > 255 ? 255 : v;
    }
    return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .png({ compressionLevel: 0, adaptiveFiltering: false, palette: false })
      .toBuffer();
  })();
  return s.png;
}

/** The fixed version: a compressed WebP of the same picture. */
export function heroWebp(): Promise<Buffer> {
  const s = slot();
  s.webp ??= sharp(Buffer.from(heroSvg())).webp({ quality: 72 }).toBuffer();
  return s.webp;
}
