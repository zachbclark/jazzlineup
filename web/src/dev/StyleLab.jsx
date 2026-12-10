import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

// Local-only style lab (Zach, 2026-11-11 on): try the accent and the
// wordmark's light show on the real site. main.jsx loads it only on
// localhost after a visit with ?lab, so jazzlineup.com never downloads it.
// Choices are CSS variables and data attributes on <html>, saved in this
// browser only.
//
// Decided so far (2026-12-09): the background stays black ("easier on the
// eyes"), the accent should be neutral-ish once the page has loaded, the
// venue chips glow on dark wells, and the wordmark gets a light show on
// load (he loves left to right and middle out). Still open: the accent,
// and the exact light show. So that's all this panel offers now.

// ---- color math: OKLCH is perceptual, so the fine-tune sliders move
// evenly and a "neutral" really looks neutral ----
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function hexToOklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}
function oklchToHex(L, C, H) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, toGam(v))) * 255).toString(16).padStart(2, '0')).join('');
}
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => toLin(parseInt(h.slice(i, i + 2), 16) / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Dark accents (oxblood, merlot) can't be read as text on black. They stay
// the main color for fills, borders and glow, and wherever the site uses
// the accent AS TEXT the lab swaps in the same hue, lifted just enough to
// read (4.8:1 on #121212).
function textShade(acc) {
  const [L, C, H] = hexToOklch(acc);
  let l = L;
  let out = acc;
  while (contrast(out, '#121212') < 4.8 && l < 0.97) { l += 0.01; out = oklchToHex(l, C, H); }
  return out;
}
// Deep reds pushed lighter in OKLCH drift toward rose and pink (2026-12-09:
// "these are quite pink"). So when a red gets lifted, its hue is nudged to
// the brick side (>= 28) instead, and its chroma kept in check.
// a red: hue on either side of 0, and actually colored (greys report hue 0)
const isRed = (H, C) => C > 0.03 && (H > 300 || H < 40);
function liftWarm(hex, target) {
  const [L, C, H0] = hexToOklch(hex);
  const H = isRed(H0, C) ? Math.max((H0 + 360) % 360 > 300 ? 28 : H0, 28) : H0;
  let l = L;
  let out = oklchToHex(l, Math.min(C, 0.14), H);
  while (contrast(out, '#121212') < target && l < 0.95) { l += 0.01; out = oklchToHex(l, Math.min(C, 0.14), H); }
  return out;
}
// small text in the trademark's color family: brick-leaning, readable
const smallTextShade = (tm, mode) => (mode === 'cream' ? '#e8e6e1' : liftWarm(tm, 4.8));
// the light a deep-red tube gives off: same red, brighter and richer, used
// only for glows (the letters and the star stay the true deep color)
function glowShade(tm) {
  const [L, C, H0] = hexToOklch(tm);
  if (!isRed(H0, C)) return oklchToHex(Math.max(L, 0.6), C, H0);
  const H = Math.min(Math.max(H0 > 300 ? 22 : H0, 22), 32);
  return oklchToHex(Math.max(L, 0.6), Math.max(C, 0.17), H);
}
// every stylesheet rule that sets color: var(--accent) gets a twin that
// uses --accent-text while a dark accent is picked
function accentTextCss() {
  const sels = [];
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const r of rules) {
      if (r.selectorText && !r.selectorText.includes('::') && !r.selectorText.includes('style-lab')
        && r.style?.getPropertyValue('color').trim() === 'var(--accent)') sels.push(r.selectorText);
    }
  }
  // :where keeps this catch-all at the lowest priority, so the specific
  // trademark and gold-star rules below always win over it
  return sels.length ? `html[data-lab-acctext] :where(${sels.join(', ')}) { color: var(--accent-text) !important; }` : '';
}
const onAccent = (acc) => (contrast(acc, '#14100a') >= contrast(acc, '#fff4f1') ? '#14100a' : '#fff4f1');
const cssToHex = (c) => (c.startsWith('#') ? c : c.replace(/rgb\((\d+), (\d+), (\d+)\)/, (_, r, g, b) => '#' + [r, g, b].map((x) => (+x).toString(16).padStart(2, '0')).join('')));

// ---- accents: families of 12. All but the darkest cherries are light
// enough to read as text on black.
// Wine reds come first: the main color is heading there (2026-12-09:
// rosewood, then "leaning towards oxblood/merlot"). Two rows, lightest to
// deepest. Everything else sits under "More colors".
const MAIN_FAMILY = ['Deep reds and browns', [
  ['Port', '#6b1d2b'], ['Cabernet', '#751e2c'], ['Burgundy', '#772134'], ['Bordeaux', '#7f1f2c'], ['Merlot', '#82222b'], ['Wine', '#89202b'],
  ['Claret', '#8c2336'], ['Garnet', '#971927'], ['Deep red', '#a21a1b'], ['Sangria', '#a51d29'], ['Oxblood', '#782a24'], ['Mahogany', '#843825'],
  ['Chestnut', '#7a3b2e'], ['Cordovan', '#6e3b34'], ['Cocoa', '#6f5a58'], ['Espresso', '#4e3b36'], ['Rosewood', '#9a5a55'], ['Brick', '#9c3e2c'],
]];
const FAMILIES = [
  ['Neutrals', [
    ['White', '#f2f0ec'], ['Soft white', '#e8e6e1'], ['Linen', '#f3ebe0'], ['Bone', '#e6dccf'], ['Parchment', '#efe3cc'], ['Oat', '#e2d3b8'], ['Sand', '#d9c4a5'], ['Stone', '#cfc6bc'],
    ['Greige', '#c4bab0'], ['Taupe', '#bfa99a'], ['Ash rose', '#c9b0aa'], ['Mushroom', '#a8968a'], ['Fog', '#c8c6c2'], ['Chalk', '#ecebe6'],
  ]],
  ['Metals', [
    ['Gold (today)', '#e8b458'], ['White gold', '#ece5d3'], ['Champagne', '#e8d2a2'], ['Pale gold', '#efcf8a'], ['Brass', '#d8a448'], ['Antique', '#c9aa70'],
    ['Rose gold', '#e2a487'], ['Bronze', '#c9925f'], ['Copper', '#d4825a'], ['Platinum', '#c9ccd3'], ['Pewter', '#b9b4ae'], ['Silver', '#d4d4d4'],
  ]],
  ['Warm golds', [
    ['Honey', '#f0a640'], ['Marigold', '#f5b53a'], ['Butterscotch', '#e9a85c'], ['Apricot', '#f5a878'], ['Peach', '#f2b38f'], ['Blush gold', '#e8bc9c'],
    ['Caramel', '#d49a5c'], ['Toffee', '#c88f5e'], ['Wheat', '#e3c58f'], ['Straw', '#e6d28c'], ['Buttercream', '#f2dcae'], ['Candlelight', '#ffd89a'],
  ]],
  ['Soft colors', [
    ['Blush', '#f0c6c0'], ['Rose quartz', '#ecc2cf'], ['Peach cream', '#f4d3b8'], ['Butter', '#f2e3a6'], ['Pistachio', '#d4e2b6'], ['Sage mist', '#c9d6bd'],
    ['Seafoam', '#bfe0d6'], ['Ice', '#cfe6ec'], ['Powder blue', '#c3d3e8'], ['Periwinkle', '#c5c8f0'], ['Lilac mist', '#d6cbe8'], ['Mauve', '#d4b8c8'],
  ]],
  ['Bar shelf', [
    ['Cognac', '#d08443'], ['Rye', '#c99a6b'], ['Sazerac', '#d88a62'], ['Aperol', '#f28a3c'], ['Negroni', '#e8664a'], ['Campari', '#e8566a'],
    ['Vermouth', '#cf6a52'], ['Absinthe', '#aecb84'], ['Chartreuse', '#cddc6a'], ['Olive', '#bdbf80'], ['Gin ice', '#d9ecea'], ['Champagne pop', '#f6e7b8'],
  ]],
  ['Jewel tones', [
    ['Ruby', '#ff5a6e'], ['Coral', '#f08a78'], ['Amber', '#ffb347'], ['Saffron', '#f4c13d'], ['Lime', '#c6e86a'], ['Jade', '#5fd1a5'],
    ['Teal', '#4fc4cf'], ['Sky', '#6fb8ff'], ['Sapphire', '#8f9cff'], ['Amethyst', '#b48cff'], ['Orchid', '#e08ae6'], ['Neon red', '#ff5a5f'],
  ]],
];
// (2026-12-09: "need more deeeeep colors to work through"). A grid: seven
// hues from black cherry to walnut brown (columns), each at four depths
// from deep to nearly black (rows). OKLCH, so each row is evenly dark.
// Chroma eases off as the color gets darker so the darkest stay rich,
// not muddy. All on the red-to-brown side: no pinks, no purples.
// [name, hue, chroma scale]: browns get less chroma so they stay brown,
// not orange
const DEEP_HUES = [['Black cherry', 10, 1], ['Burgundy', 17, 1], ['Wine', 23, 1], ['Oxblood', 29, 0.85], ['Mahogany', 36, 0.65], ['Chestnut', 46, 0.5], ['Walnut', 56, 0.4]];
const DEEP_DEPTHS = [['Deep', 0.4, 0.13], ['Dark', 0.34, 0.115], ['Darker', 0.28, 0.095], ['Midnight', 0.22, 0.07]];
const DEEP_GRID = DEEP_DEPTHS.flatMap(([d, L, C]) => DEEP_HUES.map(([h, H, k]) => [`${d} ${h.toLowerCase()}`, oklchToHex(L, C * k, H)]));
const ALL_ACCENTS = [MAIN_FAMILY, ['Deeper', DEEP_GRID], ...FAMILIES].flatMap(([, list]) => list);

