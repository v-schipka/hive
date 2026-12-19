'use strict';
// Renders the Hive icon (orb with the Cancer constellation) to assets/icon.png, assets/tray.png and assets/icon.ico.
// Needs playwright (dev only): node scripts/make-icons.js
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');

const STARS = '<path d="M4.56 4.91 L8.81 7.81"/><path d="M10.79 10.27 L10.83 10.36"/><path d="M11.93 14.38 L12.44 17.93"/><path d="M13.54 13.16 L19.39 15.77"/><path class="star" d="M2.50 1.60 L3.00 2.81 L4.31 2.91 L3.31 3.76 L3.62 5.04 L2.50 4.36 L1.38 5.04 L1.69 3.76 L0.69 2.91 L2.00 2.81 Z"/><path class="star" d="M10.17 7.69 L10.45 8.36 L11.17 8.41 L10.62 8.88 L10.79 9.59 L10.17 9.21 L9.55 9.59 L9.72 8.88 L9.17 8.41 L9.89 8.36 Z"/><path class="star" d="M11.63 10.80 L12.02 11.76 L13.05 11.84 L12.27 12.51 L12.51 13.52 L11.63 12.98 L10.74 13.52 L10.98 12.51 L10.20 11.84 L11.23 11.76 Z"/><path class="star" d="M12.71 18.51 L13.05 19.33 L13.94 19.41 L13.26 19.99 L13.47 20.86 L12.71 20.39 L11.94 20.86 L12.15 19.99 L11.47 19.41 L12.36 19.33 Z"/><path class="star" d="M21.67 14.88 L22.17 16.09 L23.48 16.20 L22.48 17.05 L22.79 18.32 L21.67 17.64 L20.55 18.32 L20.86 17.05 L19.86 16.20 L21.17 16.09 Z"/>';

// 256 x 256 design grid. The ring is 62% full (stretch green), the constellation has fine lines.
function svg({ plate }) {
  const c = 128, R = 92, r = 70, frac = 0.62, a = frac * 2 * Math.PI;
  const pt = (rad) => [c + rad * Math.sin(a), c - rad * Math.cos(a)];
  const [ox, oy] = pt(R), [ix, iy] = pt(r);
  const arc = `M${c} ${c - R} A${R} ${R} 0 1 1 ${ox.toFixed(2)} ${oy.toFixed(2)} L${ix.toFixed(2)} ${iy.toFixed(2)} A${r} ${r} 0 1 0 ${c} ${c - r} Z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
${plate ? '<rect width="256" height="256" rx="56" fill="#CED4DA"/>' : ''}
<circle cx="${c}" cy="${c}" r="${R}" fill="#E9ECEF"/>
<path d="${arc}" fill="#2F9E5B"/>
<circle cx="${c}" cy="${c}" r="${r}" fill="#212529"/>
<style>.star{fill:#F1F3F5;stroke:none}</style>
<g transform="translate(${c - 50} ${c - 50}) scale(4.167)" fill="none" stroke="#F1F3F5" stroke-width="0.7" stroke-linecap="round" stroke-linejoin="round">${STARS}</g>
</svg>`;
}

function ico(frames) {        // frames: [{size, png}]
  const head = Buffer.alloc(6 + 16 * frames.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(frames.length, 4);
  let offset = head.length;
  frames.forEach((f, i) => {
    const o = 6 + 16 * i;
    head[o] = f.size >= 256 ? 0 : f.size; head[o + 1] = f.size >= 256 ? 0 : f.size;
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(f.png.length, o + 8); head.writeUInt32LE(offset, o + 12);
    offset += f.png.length;
  });
  return Buffer.concat([head, ...frames.map((f) => f.png)]);
}

(async () => {
  const out = path.join(__dirname, '..', 'assets');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const render = async (markup, size) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px">${markup.replace('width="256" height="256"', `width="${size}" height="${size}"`)}</div></body>`);
    return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  };
  const plate = svg({ plate: true }), bare = svg({ plate: false });
  fs.writeFileSync(path.join(out, 'icon.png'), await render(plate, 512));
  fs.writeFileSync(path.join(out, 'tray.png'), await render(bare, 32));
  const frames = [];
  for (const size of [16, 24, 32, 48, 64, 128, 256]) frames.push({ size, png: await render(size < 48 ? bare : plate, size) });
  fs.writeFileSync(path.join(out, 'icon.ico'), ico(frames));
  fs.writeFileSync(path.join(out, 'icon.svg'), plate);
  await browser.close();
  console.log('icons written to', out);
})();
