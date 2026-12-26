// The city as pixel art with the real shapes: every building has its own outline, height and roof.
'use strict';
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const shade = (c, k) => { const v = hex(c).map(x => Math.max(0, Math.min(255, Math.round(x * k)))); return `rgb(${v})`; };
function pic(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); return c; }
const px = (g, c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const FINE = 40, UP = 1.1, HILL = 1.225; // heights of buildings and of the ground on the screen; seen from this angle, 1.225 is the true proportion
const rgb = c => { const v = typeof c === 'string' ? hex(c[0] === '#' ? c : '#' + c) : c; return (255 << 24 | v[2] << 16 | v[1] << 8 | v[0]) >>> 0; };
const mul = (c, k) => { const f = x => x > 255 ? 255 : x | 0; return (255 << 24 | f((c >> 16 & 255) * k) << 16 | f((c >> 8 & 255) * k) << 8 | f((c & 255) * k)) >>> 0; };
const mix = (a, b, t) => { const f = s => (a >> s & 255) * (1 - t) + (b >> s & 255) * t | 0; return (255 << 24 | f(16) << 16 | f(8) << 8 | f(0)) >>> 0; };
const hash = n => (Math.imul(n ^ n >>> 15, 0x2c1b3c6d) ^ Math.imul(n + 0x7f4a7c15 | 0, 0x297a2d39)) >>> 0;

const GROUND = {
  '.': ['#a5bf80', '#9fb97a'], g: ['#8cc265', '#84ba5e'], P: ['#cfc8b8', '#c9c2b1'], I: ['#c4baa6', '#beb39f'], p: ['#80c25c', '#78ba55'], F: ['#5e9e4c', '#579646'], s: ['#62b55c', '#6bbf64'], S: ['#c96f55', '#c2684f'],
  a: ['#a2bd60', '#95b155'], c: ['#8fb383', '#87ab7b'], y: ['#a89a83', '#9f917b'], K: ['#9b99a2', '#96949d'], w: ['#3f93c9', '#3b8dc3'], b: ['#ecdca8', '#e6d5a0'], u: ['#5cc6de', '#6fd2e6'], f: ['#8cc265', '#84ba5e'],
  1: ['#5f5e6c', '#5c5b69'], 2: ['#74737f', '#71707c'], 3: ['#dccfa8', '#d7c9a1'], k: ['#d9d4c8', '#d4cfc2'], d: ['#a9a594', '#a9a594'], T: ['#544c50', '#6b5a50'], t: ['#4c4b58', '#4c4b58'],
};
const SNOW = {
  '.': ['#edf2f5', '#e6edf2'], g: ['#f1f5f8', '#e9eff4'], P: ['#dcdfe4', '#d5d9df'], I: ['#d6d8dc', '#cfd2d7'], p: ['#f3f7f9', '#eaf0f4'], F: ['#dbe5e6', '#d1dddf'], s: ['#f0f5f8', '#f6f9fb'], S: ['#e2d3d0', '#dbccc9'],
  a: ['#e9ede4', '#e0e6da'], c: ['#e5ece9', '#dce5e1'], y: ['#d4d2d2', '#c9c7c8'], K: ['#c9ccd3', '#c3c6ce'], w: ['#6fa8c8', '#69a2c3'], b: ['#eef0ec', '#e6e9e4'], u: ['#a9d3e2', '#b5dbe8'], f: ['#f1f5f8', '#e9eff4'],
  1: ['#7e808e', '#7a7c8a'], 2: ['#a3a7b3', '#9da1ae'], 3: ['#dde0e2', '#d6dadd'], k: ['#eceff2', '#e6eaee'], d: ['#b9bac0', '#b9bac0'], T: ['#6c666c', '#8a8286'], t: ['#5f606e', '#5f606e'],
};
// dry places: sand between the houses, tired lawns
const DRY = { '.': ['#e0c896', '#dbc18c'], g: ['#b9bd78', '#b1b56f'], P: ['#ddceb0', '#d8c8a8'], I: ['#d2bf98', '#ccb88f'], p: ['#a9bb6c', '#a1b364'], F: ['#8fa35c', '#889b55'], a: ['#b3b568', '#a7a95d'] };
const LOOK = { t: ['#bd5f49', '#b5664c', '#c47a5b', '#a9604a', '#c98b69', '#a06a56', '#b98a72'], w: ['#f4f1ea', '#e9e6dd', '#dfe3e6', '#f7f4ee'], b: ['#d9b98a', '#cfa877', '#e2c79c', '#c9a06e'] };
const table = src => { const t = [new Uint32Array(256), new Uint32Array(256)]; for (let i = 0; i < 256; i++) { const c = src[String.fromCharCode(i)] || src['.']; t[0][i] = rgb(c[0]); t[1][i] = rgb(c[1]); } return t; };
const WALLS = {
  R: ['#f0d9a8', '#e9c48e', '#dfa98c', '#f3e6c8', '#d3d9b8', '#e8d0c0', '#dcc5a0', '#f2cdb2', '#e4b898', '#f6ecd6', '#cfc0a8', '#ecd9b8'], T: ['#f3efe5', '#e5e9eb', '#f1e5c6', '#dfe7dc', '#eedbca', '#d9e0e8', '#f4dcb8', '#e8d6d0', '#f7f3ea', '#dcd8c8'],
  C: ['#dfe3ea', '#cfd8e0', '#e9ddc6', '#cad7d9', '#dad0c4', '#eee9dd', '#d4c4b4', '#c4ccd8'], G: ['#9cc7d9', '#a9bddb', '#9fd0c8', '#b6c3d6', '#8fb8cf', '#c0cfd4'], I: ['#cbc1aa', '#babec6', '#cfbaa2', '#b4bcb8'], h: ['#f0e5cd', '#e6d5b4', '#d9a88a', '#efe9dc'], d: ['#f7ebd2', '#f4deba', '#eff1e6', '#ebd3bb', '#f3e4e0', '#e2e8da'], g: ['#c8bfae', '#b9b6b0', '#cdb79c'],
};
const ROOFS = { flat: ['#a9aeb9', '#bdb6a6', '#949ca6', '#cbc5b8', '#858b98', '#b3a593', '#c4c9cf', '#a0988c', '#9fa89f'], tile: ['#c4513c', '#b0563e', '#a8604a', '#8f5a4a', '#cb6c4a', '#727989', '#9c4a3a'] };

function palm(w, t) { const h = Math.round(w * 1.5), px = [], m = w >> 1, crown = Math.round(h * .3), dot = (x, y, c) => px.push(x - m, y - h + 1, rgb(c)); for (let y = crown; y < h; y++) dot(m, y, '#8a6a45'); for (let x = 0; x < w; x++) { const u = Math.abs(x - m) / m, y = Math.round(crown - Math.sin((1 - u) * 1.7) * crown * .75 + u * u * crown * .7); dot(x, y, t[2]); dot(x, y + 1, t[u > .55 ? 0 : 1]); if (x % 2 && u < .8) dot(x, y + 2, t[0]); } return { w, h, px }; }
/* Crowns of trees, drawn once for each size. */
function trees(size, winter, palms) {
  const tones = winter ? [['#7f958f', '#b9cbc9', '#ffffff'], ['#8b9f96', '#c6d5d2', '#ffffff'], ['#2b5a4c', '#5b8b7d', '#f2f8fa']] : [['#2f7a3d', '#4a9c4a', '#7ac05e'], ['#3e8542', '#5fae50', '#92ce66'], ['#23634a', '#368453', '#56a767']];
  return tones.map((t, kind) => [0, 1, 2].map(v => {
    if (palms && kind < 2 && v < 2) return palm(Math.max(5, Math.round(size * 1.15)), t);
    const w = Math.max(3, Math.round(size * (.8 + v * .2))), h = Math.round(w * (kind === 2 ? 1.6 : 1.25)), px = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x + .5) / w * 2 - 1, q = (y + .5) / h; let c = null;
      if (kind === 2) { const r = q * .95; if (Math.abs(u) < r && q < .92) c = u < -.15 * r - .05 ? t[q % .34 < .12 ? 2 : 1] : t[0]; }
      else { const a = (q - .44) / .44; if (u * u + a * a < 1) { const l = -u * .7 - a; c = t[l > .75 ? 2 : l > -.15 ? 1 : 0]; } }
      if (!c && q > .8 && Math.abs(u) < .34) c = '#6b4a35';
      if (c) px.push(x - (w >> 1), y - h + 1, rgb(c));
    }
    return { w, h, px };
  }));
}

