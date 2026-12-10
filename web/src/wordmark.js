// The wordmark's light show: on load (and every 45s after) a mosaic of
// color sweeps left to right through "♫ JazzLineup", each letter filling
// with soft blended shades of the brand red, then settling back.
// Designed in the style lab (web/src/dev/StyleLab.jsx) with Zach,
// 2026-12-09. Everything here is plain math; Wordmark.jsx runs it.
//
// Hard-won: the texture must reach CSS as a short blob: URL. As an inline
// data: URL in a custom property, the browser re-read hundreds of KB of
// string every frame and the cascade dropped to ~20fps.

// The settings Zach picked ("Copy my picks", 2026-12-09).
export const CASCADE = {
  base: '#7f1f2c', // the palette fans out from the main color (Bordeaux)
  spread: 34, // degrees of hue either side of it
  patch: 2.5, // color patch size (cells are 4x this, blurred together)
  smooth: 0.37, // 0 crisp .. 1 soft
  hold: 0.3, // seconds each letter holds its full color
  every: 45, // seconds between runs
};

// ---- color math (OKLCH: perceptual, so shades step evenly) ----
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
export function hexToOklch(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => toLin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360];
}
export function oklchToHex(L, C, H) {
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
// OKLab distance between two colors
function dist(a, b) {
  const [L1, C1, H1] = hexToOklch(a);
  const [L2, C2, H2] = hexToOklch(b);
  const r = Math.PI / 180;
  return Math.hypot(L1 - L2, C1 * Math.cos(H1 * r) - C2 * Math.cos(H2 * r), C1 * Math.sin(H1 * r) - C2 * Math.sin(H2 * r));
}

// 45 shades around the base color: 9 hues fanned +/- spread, each at 5
// lightnesses (lighter ones a little less saturated, so blush, not candy).
export function palette(base, spread) {
  const [, C0, H0] = hexToOklch(base);
  const C = Math.max(C0, 0.1);
  const out = [];
  for (let i = 0; i < 9; i++) {
    const h = H0 - spread + (2 * spread * i) / 8;
    for (const L of [0.58, 0.65, 0.72, 0.79, 0.86]) out.push(oklchToHex(L, C * (1.15 - (L - 0.58) * 1.6), (h + 360) % 360));
  }
  return [...new Set(out)];
}

// The fill texture: patches in random shades (no patch equal to its left
// or upper neighbor), blurred into each other on a padded canvas so the
// edges don't fade. Returns a canvas; the caller turns it into a blob URL.
export function texture(pool, patch) {
  const size = 320;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const pad = 40;
  const cell = patch * 4;
  const cv = Object.assign(document.createElement('canvas'), { width: (size + 2 * pad) * dpr, height: (size + 2 * pad) * dpr });
  const cx = cv.getContext('2d');
  const n = Math.ceil((size + 2 * pad) / cell);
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
      cx.fillRect(x * cell * dpr, y * cell * dpr, Math.ceil(cell * dpr), Math.ceil(cell * dpr));
    }
  }
  const out = Object.assign(document.createElement('canvas'), { width: size * dpr, height: size * dpr });
  const ox = out.getContext('2d');
  const blur = `blur(${(cell * 0.55 * dpr).toFixed(1)}px)`;
  ox.filter = blur;
  if (ox.filter === blur) {
    ox.drawImage(cv, -pad * dpr, -pad * dpr);
  } else {
    // no canvas filters (older Safari): one pixel per patch, scaled back up
    // with smoothing, blends the patches nearly the same way
    const tiny = Object.assign(document.createElement('canvas'), { width: n, height: n });
    const tx = tiny.getContext('2d');
    grid.forEach((row, y) => row.forEach((c, x) => { tx.fillStyle = c; tx.fillRect(x, y, 1, 1); }));
    ox.imageSmoothingEnabled = true;
    ox.imageSmoothingQuality = 'high';
    ox.drawImage(tiny, -pad * dpr, -pad * dpr, n * cell * dpr, n * cell * dpr);
  }
  return { canvas: out, size: `${size}px ${size}px` };
}

// One pop of light per letter: a smooth bell (no flicker dip: Zach set
// flicker to 0).
function bell(t) {
  const a = 0.3 + 0.15 * t;
  return (x) => {
    if (x <= 0 || x >= 1) return 0;
    return x < a ? (1 - Math.cos((Math.PI * x) / a)) / 2 : (1 + Math.cos((Math.PI * (x - a)) / (1 - a))) / 2;
  };
}
// keyframes from [seconds, value] points, played linearly so nothing stops
// and starts mid-way
function frames(name, prop, period, pts) {
  const byT = new Map([[(0).toFixed(3), 0]]);
  for (const [t, v] of pts) byT.set(Math.min(period, Math.max(0, t)).toFixed(3), v);
  const sorted = [...byT.entries()].sort((a, b) => a[0] - b[0]);
  return `@keyframes ${name} { ${sorted.map(([t, v]) => `${((t / period) * 100).toFixed(3)}% { ${prop}: ${v.toFixed(3)}; }`).join(' ')} }`;
}

// The CSS for one run over n letters: per letter, --g (the pop of light),
// --m (how much palette color shows), --mc (that letter's glow color) and
// the opacity of the texture layer (::after, kept on plain opacity so it
// animates without repainting the letters). Fresh random colors each run.
export function runCss(n, pool, { smooth: t, hold }) {
  let last = null;
  const pick = () => {
    let c = pool[Math.floor(Math.random() * pool.length)];
    for (let i = 0; last && i < 30 && (c === last || dist(c, last) < 0.09); i++) c = pool[Math.floor(Math.random() * pool.length)];
    last = c;
    return c;
  };
  const len = 0.45 + 1.2 * t; // the pop of light
  const step = (130 - 20 * t) / 1000; // left to right, one letter at a time
  const rise = 0.12 + 0.35 * t;
  const fall = 0.3 + 0.9 * t;
  const g = bell(t);
  const ease = (x) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2;
  const starts = Array.from({ length: n }, (_, k) => 0.4 + k * step);
  const period = starts[n - 1] + Math.max(rise + hold + fall, len) + 0.2;
  const P = period.toFixed(2);
  const out = [];
  starts.forEach((s, k) => {
    const gts = Array.from({ length: 33 }, (_, j) => s + (len * j) / 32);
    out.push(frames(`wm-g${k}`, '--g', period, [...gts.map((x) => [x, g((x - s) / len)]), [period, 0]]));
    const mts = [
      ...Array.from({ length: 9 }, (_, j) => [s + (rise * j) / 8, ease(j / 8)]),
      [s + rise + hold, 1],
      ...Array.from({ length: 13 }, (_, j) => [s + rise + hold + (fall * j) / 12, 1 - ease(j / 12)]),
      [period, 0],
    ];
    out.push(frames(`wm-m${k}`, '--m', period, mts));
    out.push(frames(`wm-o${k}`, 'opacity', period, mts));
    out.push(`@keyframes wm-c${k} { 0%, 100% { --mc: ${pick()}; } }`);
    out.push(`.wm-on .wm-l[data-k="${k}"] { animation: wm-g${k} ${P}s linear 1 both, wm-m${k} ${P}s linear 1 both, wm-c${k} ${P}s linear 1 both; }`);
    out.push(`.wm-on .wm-l[data-k="${k}"]::after { animation: wm-o${k} ${P}s linear 1 both; }`);
  });
  return out.join('\n');
}