// A soft pool of light behind the header, like a stage light. It sits only
// at the top, so it adds atmosphere without tinting anything you read.
// The trademark color (2026-12-09: "we need a specific color as
// trademark. color of the star when you save a venue"). One exact red that
// stays bright at star size (13px on a dark chip), so every candidate reads
// at least 4.5:1 on black. It's the star, the logo's "Lineup", and any
// text in the main color; the deeper main color stays on fills.
//
// (2026-12-09: "it needs to be a wine / deep red... these are quite pink").
// True wines: hue on the red side (12-28 in OKLCH, never toward magenta),
// dark and rich. On black they read 1.6-2.5:1, so the star and "Lineup" keep
// their true color and get their visibility from a glow in a brighter
// version of the same red. Small text uses a brick-leaning lift, or cream.
const TRADEMARKS_DARK = [
  ['Port', '#6b1d2b'], ['Cabernet', '#751e2c'], ['Burgundy', '#772134'], ['Bordeaux', '#7f1f2c'], ['Merlot', '#82222b'], ['Oxblood', '#782a24'],
  ['Wine', '#89202b'], ['Claret', '#8c2336'], ['Mahogany', '#843825'], ['Garnet', '#971927'], ['Deep red', '#a21a1b'], ['Sangria', '#a51d29'],
]
const TRADEMARKS_BRIGHT = [
  ['Merlot glow', '#cb6271'], ['Wine light', '#d4687a'], ['Cranberry', '#d9566e'], ['Garnet glow', '#d45563'],
  ['Pomegranate', '#e04a5e'], ['Raspberry', '#e0607f'], ['Cherry neon', '#ff4d6a'], ['Rosewood', '#d08288'],
];
const TRADEMARKS = [...TRADEMARKS_DARK, ...TRADEMARKS_BRIGHT];
const STAGES = [
  ['off', 'Stage light: off'],
  ['soft', 'Stage light: in the main color'],
  ['rose', 'Stage light: rosewood'],
];
// The light show is settled: a left-to-right mosaic + glow cascade
// (2026-12-09: "left to right glow cascade is confirmed"). What's left to
// tune is its colors and feel.
const MOSAIC_COLORS = [
  ['trademark', 'Mosaic colors: shades of the trademark red'],
  ['family', 'Mosaic colors: many shades of the main color'],
  ['wine', 'Mosaic colors: wine (merlot, oxblood, rose, gold, teal)'],
  ['rosewood', 'Mosaic colors: rosewood + golds + teal'],
  ['venue', 'Mosaic colors: the venue chips'],
];
// (2026-12-09: "lots of beautiful colors in the same palette"). Built from
// the main color itself: hues fanned out around it (Spread, in degrees),
// each at several brightnesses from deep to blush, so a merlot gives
// wine, berry, raspberry, rose, coral-pink and plum. Lighter shades get a
// little less chroma so they read as blush, not candy. All bright enough to
// glow on black.
// Deep reds get their own fan: hues lean from the red toward brick and
// rust (never toward pink), lightness stays low to mid (wine, crimson,
// garnet, ember, rust), chroma stays rich.
function deepRedPool(base, spread) {
  const [, C0, rawH] = hexToOklch(base);
  const H0 = rawH > 300 ? rawH - 360 : rawH; // magenta-side reds fan from just below 0
  const C = Math.max(C0, 0.13);
  const out = [];
  for (let i = 0; i < 9; i++) {
    const h = Math.min(60, Math.max(16, H0 - 0.25 * spread + (1.25 * spread * i) / 8));
    for (const L of [0.36, 0.43, 0.5, 0.57, 0.64]) out.push(oklchToHex(L, C * (1.1 - (L - 0.36) * 0.6), h));
  }
  return [...new Set(out)];
}
function familyPool(accent, spread) {
  const [, C0, H0] = hexToOklch(accent);
  const C = Math.max(C0, 0.1);
  const out = [];
  for (let i = 0; i < 9; i++) {
    const h = H0 - spread + (2 * spread * i) / 8;
    for (const L of [0.58, 0.65, 0.72, 0.79, 0.86]) out.push(oklchToHex(L, C * (1.15 - (L - 0.58) * 1.6), (h + 360) % 360));
  }
  return [...new Set(out)];
}
// OKLab distance, so neighboring letters always look clearly different
function dist(a, b) {
  const [L1, C1, H1] = hexToOklch(a);
  const [L2, C2, H2] = hexToOklch(b);
  const r = Math.PI / 180;
  return Math.hypot(L1 - L2, C1 * Math.cos(H1 * r) - C2 * Math.cos(H2 * r), C1 * Math.sin(H1 * r) - C2 * Math.sin(H2 * r));
}
const POOLS = {
  // (2026-12-09: "leaning towards oxblood/merlot"). Wine reds lifted just
  // enough to show as lit letters on black, with rose, gold, cream and one
  // teal for contrast. Merlot twice so it leads.
  wine: ['#c8465c', '#c8465c', '#b03a48', '#d9677a', '#e8a0a8', '#e2b45e', '#f1e4d4', '#5fb3a8', '#9b4f86'],
  // (2026-12-09: "cascade with rosewood + other complementary colors").
  // Rosewood twice so it leads; its warm neighbors (dusty rose, raspberry,
  // blush gold, pale gold, linen) and one muted teal, rosewood's true
  // complement, for a cool pop. Brightened, since each flare is lit glass.
  rosewood: ['#e0868c', '#e0868c', '#f0a8ac', '#ff6f92', '#ffc9a0', '#ffd98a', '#fff3e6', '#7fd4c8'],
};
const DEFAULTS = { glow: 'mosaic', dir: 'ltr', colors: 'family', spread: 35, fill: 'tiles', tile: 3, smooth: 0.35, flicker: 0.2, every: 10, twinkles: 2, hold: 1.4 };