function makeCity(d, x0, y0, n, winter, wide) {
  const S = wide / 2 / n, kz = S * UP / d.meters, kh = S * HILL / d.meters, M = d.pixels / d.tiles, W = wide, half = wide / 2, G = d.ground, MP = d.pixels;
  const look = d.look || '', tone = LOOK[look.match(/[twb]/)];
  // ---- the relief
  const R = d.relief, rs = R ? Math.round(Math.sqrt(R.length)) : 0, rt = d.tiles / (rs - 1); let low = Infinity; if (R) for (let y = y0 / rt | 0; y <= Math.min(rs - 1, Math.ceil((y0 + n) / rt)); y++) for (let x = x0 / rt | 0; x <= Math.min(rs - 1, Math.ceil((x0 + n) / rt)); x++) low = Math.min(low, R[y * rs + x]);
  const lift = R ? (u, v) => { const a = (u + x0) / rt, b = (v + y0) / rt, i = Math.max(0, Math.min(rs - 2, a | 0)), j = Math.max(0, Math.min(rs - 2, b | 0)), s = a - i, t = b - j, k = j * rs + i; return ((R[k] * (1 - s) + R[k + 1] * s) * (1 - t) + (R[k + rs] * (1 - s) + R[k + rs + 1] * s) * t - low) * .1 * kh; } : () => 0;
  // light from the left, by the rise of the ground over 2.4 tiles; `grade` turns that rise into metres on a metre
  const grade = 1 / (2.4 * kh * d.meters), unit = 16 / S * 1.1 / HILL, light = (du, dv) => Math.max(.62, Math.min(1.13, 1 - (du * -.022 + dv * .02) * unit));
  // ---- buildings in this square
  const list = []; let top = 40;
  d.buildings.forEach((b, id) => {
    const o = b[7][0]; let su = 0, sv = 0; if (!o) return; for (let i = 0; i < o.length; i += 2) { su += o[i]; sv += o[i + 1]; } const u = su / o.length * 2 / FINE - x0, v = sv / o.length * 2 / FINE - y0;
    if (u < 0 || v < 0 || u >= n || v >= n) return;
    const z = lift(u, v), h = b[1] * .1 * kz; top = Math.max(top, z + h + 14 - (u + v) * S / 2);
    list.push({ id, b, u, v, k: u + v, z, h, base: b[2] * .1 * kz, g: b[8] });
  });
  list.sort((a, b) => a.k - b.k);
  // what stands on something else comes after it
  const groups = new Map(); for (const o of list) if (o.g >= 0) (groups.get(o.g) || groups.set(o.g, []).get(o.g)).push(o);
  const bounds = o => { if (o.bb) return o.bb; let a = 1e9, b = -1e9, c = 1e9, e = -1e9; const r = o.b[7][0]; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); b = Math.max(b, r[i]); c = Math.min(c, r[i + 1]); e = Math.max(e, r[i + 1]); } return o.bb = [a, b, c, e]; };
  const over = (p, o) => p.h <= o.base + 2 * kz && p !== o || p.h < o.h && p.base <= o.base && (p.bb[1] - p.bb[0]) * (p.bb[3] - p.bb[2]) > (o.bb[1] - o.bb[0]) * (o.bb[3] - o.bb[2]);
  for (const l of groups.values()) { if (l.length < 2 || l.length > 600) continue; l.forEach(bounds); l.sort((a, b) => a.base - b.base || a.h - b.h); for (const o of l) for (const p of l) { const a = p.bb, b = o.bb; if (p !== o && a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3] && over(p, o)) o.k = Math.max(o.k, p.k + .0001); } }
  list.sort((a, b) => a.k - b.k);
  if (R) for (let i = 0; i <= 64; i++) for (const [u, v] of [[0, i / 64 * n], [i / 64 * n, 0], [i / 64 * n, i / 64 * n], [n / 2, i / 64 * n]]) top = Math.max(top, lift(u, v) + 8 - (u + v) * S / 2);
  // the parts of one building stand on one level; on a steep slope that level is high enough for the uphill side
  if (R) { const step = (o, f) => { const r = o.b[7][0]; for (let i = 0; i < r.length; i += 2) f(lift(r[i] / FINE - x0, r[i + 1] / FINE - y0)); }, level = l => { let sum = 0, k = 0, hi = -1e9, tall = 0; for (const o of l) { tall = Math.max(tall, o.h); if (l.length > 1 && o.base > 1) continue; step(o, z => { sum += z; k++; hi = Math.max(hi, z); }); } if (!k) return; const z = Math.max(sum / k, hi - tall * .55); for (const o of l) o.z = z; };
    const owned = new Set(); for (const l of groups.values()) { level(l); for (const o of l) owned.add(o); } for (const o of list) if (!owned.has(o)) level([o]); }
  // what the hills in front hide: for every line of sight the highest ground nearer to the viewer
  const N4 = 4 * n + 1; let hor = null; if (R) { hor = new Float32Array(N4 * N4).fill(1e9); let tall = 0; for (let i = 0; i < N4; i++) { const a = i / 2 - n, from = Math.abs(a); let best = 1e9; for (let j = Math.floor((2 * n - from) * 2); j >= from * 2; j--) { const t = j / 2, y = t * S / 2 - lift((t + a) / 2, (t - a) / 2); if (y < best) best = y; else tall = Math.max(tall, y - best); hor[i * N4 + j] = best; } } if (tall < 4) hor = null; }
  const hid = (u, v, up) => hor !== null && hor[Math.round((u - v + n) * 2) * N4 + Math.min(N4 - 1, Math.round((u + v + 1.5) * 2))] < (u + v) * S / 2 - lift(u, v) - up - 1;
  const homes = list.reduce((a, o) => a + (o.g < 0), 0); if (hor) { let j = 0; for (const o of list) if (!hid(o.u, o.v, o.h + 4)) list[j++] = o; list.length = j; }
  const oy = Math.ceil(Math.min(top, 2600)), H = Math.ceil(oy + n * S + 34);
  const c = { d, n, x0, y0, S, kz, kh, hor, homes, W, H, w: W, h: H, oy, lift, low: R ? low * .1 : 0, list, winter };
  c.P = (u, v) => [half + (u - v) * S, oy + (u + v) * S / 2 - lift(u, v)];

  // ---- shadows on the ground: outlines pushed to the right of the screen
  const sw = Math.ceil(n * M), sx0 = x0 * M | 0, sy0 = y0 * M | 0, shadow = new Uint8Array(sw * sw);
  const cuts = [];
  const spans = (rings, k, du, dv, f) => { let lo = 1e9, hi = -1e9; for (const r of rings) for (let i = 1; i < r.length; i += 2) { lo = Math.min(lo, r[i]); hi = Math.max(hi, r[i]); }
    for (let y = Math.floor(lo * k + dv); y <= hi * k + dv; y++) { const q = (y + .5 - dv) / k; cuts.length = 0; for (const r of rings) for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, a = r[i + 1], b = r[j + 1]; if (a <= q !== b <= q) cuts.push(r[i] + (r[j] - r[i]) * (q - a) / (b - a)); } cuts.sort((a, b) => a - b); for (let i = 0; i + 1 < cuts.length; i += 2) f(y, cuts[i] * k + du, cuts[i + 1] * k + du); } };
  for (const o of list) { if (o.base > 3) continue; const L = Math.min(60, (o.h / kz) * .5 / d.meters * M); for (let s = 0; s <= L; s += 1) spans(o.b[7], M / FINE, s - sx0, -s - sy0, (y, a, b) => { if (y < 0 || y >= sw) return; for (let x = Math.max(0, Math.round(a)); x < Math.min(sw, Math.round(b)); x++) shadow[y * sw + x] = 1; }); }

  // ---- the ground, column by column from the back to the front
  // up to three pictures at once: `bare` without streets, `plain` with them, `full` also with the shadows
  const paint = function* ({ bare, plain, full }) {
    const T = table(winter ? SNOW : look.includes('D') ? { ...GROUND, ...DRY } : GROUND), foam = rgb(winter ? '#d9ebf2' : '#a9dcef'), bank = rgb(winter ? '#5b8ca8' : '#2f76a6'), edge = [rgb('#8a5f43'), rgb('#6b4735')], pace = .9 / S;
    const road = new Uint8Array(256); for (const L of [49, 50, 51, 107, 100, 84, 116, 121]) road[L] = 1; const soft = new Uint8Array(256); for (const L of 'F.gpmafs') soft[L.charCodeAt(0)] = 1; const stone = (winter ? ['#a7afb8', '#c3cad2', '#8d97a3'] : look.includes('D') ? ['#c9a878', '#b8946a', '#d6ba8c'] : ['#c4bfb2', '#b0aa9d', '#d6d1c3']).map(rgb);
    // slope and light change slowly: once for each sixth of a tile
    const Q = 6 * n + 6, steep = new Float32Array(R ? Q * Q : 0).fill(-1), shine = new Float32Array(R ? Q * Q : 0);
    for (let x = 0; x < W; x++) {
      if (!(x & 15)) yield; const a = (x + .5 - half) / S, from = Math.abs(a), end = 2 * n - from; let last = -1;
      for (let t = from; t < end; t += pace) {
        const u = (t + a) / 2, v = (t - a) / 2, y = Math.round(oy + t * S / 2 - lift(u, v));
        // the next sample would paint over a sample that stays in the same row
        if (y === last && t + pace < end) continue; if (last < 0) last = y;
        const mx = Math.min(MP - 1, (u + x0) * M | 0), my = Math.min(MP - 1, (v + y0) * M | 0), L = G[my * MP + mx], r = hash(mx * 7919 + my * 104729 | 0), t7 = T[r % 7 < 2 ? 1 : 0]; let col = t7[L];
        if (L === 119) { const b1 = G[Math.max(0, my - 2) * MP + mx], b2 = G[my * MP + Math.max(0, mx - 2)]; if (b1 !== 119 || b2 !== 119) col = bank; else if (G[Math.max(0, my - 5) * MP + mx] !== 119 && r % 3) col = foam; else if ((mx + my * 3 + (hash(my) % 40)) % 47 < 4 && hash(my >> 1) % 3 === 0) col = foam; }
        else if (L === 70 && r % 5 === 0) col = mul(col, .92); else if (L === 97 && (mx + my >> 2) % 3 === 0) col = mul(col, .9); else if (L === 115 && (mx >> 3) % 2) col = mul(col, 1.05); else if (L === 75 && (mx + my) % 9 === 0) col = mul(col, 1.12);
        let k = 0; if (R && L !== 119) { const q = (v * 6 | 0) * Q + (u * 6 | 0); let g = steep[q]; if (g < 0) { const du = lift(u + 1.2, v) - lift(u - 1.2, v), dv = lift(u, v + 1.2) - lift(u, v - 1.2); g = steep[q] = Math.hypot(du, dv) * grade; shine[q] = light(du, dv); } k = shine[q];
          // where it is too steep for soil, the rock shows
          if (g > .62 && soft[L]) { const f = Math.min(1, (g - .62) / .3) * (.55 + .45 * (hash((mx >> 2) * 31 + (my + mx * 2 >> 3) * 977) % 7 / 6)); col = mix(col, stone[hash(mx * 13 + (y >> 2) * 71) % 3], f); k += (Math.max(k, .5 + k * .5) - k) * f; }
          col = mul(col, k); }
        const lo = Math.max(0, Math.min(last, y)), hi = Math.min(H - 1, Math.max(last, y));
        if (bare) { let c0 = col; if (road[L]) { c0 = t7[103]; if (k) c0 = mul(c0, k); } for (let q = lo; q <= hi; q++) bare[q * W + x] = c0; }
        if (plain) for (let q = lo; q <= hi; q++) plain[q * W + x] = col;
        if (full) { if (shadow[Math.min(sw - 1, v * M | 0) * sw + Math.min(sw - 1, u * M | 0)]) col = mix(mul(col, .62), 0xff5a3a3a, .12); for (let q = lo; q <= hi; q++) full[q * W + x] = col; }
        last = y;
      }
      const e = edge[a < 0 ? 0 : 1], bottom = Math.min(H, oy + end * S / 2 + 22 | 0); for (let q = Math.max(0, last + 1); q < bottom; q++) { const col = q % 7 === 0 && hash(x * 31 + q) % 5 === 0 ? mul(e, .85) : e, i = q * W + x; if (bare) bare[i] = col; if (plain) plain[i] = col; if (full) full[i] = col; }
    }
  };

  // ---- one building into a picture B = { px, own, lit, w, h } whose corner is at (dx, dy)
  const SHOP = rgb('#f0c878'), lamp = [rgb('#ffd774'), rgb('#ffc04d'), rgb('#ffe9a8')];
  const house = (B, o, dx, dy) => {
    const b = o.b, kind = b[0], rnd = hash((o.g >= 0 ? o.g + 5000 : o.id) * 97 + 13), form = b[3] % 10, given = (b[3] / 10 | 0) % 1000 * kz, sight = kind === 'm' || kind === 'a' || kind === 'x' || kind === 'p', tall = b[1] * .1, meters = d.meters, rings = b[7], z = o.z, h = Math.max(2, o.h), base = o.base;
    const warm = b[5] && parseInt(b[5].slice(0, 2), 16) > parseInt(b[5].slice(4), 16) + 7, set = kind === 'R' ? tall > 21 ? 'T' : 'R' : kind === 'C' && tall > 38 && !warm ? 'G' : sight ? 'h' : kind; let wall = rgb(b[5] && '#' + b[5].replace('#', '') || tone && tone !== LOOK.t && tall < 30 && LOOK[tone === LOOK.w ? 'w' : 'b'][rnd % 4] || WALLS[set][rnd % WALLS[set].length]);
    const pitched = form > 0; let roof; if (b[4]) { let v = hex('#' + b[4]); const m = (v[0] + v[1] + v[2]) / 3; if (form === 3 && Math.max(...v) - Math.min(...v) < 14 && m > 140 && m < 190) v = v.map(x => x * .5); v = v.map(x => { const q = 255 * Math.pow(Math.max(0, m + (x - m) * 1.45) / 255, .78); return Math.min(255, Math.round(q / 14) * 14); }); roof = rgb(v); } else if (form === 6 && (sight || kind === 'h')) roof = rgb(['#3f8f6a', '#c8553f', '#4a7db8', '#dba83c', '#3f9a94'][hash(o.id * 31 + 7) % 5]); else if (form === 4 && (sight || kind === 'h')) roof = rgb(['#8b99aa', '#96a5a4', '#97a3ae'][rnd % 3]); else if (sight) roof = mul(wall, 1.04); else if (tone && tall < 26 && kind !== 'g' && rnd % 6) roof = rgb(tone[(rnd >>> 8) % tone.length]); else roof = rgb(ROOFS[pitched ? 'tile' : 'flat'][(rnd >>> 8) % (pitched ? 7 : 9)]);
    if (sight || kind === 'h') { const pale = c => (c >> 16 & 255) + (c >> 8 & 255) + (c & 255) > 705 ? rgb('#ece6da') : c; wall = pale(wall); roof = pale(roof); } if (winter && set !== 'G') roof = mix(roof, rgb('#f3f7fa'), .82);
    const own = o.id + 1, BW = B.w, BH = B.h, dep = B.dep; const put = (x, y, col, light, at) => { x -= dx; y -= dy; if (x < 0 || y < 0 || x >= BW || y >= BH) return; const i = y * BW + x; if (dep) { if (at + z < dep[i] + (B.own[i] === own ? -1 : 2)) return; dep[i] = at + z; } B.px[i] = col; if (B.own) B.own[i] = own; B.lit[i] = light || 0; };
    const X = (u, v) => half + (u - v) * S, Y = (u, v) => oy + (u + v) * S / 2 - z;
    const inside = (u, v) => { let q = false; for (const r of rings) for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, a = r[i + 1], e = r[j + 1]; if (a <= v !== e <= v && u < r[i] + (r[j] - r[i]) * (v - a) / (e - a)) q = !q; } return q; };
    // the main direction of the outline, for pitched roofs
    let rh = 0, box = null; if (form === 1 || form === 2 || form === 5) { const r = rings[0]; let best = 0, ax = 1, ay = 0; for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, p = r[j] - r[i], q = r[j + 1] - r[i + 1], l = Math.hypot(p, q); if (l > best) { best = l; ax = p / l; ay = q / l; } }
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, ar = 0; for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, p = r[i] * ax + r[i + 1] * ay, q = -r[i] * ay + r[i + 1] * ax; a0 = Math.min(a0, p); a1 = Math.max(a1, p); b0 = Math.min(b0, q); b1 = Math.max(b1, q); ar += r[i] * r[j + 1] - r[j] * r[i + 1]; }
      const width = Math.min(a1 - a0, b1 - b0) / FINE * meters; if (form === 5 || Math.abs(ar) / 2 > .72 * (a1 - a0) * (b1 - b0) && rings.length === 1) { box = { ax, ay, a0, a1, b0, b1 }; rh = given || Math.min(width * (form === 5 ? .5 : .42), form === 5 ? 30 : kind === 'h' ? 9 : 5) * kz; if (a1 - a0 < b1 - b0) box = { ax: -ay, ay: ax, a0: b0, a1: b1, b0: -a1, b1: -a0 }; } }
    let ground0 = 0; for (let r = rings[0], i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0; ground0 += r[i] * r[j + 1] - r[j] * r[i + 1]; } const side = Math.sqrt(Math.abs(ground0) / 2) / FINE * meters, whole = form === 3 && base < 1 && side > tall && (given ? given > h * .95 : side > 90); // a pyramid that stands on the ground
    if (whole) { rh = h - base; if (look.includes('D')) roof = rgb('#d8b878'); } else if (form === 3 || form === 4 || form === 6) rh = Math.max(2, given || Math.min(h * .75, form === 3 ? (side > 16 ? side * .4 : 40) * kz : side * .56 * kz)); else if (form >= 7) rh = given;
    const eave = whole ? base + 1 : Math.max(base + 1.5, h - (rh ? given ? Math.min(rh, h) : Math.min(rh, h * .55) : 0)), wallH = Math.max(1, Math.round(eave));
    // a slope: its height above the lower edge at any point
    let slope = null; if (form === 7) { const a = (b[3] / 10000 | 0) * Math.PI / 18, ca = -Math.cos(a), sa = -Math.sin(a); let lo = 1e9, hi = -1e9; const r = rings[0]; for (let i = 0; i < r.length; i += 2) { const q = r[i] * ca + r[i + 1] * sa; lo = Math.min(lo, q); hi = Math.max(hi, q); } rh = h - eave; const k = rh / Math.max(1, hi - lo); slope = (u, v) => Math.max(0, (u * ca + v * sa - lo) * k); slope.li = 1 + .16 * -sa + .2 * ca; }
    // a flat face in space, corner by corner [x, y, height]: how far away it is at every pixel
    const facing = p => { const [A, C] = p; let D = p[2], q = 0; for (const e of p) { const w = Math.abs((C[0] - A[0]) * (e[1] - A[1]) - (C[1] - A[1]) * (e[0] - A[0])); if (w > q) { q = w; D = e; } } const n = (C[0] - A[0]) * (D[1] - A[1]) - (C[1] - A[1]) * (D[0] - A[0]); if (Math.abs(n) < .5) return () => A[1] + A[2]; const a = A[1] + A[2], c1 = C[1] + C[2] - a, d1 = D[1] + D[2] - a, kx = (c1 * (D[1] - A[1]) - d1 * (C[1] - A[1])) / n, ky = (d1 * (C[0] - A[0]) - c1 * (D[0] - A[0])) / n; return (x, y) => a + (x - A[0]) * kx + (y - A[1]) * ky; };
    // steel crosses, and rows of arches
    const steel = kind === 'x', cell = Math.max(5, Math.min(12, Math.round(9 * kz))), storey = Math.max(6, 11 * kz), step = Math.max(5, 7.5 * kz), openArch = (s, y, len) => { const n = Math.max(1, Math.round(len / step)), t = (s / len * n % 1 - .5) * 2, k = y / storey % 1; return k > .1 && k < .8 && Math.abs(t) < .56 * (k < .5 ? 1 : Math.sqrt(Math.max(0, 1 - ((k - .5) / .3) ** 2))); };
    // walls that look at us
    const edges = []; for (const r of rings) for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0; let p = [r[i], r[i + 1]], q = [r[j], r[j + 1]]; const mu = (p[0] + q[0]) / 2, mv = (p[1] + q[1]) / 2, dx1 = q[0] - p[0], dy1 = q[1] - p[1]; if (Math.abs(dx1 - dy1) < 1) continue; if (inside(mu + 1.1, mv + 1.1)) continue; edges.push([mu + mv, p, q, Math.abs(dy1) / (Math.abs(dx1) + Math.abs(dy1)), dx1 * dy1 < 0]); }
    edges.sort((a, b) => a[0] - b[0]);
    const fp = Math.max(2.7, 3.2 * kz * (3.2 * kz < 1.8 ? 2 : 1)), glass = set === 'G', shop = kind === 'C' || kind === 'R' && tall > 12 && rnd % 3 === 0, pane = rgb(glass ? '#6fa6c4' : '#56688c'), paneD = rgb(glass ? '#4c7f9e' : '#3d4866');
    for (const [, p, q, east, same] of edges) {
      const u0 = p[0] / FINE - x0, v0 = p[1] / FINE - y0, u1 = q[0] / FINE - x0, v1 = q[1] / FINE - y0; let xa = X(u0, v0), ya = Y(u0, v0), xb = X(u1, v1), yb = Y(u1, v1), sa = slope ? slope(p[0], p[1]) : 0, sb = slope ? slope(q[0], q[1]) : 0; if (xa > xb) [xa, ya, xb, yb, sa, sb] = [xb, yb, xa, ya, sb, sa];
      // the side to the left is in the sun; walls across the view get something between
      const light = same ? .86 + .16 * (1 - east) : 1.03 - .31 * east, W0 = mul(wall, light), W1 = mul(wall, light * .86), Wt = mul(wall, light * 1.12), shopC = mul(SHOP, light), W62 = mul(W0, .62), W46 = mul(W0, .46), W38 = mul(W0, .38), W70 = mul(W0, .7), len = Math.hypot(u1 - u0, v1 - v0) * S * 1.1, x1 = Math.round(xa), x2 = Math.round(xb), bay = glass ? 4 : 3.4;
      // the wall reaches down to the ground, which may lie below or above the level of the building
      const g0 = R && base < 2 ? lift(u0, v0) - z : base, g1 = R && base < 2 ? lift(u1, v1) - z : base, ga = X(u0, v0) > X(u1, v1) ? g1 : g0, gb = ga === g1 ? g0 : g1;
      for (let x = x1; x < x2; x++) { const t = (x + .5 - xa) / (xb - xa), f = Math.round(ya + (yb - ya) * t), s = t * len, zf = f + z - 2, wallT = slope ? Math.round(wallH + sa + (sb - sa) * t) : wallH, win = !sight && kind !== 'g' && kind !== 'h' && kind !== 'I' && len > 5 && s > 1 && s < len - 1 && (glass ? s % bay > .9 : s % bay > 1.6);
        for (let y = Math.min(wallH - 1, Math.round(ga + (gb - ga) * t)); y < wallT; y++) { if (dep) { const i = (f - 1 - y - dy) * BW + x - dx; if (dep[i] > zf && B.own[i] !== own) continue; } if (y < 0) { put(x, f - 1 - y, W1, 0, f); continue; } const fl = y / fp, k = fl % 1; let col = y === wallT - 1 && !glass ? Wt : x === x1 && len > 6 ? W1 : W0, li = 0;
          if (win && k > .3 && (k < .85 || glass && k < .95) && y < wallH - 1 && y > 0) { const low1 = shop && fl < 1; col = low1 ? shopC : light > .9 ? pane : paneD; if (hash(own * 31 + (s / bay | 0) * 7 + (fl | 0) * 101 + (p[0] | 0)) % 100 < (kind === 'C' ? 38 : 46)) li = lamp[hash(own + (fl | 0)) % 3]; }
          else if (steel) { const a = (x + y) % cell, e = (x - y + 9999 * cell) % cell; if (a > 1 && e > 1 && y < wallT - 1) { col = W62; if (hash(own + (x >> 2) * 7 + (y >> 2)) % 9 === 0) li = lamp[1]; } }
          else if (kind === 'p' && len > 14 * kz && wallT - base > 17 * kz && base < 1 && y > 1) { // a great portal between smaller ones
            const t = Math.abs(s / len - .5) * len, up = (y - 1) / (wallT - base), arch = (t, w, a, b) => { const k = (up - a) / (b - a); return k > 0 && k < 1 && t < w * (k < .62 ? 1 : 1 - ((k - .62) / .38) ** 1.6); }, side = Math.abs(t - len * .34), hole = arch(t, len * .16, 0, .8);
            if (hole || arch(side, len * .075, .04, .38) || arch(side, len * .075, .48, .82)) { col = hole && t < len * .07 && up < .3 ? W38 : W70; if (hole && t < len * .07 && up < .3) li = lamp[1]; } }
          else if (kind === 'a' && len > 3 && y < wallT - 2 && openArch(s, y, len)) { col = W46; if (hash(own + (y / storey | 0) * 13 + (s / step | 0)) % 3) li = lamp[1]; }
          else if (kind === 'h' && len > 8 && s % 7 > 4 && y > wallH * .25 && y < wallH * .8) { col = mul(pane, .9); li = hash(own + (s / 7 | 0)) % 3 ? lamp[1] : 0; }
          put(x, f - 1 - y, col, li, f); } }
    }
    // the roof
    const flat = (scale, up, f, away) => { let cu = 0, cv = 0; const r0 = rings[0]; for (let i = 0; i < r0.length; i += 2) { cu += r0[i]; cv += r0[i + 1]; } cu /= r0.length / 2; cv /= r0.length / 2; const pr = rings.map(r => { const o2 = []; for (let i = 0; i < r.length; i += 2) { const q = away ? away(r[i], r[i + 1], scale) : null, u = (q ? q[0] : cu + (r[i] - cu) * scale) / FINE - x0, v = (q ? q[1] : cv + (r[i + 1] - cv) * scale) / FINE - y0; o2.push(X(u, v), Y(u, v) - up); } return o2; }); spans(pr, 1, 0, 0, (y, a, e) => { const x1 = Math.round(a), x2 = Math.round(e); for (let x = x1; x < Math.max(x2, x1 + (scale < .3 ? 1 : 0)); x++) f(x, y, x === x1, x === x2 - 1); }); };
    if (slope) { // one leaning face, unless it looks away
      const p = rings[0], pts = []; for (let i = 0; i < p.length; i += 2) { const u = p[i] / FINE - x0, v = p[i + 1] / FINE - y0, up = wallH + slope(p[i], p[i + 1]); pts.push([X(u, v), Y(u, v) - up, up]); }
      const far = facing(pts), c0 = mul(roof, Math.max(.6, Math.min(1.2, slope.li))), c1 = mul(c0, .7); spans([pts.flatMap(q => [q[0], q[1]])], 1, 0, 0, (y, a, e) => { for (let x = Math.round(a); x < Math.round(e); x++) put(x, y, steel && (x + y) % cell > 1 && (x - y + 9999 * cell) % cell > 1 ? c1 : c0, 0, far(x, y)); });
    } else if (!rh || !box && (form < 3 || form === 5)) {
      const rim = mul(roof, 1.16), dark = mul(roof, .82), speck = mul(roof, .95); flat(1, wallH, (x, y, l, r) => put(x, y, l ? rim : r ? dark : (x * 5 + y * 3) % 23 === 0 ? speck : roof, 0, y + wallH));
      // a second, lower step: lift shafts and machines on large flat roofs
      const o0 = rings[0]; let ar = 0; for (let i = 0; i < o0.length; i += 2) { const j = i + 2 < o0.length ? i + 2 : 0; ar += o0[i] * o0[j + 1] - o0[j] * o0[i + 1]; } const size = Math.abs(ar) / 2 / FINE / FINE * meters * meters;
      if (size > 260 && kind !== 'g' && kind !== 'h' && !sight) { const cnt = Math.min(5, 1 + size / 900 | 0); for (let q = 0; q < cnt; q++) { const r = hash(own * 17 + q * 71), i = (r % (o0.length / 2)) * 2, j = ((r >>> 5) % (o0.length / 2)) * 2, t = .35 + (r >>> 9) % 30 / 100, mu = o0[i] * t + o0[j] * (1 - t), mv = o0[i + 1] * t + o0[j + 1] * (1 - t), m = 2.6 / meters * FINE; if (![[m, m], [-m, m], [m, -m], [-m, -m]].every(([a, e]) => inside(mu + a, mv + e))) continue; const cx = Math.round(X(mu / FINE - x0, mv / FINE - y0)), cy = Math.round(Y(mu / FINE - x0, mv / FINE - y0) - wallH), w = Math.max(2, 2.2 / meters * S * 1.6 | 0); for (let a = -w; a < w; a++) for (let e = 0; e < 3; e++) put(cx + a, cy - e, a < 0 ? mul(roof, .92) : mul(roof, .7), 0, cy + wallH); for (let a = -w; a < w; a++) put(cx + a, cy - 3, mul(roof, 1.2), 0, cy + wallH); } }
    } else if (form === 8) { // a sail: it rises from its foot to a pointed mouth
      const w = (b[3] / 10000 | 0) * Math.PI / 18, ca = Math.cos(w), sa = Math.sin(w); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; const r = rings[0]; for (let i = 0; i < r.length; i += 2) { const p = r[i] * ca + r[i + 1] * sa, q = -r[i] * sa + r[i + 1] * ca; a0 = Math.min(a0, p); a1 = Math.max(a1, p); b0 = Math.min(b0, q); b1 = Math.max(b1, q); }
      const at = (p, q, up) => { const u = (p * ca - q * sa) / FINE - x0, v = (p * sa + q * ca) / FINE - y0; return [X(u, v), Y(u, v) - up]; }, steps = Math.max(2, Math.round(rh)), mid = (b0 + b1) / 2, hw = (b1 - b0) / 2, len = a1 - a0, L = [1.04, .9, .96, .82].map(k => mul(roof, k)), open = ca + sa > .1, pane1 = rgb('#54708c'), pane2 = rgb('#7f97a8');
      for (let q = 0; q <= steps; q++) { const t = q / steps, up = wallH + q, k = 1 - t ** 1.7, foot = a0 + len * t ** 1.7, mouth = a1 + len * .16 * t, F = at(foot, mid, up), M1 = at(mouth, mid, up), rib = q % 7 === 6 ? 2 : 0, sx = M1[0] - F[0], sy = M1[1] - F[1], flip = sx - sy * 2 > 0 ? 1 : -1;
        const ring = [at(foot, mid - hw * k * .3, up), at(foot + (mouth - foot) * .5, mid - hw * k * .82, up), at(mouth, mid - hw * k, up), at(mouth, mid + hw * k, up), at(foot + (mouth - foot) * .5, mid + hw * k * .82, up), at(foot, mid + hw * k * .3, up)].flat();
        spans([ring], 1, 0, 0, (y, a, e) => { for (let x = Math.round(a), x2 = Math.max(x + 1, Math.round(e)); x < x2; x++) put(x, y, L[rib + (((y - F[1]) * sx - (x - F[0]) * sy) * flip > 0 ? 1 : 0)], 0, y + up); });
        if (open && t < .86) { let A = at(mouth, mid - hw * k * .86, up), C = at(mouth, mid + hw * k * .86, up); if (A[0] > C[0]) [A, C] = [C, A]; for (let x = Math.round(A[0]); x < C[0]; x++) { const y = Math.round(A[1] + (C[1] - A[1]) * (x - A[0]) / (C[0] - A[0])); put(x, y, (x & 3) && q % 5 ? pane1 : pane2, hash(own + x * 3 + (q >> 2)) % 3 ? lamp[0] : 0, y + up + 1); } } }
    } else if (box && form === 5) { // a vault, and the pointed shells of an opera house
      const { ax, ay, b0, b1, a0, a1 } = box, bm = (b0 + b1) / 2, am = (a0 + a1) / 2, tent = rh > (b1 - b0) / FINE * S * .8, steps = Math.max(2, Math.round(rh)), sun = -ay - ax * .3 > 0 ? 1 : -1;
      const near = (u, v, sc) => { const q = -u * ay + v * ax, p = u * ax + v * ay, n = bm + (q - bm) * sc, m = tent ? am + (p - am) * (.35 + .65 * sc) : p; return [m * ax - n * ay, m * ay + n * ax]; };
      const mid = X((am * ax - bm * ay) / FINE - x0, (am * ay + bm * ax) / FINE - y0), slant = ((ax + ay) * S / 2) / ((ax - ay) * S || 1e-6), my = Y((am * ax - bm * ay) / FINE - x0, (am * ay + bm * ax) / FINE - y0); const L = (tent ? [1, .9, .74] : [1.12, .98, .8]).map(k => mul(roof, k));
      for (let q = 0; q <= steps; q++) { const t = q / steps, sc = tent ? 1 - Math.pow(t, 1.35) : Math.sqrt(Math.max(0, 1 - t * t)); flat(Math.max(.03, sc), wallH + q, (x, y) => { const front = y + wallH + q - my - (x - mid) * Math.max(-3, Math.min(3, slant)); put(x, y, L[tent ? q % 6 === 5 ? 1 : front < 0 ? 0 : 2 : front < 0 ? 0 : t > .6 ? 1 : 2], 0, y + wallH + q); }, near); }
    } else if (box) {
      const hip = form === 2, { ax, ay, a0, a1, b0, b1 } = box, g2 = (p, q, up) => { const u = (p * ax - q * ay) / FINE - x0, v = (p * ay + q * ax) / FINE - y0; return [X(u, v), Y(u, v) - up, up]; }, bm = (b0 + b1) / 2, inset = hip ? Math.min((b1 - b0) / 2, (a1 - a0) / 2 - 1) : 0, top = wallH + rh;
      const A = g2(a0, b0, wallH), Bq = g2(a1, b0, wallH), Cq = g2(a1, b1, wallH), Dq = g2(a0, b1, wallH), r1 = g2(a0 + inset, bm, top), r2 = g2(a1 - inset, bm, top);
      const faces = [[[A, Bq, r2, r1], ay, -ax], [[Dq, Cq, r2, r1], -ay, ax], [[A, Dq, r1], -ax, -ay], [[Bq, Cq, r2], ax, ay]].map(([p, nu, nv]) => ({ p, nu, nv, k: nu + nv })).sort((a, e) => a.k - e.k);
      for (const f of faces) { const end = f.p.length === 3, li = .98 + .16 * f.nv - .2 * f.nu, base2 = end && !hip ? mul(wall, .9 + .12 * f.nv - .2 * f.nu) : mul(roof, li); const far = facing(f.p), base3 = (end && !hip) ? base2 : mul(base2, .95); spans([f.p.flatMap(q => [q[0], q[1]])], 1, 0, 0, (y, a, e) => { const col = y & 1 ? base2 : base3; for (let x = Math.round(a); x < Math.round(e); x++) put(x, y, col, 0, far(x, y)); }); }
      const N0 = Math.max(1, Math.abs(r2[0] - r1[0])); for (let i = 0; i <= N0; i++) { const y = Math.round(r1[1] + (r2[1] - r1[1]) * i / N0); put(Math.round(r1[0] + (r2[0] - r1[0]) * i / N0), y - 1, mul(roof, 1.22), 0, y + top + 1); }
      if (kind !== 'h' && rnd % 2) { const c0 = g2(a0 + (a1 - a0) * .7, bm + (b1 - b0) * .12, top); for (let e = 0; e < 3; e++) { put(Math.round(c0[0]), Math.round(c0[1]) - e, rgb('#a0594a'), 0, c0[1] + top + 1); put(Math.round(c0[0]) + 1, Math.round(c0[1]) - e, rgb('#7c4238'), 0, c0[1] + top + 1); } }
      if (kind === 'h') { const q = g2(a0 + (b1 - b0) * .35, bm, wallH), w = Math.max(2, Math.round((b1 - b0) / FINE * S * .3)), hh = Math.round(Math.max(12 * kz, wallH * .9)); for (let y = 0; y < hh; y++) for (let x = -w; x < w; x++) put(Math.round(q[0]) + x, Math.round(q[1]) - y, mul(wall, x < 0 ? 1.04 : .76), 0, q[1] + wallH + w); const sp = Math.round(w * 3); for (let y = 0; y < sp; y++) { const e = Math.max(1, Math.round((w + 1) * (1 - y / sp))); for (let x = -e; x < e; x++) put(Math.round(q[0]) + x, Math.round(q[1]) - hh - y, mul(rgb(winter ? '#cfe0dc' : '#5f9a88'), x < 0 ? 1.1 : .75), 0, q[1] + wallH + w); } }
    } else { // cones, domes and onions, layer by layer, lit from the left
      const steps = Math.max(2, Math.round(rh)); let xl = 1e9, xr = -1e9; const r = rings[0]; for (let i = 0; i < r.length; i += 2) { const x = X(r[i] / FINE - x0, r[i + 1] / FINE - y0); xl = Math.min(xl, x); xr = Math.max(xr, x); } const cx = (xl + xr) / 2, wide1 = Math.max(1, (xr - xl) / 2);
      const L = form === 3 ? [mul(roof, 1.08), mul(roof, .7)] : [1.02, 1.16, 1.06, .94, .82, .7].map(k => mul(roof, k)), N = L.length;
      const size = t => form === 3 ? 1 - t : form === 6 ? t < .5 ? .84 + .16 * Math.sin(t / .5 * Math.PI) : .84 * Math.pow(1 - (t - .5) / .5, 1.5) : Math.sqrt(Math.max(0, 1 - t * t));
      for (let q = 0; q <= steps; q++) { const sc = Math.max(.02, size(q / steps)), w = wide1 * sc; flat(sc, wallH + q, (x, y) => put(x, y, L[Math.max(0, Math.min(N - 1, ((x + .5 - cx) / w + 1) / 2 * N | 0))], 0, y + wallH + q)); }
      if (form !== 3 && wide1 > 5) for (let y = 0, e = Math.max(3, Math.round(wide1 * .3)); y < e; y++) put(Math.round(cx), Math.round(oy + (o.u + o.v) * S / 2 - z - wallH - steps - y), mul(roof, .8), 0, oy + (o.u + o.v) * S / 2 - z); // the finial
    }
  };

  // ---- trees in this square
  // crowns take the light of their slope
  const lit = new Map(), tones = (a, q) => { if (q === 3) return a; let l = lit.get(a); if (!l) lit.set(a, l = []); return l[q] = l[q] || { w: a.w, h: a.h, px: a.px.map((p, i) => i % 3 === 2 ? mul(p, [.66, .78, .9, 1, 1.09, 1.18][q]) : p) }; };
  const crown = trees(6.6 / d.meters * S * 1.25, winter, look.includes('P')), T = []; for (let i = 0; i < d.trees.length; i += 3) { const u = d.trees[i] / FINE - x0, v = d.trees[i + 1] / FINE - y0; if (u > 0 && v > 0 && u < n && v < n) { if (hid(u, v, 10)) continue; let a = crown[d.trees[i + 2]][hash(i) % 3]; if (hor) { const k = light(lift(u + 1.2, v) - lift(u - 1.2, v), lift(u, v + 1.2) - lift(u, v - 1.2)); a = tones(a, k > .97 && k < 1.05 ? 3 : k < .72 ? 0 : k < .84 ? 1 : k <= .97 ? 2 : k < 1.14 ? 4 : 5); } T.push({ u, v, k: u + v, a }); } } T.sort((a, b) => a.k - b.k); c.trees = T;
  const tree = (B, o, mark) => { const [x, y] = c.P(o.u, o.v), X = Math.round(x), Y = Math.round(y), p = o.a.px, at = oy + (o.u + o.v) * S / 2; for (let i = 0; i < p.length; i += 3) { const j = (Y + p[i + 1]) * W + X + p[i]; if (j < 0 || j >= B.px.length) continue; if (B.dep) { if (at < B.dep[j] + (B.own[j] === 65535 ? 0 : 1)) continue; B.dep[j] = at; } B.px[j] = p[i + 2]; B.lit[j] = 0; if (mark) B.own[j] = 65535; } if (mark) { const w = o.a.w; for (let q = 0; q < w; q++) { const j = Y * W + X + q; if (j > 0 && j < B.px.length && !B.own[j] && B.px[j]) B.px[j] = mul(B.px[j], .74); } } };

  // the box of a building on the picture, and the building alone in a buffer of that size
  c.box = o => { const r = o.b[7][0]; let xa = 1e9, xb = -1e9, ya = 1e9, yb = -1e9; for (let i = 0; i < r.length; i += 2) { const u = r[i] / FINE - x0, v = r[i + 1] / FINE - y0, x = half + (u - v) * S, y = oy + (u + v) * S / 2 - o.z; xa = Math.min(xa, x); xb = Math.max(xb, x); ya = Math.min(ya, y); yb = Math.max(yb, y + (R ? Math.max(0, o.z - lift(u, v)) : 0)); } xa = Math.floor(xa) - 4; ya = Math.floor(ya - o.h - 16 - (o.b[0] === 'h' ? 30 : 0)); return { x: xa, y: ya, w: Math.ceil(xb) + 4 - xa, h: Math.ceil(yb) + 1 - ya }; };
  c.sprite = (o, a) => { const B = { px: new Uint32Array(a.w * a.h), lit: new Uint32Array(a.w * a.h), w: a.w, h: a.h }; house(B, o, a.x, a.y); return B.px; };
  c.crowns = [...crown.flat(), ...[...lit.values()].flat().filter(Boolean)];
  c.wood = () => { const B = { px: new Uint32Array(W * H), lit: new Uint32Array(W * H) }; for (const o of T) tree(B, o, false); return B.px; };
  // the nearest first: what they hide needs no drawing
  // everything at once: the picture, the windows for the night, and the owner of every pixel
  c.finish = (say = () => {}, layers = false) => { const B = { px: new Uint32Array(W * H), lit: new Uint32Array(W * H), own: new Uint16Array(W * H), dep: new Int16Array(W * H), w: W, h: H }; let k = 0; if (layers) { B.bare = new Uint32Array(W * H); B.plain = new Uint32Array(W * H); } for (const _ of paint({ bare: B.bare, plain: B.plain, full: B.px })) if (!(k++ & 15)) say(k * 16 / W * .6); let j = T.length - 1; k = 0; for (let i = list.length - 1; i >= 0; i--) { const o = list[i]; if (!(k++ & 511)) say(.6 + .4 * k / list.length); while (j >= 0 && T[j].k > o.k) tree(B, T[j--], true); house(B, o, 0, 0); } while (j >= 0) tree(B, T[j--], true); return B; };
  // cars know the streets
  c.lines = d.lines.map(l => { const p = [], q = l[2]; for (let i = 0; i < q.length; i += 2) p.push([q[i] / FINE - x0, q[i + 1] / FINE - y0]); return { one: l[1], p, k: l[0] }; }).filter(l => l.p.some(([u, v]) => u > 0 && v > 0 && u < n && v < n));
  return c;
}
// the height of the ground on the screen, from the grid of the relief
function lifter(R, tiles, x0, y0, low, kh) { if (!R) return () => 0; const rs = Math.round(Math.sqrt(R.length)), rt = tiles / (rs - 1); return (u, v) => { const a = (u + x0) / rt, b = (v + y0) / rt, i = Math.max(0, Math.min(rs - 2, a | 0)), j = Math.max(0, Math.min(rs - 2, b | 0)), s = a - i, t = b - j, k = j * rs + i; return ((R[k] * (1 - s) + R[k + 1] * s) * (1 - t) + (R[k + rs] * (1 - s) + R[k + rs + 1] * s) * t - low) * .1 * kh; }; }

/* ---------- the workshop: everything slow, in a thread of its own ---------- */
const picture = (px, w, h) => createImageBitmap(new ImageData(new Uint8ClampedArray(px.buffer), w, h));
// half the size, for the view from afar; lights stay bright
function half(px, w, h, lights) {
  const W = w >> 1, H = h >> 1, o = new Uint32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * 2 * w + x * 2, a = px[i], b = px[i + 1], c = px[i + w], d = px[i + w + 1], n = (a >>> 31) + (b >>> 31) + (c >>> 31) + (d >>> 31); if (!n) continue;
    if (n === 4) { o[y * W + x] = (0xff000000 | (((a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff)) >>> 2) & 0xff00ff | (((a & 0xff00) + (b & 0xff00) + (c & 0xff00) + (d & 0xff00)) >>> 2) & 0xff00) >>> 0; continue; }
    let r = 0, g = 0, l = 0; for (const p of [a, b, c, d]) if (p >>> 31) { r += p & 255; g += p >> 8 & 255; l += p >> 16 & 255; } o[y * W + x] = (Math.min(255, n * (lights ? 128 : 64)) << 24 | l / n << 16 | g / n << 8 | r / n) >>> 0;
  }
  return picture(o, W, H);
}
async function shrunk(px, w, h, W, H) { const full = await picture(px, w, h); if (W >= w) return full; const s = sheet(W, H), c = s.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(full, 0, 0, W, H); full.close(); return s.transferToImageBitmap ? s.transferToImageBitmap() : createImageBitmap(s); }
const sheet = (w, h) => typeof OffscreenCanvas === 'undefined' ? pic(w, h, () => {}) : new OffscreenCanvas(w, h);
async function rgba(blob) { const b = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = sheet(b.width, b.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); return g.getImageData(0, 0, b.width, b.height).data; }
const letters = x => { const o = new Uint8Array(x.length / 4); for (let i = 0; i < o.length; i++) o[i] = x[i * 4]; return o; };
const sums = r => { for (let i = 2; i < r.length; i++) r[i] += r[i - 2]; return r; };
async function get(url) { const r = await fetch(url); if (!r.ok) throw Error('Nie udało się wczytać miejsca.'); return r; }