// Looks: finished starting points on black. Pick one, then tune.
const LOOKS = [
  // (2026-12-09) the trademark on the logo and saved stars, all text white,
  // wine on the buttons, gradient All / My clubs
  { id: 'wine-logo', name: 'Wine, white text', note: 'wine logo + stars, white dates', accent: '#89202b', trademark: '#89202b', scope: 'logo', stage: 'off', chipGlow: 0.6,
    light: { colors: 'trademark', spread: 30, fill: 'tiles', tile: 3, smooth: 0.35, flicker: 0.2, every: 10, twinkles: 2, hold: 1.4 } },
  // Zach's saved pick, 2026-12-09 ("i want to save this"): a muted cocoa
  // main color on fills (#6f5a58, light text on it reads 5.9:1), Raspberry
  // as the trademark (star, "Lineup", text; 5.5:1 on black), and the tile
  // mosaic cascade left to right, on load then every 10s.
  { id: 'zach-1209', name: 'Your pick', note: 'cocoa fills, raspberry trademark (Dec 9)', accent: '#6f5a58', trademark: '#e0607f', stage: 'off', chipGlow: 0.6,
    light: { colors: 'family', spread: 35, fill: 'tiles', tile: 3, smooth: 0.35, flicker: 0.2, every: 10, twinkles: 2, hold: 1.4 } },
  // his second saved pick, same day: soft mauve fills, Garnet glow
  // trademark, a softer cascade (smoother, less flicker, one twinkle)
  { id: 'zach-1209b', name: 'Your pick 2', note: 'mauve fills, garnet trademark (Dec 9)', accent: '#d4b8c8', trademark: '#d45563', stage: 'off', chipGlow: 0.6,
    light: { colors: 'family', spread: 35, fill: 'tiles', tile: 3, smooth: 0.63, flicker: 0.18, every: 10, twinkles: 1, hold: 1.4 } },
  // true wines (2026-12-09): the red is the trademark AND the mosaic
  { id: 'wine', name: 'Wine', note: 'wine everywhere, wine mosaic', accent: '#89202b', trademark: '#89202b', stage: 'off', chipGlow: 0.6,
    light: { colors: 'trademark', spread: 30, fill: 'tiles', tile: 3, smooth: 0.35, flicker: 0.2, every: 10, twinkles: 2, hold: 1.4 } },
  { id: 'cocoa-wine', name: 'Cocoa & wine', note: 'your cocoa fills, wine trademark', accent: '#6f5a58', trademark: '#89202b', stage: 'off', chipGlow: 0.6,
    light: { colors: 'trademark', spread: 30, fill: 'tiles', tile: 3, smooth: 0.35, flicker: 0.2, every: 10, twinkles: 2, hold: 1.4 } },
  { id: 'oxblood', name: 'Oxblood', note: 'browner red, ember mosaic', accent: '#782a24', trademark: '#782a24', stage: 'off', chipGlow: 0.6,
    light: { colors: 'trademark', spread: 40, fill: 'tiles', tile: 3, smooth: 0.4, flicker: 0.2, every: 10, twinkles: 2, hold: 1.4 } },
  { id: 'garnet', name: 'Garnet', note: 'brightest of the deep reds', accent: '#971927', trademark: '#971927', stage: 'off', chipGlow: 0.6,
    light: { colors: 'trademark', spread: 30, fill: 'tiles', tile: 3, smooth: 0.35, flicker: 0.2, every: 10, twinkles: 2, hold: 1.4 } },
];

// ---- the light show ----
// One flare of light: a smooth bell with a soft dip just before the peak
// (the flicker). "smooth" runs from crisp (short, tight) to soft (long).
function flareShape(t, f) {
  const a = 0.3 + 0.15 * t;
  return (x) => {
    if (x <= 0 || x >= 1) return 0;
    const bell = x < a ? (1 - Math.cos((Math.PI * x) / a)) / 2 : (1 + Math.cos((Math.PI * (x - a)) / (1 - a))) / 2;
    return bell * (1 - 0.65 * f * Math.exp(-(((x - a * 0.62) / 0.07) ** 2)));
  };
}
// when each letter's flare starts: left to right, one step apart
function sweepStarts(dir, k, n, step) {
  return [0.4 + k * step];
}
// keyframes from [seconds, value] points, played linearly so a flare
// never stops and starts mid-way
function frames(name, prop, period, pts) {
  const byT = new Map([[(0).toFixed(3), 0]]);
  for (const [t, v] of pts) byT.set(Math.min(period, Math.max(0, t)).toFixed(3), v);
  const sorted = [...byT.entries()].sort((a, b) => a[0] - b[0]);
  return `@keyframes ${name} { ${sorted.map(([t, v]) => `${((t / period) * 100).toFixed(3)}% { ${prop}: ${v.toFixed(3)}; }`).join(' ')} }`;
}