const MAPC = { '.': '#dfe8c4', R: '#e2a07e', C: '#8fa9cc', I: '#b5a78c', p: '#93cc6f', F: '#6cab57', s: '#7cc67a', a: '#bfd07a', c: '#a5c29a', y: '#c3b69c', f: '#7cc9e0', m: '#a9d784', w: '#4a9fd3', r: '#fffaf0', q: '#f3ead6', x: '#fffaf0', W: '#fffaf0', t: '#8d8590', T: '#7a6f7d', 1: '#fffaf0', 2: '#f6eedb', 3: '#e9e0c6', d: '#fffaf0', k: '#e9e4d6', P: '#e8e0cd', g: '#c2de9f', K: '#dcd8d0', b: '#eedfae', S: '#d48a72', u: '#6fcbe0' };
const COL = {}; for (const k in MAPC) COL[k.charCodeAt(0)] = hex(MAPC[k]);
function chart(bytes) { // letters of the map to a picture of 1024 x 1024
  const S = 1024, im = new ImageData(S, S), o = im.data, house = [82, 67, 73];
  for (let i = 0; i < S * S; i++) { const k = bytes[i], v = COL[k] || COL[46]; let m = 1; if (house.includes(k)) { if (bytes[i + S] !== k || bytes[i + 1] !== k) m = .78; else if (bytes[i - 1] !== k || bytes[i - S] !== k) m = 1.07; } else if (k === 70 && ((i >> 1) * 7 + (i >> 11) * 13) % 11 === 0) m = .86; else if (k === 119 && bytes[i - S] !== 119) m = 1.12; o[i * 4] = v[0] * m; o[i * 4 + 1] = v[1] * m; o[i * 4 + 2] = v[2] * m; o[i * 4 + 3] = 255; }
  return im;
}