// Per-letter CSS. Both styles play once; "Plays every" replays from the lab
// (the mosaic gets fresh colors each run).
//
// Mosaic (2026-12-09: "shouldn't just glow, it should be a mosaic or the
// color palette + glow"): as the sweep reaches a letter it fills with a
// solid palette color, with a pop of light as it lands. Each letter HOLDS
// its color, so for a moment the whole word is a stained-glass mosaic;
// then the colors fade back, also in order. --m is how much of the palette
// color a letter shows, --g the pop of light.
// The mosaic tile image: square tiles in random palette shades, no tile
// the same as the one to its left or above. Drawn at screen resolution.
// soft (2026-12-09: "i don't like the cracks in the color changing, i'd
// like it smoother"): bigger patches, drawn on a larger canvas and then
// blurred into each other, so the colors melt together with no hard edges.
// The extra margin keeps the blur from fading out at the image's edge.
function mosaicTexture(pool, tile, soft = false) {
  const size = 320; // plenty for a ~200px word, and a quarter of the pixels
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pad = soft ? 40 : 0;
  const cell = soft ? tile * 4 : tile;
  const cv = Object.assign(document.createElement('canvas'), { width: (size + 2 * pad) * dpr, height: (size + 2 * pad) * dpr });
  const cx = cv.getContext('2d');
  const n = Math.ceil((size + 2 * pad) / cell);
  tile = cell;
  const grid = [];
  for (let y = 0; y < n; y++) {
    grid.push([]);
    for (let x = 0; x < n; x++) {
      let c;
      for (let tries = 0; tries < 12; tries++) {
        c = pool[Math.floor(Math.random() * pool.length)];
        if (c !== grid[y][x - 1] && c !== grid[y - 1]?.[x]) break;
      }
      grid[y].push(c);
      cx.fillStyle = c;
      cx.fillRect(x * tile * dpr, y * tile * dpr, Math.ceil(tile * dpr), Math.ceil(tile * dpr));
    }
  }
  if (!soft) return { canvas: cv, size: `${size}px ${size}px` };
  const out = Object.assign(document.createElement('canvas'), { width: size * dpr, height: size * dpr });
  const ox = out.getContext('2d');
  ox.filter = `blur(${(tile * 0.55 * dpr).toFixed(1)}px)`;
  ox.drawImage(cv, -pad * dpr, -pad * dpr);
  return { canvas: out, size: `${size}px ${size}px` };
}
// The texture goes in as a short blob: URL. It used to be an inline data:
// URL (hundreds of KB) in a CSS variable on <html>, and the browser re-read
// that string on every animation frame: the smooth fill ran ~20fps.
let mosaicUrl = null;
function mosaicPool(light, accent, venueColors, tm) {
  if (light.colors === 'trademark') {
    const [, C, H] = hexToOklch(tm);
    return isRed(H, C) ? deepRedPool(tm, light.spread) : familyPool(tm, light.spread);
  }
  if (light.colors === 'family') return familyPool(accent, light.spread);
  if (light.colors === 'venue' && venueColors.length >= 3) return venueColors;
  return POOLS[light.colors] ?? POOLS.wine;
}
function lightCss(light, n, pool) {
  const { glow, dir, smooth: t, flicker: f } = light;
  if (glow === 'off') return '';
  const mosaic = glow === 'mosaic';
  let last = null;
  const pickColor = () => {
    // a random shade that's clearly different from the letter before it
    let c = pool[Math.floor(Math.random() * pool.length)];
    for (let tries = 0; last && tries < 30 && (c === last || dist(c, last) < 0.09); tries++) c = pool[Math.floor(Math.random() * pool.length)];
    last = c;
    return c;
  };
  const len = mosaic ? 0.45 + 1.2 * t : 0.5 + 2.1 * t; // the pop of light
  const step = (mosaic ? 130 - 20 * t : 150 - 25 * t) / 1000;
  const g = flareShape(t, f);
  const rise = 0.12 + 0.35 * t; // color fades in
  const fall = 0.3 + 0.9 * t; // and back out
  const hold = mosaic ? light.hold : 0;
  const flares = Array.from({ length: n }, (_, k) => sweepStarts(dir, k, n, step).map((s) => ({ s, c: pickColor(), h: hold })));
  if (mosaic) {
    const sweepEnd = Math.max(...flares.flat().map((fl) => fl.s)) + rise + hold + fall;
    for (let j = 0; j < light.twinkles; j++) {
      const k = Math.floor(Math.random() * n);
      const s = sweepEnd - 0.2 + Math.random() * 2;
      if (flares[k].every((fl) => s - fl.s > fl.h + rise + fall + 0.1)) flares[k].push({ s, c: pickColor(), h: Math.min(hold, 0.5) });
    }
  }
  const period = Math.max(...flares.flat().map((fl) => fl.s + (mosaic ? rise + fl.h + fall : len))) + 0.2;
  const ease = (x) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2;
  const out = [`html[data-lab-glow] .lab-l { --w: ${t}; }`];
  flares.forEach((fls, k) => {
    fls.sort((a, b) => a.s - b.s);
    const gts = fls.flatMap(({ s }) => Array.from({ length: 33 }, (_, j) => s + (len * j) / 32));
    out.push(frames(`lab-a${k}`, '--g', period, [...gts.map((tt) => [tt, Math.max(...fls.map(({ s }) => g((tt - s) / len)))]), [period, 0]]));
    const anims = [`lab-a${k} ${period.toFixed(2)}s linear 1 both`];
    if (mosaic) {
      // the color fill: ease in, hold, ease out
      const mts = fls.flatMap(({ s, h }) => [
        ...Array.from({ length: 9 }, (_, j) => [s + (rise * j) / 8, ease(j / 8)]),
        [s + rise + h, 1],
        ...Array.from({ length: 13 }, (_, j) => [s + rise + h + (fall * j) / 12, 1 - ease(j / 12)]),
      ]);
      out.push(frames(`lab-m${k}`, '--m', period, [...mts, [period, 0]]));
      // the texture layer fades on plain opacity (same curve), which the
      // browser can run without redrawing the letters every frame
      // (2026-12-09: "it's so jerky now"; the smooth fill dropped to ~20fps
      // when its fade and pop went through a filter + custom property)
      out.push(frames(`lab-o${k}`, 'opacity', period, [...mts, [period, 0]]));
      if (light.fill === 'tiles' || light.fill === 'blend') out.push(`html[data-lab-glow=mosaic] .lab-l[data-k="${k}"]::after { animation: lab-o${k} ${period.toFixed(2)}s linear 1 both; }`);
      // hold each flare's color from just before it starts until the next one
      const cs = fls.map(({ s, c }, j) => `${(((j ? s - 0.02 : 0) / period) * 100).toFixed(3)}%, ${((((fls[j + 1]?.s ?? period + 0.02) - 0.03) / period) * 100).toFixed(3)}% { --mc: ${c}; }`);
      out.push(`@keyframes lab-mc${k} { ${cs.join(' ')} 100% { --mc: ${fls.at(-1).c}; } }`);
      anims.push(`lab-m${k} ${period.toFixed(2)}s linear 1 both`, `lab-mc${k} ${period.toFixed(2)}s linear 1 both`);
    }
    out.push(`html[data-lab-glow] .lab-l[data-k="${k}"] { animation: ${anims.join(', ')}; }`);
  });
  if (mosaic) {
    out.push(`html[data-lab-glow=mosaic] .lab-l {
      color: color-mix(in srgb, #fff8f2 calc(var(--g) * 38%), color-mix(in srgb, var(--mc) calc(var(--m) * 100%), var(--lab-base)));
      text-shadow: 0 0 calc(2px + 8px * var(--g)) color-mix(in srgb, var(--mc) calc((var(--m) * 45 + var(--g) * 50) * 1%), transparent),
        0 0 calc(8px + 24px * var(--g)) color-mix(in srgb, var(--mc) calc((var(--m) * 22 + var(--g) * 45) * 1%), transparent),
        0 0 4px color-mix(in srgb, var(--tm-glow, var(--accent)) calc(var(--r) * var(--rest, 0) * (1 - var(--m)) * 55%), transparent),
        0 0 12px color-mix(in srgb, var(--tm-glow, var(--accent)) calc(var(--r) * var(--rest, 0) * (1 - var(--m)) * 25%), transparent); }`);
    if (light.fill === 'tiles' || light.fill === 'blend') {
      // (2026-12-09: "every single pixel full of color, like a mosaic").
      // A copy of the letter sits on top, filled with a tile image made from
      // the palette (each letter shows its own patch of it). It fades in
      // with --m and brightens with the pop of light.
      out.push(`html[data-lab-glow=mosaic] .lab-l::after { content: attr(data-ch); position: absolute; left: 0; top: 0;
        background-image: var(--mosaic); background-size: var(--mosaic-size); background-position: var(--mx) var(--my);
        -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
        opacity: 0; will-change: opacity; pointer-events: none; }`);
    }
  }
  return out.join('\n');
}

const mix = (n) => `color-mix(in srgb, var(--vc) calc(${n}% * var(--cg, 0.6)), transparent)`;
const CSS = `
/* each letter's glow is one number, --g (0 to 1), so the browser can ease
   it smoothly; --r is the resting glow; --mc is the mosaic color */
@property --g { syntax: '<number>'; inherits: true; initial-value: 0; }
@property --mc { syntax: '<color>'; inherits: false; initial-value: transparent; }
@property --m { syntax: '<number>'; inherits: true; initial-value: 0; }
.lab-l { display: inline-block; position: relative; white-space: pre; --g: 0; --w: 0.3;
  color: color-mix(in srgb, var(--lab-peak) calc(var(--g) * 100%), var(--lab-base));
  --halo: var(--tm-glow, var(--accent));
  /* --rest: how much the letters glow between cascades. 0 by default: a
     bright halo around a dark letter reads as blur (2026-12-09: "Lineup is
     blurry across all colors") */
  text-shadow: 0 0 calc(3px + (2px + 7px * var(--w)) * var(--g)) color-mix(in srgb, var(--halo) calc((var(--r) * var(--rest, 0) * 60 + var(--g) * 40) * 1%), transparent),
    0 0 calc(12px + (32px * var(--w) - 2px) * var(--g)) color-mix(in srgb, var(--halo) calc((var(--r) * var(--rest, 0) * 35 + var(--g) * (55 + 10 * var(--w))) * 1%), transparent),
    0 0 calc(64px * var(--w) * var(--g)) color-mix(in srgb, var(--halo) calc(var(--w) * var(--g) * 60%), transparent); }
@media (prefers-reduced-motion: reduce) { html[data-lab-glow] .lab-l { animation: none !important; } }
/* stage light: a soft pool of light behind the header, scrolls away */
html[data-lab-stage] body { background-repeat: no-repeat; background-position: 50% 0; }
html[data-lab-stage=soft] body { background-image: radial-gradient(ellipse 900px 380px at 50% -140px, color-mix(in srgb, var(--accent) 13%, transparent), transparent 75%); }
html[data-lab-stage=warm] body { background-image: radial-gradient(ellipse 900px 380px at 50% -140px, rgba(255, 168, 92, 0.13), transparent 75%); }
html[data-lab-stage=rose] body { background-image: radial-gradient(ellipse 900px 380px at 50% -140px, rgba(150, 52, 66, 0.22), transparent 75%); }
/* venue chips glow on dark wells (--vc is the venue color, tagged by the
   lab; the real version would set it in FilterBar's inline style) */
html[data-lab-chips] .chip { background: #0c0a0a; }
html[data-lab-chips] .chip.on { background: color-mix(in srgb, var(--vc) 16%, #090808) !important;
  box-shadow: 0 0 5px ${mix(60)}, 0 0 16px ${mix(40)}, 0 0 30px ${mix(18)} !important; }
/* the collapsed chip bar clips its edges; clip-path gives the halo room,
   and chips past the second row stay hidden so their glow can't smudge */
/* bottom edge cut right at the bar (2026-12-09 bug: switching All / My
   clubs reflowed the chips, and for a frame a third-row chip showed in the
   30px of glow room below the bar, over "Show all venues"). Top and sides
   keep the glow room. */
html[data-lab-chips] .filterbar.collapsible.collapsed { overflow: visible; clip-path: inset(-30px -30px -3px -30px); }
html[data-lab-chips] .filterbar.collapsed .chip[data-lab-hide] { visibility: hidden; }
/* (2026-12-09: "i did like the color gradient buttons for All and My
   clubs") the lit picks pill takes a gradient of the trademark's reds */
html[data-lab-pills=grad] .picks-btn.on { background: linear-gradient(100deg, var(--pill-0), var(--pill-1) 55%, var(--pill-2)); border-color: transparent;
  color: #fff4f1; box-shadow: 0 0 14px color-mix(in srgb, var(--pill-2) 40%, transparent); }
html[data-lab-pills=grad] .picks-btn.on .picks-star { color: #fff4f1; }
/* (2026-12-09: "All and My clubs should be fully neutral because the venue
   chips are so beautiful and glowy") no color, no glow, so the chips below
   are the only lit thing in that area. The My clubs star stays gold. */
html[data-lab-pills=quiet] .picks-btn.on { background: var(--pill-grey, #4a4a4a); border-color: color-mix(in srgb, var(--pill-grey, #4a4a4a), #fff 30%); color: #fff; box-shadow: none; }
html[data-lab-pills=white] .picks-btn.on { background: #ece9e4; border-color: #ece9e4; color: #14100a; box-shadow: none; }
html:is([data-lab-pills=quiet], [data-lab-pills=white]) .picks-btn:not(.on):hover { border-color: #8a8a8a !important; color: #f2f0ec !important; }
/* a saved venue's star glows softly in the trademark */
/* the wordmark's resting letters glow softly in the trademark's light */
html[data-lab-tm] :is(.brand-note, .brand-accent), html[data-lab-city] .city-badge { text-shadow: 0 0 4px color-mix(in srgb, var(--tm-glow) calc(var(--rest, 0) * 55%), transparent), 0 0 14px color-mix(in srgb, var(--tm-glow) calc(var(--rest, 0) * 25%), transparent); }
.style-lab .tm { background: #121212; border: 1px solid #2a2a2a; border-radius: 10px; padding: 10px; display: flex; align-items: center; gap: 12px; margin: 4px 0 6px; }
.style-lab .tm .bigstar { font-size: 34px; line-height: 1; }
.style-lab .tm .word { font-family: 'Abril Fatface', Georgia, serif; font-size: 22px; }
.style-lab .tm .mini { display: flex; gap: 6px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
.style-lab .tm .fchip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 12.5px; color: #e8e6e1; }
.style-lab .tm .fpill { padding: 4px 10px; border-radius: 999px; border: 1px solid #2c2c2c; font-size: 12px; color: #e8e6e1; }

.style-lab { position: fixed; right: 12px; bottom: 12px; z-index: 9999; width: 300px; max-height: calc(100vh - 24px); overflow-y: auto;
  padding: 10px 12px 12px; background: rgba(8, 8, 8, 0.94); border: 1px solid #3a3a3a; border-radius: 12px; color: #eee;
  font: 12.5px/1.4 -apple-system, BlinkMacSystemFont, sans-serif; box-shadow: 0 10px 40px rgba(0, 0, 0, 0.6); }
.style-lab.closed { width: auto; }
.style-lab h4 { margin: 0 0 6px; font-size: 13px; cursor: pointer; display: flex; justify-content: space-between; }
.style-lab h4 small { color: #888; font-weight: 400; }
.style-lab .h { margin: 12px 0 4px; font-size: 10.5px; letter-spacing: 1px; text-transform: uppercase; color: #8d8d8d; }
.style-lab .looks { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
.style-lab .looks button { text-align: left; padding: 6px 7px; background: #161616; color: #eee; border: 1px solid #2e2e2e; border-radius: 8px; font-size: 11.5px; line-height: 1.25; }
.style-lab .looks button.on { border-color: #ddd; }
.style-lab .looks button i { display: block; font-style: normal; color: #8a8a8a; font-size: 10.5px; margin-top: 2px; }
.style-lab .looks .dots { display: flex; gap: 3px; margin-bottom: 4px; }
.style-lab .looks .dots span { width: 10px; height: 10px; border-radius: 50%; }
.style-lab .fam { color: #9a9a9a; font-size: 10.5px; margin: 7px 0 2px; }
.style-lab .sw { display: grid; grid-template-columns: repeat(12, 1fr); gap: 3px; }
.style-lab .sw button { height: 19px; border-radius: 4px; border: 2px solid transparent; cursor: pointer; padding: 0; }
.style-lab .sw button.on { border-color: #fff; box-shadow: 0 0 0 1px #000 inset; }
.style-lab select { width: 100%; margin: 3px 0; }
.style-lab .knob { display: block; margin: 5px 0; }
.style-lab .knob span { display: flex; justify-content: space-between; color: #ccc; }
.style-lab .knob input { width: 100%; margin: 1px 0 0; }
.style-lab .pick { display: flex; align-items: center; gap: 8px; margin: 4px 0 2px; }
.style-lab .pick .big { width: 34px; height: 34px; border-radius: 8px; border: 1px solid #444; flex: none; }
.style-lab .pick b { display: block; }
.style-lab .pick code { color: #999; font-size: 11px; }
.style-lab .btns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.style-lab .btns button { padding: 4px 9px; }
.style-lab .strip { display: flex; flex-wrap: wrap; gap: 2px; margin: 4px 0 6px; }
.style-lab .strip span { width: 12px; height: 12px; border-radius: 3px; }
.style-lab button.more { margin: 6px 0 0; padding: 2px 8px; font-size: 11px; }
.style-lab .btns button.on { background: #eee; color: #111; }
`;