// the same model after quarter turns: a point (x, y) goes to (side - y, x)
function turned(d, turns) { // roofs that slope one way turn as well
  for (; turns > 0; turns--) {
    const T = d.tiles * FINE, M = d.pixels, G = d.ground, o = new Uint8Array(M * M), ring = r => { const q = new Array(r.length); for (let i = 0; i < r.length; i += 2) { q[i] = T - r[i + 1]; q[i + 1] = r[i]; } return q; };
    for (let y = 0; y < M; y++) { const from = (M - 1) * M + y; for (let x = 0, i = y * M; x < M; x++) o[i + x] = G[from - x * M]; }
    let relief = d.relief; if (relief) { const n = Math.round(Math.sqrt(d.relief.length)); relief = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) relief[y * n + x] = d.relief[(n - 1 - x) * n + y]; }
    const trees = new Array(d.trees.length); for (let i = 0; i < trees.length; i += 3) { trees[i] = T - d.trees[i + 1]; trees[i + 1] = d.trees[i]; trees[i + 2] = d.trees[i + 2]; }
    d = { ...d, ground: o, relief, trees, buildings: d.buildings.map(b => { const c = b.slice(); c[7] = b[7].map(ring); if (b[3] % 10 >= 7) c[3] = b[3] % 10000 + 10000 * (((b[3] / 10000 | 0) + 9) % 36); return c; }), lines: d.lines.map(l => [l[0], l[1], ring(l[2])]) };
  }
  return d;
}
// the heights at the corner of every tile, on a smooth surface through those of the model: flat facets make streets look bent
function smooth(R, tiles) {
  const n = Math.round(Math.sqrt(R.length)), m = tiles + 1, k = tiles / (n - 1); if (k <= 1) return R; const at = i => Math.max(0, Math.min(n - 1, i));
  const w = t => [((2 - t) * t - 1) * t / 2, ((3 * t - 5) * t * t + 2) / 2, ((4 - 3 * t) * t + 1) * t / 2, (t - 1) * t * t / 2], row = new Float32Array(n * m), out = new Float32Array(m * m);
  for (let x = 0; x < m; x++) { const i = Math.min(n - 2, x / k | 0), q = w(x / k - i); for (let y = 0; y < n; y++) row[y * m + x] = q[0] * R[y * n + at(i - 1)] + q[1] * R[y * n + i] + q[2] * R[y * n + i + 1] + q[3] * R[y * n + at(i + 2)]; }
  for (let y = 0; y < m; y++) { const i = Math.min(n - 2, y / k | 0), q = w(y / k - i), a = at(i - 1) * m, b = i * m, c = (i + 1) * m, d = at(i + 2) * m; for (let x = 0; x < m; x++) out[y * m + x] = q[0] * row[a + x] + q[1] * row[b + x] + q[2] * row[c + x] + q[3] * row[d + x]; }
  return out;
}
const shelf = new Map(); // the models at hand
const facts = d => { const ground = d.ground.slice(), relief = d.relief ? Float32Array.from(d.relief) : null; return [{ meters: d.meters, angle: d.angle, tiles: d.tiles, pixels: d.pixels, titles: d.titles, names: d.names, ground, relief }, [ground.buffer, ...(relief ? [relief.buffer] : [])]]; };
const jobs = {
  async ping() { const c = sheet(1, 1); if (!c.getContext('2d') || typeof createImageBitmap === 'undefined') throw Error('old browser'); return [true]; },
  async drop({ key }) { shelf.delete(key); return [true]; },
  // a model of the page: JSON and a picture with letters
  async open({ key, json, png }) { const [d, x] = await Promise.all([get(json).then(r => r.json()), get(png).then(r => r.blob()).then(rgba)]); d.ground = letters(x); if (d.relief) d.relief = smooth(d.relief, d.tiles); shelf.set(key, d); return facts(d); },
  // a model that the app has just made
  async live({ key, buffer }) { const k = new DataView(buffer).getUint32(0), d = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, k))); d.ground = new Uint8Array(buffer, 4 + k); if (d.relief) d.relief = smooth(d.relief, d.tiles); shelf.set(key, d); return facts(d); },
  // a place of the game: two lossless pictures in one file, the first holds JSON and says where it ends
  async place({ key, url, look }) {
    const blob = await (await get(url)).blob(), cut = new DataView(await blob.slice(4, 8).arrayBuffer()).getUint32(0, true) + 8, [x, y] = await Promise.all([rgba(blob.slice(0, cut, 'image/webp')), rgba(blob.slice(cut, blob.size, 'image/webp'))]);
    const raw = new Uint8Array(x.length / 4 * 3); for (let i = 0, j = 0; i < x.length; i += 4) { raw[j++] = x[i]; raw[j++] = x[i + 1]; raw[j++] = x[i + 2]; }
    const d = JSON.parse(new TextDecoder().decode(raw)), B = d.buildings; B[7].forEach(r => r.forEach(sums)); d.lines.forEach(l => sums(l[2])); d.buildings = B[0].map((_, i) => B.map(k => k[i]));
    const t = d.trees; d.trees = []; let u = 0, v = 0, n = 0, kind = 0; for (let i = 0; i < t.length; i += 2) { while (n >= d.treeKinds[kind]) { n = 0; kind++; } u += t[i]; v += t[i + 1]; d.trees.push(u, v, kind); n++; }
    d.ground = letters(y); d.look = look; if (d.relief) d.relief = smooth(d.relief, d.tiles); shelf.set(key, d); return facts(d);
  },
  async map({ key }) { // seen from straight above
    const d = shelf.get(key), k = d.pixels / 1024, px = new Uint8Array(1024 * 1024); for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) px[y * 1024 + x] = d.ground[(y * k | 0) * d.pixels + (x * k | 0)];
    const s = sheet(1024, 1024), c = s.getContext('2d'), q = 1024 / d.tiles / FINE, houses = []; c.putImageData(chart(px), 0, 0);
    for (const h of d.buildings) { if (h[8] >= 0) continue; const o = h[7][0]; houses.push(o[0] / FINE, o[1] / FINE); c.beginPath(); for (const r of h[7]) { for (let i = 0; i < r.length; i += 2) c[i ? 'lineTo' : 'moveTo'](r[i] * q, r[i + 1] * q); c.closePath(); } c.fillStyle = MAPC[h[0]] || MAPC.R; c.fill('evenodd'); c.strokeStyle = '#2b214033'; c.lineWidth = .7; c.stroke(); }
    const map = await createImageBitmap(s), f = Float32Array.from(houses); return [{ map, px, houses: f }, [map, px.buffer, f.buffer]];
  },
  async city({ key, x0, y0, n, winter, wide, anim, frame, turns = 0 }, say = () => {}) {
    let d = shelf.get(key); if (!d) throw Error('Miasto zniknęło. Spróbuj jeszcze raz.');
    d = turned(d, turns); for (let i = 0; i < turns; i++) [x0, y0] = [d.tiles - y0 - n, x0];
    const c = makeCity(d, x0, y0, n, winter, wide), { W, H, list } = c, B = c.finish(p => say(.05 + p * (anim ? .6 : .85)), anim), out = { x0, y0, n, winter, S: c.S, kh: c.kh, w: W, h: H, oy: c.oy, low: c.low, own: B.own, count: list.length }, move = [B.own.buffer];
    const keep = (name, b) => { out[name] = b; move.push(b); };
    keep('F2', await half(B.px, W, H)); keep('L2', await half(B.lit, W, H, true)); keep('F', await picture(B.px, W, H)); keep('L', await picture(B.lit, W, H));
    if (turns) { keep('ground', d.ground); move[move.length - 1] = d.ground.buffer; if (d.relief) { keep('relief', d.relief); move[move.length - 1] = d.relief.buffer; } }
    // buildings as numbers: see `num` in app.js
    const N = 17, num = new Float32Array(list.length * N), kinds = 'RCIdghmaxp', boxes = list.map(c.box); list.forEach((o, i) => num.set([o.id, o.k, o.u, o.v, o.z, o.h, o.g, 0, 0, 0, boxes[i].w, boxes[i].h, boxes[i].x, boxes[i].y, kinds.indexOf(o.b[0]), o.b[1], o.b[6]], i * N));
    if (anim) {
      // pictures for the building stage, as large as the window shows them: the big ones are too slow to move about 60 times a second
      const k = frame ? Math.min(1, frame[2] * Math.min(frame[0] / W, frame[1] / (H - Math.max(0, c.oy - 60)))) : 1, small = px => shrunk(px, W, H, Math.ceil(W * k), Math.ceil(H * k));
      keep('A', await small(B.bare)); keep('R', await small(B.plain)); say(.75); keep('T', await small(c.wood()));
      say(.8); // every building alone, side by side on a few sheets
      const order = list.map((_, i) => i).sort((a, b) => boxes[b].h - boxes[a].h), pages = [], side = 2048; let page = null, x = 0, y = 0, row = 0;
      for (const i of order) { const b = boxes[i]; if (page && x + b.w > page.w) { x = 0; y += row; row = 0; } if (!page || y + b.h > page.h || b.w > page.w) { page = { w: Math.max(side, b.w), h: Math.max(side, b.h) }; page.px = new Uint32Array(page.w * page.h); pages.push(page); x = y = row = 0; } const px = c.sprite(list[i], b); for (let r = 0; r < b.h; r++) page.px.set(px.subarray(r * b.w, (r + 1) * b.w), (y + r) * page.w + x); num.set([pages.length - 1, x, y], i * N + 7); x += b.w; row = Math.max(row, b.h); }
      const pk = k > .5 ? 1 : .5; out.pk = pk; out.pages = []; for (const p of pages) { const b = await shrunk(p.px, p.w, p.h, Math.round(p.w * pk), Math.round(p.h * pk)); out.pages.push(b); move.push(b); }
      const cw = Math.max(...c.crowns.map(a => a.w)) + 1, ch = Math.max(...c.crowns.map(a => a.h)) + 2, art = new Uint32Array(cw * c.crowns.length * ch); c.crowns.forEach((a, i) => { for (let k = 0; k < a.px.length; k += 3) art[(a.px[k + 1] + ch - 2) * cw * c.crowns.length + i * cw + a.px[k] + (a.w >> 1)] = a.px[k + 2]; });
      keep('crown', await picture(art, cw * c.crowns.length, ch)); out.cw = cw; out.ch = ch;
      const t = new Float32Array(c.trees.length * 4); c.trees.forEach((o, i) => { const [x, y] = c.P(o.u, o.v), a = c.crowns.indexOf(o.a); t.set([Math.round(x) - (o.a.w >> 1), Math.round(y) - ch + 2, a, o.k], i * 4); }); out.trees = t; move.push(t.buffer);
    }
    out.num = num; move.push(num.buffer); out.houses = c.homes; if (c.hor) keep('hor', c.hor), move[move.length - 1] = c.hor.buffer;
    // streets for the cars: points, distances, and which street follows
    const at = [], pts = [], dist = [], next = [], ends = new Map(), key2 = p => p[0].toFixed(1) + ',' + p[1].toFixed(1), add = (p, i, dir) => { const k = key2(p); (ends.get(k) || ends.set(k, []).get(k)).push(i, dir); };
    c.lines.forEach((l, i) => { at.push(dist.length, l.p.length, l.one, l.k); let s = 0; l.p.forEach((p, j) => { if (j) s += Math.hypot(p[0] - l.p[j - 1][0], p[1] - l.p[j - 1][1]); pts.push(p[0], p[1]); dist.push(s); }); l.len = s; add(l.p[0], i, 1); if (!l.one) add(l.p[l.p.length - 1], i, -1); });
    c.lines.forEach((l, i) => { for (const p of [l.p[0], l.p[l.p.length - 1]]) { const e = ends.get(key2(p)) || [], q = []; for (let k = 0; k < e.length; k += 2) if (e[k] !== i && c.lines[e[k]].len > .3) q.push(e[k], e[k + 1]); next.push(q); } });
    out.lines = { at: Int32Array.from(at), pts: Float32Array.from(pts), dist: Float32Array.from(dist), next }; move.push(out.lines.at.buffer, out.lines.pts.buffer, out.lines.dist.buffer);
    return [out, move];
  },
};
if (typeof document === 'undefined') self.onmessage = async e => { const { id, job, args } = e.data; try { const [out, move] = await jobs[job](args, part => self.postMessage({ id, part })); self.postMessage({ id, out }, move || []); } catch (x) { self.postMessage({ id, error: x.message || 'Coś poszło nie tak.' }); } };
// a thread, or the page itself where threads are not allowed
function workshop() {
  let w = null, count = 0; const open = new Map(), url = new URL('model.js', document.baseURI).href;
  const send = (job, args, move, say) => new Promise((ok, no) => { const id = ++count; open.set(id, [ok, no, say]); w.postMessage({ id, job, args }, move || []); });
  const hire = src => new Promise((ok, no) => { const t = setTimeout(() => no(Error('silent')), 6000); try { w = new Worker(src); } catch (e) { return no(e); } w.onerror = e => { clearTimeout(t); no(e); for (const [, f] of open.values()) f(Error('Coś przerwało liczenie miasta.')); open.clear(); }; w.onmessage = e => { const o = open.get(e.data.id); if (e.data.part !== undefined) return void (o && o[2] && o[2](e.data.part)); open.delete(e.data.id); if (o) e.data.error ? o[1](Error(e.data.error)) : o[0](e.data.out); }; send('ping').then(() => { clearTimeout(t); ok(); }, no); });
  const ready = hire(url).catch(async () => hire(URL.createObjectURL(new Blob([await (await fetch(url)).text()], { type: 'text/javascript' })))).then(() => true, () => { w = null; return false; });
  return async (job, args, move, say) => await ready ? send(job, args, move, say) : (await new Promise(r => setTimeout(r, 30)), (await jobs[job](args))[0]);
}
// a balloon that drifts over the city
const balloon = typeof document === 'undefined' ? [] : ['#e4523b', '#ffc83d', '#4f7fc4'].map(col => pic(18, 28, g => {
  for (let y = 0; y < 17; y++) { const w = Math.round(Math.sqrt(Math.max(0, 81 - (y - 8) ** 2 * (y > 8 ? .75 : 1.2)))); for (let x = -w; x < w; x++) px(g, shade((Math.floor((x + 9) / 4) & 1) ? '#fff4dc' : col, x < -w / 3 ? 1.08 : x > w / 2 ? .75 : .95), 9 + x, y); }
  px(g, '#6b4a35', 6, 17, 1, 5); px(g, '#6b4a35', 11, 17, 1, 5); px(g, '#8a5f43', 6, 22, 6, 4); px(g, '#6b4735', 10, 22, 2, 4); }));