// The light show needs one span per letter. React owns the real wordmark,
// so the lab hides it and shows a split-up copy instead (lab only; the real
// version would render the spans in App.jsx and ArchivePage.jsx). Resting
// colors are today's: accent note + "Lineup", cream "Jazz".
function setWordmark(on, continuous = false) {
  document.querySelectorAll('.lab-clone').forEach((c) => c.remove());
  document.querySelectorAll('.brand-link').forEach((a) => { a.style.display = ''; });
  if (!on) return;
  document.querySelectorAll('.brand-link').forEach((a) => {
    const copy = a.cloneNode(true);
    copy.classList.add('lab-clone');
    const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
    const texts = [];
    while (walker.nextNode()) texts.push(walker.currentNode);
    let i = 0;
    for (const t of texts) {
      const acc = !!t.parentElement.closest('.brand-note, .brand-accent');
      const frag = document.createDocumentFragment();
      for (const ch of t.textContent) {
        if (/\s/.test(ch)) { frag.append(ch); continue; }
        const s = Object.assign(document.createElement('span'), { className: 'lab-l', textContent: ch });
        s.dataset.k = i;
        s.dataset.ch = ch;
        // each letter shows a different patch of the mosaic
        s.style.setProperty('--mx', `${Math.round(Math.random() * -400)}px`);
        s.style.setProperty('--my', `${Math.round(Math.random() * -400)}px`);
        s.style.setProperty('--lab-base', acc ? 'var(--trademark, var(--accent-text, var(--accent)))' : 'var(--text)');
        s.style.setProperty('--lab-peak', acc ? 'color-mix(in srgb, var(--accent) 30%, #fffaf0)' : 'color-mix(in srgb, var(--accent) 85%, #fff)');
        s.style.setProperty('--r', acc ? 1 : 0);
        frag.append(s);
        i++;
      }
      t.replaceWith(frag);
    }
    copy.addEventListener('click', () => { copy.href = a.href; }); // href follows the city
    a.style.display = 'none';
    a.after(copy);
    // smooth fill: one continuous pattern across the whole word, so there's
    // no seam where one letter's patch meets the next
    if (continuous) {
      const y0 = Math.round(Math.random() * -300);
      const x0 = Math.round(Math.random() * -100);
      copy.querySelectorAll('.lab-l').forEach((s) => {
        s.style.setProperty('--mx', `${x0 - s.offsetLeft}px`);
        s.style.setProperty('--my', `${y0}px`);
      });
    }
  });
}

// give each venue chip its color as --vc (from its dot), and mark the chips
// past the second row of a collapsed bar; redone as React re-renders
function tagChips() {
  document.querySelectorAll('.chip').forEach((ch) => {
    const c = ch.querySelector('.dot')?.style.background;
    if (c && ch.style.getPropertyValue('--vc') !== c) ch.style.setProperty('--vc', c);
  });
  document.querySelectorAll('.filterbar').forEach((bar) => {
    const chips = [...bar.querySelectorAll('.chip')];
    const tops = [...new Set(chips.map((ch) => ch.offsetTop))].sort((a, b) => a - b);
    const limit = tops[1] ?? tops[0];
    for (const ch of chips) {
      const hide = bar.classList.contains('collapsed') && ch.offsetTop > limit;
      if (hide !== ch.hasAttribute('data-lab-hide')) ch.toggleAttribute('data-lab-hide', hide);
    }
  });
}
// the city's venue colors brightened into neon (dull browns and greys
// dropped, dark ones lifted) for the mosaic
function venueNeon() {
  const seen = new Set();
  for (const d of document.querySelectorAll('.chip .dot')) if (d.style.background) seen.add(cssToHex(d.style.background));
  return [...seen].map(hexToOklch).filter(([, C]) => C >= 0.07)
    .map(([L, C, H]) => oklchToHex(Math.max(L, 0.72), Math.min(C * 1.15, 0.24), H));
}

const KEY = 'jl.lab';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
const letterCount = () => (document.querySelector('.brand-link')?.textContent ?? '♫ JazzLineup').replace(/\s/g, '').length;

function StyleLab() {
  const saved = load();
  const [open, setOpen] = useState(saved.open ?? true);
  const [look, setLook] = useState(saved.look ?? 'wine-logo');
  const [accent, setAccent] = useState(/^#[0-9a-f]{6}$/i.test(saved.accent ?? '') ? saved.accent : '#89202b');
  const [more, setMore] = useState(false); // "More colors" fold
  const [trademark, setTrademark] = useState(/^#[0-9a-f]{6}$/i.test(saved.trademark ?? '') ? saved.trademark : saved.accent ? null : '#89202b');
  const [stage, setStage] = useState(STAGES.some(([v]) => v === saved.stage) ? saved.stage : 'off');
  const [chipGlow, setChipGlow] = useState(typeof saved.chipGlow === 'number' ? saved.chipGlow : 0.6);
  const [light, setLight] = useState({ ...DEFAULTS, ...(saved.light ?? {}), glow: 'mosaic', dir: 'ltr' });
  const [today, setToday] = useState(false); // "Compare with today" holds the live site's look
  const [replay, setReplay] = useState(0);
  const [copied, setCopied] = useState(false);
  const [aL, aC, aH] = hexToOklch(accent);
  // the trademark, or (until one is picked) the main color's own text shade
  // tm: the trademark itself (star, "Lineup", city name). accText: the
  // same hue lifted for small text.
  const [smallText, setSmallText] = useState(saved.smallText === 'cream' ? 'cream' : 'brick');
  // (2026-12-09: "date should always be white. THE color should only be in
  // logo and possibly the star on club chip" + "i didn't say buttons").
  // "logo": the trademark shows only on the logo and the saved stars, and
  // every bit of TEXT that used the accent (dates, day headers, today, the
  // city name) goes white. Buttons, borders and fills keep the main color.
  // "everywhere": colored text in the trademark too (the old way).
  const [scope, setScope] = useState(saved.scope === 'everywhere' ? 'everywhere' : 'logo');
  const [pills, setPills] = useState(['grad', 'solid', 'white'].includes(saved.pills) ? saved.pills : 'quiet');
  // (2026-12-09: "grey but a lighter grey that's easier to see")
  const [pillGrey, setPillGrey] = useState(typeof saved.pillGrey === 'number' ? saved.pillGrey : 0.4);
  const [restGlow, setRestGlow] = useState(typeof saved.restGlow === 'number' ? saved.restGlow : 0);
  const tm = trademark ?? textShade(accent);
  const accText = smallTextShade(tm, smallText);
  const tmGlow = glowShade(tm);
  // saved raw: null means "follow the main color", so a reload doesn't
  // freeze the derived shade into a picked trademark
  const picks = { look, accent, trademark, scope, pills, pillGrey, smallText, restGlow, stage, chipGlow, light };
  // gradient stops for the All / My clubs pill: the trademark, a middle red,
  // and its glow color
  const pillStops = (() => {
    const a = hexToOklch(tm);
    const c = hexToOklch(tmGlow);
    const h = a[2] + ((((c[2] - a[2]) % 360) + 540) % 360 - 180) / 2; // the short way round the hue circle
    return [tm, oklchToHex((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (h + 360) % 360), tmGlow];
  })();

  useEffect(() => {
    const root = document.documentElement;
    const flag = (name, v) => { if (v) root.dataset[name] = v; else delete root.dataset[name]; };
    flag('labChips', today ? null : 'neon');
    flag('labStage', today || stage === 'off' ? null : stage);
    flag('labGlow', today || light.glow === 'off' ? null : light.glow);
    if (today) {
      for (const k of ['--accent', '--on-accent', '--accent-text', '--trademark', '--tm-glow']) root.style.removeProperty(k);
      delete root.dataset.labAcctext;
      delete root.dataset.labTm;
      delete root.dataset.labCity;
      delete root.dataset.labPills;
    }
    else {
      root.style.setProperty('--accent', accent);
      // text on filled buttons: whichever of near-black or near-white has
      // more contrast on this accent (WCAG luminance)
      root.style.setProperty('--on-accent', onAccent(accent));
      // logo mode: accent-colored text turns white
      root.style.setProperty('--accent-text', scope === 'logo' ? '#f2f0ec' : accText);
      root.style.setProperty('--trademark', tm);
      root.style.setProperty('--tm-glow', tmGlow);
      root.dataset.labTm = '1';
      if (scope === 'logo' || accText !== accent || trademark) root.dataset.labAcctext = '1';
      else delete root.dataset.labAcctext;
      if (scope === 'everywhere') root.dataset.labCity = '1';
      else delete root.dataset.labCity;
      if (pills !== 'solid') root.dataset.labPills = pills;
      else delete root.dataset.labPills;
      root.style.setProperty('--pill-grey', oklchToHex(pillGrey, 0, 0));
      pillStops.forEach((c, i) => root.style.setProperty(`--pill-${i}`, c));
    }
    root.style.setProperty('--cg', chipGlow);
    root.style.setProperty('--rest', restGlow);
    try { localStorage.setItem(KEY, JSON.stringify({ open, ...picks })); } catch {}
  });

  useEffect(() => {
    const el = document.head.appendChild(Object.assign(document.createElement('style'), { id: 'lab-acctext' }));
    // the trademark itself: always on the logo and the saved stars; on the
    // city name too in "everywhere" mode (doubled attribute = wins over the
    // small-text rule above)
    el.textContent = `${accentTextCss()}
html[data-lab-tm][data-lab-tm] :is(.brand-note, .brand-accent) { color: var(--trademark) !important; }
/* (2026-12-09: "stars for venue chips should just be something easy to see
   since it's not the most apparent logic. maybe back to the original gold")
   the chip star keeps today's gold whatever the brand color is. The
   "My clubs" star matches it ("my clubs > gold"), so starring a venue and
   the button that collects them read as one feature */
html[data-lab-tm][data-lab-tm] :is(.chip-star.starred, .chip-star:hover, .picks-btn .picks-star) { color: #e8b458 !important; }
html[data-lab-tm][data-lab-tm] .chip-star:hover { text-shadow: 0 0 10px rgba(232, 180, 88, 0.7) !important; }
html[data-lab-city][data-lab-city] .city-badge { color: var(--trademark) !important; }`;
    return () => el.remove();
  }, []);

  useEffect(() => {
    tagChips();
    let queued = false;
    const obs = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; tagChips(); });
    });
    obs.observe(document.body, { childList: true, subtree: true, attributeFilter: ['class'] });
    window.addEventListener('resize', tagChips);
    return () => { obs.disconnect(); window.removeEventListener('resize', tagChips); };
  }, []);

  const lightKey = JSON.stringify(light);
  // the tile image, rebuilt with new colors on each run
  useEffect(() => {
    if (light.fill !== 'tiles' && light.fill !== 'blend') return;
    const { canvas, size } = mosaicTexture(mosaicPool(light, accent, venueNeon(), tm), light.tile, light.fill === 'blend');
    let alive = true;
    canvas.toBlob((blob) => {
      if (!alive || !blob) return;
      const url = URL.createObjectURL(blob);
      document.documentElement.style.setProperty('--mosaic', `url("${url}")`);
      document.documentElement.style.setProperty('--mosaic-size', size);
      if (mosaicUrl) URL.revokeObjectURL(mosaicUrl);
      mosaicUrl = url;
    });
    return () => { alive = false; };
  }, [lightKey, accent, tm, replay]);
  useEffect(() => {
    let el = document.getElementById('lab-anim');
    if (!el) el = document.head.appendChild(Object.assign(document.createElement('style'), { id: 'lab-anim' }));
    el.textContent = lightCss(light, letterCount(), mosaicPool(light, accent, venueNeon(), tm));
  }, [lightKey, accent, tm, replay]); // replay re-rolls the mosaic's colors

  // "Plays every N s" replays the show on a timer
  useEffect(() => {
    if (today || light.glow === 'off' || light.every >= 60) return undefined;
    const id = setInterval(() => setReplay((n) => n + 1), light.every * 1000);
    return () => clearInterval(id);
  }, [today, light.glow, light.every]);

  // (re)build the letter copy when needed, on Play now, and shortly after
  // any knob moves, so the new settings play from the top
  const on = !today && light.glow !== 'off';
  useEffect(() => {
    if (!on) { setWordmark(false); return undefined; }
    const t = setTimeout(() => setWordmark(true, light.fill === 'blend'), replay ? 0 : 300);
    return () => clearTimeout(t);
  }, [on, lightKey, replay]);

  const edit = (fn) => (v) => { setLook(null); setToday(false); fn(v); };
  const setL = (key) => edit((v) => setLight((l) => ({ ...l, [key]: v })));
  const applyLook = (lk) => {
    setLook(lk.id); setToday(false); setAccent(lk.accent); setTrademark(lk.trademark ?? null); setScope(lk.scope ?? 'logo'); setPills(lk.pills ?? 'quiet'); setStage(lk.stage); setChipGlow(lk.chipGlow);
    setLight({ ...DEFAULTS, ...lk.light }); setReplay((n) => n + 1);
  };
  const copyPicks = async () => {
    const txt = JSON.stringify({ ...picks, trademark: tm, smallText: accText, trademarkName: TRADEMARKS.find(([, c]) => c === tm)?.[0] ?? 'custom', accentName: ALL_ACCENTS.find(([, c]) => c === accent)?.[0] ?? 'custom' }, null, 1);
    try { await navigator.clipboard.writeText(txt); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { window.prompt('Copy this:', txt); }
  };

  if (!open) return <div className="style-lab closed"><h4 onClick={() => setOpen(true)}>Style lab</h4></div>;
  const sel = (value, set, list) => (
    <select value={value} onChange={(e) => set(e.target.value)}>
      {list.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
    </select>
  );
  const slider = (label, value, set, min, max, step, show) => (
    <label className="knob">
      <span><b>{label}</b> {show(value)}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(+e.target.value)} />
    </label>
  );
  const accentName = ALL_ACCENTS.find(([, c]) => c === accent)?.[0] ?? 'Custom';
  const setLch = (l, c, h) => edit(setAccent)(oklchToHex(l, c, h));

  return (
    <div className="style-lab">
      <h4 onClick={() => setOpen(false)}>Style lab <small>hide</small></h4>

      <div className="h">Looks</div>
      <div className="looks">
        {LOOKS.map((lk) => (
          <button key={lk.id} className={look === lk.id ? 'on' : ''} onClick={() => applyLook(lk)}>
            <div className="dots">
              <span style={{ background: lk.accent }} />
              {(lk.light.colors === 'venue' ? ['#e63946', '#3a86ff', '#ffbe0b'] : (lk.light.colors === 'trademark' ? deepRedPool(lk.trademark ?? lk.accent, lk.light.spread ?? 30).filter((_, i) => i % 15 === 8) : lk.light.colors === 'family' ? familyPool(lk.accent, lk.light.spread ?? 40).filter((_, i) => i % 15 === 7) : [...new Set(POOLS[lk.light.colors])].slice(0, 3))).map((c) => <span key={c} style={{ background: c }} />)}
            </div>
            {lk.name}<i>{lk.note}</i>
          </button>
        ))}
      </div>

      <div className="h">Trademark color</div>
      <div className="tm">
        <span className="bigstar" style={{ color: tm, textShadow: restGlow ? `0 0 4px ${tmGlow}cc, 0 0 16px ${tmGlow}88` : 'none' }}>&#9733;</span>
        <div>
          <span className="word" style={{ color: tm, textShadow: `0 0 4px ${tmGlow}8c, 0 0 14px ${tmGlow}40` }}>Lineup</span>
          <span style={{ color: accText, fontSize: 11.5, marginLeft: 8, fontStyle: 'italic' }}>bass</span>
          <div className="mini">
            <span className="fchip" style={{ background: '#2a0f12', border: '1px solid #ff4d4d', boxShadow: '0 0 8px #ff4d4d55' }}>
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#ff4d4d' }} />Vanguard
              <span style={{ color: '#e8b458', fontSize: 13 }}>&#9733;</span>
            </span>
            <span className="fpill"><span style={{ color: '#e8b458' }}>&#9733;</span> My clubs</span>
          </div>
        </div>
      </div>
      <div className="pick" style={{ marginTop: 0 }}>
        <div><b>{TRADEMARKS.find(([, c]) => c === tm)?.[0] ?? (trademark ? 'Custom' : 'From the main color')}</b>
          <code>{tm} · glow {tmGlow} · small text {accText}</code></div>
      </div>
      {[['Wines and deep reds', TRADEMARKS_DARK]].map(([fam, list]) => (
        <div key={fam}>
          <div className="fam">{fam}</div>
          <div className="sw" style={{ gridTemplateColumns: 'repeat(6, 1fr)' }}>
            {list.map(([n, c]) => (
              <button key={c} title={n} className={c === trademark ? 'on' : ''} style={{ background: c, height: 22 }} onClick={() => { setLook(null); setToday(false); setTrademark(c); }} />
            ))}
          </div>
        </div>
      ))}
      {sel(scope, edit(setScope), [['logo', 'Text: white (trademark only on the logo + stars)'], ['everywhere', 'Text: colored text in the trademark too']])}
      {pills === 'quiet' && slider('Button grey', pillGrey, edit(setPillGrey), 0.25, 0.65, 0.01, (v) => `${oklchToHex(v, 0, 0)}`)}
      {sel(pills, edit(setPills), [['quiet', 'All / My clubs: neutral grey'], ['white', 'All / My clubs: neutral, white'], ['grad', 'All / My clubs: red gradient'], ['solid', 'All / My clubs: solid main color']])}
      {scope === 'everywhere' && sel(smallText, edit(setSmallText), [['brick', 'Small text: a lighter, brick-leaning red'], ['cream', 'Small text: cream (no red)']])}
      {trademark && <button className="more" onClick={() => edit(setTrademark)(null)}>Use the main color for the trademark</button>}

      <div className="h">Main color (buttons, borders, the selected day)</div>
      <div className="pick">
        <div className="big" style={{ background: accent }} />
        <div><b>{accentName}</b><code>{accent} · text on it: {onAccent(accent) === '#14100a' ? 'dark' : 'light'}</code></div>
      </div>
      {[MAIN_FAMILY, ['Deeper (columns: black cherry to walnut; rows: deep to midnight)', DEEP_GRID], ...(more ? FAMILIES : [])].map(([fam, list]) => (
        <div key={fam}>
          <div className="fam">{fam}</div>
          <div className="sw" style={list === DEEP_GRID ? { gridTemplateColumns: 'repeat(7, 1fr)' } : undefined}>
            {list.map(([n, c]) => (
              <button key={c} title={n} className={c === accent ? 'on' : ''} style={{ background: c }} onClick={() => edit(setAccent)(c)} />
            ))}
          </div>
        </div>
      ))}
      <button className="more" onClick={() => setMore((v) => !v)}>{more ? 'Fewer colors' : 'More colors'}</button>
      <div className="fam">Fine-tune</div>
      {slider('Lightness', +aL.toFixed(3), (v) => setLch(v, aC, aH), 0.3, 0.97, 0.005, (v) => Math.round(v * 100))}
      {slider('Color', +aC.toFixed(3), (v) => setLch(aL, v, aH), 0, 0.2, 0.002, (v) => (v < 0.012 ? 'neutral' : Math.round((v / 0.2) * 100)))}
      {slider('Hue', Math.round(aH), (v) => setLch(aL, Math.max(aC, 0.004), v), 0, 360, 1, (v) => `${v}°`)}

      <div className="h">Wordmark cascade (left to right)</div>
      {sel(light.colors, setL('colors'), MOSAIC_COLORS)}
      {sel(light.fill, setL('fill'), [['blend', 'Fill: smooth blended color (no cracks)'], ['tiles', 'Fill: mosaic tiles inside every letter'], ['solid', 'Fill: one color per letter']])}
      {light.fill === 'blend' && slider('Color patch size', light.tile, setL('tile'), 1, 8, 0.5, (v) => (v <= 2 ? 'small' : v >= 6 ? 'large' : 'medium'))}
      {light.fill === 'tiles' && slider('Tile size', light.tile, setL('tile'), 1, 8, 0.5, (v) => (v <= 1.5 ? 'pixel-fine' : v >= 6 ? `chunky, ${v}px` : `${v}px`))}
      {(light.colors === 'family' || light.colors === 'trademark') && slider('Spread', light.spread, setL('spread'), 5, 80, 1, (v) => (v < 15 ? 'tight shades' : v > 55 ? `wide, ${v}°` : `${v}°`))}
      <div className="strip">{mosaicPool(light, accent, venueNeon(), tm).map((c, i) => <span key={i} style={{ background: c }} />)}</div>
      {slider('Hold the mosaic', light.hold, setL('hold'), 0, 4, 0.1, (v) => (v === 0 ? 'flash only' : `${v.toFixed(1)}s`))}
      {slider('Smoothness', light.smooth, setL('smooth'), 0, 1, 0.01, (v) => (v < 0.15 ? 'crisp' : v > 0.8 ? 'soft' : Math.round(v * 100)))}
      {slider('Flicker', light.flicker, setL('flicker'), 0, 1, 0.01, (v) => (v === 0 ? 'none' : Math.round(v * 100)))}
      {slider('Glow at rest (logo + stars)', restGlow, edit(setRestGlow), 0, 1, 0.05, (v) => (v === 0 ? 'off, crisp' : `${Math.round(v * 100)}%`))}
      {slider('Twinkles after', light.twinkles, setL('twinkles'), 0, 6, 1, (v) => (v === 0 ? 'none' : v))}
      {slider('Plays', light.every, setL('every'), 5, 60, 1, (v) => (v >= 60 ? 'once on load' : `on load, then every ${v}s`))}

      <div className="h">Around it</div>
      {sel(stage, edit(setStage), STAGES)}
      {slider('Venue chip glow', chipGlow, edit(setChipGlow), 0.2, 1.3, 0.05, (v) => `${Math.round(v * 100)}%`)}

      <div className="btns">
        {on && <button onClick={() => setReplay((n) => n + 1)}>Play now</button>}
        <button onClick={copyPicks}>{copied ? 'Copied' : 'Copy my picks'}</button>
        <button className={today ? 'on' : ''} onClick={() => setToday((v) => !v)}>{today ? 'Showing today' : 'Compare with today'}</button>
      </div>
    </div>
  );
}

export function mount() {
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
  const el = document.body.appendChild(document.createElement('div'));
  createRoot(el).render(<StyleLab />);
}
