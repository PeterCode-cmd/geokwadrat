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
  // 4 rock, 5 scrub and heath, 6 marsh, 7 vines, 8 orchard, 9 houses among trees, ! snow, % tarmac of an airport, = lines of a sports ground, & clay, ( hard court, ) brook
  4: ['#b9ae9c', '#aea290'], 5: ['#9cab6c', '#8fa062'], 6: ['#86a878', '#7a9d72'], 7: ['#6c9647', '#63893f'], 8: ['#a3b868', '#9bb060'], 9: ['#98b676', '#8fad6c'], '!': ['#eef3f6', '#e4ebf0'], '%': ['#6c6a76', '#686672'], '=': ['#f1f1e8', '#eaeae0'], '&': ['#cc9160', '#c48859'], '(': ['#5b93b5', '#568cad'], ')': ['#4f9ccb', '#4a95c4'],
};
const SNOW = {
  '.': ['#edf2f5', '#e6edf2'], g: ['#f1f5f8', '#e9eff4'], P: ['#dcdfe4', '#d5d9df'], I: ['#d6d8dc', '#cfd2d7'], p: ['#f3f7f9', '#eaf0f4'], F: ['#dbe5e6', '#d1dddf'], s: ['#f0f5f8', '#f6f9fb'], S: ['#e2d3d0', '#dbccc9'],
  a: ['#e9ede4', '#e0e6da'], c: ['#e5ece9', '#dce5e1'], y: ['#d4d2d2', '#c9c7c8'], K: ['#c9ccd3', '#c3c6ce'], w: ['#6fa8c8', '#69a2c3'], b: ['#eef0ec', '#e6e9e4'], u: ['#a9d3e2', '#b5dbe8'], f: ['#f1f5f8', '#e9eff4'],
  1: ['#7e808e', '#7a7c8a'], 2: ['#a3a7b3', '#9da1ae'], 3: ['#dde0e2', '#d6dadd'], k: ['#eceff2', '#e6eaee'], d: ['#b9bac0', '#b9bac0'], T: ['#6c666c', '#8a8286'], t: ['#5f606e', '#5f606e'],
  4: ['#d4d3d4', '#c6c6ca'], 5: ['#e3e8e2', '#d6ddd7'], 6: ['#dbe5e6', '#cfdadd'], 7: ['#c9cfc6', '#bcc4ba'], 8: ['#eaeee8', '#e0e6e0'], 9: ['#edf2f5', '#e6edf2'], '!': ['#fbfdfe', '#f2f6f9'], '%': ['#8b8d9a', '#878996'], '=': ['#ffffff', '#f7f7f7'], '&': ['#e3d6cc', '#dccfc5'], '(': ['#c6d6e0', '#bfd0db'], ')': ['#8db9d2', '#86b2cc'],
};
// dry places: sand between the houses, tired lawns
const DRY = { '.': ['#e0c896', '#dbc18c'], g: ['#b9bd78', '#b1b56f'], P: ['#ddceb0', '#d8c8a8'], I: ['#d2bf98', '#ccb88f'], p: ['#a9bb6c', '#a1b364'], F: ['#8fa35c', '#889b55'], a: ['#b3b568', '#a7a95d'], 4: ['#d3b98c', '#c8ad80'], 5: ['#c4ae78', '#b7a16c'], 9: ['#cdbb84', '#c4b17a'] };
const LOOK = { t: ['#bd5f49', '#b5664c', '#c47a5b', '#a9604a', '#c98b69', '#a06a56', '#b98a72'], w: ['#f4f1ea', '#e9e6dd', '#dfe3e6', '#f7f4ee'], b: ['#d9b98a', '#cfa877', '#e2c79c', '#c9a06e'] };
const table = src => { const t = [new Uint32Array(256), new Uint32Array(256)]; for (let i = 0; i < 256; i++) { const c = src[String.fromCharCode(i)] || src['.']; t[0][i] = rgb(c[0]); t[1][i] = rgb(c[1]); } return t; };
const WALLS = {
  R: ['#f0d9a8', '#e9c48e', '#dfa98c', '#f3e6c8', '#d3d9b8', '#e8d0c0', '#dcc5a0', '#f2cdb2', '#e4b898', '#f6ecd6', '#cfc0a8', '#ecd9b8'], T: ['#f3efe5', '#e5e9eb', '#f1e5c6', '#dfe7dc', '#eedbca', '#d9e0e8', '#f4dcb8', '#e8d6d0', '#f7f3ea', '#dcd8c8'],
  C: ['#dfe3ea', '#cfd8e0', '#e9ddc6', '#cad7d9', '#dad0c4', '#eee9dd', '#d4c4b4', '#c4ccd8'], G: ['#9cc7d9', '#a9bddb', '#9fd0c8', '#b6c3d6', '#8fb8cf', '#c0cfd4'], I: ['#cbc1aa', '#babec6', '#cfbaa2', '#b4bcb8'], h: ['#f0e5cd', '#e6d5b4', '#d9a88a', '#efe9dc'], M: ['#f1ead9', '#e8dcc2', '#f4f0e6', '#e3d5b8'], J: ['#c2563f', '#e9dcc4', '#a9523e', '#d9c4a0'], T: ['#f6f0e2', '#f1e5cc'], H: ['#eadfc6', '#e6b98a', '#efe9dc', '#d9a27c'], Y: ['#ece2cc', '#e2d2b2', '#efe9dc'], S: ['#dfe2e6', '#d2d7de', '#e6e2da'], O: ['#e9eaeb', '#dcdfe2', '#efece4'], q: ['#cde4e8'], W: ['#cdbf9f', '#c2b08e', '#b8a98a'], d: ['#f7ebd2', '#f4deba', '#eff1e6', '#ebd3bb', '#f3e4e0', '#e2e8da'], g: ['#c8bfae', '#b9b6b0', '#cdb79c'],
};
const ROOFS = { flat: ['#a9aeb9', '#bdb6a6', '#949ca6', '#cbc5b8', '#858b98', '#b3a593', '#c4c9cf', '#a0988c', '#9fa89f'], tile: ['#c4513c', '#b0563e', '#a8604a', '#8f5a4a', '#cb6c4a', '#727989', '#9c4a3a'] };

/* How people build. Each style: chance of a sloping roof on small and on larger houses, share of hipped ones, tiles, flat roofs, walls, walls of blocks, what stands on the roof
   (c chimneys, t water tanks, r little rooms and laundry, s solar heaters) and a second colour for the rooms. */
const [tileRed, tileOld, slate, white, steelBlue] = ['#c4513c #b0563e #a8604a #cb6c4a #9c4a3a', '#c07a55 #b56c4a #c98b64 #a86248 #cf9a72', '#6c7280 #5d636f #7b808b #6a6566 #828792', '#f4f1ea #ece8de #f7f4ee #e6e4de', '#5f86ad #7fa0bf #4f7396'];
const ARCH = Object.fromEntries(Object.entries({
  // Poland and its neighbours: red tiles, pastel plaster
  E: [.95, .72, .35, tileRed + ' #8f5a4a #7d7672 #6f6a6c', '', '#f0d9a8 #e9c48e #f3e6c8 #e8d0c0 #f2cdb2 #f6ecd6 #dfe3d2 #e9dcc0', '', 'c'],
  // Germany, Austria, Switzerland: steep, dark red and slate, white walls
  G: [.97, .8, .3, '#a94f3c #98493a #b05f48 #8a4a3e #6c7280 #5d5f68 #7b4a40', '#a9aeb9 #b7b8b6 #8f9b84 #949ca6', '#f7f3ea #f2ead6 #ece3cd #f5e6c4 #e6ddcf #f3d9b8', '', 'c'],
  // France: zinc over pale limestone
  F: [.95, .85, .7, '#7d8694 #8b94a0 #6d7684 #98a0aa #707a86 #a5684c', '#a9aeb9 #b4b8bc #9aa2ac', '#efe4cc #e9dcc0 #f4ebd8 #e6d8bc #f1e8d6', '', 'c'],
  // Britain and Ireland: brick, slate, rows of chimneys
  B: [.97, .55, .15, slate + ' #7d5a4c #8a6353', '#9a9fa8 #a8aaac #8b9098', '#a9604a #b57256 #9c5743 #c89a72 #d8c4a0 #b8806a #efe9dc', '#c89a7c #d9d4c8 #b98c78 #dfe2e6', 'C'],
  // the Low Countries: dark brick, orange and black tiles
  H: [.95, .55, .15, '#c0603c #b5552f #55565e #63636b #a84f38 #6f5a52', '#8f949c #a3a6a8 #7f858d', '#a05a45 #8f4f3e #b06b50 #7c4a3e #c79a7c #efe9dc', '#c0a08c #d9d4c8 #b98c78', 'c'],
  // the North: painted wood
  S: [.95, .62, .15, '#5c6068 #6e727a #4f5259 #a8483a #8c4a40 #74787f', '#8b9098 #9da2a8 #7d828a', '#a8382f #b8453a #f2ead8 #e3b65c #f7f4ee #d9a24a #8fa7b5 #c9d2c0', '#efe4cc #e9c48e #e8d0c0 #dfe3e6', 'c'],
  // Iceland, Greenland, Faroes: tin in every colour
  V: [.95, .45, .1, '#b8433a #a83a34 #3f6f94 #4f8a62 #6c7280 #d9dcde #7a3f3a', '#9da2a8 #b4b8bc', '#f7f4ee #efe9dc #e6d5b4 #c8453a #5f8fb0 #e3b65c #dfe6e8', white, ''],
  // the Mediterranean: low roofs of old tiles, ochre
  M: [.85, .74, .6, tileOld + ' #bd7a5c', '#cdbfa8 #c4b59c #d8ccb6 #b8aea0', '#f0dcb4 #e9c793 #f3d2a4 #e8b98a #f4e6cc #e2a983 #f0c9b0', '#f3efe5 #f1e5c6 #eedbca #f4dcb8', 'c'],
  // Greece and Cyprus: white and flat between the tiles, heaters on the roof
  Q: [.4, .12, .8, tileOld, '#ece6da #dfd8ca #f0ece2 #d3ccc0', white + ' #f3e6cc #efe2cc', white + ' #efe9dc', 's'],
  // Turkey: four red slopes over pink and yellow blocks
  X: [.88, .8, .95, '#c25b42 #b5523c #cc6a4c #a94e3c', '#bfb7a8 #ada69a', '#f3dcb0 #f0c8b0 #e9d3bc #f6ecd6 #e0cba8 #cfdccb', '#f3e2c2 #eedbca #e9e4d8 #f0cfb8', 's'],
  // the former Union: painted tin, yellow plaster
  U: [.92, .55, .6, '#5f8a68 #7a4a42 #8d939b #6b7f94 #a35a46 #74787f #4f7a5c', '#9a9ea4 #aaa9a4 #8b9098', '#f0d48c #f3e2b4 #efe6d2 #dfe6dc #e9c6a8 #cfdbe2', '#dfe0dd #e8e2d4 #d6dbe0 #e6d8c8', 'c'],
  // North America: shingles, boards, porches
  A: [.95, .3, .35, '#6f6a68 #857d76 #5f5d62 #97897c #7a5f52 #a39a90', '#a9aeb9 #c4c9cf #8d939b #b9b6b0', '#f7f4ee #e6ddcf #cfd8dc #dcd3b8 #b9c4b4 #efe3c8 #a9604a #c9b69a', '', ''],
  // the South-West: stucco and gravel
  W: [.72, .15, .55, '#b86f50 #a9654a #97897c #c98b69 #857d76', '#e2dccd #d5cdbc #ece8de #c9c1b0', '#f0dfc0 #e8cfa8 #f4ead6 #dfc29a #e6d8c4', '#efe9dc #e9ddc6 #dfe3e6', ''],
  // Latin America: every house another colour
  L: [.5, .15, .4, '#b5623f #a8583c #c0714d #9a5a48 #8d939b #b98a72', '#c2b8aa #b3a99c #a89f96 #cbbfae #b98c78', '#f2c14e #e8865c #6fb1c9 #f4ead6 #e76f6f #8cc29a #f7d9a0 #c98bb0 #f0e3cf #5f9fb5', '#f3efe5 #efd9b8 #dfe3e6 #f0cdb0', 't'],
  // the Andes: bare red brick under flat roofs
  N: [.22, .08, .3, '#b5623f #a8583c #9a9ea4', '#b8a898 #a99a8c #c2b3a2 #9d9086', '#b9684a #a95d42 #c4785a #b0634a #d9a07c #ead9bc #b87053', '#c98a6c #dfc3a4 #ece2d0 #b97a60', 'r'],
  // Brazil: orange clay over white and colours
  Z: [.82, .4, .55, '#c96f47 #bd6340 #d47f56 #b35c3f #a9a49c', '#c9c0b2 #bab1a6 #d6cec2', '#f7f1e4 #f3d9a4 #e9b98a #a9cdd3 #f0c6b4 #dfe6c8 #f4ead6', '#f7f4ee #eceae4 #e6ddd0 #dfe6ea', ''],
  // Argentina, Uruguay, Chile: low, pale, flat and tiled
  P: [.35, .1, .4, '#b5623f #a86a50 #8d939b #9a9ea4', '#c4bcb0 #b5ada2 #a59c94 #d0c8ba', '#f4efe2 #ece0c8 #e6d0b0 #d9c9b4 #f2e4c4 #cfd8d2', '', 't'],
  // the Maghreb: white and ochre cubes round a yard
  C: [.04, .02, .5, '#5f8a68 #b5623f', '#ece4d4 #dfd4c0 #f0eadd #cdc0aa', white + ' #f0e2c4 #e9d3ac #f4ead6', white + ' #f0e2c4', 'r'],
  // the Nile: brick never finished, dust, iron rods and tanks
  K: [.01, .01, .5, '#b5623f', '#c9b08a #bfa580 #d3bd98 #b39a78', '#c79a72 #b9805e #d3b286 #c08a68 #dcc49c #e2d0ac', '#d9c29a #cfb48a #e2d0ac #c9a67c', 'R'],
  // the Levant: pale stone, white tanks
  J: [.16, .06, .8, '#b5563e #a84f3a', '#ddd2ba #d2c6ad #e6dcc6 #c4b89f', '#ecdfc2 #e3d3b0 #f2e8d0 #d9c7a2', '#efe4ca #e6d8b8 #f4ecd9', 't'],
  // the Gulf: beige villas behind walls
  D: [.03, .02, .5, '#b5623f', '#e2d5ba #d6c8ab #ebe1cb #c9ba9c', '#ecdcb8 #e3cfa4 #f3e8cf #d9c094 #f7f1e2', '#efe4ca #e6d8b8 #dfe3e2 #f4ecd9', 't'],
  // Persia and Central Asia: clay
  I: [.18, .06, .4, '#8d939b #7a8f9b #9a9ea4', '#c9b48f #bfa984 #d4c09c #b39d7a', '#d9c193 #cfb384 #e2cfa6 #c4a677 #ead9b4', '#e6d8b8 #dccaa4 #e9e2d2', 'r'],
  // India and its neighbours: flat, painted, tanks and washing
  Y: [.06, .03, .4, '#b5623f #a8583c', '#c9bfae #b8ad9d #d6ccba #a89d90', '#f3d6a0 #e8a884 #a9cfc4 #f0b8a8 #f7ecd0 #c2b4dc #e6c46c #9fc0dc #f2c6cf', '#efe2c6 #e9cdb0 #dfe3d6 #f0d9c4', 'R'],
  // Ceylon, Kerala: tiles under palms
  y: [.8, .3, .6, '#a8583c #b5623f #96503c #a9a49c', '#c9bfae #b8ad9d', '#f7f1e4 #f3d6a0 #e8a884 #a9cfc4 #f7ecd0', '', ''],
  // China: grey tiles, pale blocks, blue sheds
  O: [.55, .12, .5, '#6b6f76 #7a7d82 #5b5f66 #8a8580 #5f86ad', '#c2bfb8 #b3b1ac #cfccc4 #a5a5a4 #9db7a6', '#e9e4d8 #dcd6c8 #efe6d2 #d2cec4 #e6d3bc', '#e9e2d4 #e6d3c0 #dfe0dd #f0dccb #d9d2c6', 's'],
  // Hong Kong and Macau: pastel tiles from top to bottom
  h: [.12, .03, .5, '#6b6f76 #7a7d82', '#b3b1ac #a5a5a4 #c2bfb8 #98a29a', '#efe0c8 #e6c8bc #cfdcd2 #dcd0dc #f0e6cc', '#f0d8cc #cfe0da #f3e6c4 #dcd3e2 #e8cfc0 #cddae6 #efe9dc', 'r'],
  // Taiwan: sheds on the roofs, red and green
  w: [.45, .3, .2, '#a8483a #4f7f66 #5f86ad #8d939b', '#b3b1ac #a5a5a4 #a8483a #4f7f66 #c2bfb8', '#e6e0d4 #d6d2c8 #cfc3b8 #efe6d2', '#e0dad0 #d3cec6 #e6d3c4', 't'],
  // Japan: small, close, dark glazed tiles
  T: [.9, .25, .6, '#565c66 #636a75 #4c5560 #6f6862 #5b6f86 #7c5548 #757b84', '#b8bcc0 #a9adb2 #c9cbcc #9aa0a4', '#f3efe5 #e9e2d2 #dfd8ca #efe9dc #d2c6b4 #dfe3e4', '#efece4 #e3e1dc #e6d8c8 #d9d6d0', ''],
  // Korea: flat roofs painted green
  R: [.35, .08, .4, '#55708c #6b6f76 #a35a46 #5b5f66', '#5fa07a #6fae86 #549570 #8fb5a0 #b3b1ac #7ba890', '#c98a6c #b9785c #efe6d2 #e6dcc8 #d9a98c #dfe0dd', '#f3efe5 #eceae4 #e6ddd0 #dfe6ea', 't'],
  // the north of Korea: pastel blocks
  r: [.6, .2, .5, '#7a7d82 #6b6f76 #a35a46', '#b3b1ac #c2bfb8', '#e6b9a4 #b9d6c4 #f0dcae #cfc6e0 #a9cfdc', '#f0bfae #b9dcc8 #f5dca0 #c9d6ea #e9c6d6', ''],
  // Indochina: tall narrow pastel houses, bright tin
  t: [.6, .3, .35, '#b5563e #4f7fa8 #4f8a6c #a8483a #8d939b #c26a48', '#c9c2b4 #b8b1a6 #a9a49c #b5563e', '#f3d99c #a9d3c8 #f0b8a8 #f7f1e4 #9fc6e0 #f2d0dc #e9e2b8', '#f3e6cc #dfe6e0 #efe9dc #e9d3c0', 't'],
  // the Malay world: orange clay
  i: [.88, .5, .75, '#b85c3c #a9523a #c56a45 #9c4e3a #8d939b', '#c9c0b2 #b8b1a6 #a9a49c', '#f7f1e4 #f0dcae #cfe0cf #f0cdb4 #dfe6ea #e9c4a0', '#f3efe5 #e6ddd0 #dfe6ea #f0dccb', ''],
  // the Philippines: rust and paint
  p: [.88, .5, .3, '#a05a45 #8d939b #7d4a3c #4f7f66 #55799c #b06b4c', '#b3b1ac #c2bfb8 #a5a5a4', '#efe6d2 #f0cdb4 #cfe0cf #e6d9c0 #a9cfdc #d9d2c6', '#efece4 #e6d8c8 #dfe6ea', ''],
  // Africa south of the Sahara: iron sheets, silver, rust, blue
  a: [.92, .42, .4, '#a9a49c #b8b4ae #9a5c44 #8a5240 #5f86ad #7f9b84 #c4bfb8 #a86a50', '#c4b8a4 #b5a896 #cfc4b0', '#e6cfa0 #d9b482 #f0e2c4 #c99a70 #f2d9b0 #cfd6c4', '#efe6d2 #e6d3b8 #dfe0dd', ''],
  // the south of Africa, Australia: tin and tiles on cream and brick
  z: [.93, .3, .5, '#a5583e #b5644a #7a7d82 #6b6f76 #cfcac0 #8f5a4a #5f6a66', '#c4bfb4 #d6d2c8 #b3b1ac', '#f3ead4 #e6d3b0 #b9785c #f7f4ee #d3a98a #dfe3dc', '#efece4 #e3e1dc #e6d8c8 #d9d6d0', ''],
  // Mongolia
  g: [.6, .15, .4, '#4f8a6c #b8433a #55799c #8d939b', '#b3b1ac #a5a5a4', '#f7f4ee #efe6d2 #e6d3bc', '#dfe0dd #e6ddd0', ''],
}).map(([k, a]) => [k, a.map((v, i) => i > 2 && i < 7 ? v ? v.split(' ').map(c => c) : null : v)]));
/* Countries: the style, then the colours of taxis. The rest of the world goes by its plants. */
const NATION = {}; for (const [k, l] of Object.entries({
  E: 'POL CZE SVK HUN LTU LVA EST SVN SRB ROU HRV BIH', G: 'DEU AUT CHE LIE', F: 'FRA LUX MCO', B: 'GBR IRL IMN JEY GGY', H: 'NLD BEL DNK', S: 'NOR SWE FIN ALD', V: 'ISL GRL FRO SPM', M: 'ITA ESP PRT AND SMR VAT ALB MKD MNE KOS BGR MLT', Q: 'GRC CYP CYN', X: 'TUR',
  U: 'RUS UKR BLR MDA KAZ GEO ARM AZE KGZ', A: 'USA CAN', L: 'MEX GTM SLV HND NIC CRI PAN CUB DOM HTI JAM PRI COL VEN CUW ABW TTO BRB BHS BLZ GUY SUR', N: 'PER BOL ECU', Z: 'BRA PRY', P: 'ARG URY CHL FLK', C: 'MAR DZA TUN LBY SAH', K: 'EGY SDN', J: 'ISR PSX JOR LBN SYR IRQ',
  D: 'SAU ARE QAT KWT BHR OMN YEM', I: 'IRN AFG UZB TKM TJK PAK', Y: 'IND BGD NPL BTN MDV MUS', y: 'LKA', O: 'CHN', h: 'HKG MAC', w: 'TWN', T: 'JPN', R: 'KOR', r: 'PRK', t: 'VNM THA KHM LAO MMR', i: 'IDN MYS BRN SGP TLS', p: 'PHL PNG', z: 'ZAF AUS NZL NAM BWA', g: 'MNG',
})) for (const c of l.split(' ')) NATION[c] = k;
const LEFT = 'GBR IRL IMN JEY GGY MLT CYP CYN JPN AUS NZL IND PAK BGD LKA NPL BTN MDV THA MYS SGP IDN BRN TLS HKG MAC ZAF NAM BWA SWZ LSO MOZ ZMB ZWE MWI TZA KEN UGA MUS SYC JAM BHS BRB TTO GUY SUR FJI PNG', LINES = 'USA CAN MEX GTM SLV HND NIC CRI PAN CUB DOM HTI PRI COL VEN ECU PER BOL BRA PRY URY ARG CHL NOR KOR PRK CHN TWN THA PHL ISR';
const TAXI = { USA: ['f2c11d'], CAN: ['f0a03c', 'f2c11d'], MEX: ['d64f8c', 'f4f1ea'], COL: ['f7c81e'], ECU: ['f7c81e'], BRA: ['f4d11e', 'f4f1ea'], ARG: ['2b2b2f', 'f2c11d'], CHL: ['2b2b2f', 'f2c11d'], CUB: ['4fb0c6', 'd64f8c', 'f2c11d'], GBR: ['26262b'], DEU: ['ead9ae'], ESP: ['f2c11d', '2b2b2f', 'f4f1ea'], PRT: ['2e6b4a', 'e6d8b4'], GRC: ['f2c11d'], HUN: ['f2c11d'], ROU: ['f2d23c'], BGR: ['f2c11d'], TUR: ['f2b81d'], RUS: ['f2c11d'], EGY: ['f4f1ea', '2b2b2f'], MAR: ['c8362f'], TUN: ['f2c11d'], IND: ['f2b81d', '2f8f4f', '2b2b2f'], LKA: ['c8362f', '2f7fb0'], BGD: ['2f8f4f'], CHN: ['2f9f6f', '2f6fb0'], HKG: ['c8362f'], TWN: ['f2c11d'], JPN: ['2b2b2f', '2f6f4f', 'f2a81d'], KOR: ['ef7f2f', 'c9ced6'], THA: ['e85a9c', '4fae4f', 'f2c11d', '3f7fd0'], VNM: ['2f9f5f', 'f4f1ea'], SGP: ['2f6fb0', 'f2c11d'], MYS: ['c8362f', 'f4f1ea'], IDN: ['4f9fd8'], PHL: ['f4f1ea'], ARE: ['dcc79c', 'c8362f'], QAT: ['4fb8b8'], IRN: ['f2c11d', '3f9f5f'], SEN: ['f2c11d', '2b2b2f'], GHA: ['ef8f2f', 'f4f1ea'], NGA: ['f2c11d'], ETH: ['3f7fd0', 'f4f1ea'], KEN: ['f4f1ea', 'f2c11d'], ISR: ['f4f1ea'], JOR: ['f2c11d'], AUS: ['f4f1ea', 'f2c11d'], NZL: ['f2c11d'], MDG: ['ead9ae'], PER: ['f2c11d', 'f4f1ea'], VAT: ['f4f1ea'], ITA: ['f4f1ea'] };
const styleOf = d => { const [c, f] = [d.land || '', d.flora || '']; if (!c) return null; if (c === 'FRA' && f === 'f') return ARCH.M; if ((c === 'HRV' || c === 'BIH') && f === 'f') return ARCH.M; if (c === 'USA' && (f === 'e' || f === 'f')) return ARCH.W; if (c === 'IND' && f === 'a') return ARCH.y; if ((c === 'NOR') && f === 'l') return ARCH.S; return ARCH[NATION[c]] || ARCH[f === 'l' ? 'V' : f === 'd' ? 'D' : 'a']; };
// what a place needs to know about its country, wherever it came from
const settle = (d, look) => { const own = /:([A-Z]{3})/.exec(look || ''); if (own) { d.land = own[1]; look = look.replace(own[0], ''); } const has = l => l.split(' ').includes(d.land); d.look = look === undefined || look === null || d.land && !look ? (has(LEFT) ? 'L' : '') + (d.flora === 'd' ? 'D' : '') : look; if (d.land && has(LINES)) d.look += 'Y'; if (TAXI[d.land]) d.taxi = TAXI[d.land]; d.near = nearby(d); return d; };
/* Plants. Which of them grow in a place follows its climate: the letter comes with the model (src/flora.bin). */
const LEAF = { // shade, body, light
  oak: ['#2f7a3d', '#4a9c4a', '#7ac05e'], lime: ['#3e8542', '#5fae50', '#92ce66'], fir: ['#23634a', '#368453', '#56a767'], birch: ['#5b9a45', '#86bd55', '#b9de78'], larch: ['#4b8a3e', '#74ab4e', '#a2cc6a'], poplar: ['#3f8a48', '#62ad54', '#94cd6c'],
  jungle: ['#0f5c33', '#1d8040', '#46a84a'], wet: ['#1f7a34', '#36a03e', '#78cc4c'], leaf: ['#4d9a2c', '#7cc53c', '#bce85c'], palm: ['#2a7a34', '#4fa63e', '#96d052'], date: ['#4f7a3a', '#75984a', '#a5bd66'], fan: ['#3e6f3a', '#648f48', '#93b75e'],
  olive: ['#6d7f58', '#92a378', '#b9c69c'], cypress: ['#1c4f38', '#2c6a46', '#478a58'], stone: ['#2b6b3c', '#46894a', '#74ad5c'], thorn: ['#5b7432', '#80963f', '#adbb58'], dry: ['#7f7f3c', '#a29f50', '#c6bf70'], gum: ['#567a5c', '#7a9d74', '#a6c094'],
  cactus: ['#2f6b45', '#4b8f58', '#7cb972'], cherry: ['#d987a6', '#f0aec4', '#ffd9e4'], purple: ['#7d5fb0', '#a184d0', '#c9b2ec'], red: ['#a8432f', '#cf6340', '#ee9560'], fern: ['#2f7f4a', '#4aa35a', '#86cc74'], moss: ['#5d7a48', '#7d9a58', '#a4bb74'], flame: ['#b8401f', '#e0622a', '#ff9a45'],
};
const px0 = (w, h, f) => { const px = []; w = Math.max(3, Math.round(w)); h = Math.max(3, Math.round(h)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = f((x + .5) / w * 2 - 1, (y + .5) / h, x, y, w, h); if (c) px.push(x - (w >> 1), y - h + 1, rgb(c)); } return { w, h, px }; };
const ball = (t, u, a) => { if (u * u + a * a >= 1) return null; const l = -u * .7 - a; return t[l > .75 ? 2 : l > -.15 ? 1 : 0]; };
const PLANT = {
  round: (s, t, k = 1) => px0(s * k, s * k * 1.25, (u, q) => ball(t, u, (q - .44) / .44) || (q > .8 && Math.abs(u) < .34 ? '#6b4a35' : null)),
  spruce: (s, t) => px0(s, s * 1.6, (u, q) => Math.abs(u) < q * .95 && q < .92 ? u < -.15 * q - .05 ? t[q % .34 < .12 ? 2 : 1] : t[0] : q > .8 && Math.abs(u) < .34 ? '#6b4a35' : null),
  slim: (s, t) => px0(s * .62, s * 1.9, (u, q) => Math.abs(u) < q * .95 && q < .95 ? u < -.1 ? t[q % .3 < .1 ? 2 : 1] : t[0] : null),
  column: (s, t) => px0(s * .5, s * 1.75, (u, q) => ball(t, u, (q - .47) / .47) || (q > .9 && Math.abs(u) < .4 ? '#6b4a35' : null)),
  poplar: (s, t) => px0(s * .66, s * 2, (u, q) => ball(t, u, (q - .43) / .43) || (q > .84 && Math.abs(u) < .34 ? '#7a5b40' : null)),
  birch: (s, t) => px0(s * .82, s * 1.5, (u, q, x, y, w) => { const c = ball(t, u, (q - .37) / .37); if (c && !(x === w >> 1 && q > .5)) return c; return x === w >> 1 && q > .4 ? (y % 3 ? '#f3f0e8' : '#8d8a86') : null; }),
  // a flat crown on a bare trunk
  stone: (s, t) => px0(s * 1.25, s * 1.5, (u, q, x, y, w) => ball(t, u, (q - .24) / .24) || (x === w >> 1 && q > .4 ? '#7d5b43' : null)),
  acacia: (s, t) => px0(s * 1.7, s * 1.25, (u, q, x, y, w) => { if (q < .34) return Math.abs(u) < .62 + q * 1.15 ? t[q < .14 ? 2 : u > .35 || q > .26 ? 0 : 1] : null; const b = Math.abs(u) * 3.2; return x === w >> 1 && q > .5 || q <= .56 && Math.abs(b - (.62 - q) * 5) < .5 ? '#6f5137' : null; }),
  // the giants of the forest, a pale trunk under a wide crown
  giant: (s, t) => px0(s * 1.45, s * 1.75, (u, q, x, y, w) => ball(t, u, (q - .3) / .3) || ball(t, (u + .5) / .5, (q - .42) / .14) || (Math.abs(x - (w >> 1)) < 1 && q > .5 ? '#c9b89a' : null)),
  gum: (s, t) => px0(s * 1.15, s * 1.6, (u, q, x, y, w) => ball(t, (u + .28) / .7, (q - .22) / .2) || ball(t, (u - .42) / .56, (q - .42) / .17) || ball(t, (u + .55) / .42, (q - .5) / .12) || (x === w >> 1 && q > .3 ? '#e6dccb' : null)),
  bush: (s, t) => px0(s * .8, s * .55, (u, q) => ball(t, u, (q - .55) / .55)),
  low: (s, t) => px0(s * .5, s * .4, (u, q) => ball(t, u, (q - .55) / .55)),
  // broad leaves straight from the ground
  banana: (s, t) => px0(s * 1.15, s * .95, (u, q) => { const a = Math.abs(u), y = .15 + a * a * .75; return Math.abs(q - y) < .16 && a > .2 ? t[u < 0 ? 2 : 1] : a < .3 && q < .55 ? t[q < .3 ? 2 : 1] : Math.abs(q - .55 - a * .4) < .13 && a > .15 ? t[0] : a < .16 ? '#7f8a45' : null; }),
  cactus: s => px0(s * .8, s * 1.15, (u, q, x, y, w) => { const m = w >> 1, t = LEAF.cactus; if (x === m) return q < .12 ? t[2] : t[1]; if (x === m + 1 && w > 4) return q > .1 ? t[0] : null; if (x === m - 2) return q > .3 && q < .62 ? t[2] : null; if (x === m - 1) return q > .52 && q < .64 ? t[1] : null; if (x === m + 3) return q > .2 && q < .5 ? t[1] : null; if (x === m + 2) return q > .42 && q < .54 ? t[0] : null; return null; }),
  bamboo: (s, t) => px0(s * 1.05, s * 1.5, (u, q, x) => { const top = [.12, 0, .2, .05, .25][x % 5]; return q > top && Math.abs(u) < .35 + (1 - q) * .75 ? t[(x + (q * 7 | 0)) % 3 === 0 ? 2 : u > .3 ? 0 : 1] : null; }),
  coco: (s, t) => palm(Math.max(7, Math.round(s * 1.3)), t, 1.75, 1), date: (s, t) => palm(Math.max(7, Math.round(s * 1.25)), t, 1.25, 0, '#8f6b45'), fern: (s, t) => palm(Math.max(7, Math.round(s * 1.2)), t, 1.05, 0, '#54402f'),
  fan: (s, t) => { const r = Math.max(5, Math.round(s * .85)) | 1; return px0(r, s * 2.3, (u, q, x, y, w, h) => { const a = (y + .5) / w * 2 - 1; return u * u + a * a < 1.05 ? t[a < -.25 ? 2 : u < .3 && a < .4 ? 1 : 0] : x === w >> 1 ? '#a58562' : x === (w >> 1) && y < w + 2 ? '#8a6a45' : null; }); },
};
/* What grows where: trees, then conifers of the woods, then the colour of the grass. */
const FLORA = {
  a: ['giant jungle,giant jungle,coco palm,round wet,banana leaf,coco palm,round jungle,giant wet,banana leaf', 'giant jungle,round jungle,coco palm', { '.': ['#8fc258', '#86ba50'], g: ['#79cc4c', '#70c444'], p: ['#6cc548', '#63bc41'], F: ['#2f7f3a', '#2a7736'], a: ['#86bf4c', '#7ab342'], 5: ['#7fb04c', '#74a644'], 9: ['#7fbb52', '#76b24b'], 6: ['#5f9f58', '#569551'] }],
  b: ['round wet,coco palm,giant wet,banana leaf,round wet,coco palm,round jungle,round leaf|round flame', 'giant wet,coco palm', { '.': ['#a8c265', '#9fb95d'], g: ['#90cc55', '#87c44d'], p: ['#84c44e', '#7bbb47'], F: ['#4a8f3e', '#438639'], a: ['#a4c254', '#97b54a'], 5: ['#a3b45c', '#97a853'], 9: ['#98be5e', '#8fb557'] }],
  c: ['acacia thorn,acacia thorn,round lime,acacia dry,bush thorn,coco palm,round thorn', 'acacia thorn,round thorn', { '.': ['#d1bd78', '#c9b46f'], g: ['#b6c062', '#aeb85b'], p: ['#a6bf5c', '#9eb755'], F: ['#859c4c', '#7c9346'], a: ['#c0b75c', '#b3aa53'], 5: ['#c8ac63', '#bca059'], 9: ['#b9bb6a', '#b1b363'], 4: ['#c9a276', '#bd966b'] }],
  d: ['date date,date date,acacia dry,bush dry,date date,round thorn', 'date date', {}],
  e: ['fan fan,cactus -,bush dry,fan fan,cactus -,round thorn,low olive', 'column cypress,round thorn', { '.': ['#d9bf8a', '#d2b780'], p: ['#a8bd62', '#a0b55b'], g: ['#b3bd6c', '#abb565'], 5: ['#c9a86e', '#bd9c64'], 4: ['#cf9f74', '#c29268'], F: ['#8c9a58', '#839152'] }],
  f: ['round olive,stone stone,column cypress,round olive,round oak,column cypress,stone stone,bush olive', 'stone stone,column cypress', { '.': ['#c6bd80', '#beb578'], g: ['#a6bf66', '#9eb75f'], p: ['#98bb5e', '#90b357'], F: ['#6f934c', '#688b47'], a: ['#c3bb62', '#b6ae59'], 5: ['#b4a868', '#a79b5e'], 9: ['#b4bb76', '#acb36f'] }],
  g: ['round lime,round oak,round cherry,stone fir,bamboo leaf,round lime,round oak|round red', 'spruce fir,bamboo leaf,stone fir', { '.': ['#a2c078', '#9ab870'], p: ['#7cc062', '#74b85b'], F: ['#4f9651', '#488d4b'] }],
  h: ['round oak,round lime,fan palm,giant oak,round oak|round purple', 'stone fir,spruce fir', { '.': ['#a6c46c', '#9ebc65'], g: ['#8dc85c', '#85c055'], p: ['#82c456', '#7abc4f'], F: ['#569a46', '#4f9140'] }],
  i: ['round oak,round lime,round oak,poplar poplar,round lime,round oak', 'spruce fir,round oak', {}],
  j: ['round oak,birch birch,round lime,birch birch,round oak,round lime,spruce fir', 'spruce fir,slim fir,spruce fir', { F: ['#5a9a4c', '#539246'] }],
  k: ['slim fir,birch birch,slim fir,round larch,spruce fir', 'slim fir,slim fir,spruce fir', { '.': ['#a3b684', '#9bae7c'], g: ['#8cb86e', '#84b067'], p: ['#80b266', '#78aa5f'], F: ['#4f8a55', '#48814f'] }],
  l: ['low moss,bush moss,low moss,low moss,birch larch', 'slim fir,low moss', { '.': ['#a9ab80', '#a1a378'], g: ['#93b06c', '#8ba865'], p: ['#88ab64', '#80a35d'], F: ['#6d9058', '#668852'], 5: ['#9d9a6c', '#918e62'], 4: ['#99958f', '#8c8882'] }],
  m: ['gum gum,gum gum,round gum,gum olive|round purple', 'gum gum,stone fir', { '.': ['#c3bd80', '#bbb578'], g: ['#a6bf6c', '#9eb765'], p: ['#99bb64', '#91b35d'], F: ['#7a9a5c', '#739255'], 5: ['#bba86c', '#af9c62'], 4: ['#c98f68', '#bc835d'] }],
  n: ['round oak,fern fern,round cypress,fern fern,round lime,spruce fir', 'spruce fir,fern fern', { g: ['#84cc5c', '#7cc455'], p: ['#78c656', '#70be4f'], F: ['#458f4c', '#3f8646'], '.': ['#9ac472', '#92bc6b'] }],
  o: ['poplar poplar,bush dry,round lime,poplar poplar,low dry', 'spruce fir,poplar poplar', { '.': ['#cdbd8c', '#c5b584'], g: ['#aeb972', '#a6b16b'], p: ['#9fb868', '#97b061'], F: ['#7c9656', '#758e50'], a: ['#c6b664', '#b9a95b'], 5: ['#bfae76', '#b3a26c'], 9: ['#b9b87c', '#b1b075'] }],
  p: ['gum gum,round oak,gum gum,column cypress,bush thorn|round purple', 'gum gum,column cypress', { '.': ['#b5b872', '#adb06b'], g: ['#9bbd62', '#93b55b'], p: ['#8fba5a', '#87b253'], F: ['#5f9148', '#588942'], 5: ['#b0a566', '#a4995c'] }],
  q: ['giant wet,round oak,coco palm,round thorn,round wet', 'giant wet,round oak', { '.': ['#c9ba7c', '#c1b274'], g: ['#a3bf5e', '#9bb757'], p: ['#94bb56', '#8cb34f'], F: ['#618f44', '#5a873f'], a: ['#b9bd54', '#acb04b'], 5: ['#bba764', '#af9b5a'] }],
  v: ['round oak,round lime,round oak,spruce fir|round red', 'spruce fir,slim fir,round oak', { g: ['#88c866', '#80c05f'], p: ['#7cc45e', '#74bc57'] }],
};
function palm(w, t, tall = 1.5, lean = 0, bark = '#8a6a45') { const h = Math.round(w * tall), px = [], m = w >> 1, crown = Math.round(w * .45), dot = (x, y, c) => px.push(x - m, y - h + 1, rgb(c)); for (let y = crown; y < h; y++) dot(m + (lean && y > crown + (h - crown) * .5 ? 1 : 0), y, bark); for (let x = 0; x < w; x++) { const u = Math.abs(x - m) / m, y = Math.round(crown - Math.sin((1 - u) * 1.7) * crown * .75 + u * u * crown * .7); dot(x, y, t[2]); dot(x, y + 1, t[u > .55 ? 0 : 1]); if (x % 2 && u < .8) dot(x, y + 2, t[0]); } return { w, h, px }; }
/* Crowns of trees, drawn once for each size. */
function trees(size, winter, palms, flora) {
  const F = FLORA[flora]; if (F && !(winter && 'gijklnov'.includes(flora))) { const grow = l => l.split(',').flatMap(n => { const [a, t] = n.split(' '); return [.9, 1.12].map(k => PLANT[a](size * k, LEAF[t])); }), some = l => { const [often, rare] = l.split('|'), q = grow(often); return rare ? [...q, ...q, ...(q.length < 16 ? q : []), ...grow(rare).slice(0, rare.includes(',') ? 9 : 1)] : q; }; const few = some((palms && !/coco|date|fan/.test(F[0]) ? 'date palm,fan fan,' : '') + F[0]); return [few, few, grow(F[1])]; }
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

/* A thin edge in a darker shade of the building itself, where it stands before something else. */
const SOFT = 1 - .42 * .6, NEXT = 1 - .42 * .7, DEEP = 1 - .42;
function edged({ px, own, dep, w: W, h: H }, list) {
  const whole = new Int32Array(65536); for (const o of list) whole[o.id + 1] = o.g >= 0 ? -1 - o.g : o.id + 1;
  for (let y = 1; y < H - 1; y++) for (let i = y * W + 1, e = i + W - 2; i < e; i++) {
    const a = own[i]; if (!a || a === 65535) continue; const up = own[i - W], l = own[i - 1], r = own[i + 1], down = own[i + W]; if (up === a && l === a && r === a && down === a) continue;
    let k = 1; const d = dep[i], g = whole[a];
    for (let n = 0; n < 4; n++) { const b = n === 0 ? up : n === 1 ? l : n === 2 ? r : down; if (b === a || b === 65535) continue; if (!b) { if (n < 3 && k > SOFT) k = SOFT; continue; } const by = d - dep[n === 0 ? i - W : n === 1 ? i - 1 : n === 2 ? i + 1 : i + W]; if (by > 5) k = DEEP; else if (k > NEXT && g !== whole[b] && (by > 0 || by === 0 && a > b)) k = NEXT; }
    if (k < 1) px[i] = mul(px[i], k); }
}
// the same for one building alone, for the stage where the city grows
function rimmed({ px, w, h }) { const was = px.slice(); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (was[i] && (x && !was[i - 1] || x < w - 1 && !was[i + 1] || y && !was[i - w])) px[i] = mul(px[i], SOFT); }
// houses of prayer that never had a steeple, by their names
const NO_STEEPLE = /mosque|masjid|cami\b|camii|džamij|dżami|meczet|mezquita|moschee|mosquée|moschea|مسجد|جامع|synagog|sinagog|temple|templo|tempel|świątynia|shrine|jinja|pagod|chùa|đền|vihara|wihara|gurd|mandir|stupa|[寺社院宮庙廟祠堂]|בית|היכל|אוהל|kingdom hall|sala królestwa|klasztor|monaster|convent|parish house|plebania/i;
// the map calls some churches plainly "religious building": their names tell
const CHURCH = /^(ko[sś]ci[oó][lł]|katedra(?! (?:i|[a-ząćęłńóśźż]+(?:ki|gii|yki)) )|archikatedra|bazylika|konkatedra|kolegiata|kaplica|cerkiew|sob[oó]r|sanktuarium|fara|zb[oó]r|iglesia|bas[ií]lica|catedral|parroquia|ermita|capilla|santuario|igreja|capela|matriz|chiesa|cattedrale|duomo|oratorio|pieve|[eé]glise|cathédrale|basilique|chapelle|collégiale|kostel|katedrála|bazilika|kaple|kostol|chrám|crkva|cerkev|katedrala|biserica|catedrala|esgl[eé]sia|церковь|храм|собор|часовня|церква|kirche |dom st|church of|cathedral of|chapel of|basilica of|cathedral basilica)(?![a-zà-žа-я])|((?<![a-z])church|(?<![a-z])cathedral|(?<![a-z])chapel|(?<![a-z])basilica|(?<![a-z])abbey|(?<![a-z])minster|kirche|kapelle|kerk|kirke|kyrka|kirkko|kirik|münster|templom|bažnyčia|baznīca|церковь|собор|храм)$/i, NO_CHURCH = /hotel|hostel|museum|muzeum|museo|musée|parking|metro|station|school|szko|plebania|colegio|caf|bar\b|restaur|street|road|avenue|\bul\.|ulica|garage|shop|dom parafialny|biblio|hospital|house|haus|pfarr|katedra (?:i|anat|eksp|mikro|chem|fiz|bio|inż|elek|mech|gen|histo|farm|patol|geo|info|mat|budo|tech|zarz)|zakład|denkraum|hall$|centre|center|office|apart|tower|parish|^\S+ \d+\w?$/i;
// a house in the clothes of its country. `~` and `^` before a colour: seen by the satellite, ^ among the redder roofs of the place; 9 as a roof: nobody knows its shape
const nearby = d => d.buildings.map(b => { const o = b[7][0] || [0, 0]; return hash((o[0] / FINE / 5 | 0) * 613 + (o[1] / FINE / 5 | 0) * 97 + 11); }); // one number for all houses of a neighbourhood
const reddish = c => parseInt(c.slice(1, 3), 16) > parseInt(c.slice(5, 7), 16) + 60;
const dress = (b, id, style, look, m, near) => {
  const kind = b[0], sky = b[4][0] === '~' || b[4][0] === '^', guess = b[3] === 9, plain = 'RdCIg'.includes(kind); if (!sky && !guess && !(style && plain)) return b;
  b = b.slice(); const o = b[7][0]; if (!o || !o.length) { b[4] = ''; b[3] %= 9; return b; } const r = hash(id * 31 + 7), town = near[id], tall = b[1] * .1, red = b[4][0] === '^'; let A = 0; for (let i = 0; i < o.length; i += 2) { const j = i + 2 < o.length ? i + 2 : 0; A += o[i] * o[j + 1] - o[j] * o[i + 1]; } A = Math.abs(A) / 2 / FINE / FINE * m * m;
  const mine = (r & 1 ? r >>> 4 : town >>> 4) % 1000 / 1000, small = kind === 'd' || A < 260 && tall < 10, pick = (l, k) => l[(r % 5 < 3 ? town >>> k : r >>> k) % l.length];
  if (guess) { let p = !style ? small ? 1 : 0 : small ? style[0] : style[1] * (tall > 14 ? .75 : 1) * (kind === 'R' ? 1 : .45); if (style && sky && style[3].some(reddish) && p > .1) p += red ? .22 : -.12; b[3] = mine < p ? (style ? (r >>> 11) % 100 < style[2] * 100 : 1) ? 2 : 1 : 0; }
  const form = b[3] % 10, own = b[4] && !sky, dull = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), g = (v[0] + v[1] + v[2]) / 3; return v.map(x => Math.round(g + (x - g) * .74).toString(16).padStart(2, '0')).join(''); }, seen = sky ? dull(b[4]) : '', tone = /[wb]/.test(look) && tall < 26 && r % 6;
  if (!own) { if (sky && (form === 3 || form === 4 || form === 6)) b[4] = ''; else if (!plain || !style) b[4] = !style && look.includes('t') && (red || r % 9 < 4) ? '' : seen; else if (tone && kind !== 'g') b[4] = ''; else if (form > 2) b[4] = ''; else if (form) { let l = style[3]; if (sky && r % 4) { const q = l.filter(c => reddish(c) === red); if (q.length) l = q; } b[4] = pick(l, 9).slice(1); } else b[4] = seen && (A > 260 || r % 3 === 0) ? seen : style[4] ? style[4][(r >>> 8) % style[4].length].slice(1) : seen; }
  if (style && !b[5] && !tone && (kind === 'R' || kind === 'd' || kind === 'C' && tall < 26 && r % 3)) { const l = kind !== 'd' && tall > (style === ARCH.S ? 10 : 21) ? style[6] : style[5]; if (l) b[5] = pick(l, 13).slice(1); }
  return b;
};
const prayer = (b, titles) => { if (b[0] !== 'C' && b[0] !== 'R' && b[0] !== 'd' || !b[6] || !titles) return b; const t = String(titles[b[6]]).split('\n')[0]; if (!t || !CHURCH.test(t) || NO_CHURCH.test(t) || NO_STEEPLE.test(t)) return b; const c = b.slice(); c[0] = 'h'; if (c[8] < 0) { if (!(c[3] % 10)) c[3] = 2; if (c[1] === 90) c[1] = 170; /* nine metres is only the guess for an unknown building */ } return c; };
/* The map knows the outline of a church and seldom its roof. So the roof follows the outline, and the steeple stands at the western end. */
function churches(list, groups, d, meters, kz, S) {
  const area = b => { const r = b[7][0]; let a = 0; for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return Math.abs(a) / 2 / FINE / FINE * meters * meters; }, name = b => { const t = d.titles && d.titles[b[6]]; return t ? String(t).split('\n')[0] : ''; }, q = (270 - (d.angle || 0)) * Math.PI / 180, west = d.west || [Math.sin(q), -Math.cos(q)];
  // without a name the town decides: where most houses of prayer are not churches, or few names are in Latin or Cyrillic letters
  let named = 0, others = 0; for (const o of list) if (o.b[0] === 'h') { const t = name(o.b); if (t) { named++; if (NO_STEEPLE.test(t)) others++; } } const far = (d.titles || []).filter(t => /[\u0600-\u06ff\u0900-\u097f\u0e00-\u0e7f\u3040-\u30ff\u4e00-\u9fff]/.test(t)).length > .3 * (d.titles || []).length || others > named / 2, plain = b => { const t = name(b); return t ? NO_STEEPLE.test(t) : far; };
  const single = [];
  for (const o of list) if (o.b[0] === 'h' && o.g < 0) { const f = o.b[3] % 10, A = area(o.b), bare = plain(o.b); if (!f && A >= 1500 && !bare) o.form = 2; if (A > 60 && !bare && (o.form || f === 1 || f === 2)) single.push([o, A]); }
  for (const l of groups.values()) { if (l[0].b[0] !== 'h') continue;
    const all = l.map(o => [o, area(o.b)]).sort((a, b) => b[1] - a[1]), [nave, A] = all[0], rest = all.slice(1);
    if (nave.b[3] === 0 && nave.b[2] === 0 && rest.length && rest.every(([o]) => o.b[2] === nave.b[1] && o.b[7][0].length === 24)) { // our own nave with a spire
      nave.form = 2; if (rest.length === 1) { const at = westEnd(nave.b[7], west, meters); if (at) { const o = rest[0][0], c = o.b.slice(), r = c[7][0]; let u = 0, v = 0; for (let i = 0; i < 24; i += 2) { u += r[i] / 12; v += r[i + 1] / 12; } c[7] = [r.map((x, i) => x + (i & 1 ? at.v - v : at.u - u))]; o.b = c; o.u += (at.u - u) / FINE; o.v += (at.v - v) / FINE; } }
      for (const [o] of rest) o.base *= .5; continue; }
    if (plain(nave.b)) continue;
    // where the map describes some roofs only the towers without one get a point
    const told = l.some(o => o.b[3] || o.b[0] !== 'h');
    for (const [o, a] of all) { if (o.b[3] || o.b[0] !== 'h' || a < 3) continue; const tower = a < 170 && o.h > nave.h * 1.1 && o.h > 14 * kz; if (told && !tower || all.some(([p, pa]) => p !== o && p.h > o.h + 1 && pa > a * .3 && (within(o.b[7], ...middle(p.b)) || within(p.b[7], ...middle(o.b)) && p.base <= o.h + 1))) continue; o.form = tower ? 3 : 2; }
  }
  for (const [o, A] of single) { const at = westEnd(o.b[7], west, meters); if (!at) continue; const w = Math.max(1, Math.round(Math.min(at.wide * .6, 10, Math.sqrt(A) * .33) / meters * S * .6)), hall = o.h * .72; o.tower = { ...at, w, hh: Math.round(Math.max(9 * kz, hall * (A > 900 ? 1.15 : .9))) }; o.over = o.tower.hh + w * 3 - (o.h - hall); }
}
/* Mosques, the temples of the East and stadiums: what makes them look like themselves. New parts share the number of their building. */
function prayers(list, d, meters, kz, F) {
  const out = [], m = F / meters, city = hash((d.titles || []).length * 31 + list.length), spires = list.filter(o => o.b[0] === 'M' && o.b[1] > 200 && o.b[3] % 10 === 3).map(o => [o.u, o.v]);
  const size = b => { const r = b[7][0]; let a = 0; for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0; a += r[i] * r[j + 1] - r[j] * r[i + 1]; } return Math.abs(a) / 2 / m / m; };
  const disc = (u, v, r, n = 12) => { const q = []; for (let k = 0; k < n; k++) q.push(Math.round(u + r * m * Math.cos((k + .5) / n * 2 * Math.PI)), Math.round(v + r * m * Math.sin((k + .5) / n * 2 * Math.PI))); return q; };
  const grown = (r, u, v, k) => r.map((x, i) => Math.round(i & 1 ? v + (x - v) * k : u + (x - u) * k));
  // from metres: ring, foot, top, shape of the roof, height of the roof, colours
  const add = (o, ring, foot, top, form, rise, roof, wall, kind = o.b[0]) => { const b = [kind, Math.round(top * 10), Math.round(foot * 10), form ? form + 10 * Math.max(1, Math.round(rise)) : 0, roof || '', wall || '', o.b[6], [ring], -1], c = middle(b); out.push({ id: o.id, b, u: o.u, v: o.v, k: o.k + .001 * (1 + out.length % 50), z: o.z, h: b[1] * .1 * kz, base: b[2] * .1 * kz, g: -1, of: o }); return c; };
  // the dome of a mosque mapped as a separate part, without a word about its shape
  const lead = ['8fb3a4', 'e4ddcc', '8a9cab', 'cdb67c', '9aa3ab', '6f9f86'][city % 6], domes = []; for (const o of list) { const b = o.b; if (b[0] !== 'M' || b[3] || b[7].length !== 1 || b[7][0].length < 12) continue; const r = b[7][0], [u, v] = middle(b), R0 = []; for (let i = 0; i < r.length; i += 2) R0.push(Math.hypot(r[i] - u, r[i + 1] - v) / m); const a = Math.min(...R0), e = Math.max(...R0); const tall = (b[1] - b[2]) / 10; if (e > 24 || a < e * .74 || tall < e * .4) continue; o.b = b.slice(); if (e < 2.4) o.b[3] = 3 + 10 * Math.max(1, Math.round(tall * .2)); else { o.b[3] = 4 + 10 * Math.max(1, Math.round(Math.min(e, b[2] ? tall : tall * .5))); domes.push([u, v]); if (b[4]) o.b[4] = lead; } }
  for (const o of list) {
    const b = o.b, kind = b[0]; if (!'MJTHYS'.includes(kind) || o.g >= 0 || b[2] > 0 || !b[7][0] || b[7][0].length < 6 || b[3]) continue;
    const A = size(b), side = Math.sqrt(A), [u, v] = middle(b), h = b[1] / 10; if (A < 25) continue;
    if (kind === 'S') { if (A > 3500 && b[7].length === 1) o.bowl = [u, v]; continue; }
    if (kind === 'Y') { o.form = 2; continue; }
    if (kind === 'M') {
      if (A > 60 && !domes.some(([a, e]) => within(b[7], a, e))) { const r = Math.min(13, side * .3), dome = lead; add(o, disc(u, v, r), h * .6, h + r * 1.05, 4, r * .95, dome, ''); }
      if (!spires.some(([a, e]) => Math.hypot(a - o.u, e - o.v) * meters < side * .8 + 25)) { const r = b[7][0], tall = Math.max(h * 2.2, Math.min(46, 17 + side * .5)), far = []; for (let i = 0; i < r.length; i += 2) far.push([Math.hypot(r[i] - u, r[i + 1] - v), r[i], r[i + 1]]); far.sort((a, e) => e[0] - a[0]); const n = A > 3000 ? 4 : A > 900 ? 2 : 1, used = []; for (const [, p, q] of far) { if (used.length >= n) break; if (used.some(w => Math.hypot(w[0] - p, w[1] - q) < side * m * .5)) continue; used.push([p, q]); const w = Math.max(1.1, Math.min(2, side * .06)), P = p + (u - p) * .06, Q = q + (v - q) * .06; add(o, disc(P, Q, w, 8), 0, tall, 3, tall * .2, '', 'f3ecdc'); add(o, disc(P, Q, w * 1.6, 8), tall * .62, tall * .66, 0, 0, '', 'e9dfc8'); } }
      continue;
    }
    const r = b[7][0];
    if (kind === 'J') { // wide eaves, one above the other
      const dark = b[4] || ['58626e', '4e5a63', 'b9813a', '56705e', '6b6460'][A > 500 ? city % 4 : (city + o.id) % 5], tower = A < 160 && h > 15, tiers = tower ? Math.min(7, Math.round(h / 5)) : A > 260 ? 2 : 1; o.b = b.slice(); o.b[1] = Math.round((tower ? h / tiers : h) * 7); o.h = o.b[1] * .1 * kz; let foot = o.b[1] / 10, k = 1;
      for (let i = 0; i < tiers; i++) { const w = Math.min(7, side * k * .3), rise = tower ? 2 : w; add(o, grown(r, u, v, k * 1.16), foot - .4, foot + rise, 2, rise, dark, 'd9c9ac'); if (i + 1 < tiers) { const top = foot + rise * .55 + (tower ? h / tiers * .7 : 3.2); k *= tower ? .9 : .58; add(o, grown(r, u, v, k), foot, top, 0, 0, dark, ''); foot = top; } }
      if (tower) add(o, disc(u, v, .5, 6), foot, foot + 5, 3, 4, 'd8b04a', 'd8b04a'); continue;
    }
    if (kind === 'T') { const [T1, T2] = d.land === 'MMR' ? ['7c3f2c', 'a5502f'] : d.land === 'KHM' ? ['b5503a', 'd08a3c'] : ['3f8a52', 'd8692c'], w = Math.min(9, side * .38); o.b = b.slice(); o.b[1] = Math.round(Math.min(h, 9) * 7); o.h = o.b[1] * .1 * kz; const foot = o.b[1] / 10; add(o, grown(r, u, v, 1.14), foot - .4, foot + w * .55, 2, w * .55, T1, ''); add(o, grown(r, u, v, 1.02), foot + w * .1, foot + w * .85, 2, w * .75, T2, ''); add(o, grown(r, u, v, .72), foot + w * .4, foot + w * 1.3, 2, w * .9, T2, 'e4b440'); if (A > 220) { const p = far1(r, u, v), R0 = Math.min(6, side * .16); add(o, disc(p[0], p[1], R0), 0, R0 * 1.4, 4, R0, 'e6b83f', 'efe6cf'); add(o, disc(p[0], p[1], R0 * .4, 8), R0, R0 * 4.2, 3, R0 * 3, 'e6b83f', 'e6b83f'); } continue; }
    // India: a tower of ever smaller storeys
    const tall = Math.max(h * 1.6, Math.min(32, side * .8)), R0 = side * .24, hue = ['e2c089', 'd98f63', 'efe6d2', 'cfa26f'][city % 4], n = 5; for (let i = 0; i < n; i++) add(o, disc(u, v, R0 * 1.3 * (1 - i / n * .75), 4), h * .5 + (tall - h * .5) * i / n, h * .5 + (tall - h * .5) * (i + 1) / n, 0, 0, hue, hue); add(o, disc(u, v, R0 * .3, 8), tall, tall + R0 * .5, 4, R0 * .4, 'e2b04a', hue);
  }
  return out;
}
const far1 = (r, u, v) => { let best = [0, u, v]; for (let i = 0; i < r.length; i += 2) { const l = Math.hypot(r[i] - u, r[i + 1] - v); if (l > best[0]) best = [l, r[i] + (r[i] - u) * .25, r[i + 1] + (r[i + 1] - v) * .25]; } return [best[1], best[2]]; };
const middle = b => { const r = b[7][0]; let u = 0, v = 0; for (let i = 0; i < r.length; i += 2) { u += r[i]; v += r[i + 1]; } return [u * 2 / r.length, v * 2 / r.length]; };
const within = (rings, u, v) => { let q = false; for (const r of rings) for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, a = r[i + 1], e = r[j + 1]; if (a <= v !== e <= v && u < r[i] + (r[j] - r[i]) * (v - a) / (e - a)) q = !q; } return q; };
// where the nave ends in the west: the middle of the building there and its width
function westEnd(rings, west, meters) {
  const r = rings[0]; let best = 0, ax = 1, ay = 0; for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, p = r[j] - r[i], q = r[j + 1] - r[i + 1], l = Math.hypot(p, q); if (l > best) { best = l; ax = p / l; ay = q / l; } } if (!best) return null;
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; const span = () => { a0 = b0 = 1e9; a1 = b1 = -1e9; for (let i = 0; i < r.length; i += 2) { const p = r[i] * ax + r[i + 1] * ay, q = -r[i] * ay + r[i + 1] * ax; a0 = Math.min(a0, p); a1 = Math.max(a1, p); b0 = Math.min(b0, q); b1 = Math.max(b1, q); } }; span();
  if (b1 - b0 > a1 - a0) { [ax, ay] = [-ay, ax]; span(); } if (ax * west[0] + ay * west[1] > 0) { ax = -ax; ay = -ay; span(); }
  const m = FINE / meters, step = (b1 - b0) / 24; for (let p = a0 + 3 * m; p < (a0 + a1) / 2; p += 2 * m) { let run = 0, most = 0, end = 0; for (let k = 0; k <= 24; k++) { const q = b0 + (k + .5) * step; if (k < 24 && within(rings, p * ax - q * ay, p * ay + q * ax)) { run++; if (run > most) { most = run; end = k; } } else run = 0; } const wide = most * step / m; if (wide > 4) { const q = b0 + (end + 1 - most / 2) * step, t = Math.min(wide * .28, 4) * m, c = Math.max(p, a0 + t); return { u: c * ax - q * ay, v: c * ay + q * ax, wide }; } } return null;
}
// Seen from above and from far away true heights look flat, so the ground is drawn higher: gentle hills up to twice, high mountains as they are.
const TALL = [[0, 1.2], [15, 1.5], [40, 2], [130, 2], [300, 1.5], [600, 1.1], [900, 1]];
function taller(d) {
  if (d.taller) return d.taller; const r = Float32Array.from(d.relief).sort(), q = (r[r.length * .99 | 0] - r[r.length * .01 | 0]) * .1 * 2500 / (d.meters * d.tiles); let i = 1; while (i < TALL.length - 1 && TALL[i][0] < q) i++;
  const [a, b] = [TALL[i - 1], TALL[i]]; let k = a[1] + (b[1] - a[1]) * Math.min(1, (q - a[0]) / (b[0] - a[0]));
  // but a hill in front must not hide the city behind it: at most 4% more than in true heights
  const R = d.relief, rs = Math.round(Math.sqrt(R.length)), up = .2 * HILL / d.meters / (d.tiles / (rs - 1)), hides = k => { let sum = 0; for (let a = 1 - rs; a < rs; a++) { let best = 1e9; for (let x = rs - 1 + Math.min(0, a), y = x - a; x >= 0 && y >= 0; x--, y--) { const h = x + y - R[y * rs + x] * up * k; if (h > best + .13) sum++; else if (h < best) best = h; } } return sum / rs / rs; };
  if (k > 1.1) { const most = hides(1) + .04; while (k > 1.1 && hides(k) > most) k -= .1; } return d.taller = k;
}
function makeCity(d, x0, y0, n, winter, wide) {
  const S = wide / 2 / n, kz = S * UP / d.meters, kh = S * HILL / d.meters * (d.relief ? taller(d) : 1), M = d.pixels / d.tiles, W = wide, half = wide / 2, G = d.ground, MP = d.pixels;
  const look = d.look || '', style = styleOf(d), tone = LOOK[(look.match(/[twb]/) || [])[0] === 't' && style ? 'none' : look.match(/[twb]/)], onRoof = style ? style[7] : 'c', stoneWall = !!style && [ARCH.C, ARCH.K, ARCH.D, ARCH.I, ARCH.J].includes(style);
  // ---- the relief
  const R = d.relief, rs = R ? Math.round(Math.sqrt(R.length)) : 0, rt = d.tiles / (rs - 1); let low = Infinity; if (R) for (let y = y0 / rt | 0; y <= Math.min(rs - 1, Math.ceil((y0 + n) / rt)); y++) for (let x = x0 / rt | 0; x <= Math.min(rs - 1, Math.ceil((x0 + n) / rt)); x++) low = Math.min(low, R[y * rs + x]);
  const lift = R ? (u, v) => { const a = (u + x0) / rt, b = (v + y0) / rt, i = Math.max(0, Math.min(rs - 2, a | 0)), j = Math.max(0, Math.min(rs - 2, b | 0)), s = a - i, t = b - j, k = j * rs + i; return ((R[k] * (1 - s) + R[k + 1] * s) * (1 - t) + (R[k + rs] * (1 - s) + R[k + rs + 1] * s) * t - low) * .1 * kh; } : () => 0;
  // light from the left, by the rise of the ground over 2.4 tiles; `grade` turns that rise into metres on a metre
  const grade = 1 / (2.4 * kh * d.meters), unit = 16 / S * 1.1 / HILL, light = (du, dv) => Math.max(.55, Math.min(1.17, 1 - (du * -.022 + dv * .02) * unit));
  // tops are a little lighter and valleys a little darker than the ground around them
  const above = R && (() => { const w = Math.max(2, Math.round(260 / d.meters / rt)), A = new Float32Array(rs * rs), B = new Float32Array(rs * rs); for (const [from, to, a, b] of [[R, A, 1, rs], [A, B, rs, 1]]) for (let l = 0; l < rs; l++) for (let i = 0; i < rs; i++) { let sum = 0, k = 0; for (let j = Math.max(0, i - w); j <= Math.min(rs - 1, i + w); j++) { sum += from[l * b + j * a]; k++; } to[l * b + i * a] = sum / k; } for (let i = 0; i < B.length; i++) B[i] = R[i] - B[i]; return lifter(B, d.tiles, x0, y0, 0, kh); })(), crest = (u, v) => 1 + Math.max(-.13, Math.min(.1, above(u, v) / S * .035));
  // houses take a part of the light of their hill, or a hill full of houses would look flat
  const glow = (u, v) => { const du = lift(u + 3, v) - lift(u - 3, v), dv = lift(u, v + 3) - lift(u, v - 3), m = Math.min(1, Math.sqrt(du * du + dv * dv) * grade * .4 / .06); return Math.max(.8, Math.min(1.08, 1 + (light(du * .4, dv * .4) * crest(u, v) - 1) * .55 * m)); };
  // ---- buildings in this square
  const list = []; let top = 40;
  d.buildings.forEach((b, id) => {
    b = prayer(b, d.titles); b = dress(b, id, style, look, d.meters, d.near || (d.near = nearby(d))); const o = b[7][0]; let su = 0, sv = 0; if (!o) return; for (let i = 0; i < o.length; i += 2) { su += o[i]; sv += o[i + 1]; } const u = su / o.length * 2 / FINE - x0, v = sv / o.length * 2 / FINE - y0;
    if (u < 0 || v < 0 || u >= n || v >= n) return;
    // a house on the edge of the square is cut along it, or a part of it would hang in the air
    const X0 = x0 * FINE, Y0 = y0 * FINE, far = n * FINE; if (o.some((p, i) => { const q = p - (i & 1 ? Y0 : X0); return q < -1 || q > far + 1; })) { b = [...b]; b[7] = b[7].map(r => [[0, X0, 1], [0, X0 + far, -1], [1, Y0, 1], [1, Y0 + far, -1]].reduce((r, [ax, at, way]) => { const out = []; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, a = (r[i + ax] - at) * way, e = (r[j + ax] - at) * way; if (a >= 0) out.push(r[i], r[i + 1]); if (a >= 0 !== e >= 0) { const t = a / (a - e); out.push(Math.round(r[i] + (r[j] - r[i]) * t), Math.round(r[i + 1] + (r[j + 1] - r[i + 1]) * t)); } } return out; }, r)); if (b[7][0].length < 6) return; b[7] = b[7].filter(r => r.length >= 6); }
    const z = lift(u, v), h = b[1] * .1 * kz; top = Math.max(top, z + h + 14 - (u + v) * S / 2);
    // a wall climbs a hill in short steps
    if (R && b[0] === 'W' && o.length === 8 && b[7].length === 1) { const du = o[2] - o[0], dv = o[3] - o[1], at = k => lift((o[0] + du * k) / FINE - x0, (o[1] + dv * k) / FINE - y0), long = Math.hypot(du, dv) / FINE * d.meters, m = Math.min(long / 5, Math.max(Math.abs(at(1) - at(0)), Math.abs(at(.5) - at(0)) * 2, Math.abs(at(1) - at(.5)) * 2) / 3) | 0;
      if (m > 1) { const eu = o[4] - o[6], ev = o[5] - o[7]; for (let k = 0; k < m; k++) { const a = k / m, e = (k + 1) / m, q = [o[0] + du * a, o[1] + dv * a, o[0] + du * e, o[1] + dv * e, o[6] + eu * e, o[7] + ev * e, o[6] + eu * a, o[7] + ev * a], cu = (q[0] + q[4]) / 2 / FINE - x0, cv = (q[1] + q[5]) / 2 / FINE - y0; list.push({ id, b: [...b.slice(0, 7), [q], -1], u: cu, v: cv, k: cu + cv, z: lift(cu, cv), h, base: 0, g: -1 }); } return; } }
    list.push({ id, b, u, v, k: u + v, z, h, base: b[2] * .1 * kz, g: b[8], drape: !!R && b[0] === 'W' && o.length > 8 && b[8] < 0 && !(b[3] % 10) });
  });
  list.sort((a, b) => a.k - b.k);
  // what stands on something else comes after it
  const groups = new Map(); for (const o of list) if (o.g >= 0) (groups.get(o.g) || groups.set(o.g, []).get(o.g)).push(o);
  churches(list, groups, d, d.meters, kz, S); for (const o of prayers(list, d, d.meters, kz, FINE)) list.push(o); for (const o of list) if (o.over > 0) top = Math.max(top, o.z + o.h + o.over + 14 - (o.u + o.v) * S / 2);
  const bounds = o => { if (o.bb) return o.bb; let a = 1e9, b = -1e9, c = 1e9, e = -1e9; const r = o.b[7][0]; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); b = Math.max(b, r[i]); c = Math.min(c, r[i + 1]); e = Math.max(e, r[i + 1]); } return o.bb = [a, b, c, e]; };
  const over = (p, o) => p.h <= o.base + 2 * kz && p !== o || p.h < o.h && p.base <= o.base && (p.bb[1] - p.bb[0]) * (p.bb[3] - p.bb[2]) > (o.bb[1] - o.bb[0]) * (o.bb[3] - o.bb[2]);
  for (const l of groups.values()) { if (l.length < 2 || l.length > 600) continue; l.forEach(bounds); l.sort((a, b) => a.base - b.base || a.h - b.h); for (const o of l) for (const p of l) { const a = p.bb, b = o.bb; if (p !== o && a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3] && over(p, o)) o.k = Math.max(o.k, p.k + .0001); } }
  list.sort((a, b) => a.k - b.k);
  if (R) for (let i = 0; i <= 64; i++) for (let j = 0, u = i / 64 * n, v = 0; j <= 64; v = ++j / 64 * n) top = Math.max(top, lift(u, v) + 8 - (u + v) * S / 2);
  // the parts of one building stand on one level; on a steep slope that level is high enough for the uphill side
  if (R) { const step = (o, f) => { const r = o.b[7][0]; for (let i = 0; i < r.length; i += 2) f(lift(r[i] / FINE - x0, r[i + 1] / FINE - y0)); }, level = l => { let sum = 0, k = 0, hi = -1e9, tall = 0; for (const o of l) { tall = Math.max(tall, o.h); if (l.length > 1 && o.base > 1) continue; step(o, z => { sum += z; k++; hi = Math.max(hi, z); }); } if (!k) return; const z = Math.max(sum / k, hi - tall * .55); for (const o of l) o.z = z; };
    const owned = new Set(); for (const l of groups.values()) { level(l); for (const o of l) owned.add(o); } for (const o of list) if (!owned.has(o) && !o.of) level([o]); for (const o of list) if (o.of) o.z = o.of.z; }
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
    const T = table(winter ? SNOW : { ...GROUND, ...(FLORA[d.flora] || [])[2], ...(look.includes('D') ? DRY : null) }), foam = rgb(winter ? '#d9ebf2' : '#a9dcef'), bank = rgb(winter ? '#5b8ca8' : '#2f76a6'), edge = [rgb('#8a5f43'), rgb('#6b4735')], pace = .9 / S;
    const road = new Uint8Array(256); for (const L of [49, 50, 51, 107, 100, 84, 116, 121]) road[L] = 1; if (look.includes('Y') && !winter) T[0][100] = T[1][100] = rgb('#e3b341'); const soft = new Uint8Array(256); for (const L of 'F.gpmafs45789') soft[L.charCodeAt(0)] = 1; const stone = (winter ? ['#a7afb8', '#c3cad2', '#8d97a3'] : look.includes('D') ? ['#c9a878', '#b8946a', '#d6ba8c'] : ['#c4bfb2', '#b0aa9d', '#d6d1c3']).map(rgb);
    // the colour that a satellite sees here, taken over by the soft grounds; each letter keeps its own brightness
    const TN = d.tint && !winter ? d.tint.ground : null, tn = d.tiles / 2, SHARE = { '.': .72, 4: .75, 5: .55, 6: .35, 9: .5, 8: .4, a: .5, P: .35, I: .35, b: .45, g: .2, p: .18, F: .3, y: .25, 3: .3 }, CN = 4 * n, dyed = [], share = new Float32Array(256); for (const k in SHARE) share[k.charCodeAt(0)] = SHARE[k];
    const dye = (L, q) => { // one cell of a quarter of a tile
      const u = Math.max(0, Math.min(tn - 1.001, ((q % CN + .5) / 4 + x0) / 2 - .5)), v = Math.max(0, Math.min(tn - 1.001, (((q / CN | 0) + .5) / 4 + y0) / 2 - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, at = j * tn + i, p0 = TN[at], p1 = TN[at + 1], p2 = TN[at + tn], p3 = TN[at + tn + 1], w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b, one = s => ((p0 >> s & 31) * w0 + (p1 >> s & 31) * w1 + (p2 >> s & 31) * w2 + (p3 >> s & 31) * w3) * 8 + 4, c0 = one(10), c1 = one(5), c2 = one(0);
      const m = (c0 * 3 + c1 * 5 + c2) / 9, s0 = T[0][L], lum = ((s0 & 255) * 3 + (s0 >> 8 & 255) * 5 + (s0 >> 16 & 255)) / 9 * Math.max(.6, Math.min(1.22, .45 + m / 215)), k = lum / m, f = x => Math.max(0, Math.min(250, Math.round((m + (x - m) * 1.08) * k))); return mix(s0, (f(c0) | f(c1) << 8 | f(c2) << 16 | 255 << 24) >>> 0, share[L]); };
    const seas = d.tint && !winter && d.tint.water.length ? (() => { const c = d.tint.water, m = (c[0] * 3 + c[1] * 5 + c[2]) / 9 || 1, base = T[0][119], mud = c[0] > c[2] - 4, k = 138 / m * Math.max(.86, Math.min(1.16, .8 + m / 260)), w = rgb(c.map(x => Math.max(0, Math.min(245, Math.round((m + (x - m) * 1.1) * k))))); return mix(base, w, mud ? .62 : .5); })() : 0; if (seas) { T[0][119] = seas; T[1][119] = mul(seas, .97); T[0][41] = T[1][41] = mul(seas, 1.06); }
    // slope and light for each fifth of a tile, by the heights six steps to each side
    const Q = 5 * n + 2, steep = new Float32Array(R ? Q * Q : 0), shine = new Float32Array(R ? Q * Q : 0); if (R) { const tops = [], E = Q + 12, Z = new Float32Array(E * E); for (let j = 0, o = 0; j < E; j++) for (let i = 0; i < E; i++) Z[o++] = lift((i - 5.5) / 5, (j - 5.5) / 5); for (let j = 0; j < Q; j++) for (let i = 0, top = 1; i < Q; i++) { if (!(i & 3)) top = j & 3 ? tops[i >> 2] : tops[i >> 2] = crest((i + 1.5) / 5, (j + 1.5) / 5); const o = (j + 6) * E + i + 6, du = Z[o + 6] - Z[o - 6], dv = Z[o + 6 * E] - Z[o - 6 * E], q = j * Q + i; const g = steep[q] = Math.sqrt(du * du + dv * dv) * grade; shine[q] = (1 + (light(du, dv) - 1) * Math.min(1, g / .07)) * top; } }
    for (let x = 0; x < W; x++) {
      if (!(x & 15)) yield; const a = (x + .5 - half) / S, from = Math.abs(a), end = 2 * n - from, far4 = pace * 4; let last = -1, zt = from, za = lift((from + a) / 2, (from - a) / 2), zs = 0, zn = from; // the height changes slowly: worked out for every fourth sample
      for (let t = from, step = 1.9 / S; t < end; t += step) {
        if (R && t >= zn) { za = lift((t + a) / 2, (t - a) / 2); zt = t; zn = t + far4 - pace / 2; const e = Math.min(end, t + far4); zs = e > t ? (lift((e + a) / 2, (e - a) / 2) - za) / (e - t) : 0; step = Math.max(.45 / S, Math.min(2 / S, .95 / Math.max(.1, S / 2 - zs))); }
        const u = (t + a) / 2, v = (t - a) / 2, y = Math.round(oy + t * S / 2 - (R ? za + zs * (t - zt) : 0));
        // the next sample would paint over a sample that stays in the same row
        if (y === last && t + step < end) continue; if (last < 0) last = y;
        const mx = Math.min(MP - 1, (u + x0) * M | 0), my = Math.min(MP - 1, (v + y0) * M | 0), L = G[my * MP + mx], r = hash(mx * 7919 + my * 104729 | 0), t7 = T[r % 7 < 2 ? 1 : 0]; let col = t7[L];
        if (TN && share[L]) { const D0 = dyed[L] || (dyed[L] = new Uint32Array(CN * CN * 2)), q = Math.min(CN - 1, v * 4 | 0) * CN + Math.min(CN - 1, u * 4 | 0); if (!D0[q]) { const c = D0[q] = dye(L, q); D0[q + CN * CN] = mul(c, .96); } col = D0[r % 7 < 2 ? q + CN * CN : q]; }
        if (L === 119) { const b1 = G[Math.max(0, my - 2) * MP + mx], b2 = G[my * MP + Math.max(0, mx - 2)]; if (b1 !== 119 || b2 !== 119) col = seas ? mul(seas, .76) : bank; else if (G[Math.max(0, my - 5) * MP + mx] !== 119 && r % 3) col = foam; else if ((mx + my * 3 + (hash(my) % 40)) % 47 < 4 && hash(my >> 1) % 3 === 0) col = foam; }
        else if (L === 70 && r % 5 === 0) col = mul(col, .92); else if (L === 97 && (mx + my >> 2) % 3 === 0) col = mul(col, .9); else if (L === 115 && (mx >> 3) % 2) col = mul(col, 1.05); else if (L === 75 && (mx + my) % 9 === 0) col = mul(col, 1.12);
        let k = 0; if (R && L !== 119) { const q = (v * 5 | 0) * Q + (u * 5 | 0), g = steep[q]; k = shine[q]; if (L === 98) k = 1 + (k - 1) * Math.min(.6, g * 3); // a beach is smoothed by the waves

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
  const rims = new Float32Array(W).fill(-1), rim = x => { if (x < 0 || x >= W) return 1e9; if (rims[x] < 0) { const a = (x + .5 - half) / S, t = 2 * n - Math.abs(a); rims[x] = oy + t * S / 2 - lift((t + a) / 2, (t - a) / 2); } return rims[x]; };
  const house = (B, o, dx, dy) => {
    const b = o.b, kind = b[0], rnd = hash((o.g >= 0 ? o.g + 5000 : o.id) * 97 + 13), form = o.form || b[3] % 10, given = (b[3] / 10 | 0) % 1000 * kz, sight = kind === 'm' || kind === 'a' || kind === 'x' || kind === 'p', tall = b[1] * .1, meters = d.meters, rings = b[7], z = o.z, h = Math.max(2, o.h), base = o.base;
    const warm = b[5] && parseInt(b[5].slice(0, 2), 16) > parseInt(b[5].slice(4), 16) + 7, set = kind === 'R' ? tall > 21 ? 'T' : 'R' : kind === 'C' && tall > 38 && !warm ? 'G' : sight ? 'h' : kind; let wall = rgb(b[5] && '#' + b[5].replace('#', '') || tone && tone !== LOOK.t && tall < 30 && LOOK[tone === LOOK.w ? 'w' : 'b'][rnd % 4] || WALLS[set][rnd % WALLS[set].length]);
    const pitched = form > 0; let roof; if (!b[4] && kind === 'M' && form === 4) roof = rgb(['#8fb3a4', '#e4ddcc', '#8a9cab', '#9aa3ab'][rnd % 4]); else if (b[4]) { let v = hex('#' + b[4]); if (v[0] > v[1] + 45 && v[2] > v[1] + 15 && v[0] > v[2] + 30) v[2] = v[1] + 10; /* mappers often call brick red crimson */ const m = (v[0] + v[1] + v[2]) / 3; if (form === 3 && Math.max(...v) - Math.min(...v) < 14 && m > 140 && m < 190) v = v.map(x => x * .5); v = v.map(x => { const q = 255 * Math.pow(Math.max(0, m + (x - m) * (style ? 1.24 : 1.45)) / 255, .78); return Math.min(255, Math.round(q / 14) * 14); }); roof = rgb(v); } else if (form === 6 && (sight || kind === 'h')) roof = rgb(['#3f8f6a', '#c8553f', '#4a7db8', '#dba83c', '#3f9a94'][hash(o.id * 31 + 7) % 5]); else if (form === 4 || form === 5 && base > 4) roof = rgb(['#8b99aa', '#96a5a4', '#97a3ae'][rnd % 3]); else if (sight || kind === 'W' || kind === 'O' || kind === 'S') roof = mul(wall, 1.04); else if (kind === 'q') roof = rgb('#d5ecef'); else if (kind === 'J') roof = rgb(['#58626e', '#4e5a63', '#6a6a70'][rnd % 3]); else if (kind === 'T') roof = rgb('#d0672f'); else if (tone && tall < 26 && kind !== 'g' && rnd % 6) roof = rgb(tone[(rnd >>> 8) % tone.length]); else roof = rgb(ROOFS[pitched ? 'tile' : 'flat'][(rnd >>> 8) % (pitched ? 7 : 9)]);
    if (sight || kind === 'h') { const pale = c => (c >> 16 & 255) + (c >> 8 & 255) + (c & 255) > 705 ? rgb('#ece6da') : c; wall = pale(wall); roof = pale(roof); } if (winter && set !== 'G') roof = mix(roof, rgb('#f3f7fa'), .82); if (R) { const q = glow(o.u, o.v); if (q < .985 || q > 1.015) { wall = mul(wall, q); roof = mul(roof, q); } }
    const own = o.id + 1, BW = B.w, BH = B.h, dep = B.dep; const put = (x, y, col, light, at) => { if (over && y > rim(x)) return; x -= dx; y -= dy; if (x < 0 || y < 0 || x >= BW || y >= BH) return; const i = y * BW + x; if (dep) { if (at + z < dep[i] + (B.own[i] === own ? -1 : 2)) return; dep[i] = at + z; } B.px[i] = col; if (B.own) B.own[i] = own; B.lit[i] = light || 0; };
    const X = (u, v) => half + (u - v) * S, lay = o.drape ? (u, v) => lift(u, v) - z : null, Y = (u, v) => oy + (u + v) * S / 2 - z - (lay ? lay(u, v) : 0);
    // how much higher than the level of the building the ground is under a point of the picture
    const over = rings[0].some((p, i) => p / FINE - (i & 1 ? y0 : x0) > n); // it crosses the edge of the square: nothing hangs over the edge
    const layAt = (x, y) => { const c = (x + .5 - half) / S; let l = 0; for (let i = 0; i < 3; i++) { const t = (y + z + l - oy) * 2 / S; l = lay((t + c) / 2, (t - c) / 2); } return l; };
    const inside = (u, v) => { let q = false; for (const r of rings) for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, a = r[i + 1], e = r[j + 1]; if (a <= v !== e <= v && u < r[i] + (r[j] - r[i]) * (v - a) / (e - a)) q = !q; } return q; };
    // the main direction of the outline, for pitched roofs
    let rh = 0, box = null; if ((form === 1 || form === 2 || form === 5) && kind !== 'J' && kind !== 'T') { const r = rings[0]; let best = 0, ax = 1, ay = 0; for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, p = r[j] - r[i], q = r[j + 1] - r[i + 1], l = Math.hypot(p, q); if (l > best) { best = l; ax = p / l; ay = q / l; } }
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9, ar = 0; for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, p = r[i] * ax + r[i + 1] * ay, q = -r[i] * ay + r[i + 1] * ax; a0 = Math.min(a0, p); a1 = Math.max(a1, p); b0 = Math.min(b0, q); b1 = Math.max(b1, q); ar += r[i] * r[j + 1] - r[j] * r[i + 1]; }
      const width = Math.min(a1 - a0, b1 - b0) / FINE * meters; /* nobody puts one ridge over a whole block: without a height on the map such a roof is flat */ if (form === 5 || (given || kind === 'h' || sight || width < 32) && Math.abs(ar) / 2 > .72 * (a1 - a0) * (b1 - b0) && rings.length === 1) { box = { ax, ay, a0, a1, b0, b1 }; rh = given || Math.min(width * (form === 5 ? .5 : .42), form === 5 ? 30 : kind === 'h' ? 9 : 5) * kz; if (a1 - a0 < b1 - b0) box = { ax: -ay, ay: ax, a0: b0, a1: b1, b0: -a1, b1: -a0 }; } }
    let hipped = 0; if (kind === 'J' || kind === 'T' ? form === 2 : !box && !given && (form === 1 || form === 2)) { let A = 0, P = 0; for (const r of rings) for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0; A += r[i] * r[j + 1] - r[j] * r[i + 1]; P += Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]); } const half = Math.abs(A) / P / FINE * meters; if (half > 1 && ('hJTY'.includes(kind) || half < 13)) { hipped = kind === 'h' ? 1.15 : .8; rh = given && 'JT'.includes(kind) ? given : Math.max(2, Math.min(half * 1.35 * hipped, kind === 'h' ? 13 : 5) * kz); if (given && 'JT'.includes(kind)) hipped = Math.max(.35, given / kz / half * 1.15); } }
    let ground0 = 0; for (let r = rings[0], i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0; ground0 += r[i] * r[j + 1] - r[j] * r[i + 1]; } const side = Math.sqrt(Math.abs(ground0) / 2) / FINE * meters, whole = form === 3 && base < 1 && side > tall && (given ? given > h * .95 : side > 90 && tall > side * .4); // a pyramid that stands on the ground
    if (whole) { rh = h - base; if (look.includes('D')) roof = rgb('#d8b878'); } else if (form === 3 || form === 4 || form === 6) rh = Math.max(2, given || Math.min(h * .75, form === 3 ? (side > 40 && !sight && kind !== 'h' ? 5 : side > 16 ? side * .4 : 40) * kz : side * .56 * kz)); else if (form >= 7) rh = given;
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
      const light = same ? .86 + .16 * (1 - east) : 1.03 - .31 * east, W0 = mul(wall, light), W1 = mul(wall, light * .86), Wt = mul(wall, light * 1.12), shopC = mul(SHOP, light), W62 = mul(W0, .62), W46 = mul(W0, .46), W38 = mul(W0, .38), W70 = mul(W0, .7), len = Math.hypot(u1 - u0, v1 - v0) * S * 1.1, x1 = Math.round(xa), x2 = Math.round(xb), bay = glass ? 4 : stoneWall ? 4.8 : 3.4, gap = stoneWall ? 2.9 : 1.6;
      // the wall reaches down to the ground, which may lie below or above the level of the building
      const g0 = lay ? 0 : R && base < 2 ? lift(u0, v0) - z : base, g1 = lay ? 0 : R && base < 2 ? lift(u1, v1) - z : base, ga = X(u0, v0) > X(u1, v1) ? g1 : g0, gb = ga === g1 ? g0 : g1, l0 = lay ? lay(u0, v0) : 0, l1 = lay ? lay(u1, v1) : 0;
      for (let x = x1; x < x2; x++) { const t = (x + .5 - xa) / (xb - xa), f = Math.round(ya + (yb - ya) * t), s = t * len, more = lay ? X(u0, v0) > X(u1, v1) ? l1 + (l0 - l1) * t : l0 + (l1 - l0) * t : 0, zf = f + z + more - 2, wallT = slope ? Math.round(wallH + sa + (sb - sa) * t) : wallH, win = !sight && !'ghIMJTHYSOqW'.includes(kind) && len > 5 && s > 1 && s < len - 1 && (glass ? s % bay > .9 : s % bay > gap);
        const foot = Math.round(ga + (gb - ga) * t); for (let y = Math.min(wallH - 1, foot); y < wallT; y++) { if (dep) { const i = (f - 1 - y - dy) * BW + x - dx; if (dep[i] > zf && B.own[i] !== own) continue; } const fl = y / fp, k = fl - Math.floor(fl);
          // on the lower side of a slope a house has more storeys, and only its foot is bare
          if (y < 0) { const deep = win && foot < -fp * 1.3 && y > foot + 2; put(x, f - 1 - y, !deep ? W1 : k > .3 && k < .85 ? light > .9 ? pane : paneD : W0, 0, f); continue; } let col = y === wallT - 1 && !glass ? Wt : x === x1 && len > 6 ? W1 : W0, li = 0;
          if (win && k > .3 && (k < .85 || glass && k < .95) && y < wallH - 1 && y > 0) { const low1 = shop && fl < 1; col = low1 ? shopC : light > .9 ? pane : paneD; if (hash(own * 31 + (s / bay | 0) * 7 + (fl | 0) * 101 + (p[0] | 0)) % 100 < (kind === 'C' ? 38 : 46)) li = lamp[hash(own + (fl | 0)) % 3]; }
          else if (steel) { const a = (x + y) % cell, e = (x - y + 9999 * cell) % cell; if (a > 1 && e > 1 && y < wallT - 1) { col = W62; if (hash(own + (x >> 2) * 7 + (y >> 2)) % 9 === 0) li = lamp[1]; } }
          else if (kind === 'p' && len > 14 * kz && wallT - base > 17 * kz && base < 1 && y > 1) { // a great portal between smaller ones
            const t = Math.abs(s / len - .5) * len, up = (y - 1) / (wallT - base), arch = (t, w, a, b) => { const k = (up - a) / (b - a); return k > 0 && k < 1 && t < w * (k < .62 ? 1 : 1 - ((k - .62) / .38) ** 1.6); }, side = Math.abs(t - len * .34), hole = arch(t, len * .16, 0, .8);
            if (hole || arch(side, len * .075, .04, .38) || arch(side, len * .075, .48, .82)) { col = hole && t < len * .07 && up < .3 ? W38 : W70; if (hole && t < len * .07 && up < .3) li = lamp[1]; } }
          else if (kind === 'a' && len > 3 && y < wallT - 2 && openArch(s, y, len)) { col = W46; if (hash(own + (y / storey | 0) * 13 + (s / step | 0)) % 3) li = lamp[1]; }
          else if (kind === 'W') { if (y >= wallT - 2 && s % 4 < 1.7) continue; if ((x * 3 + y * 5 + (y >> 1) * 7) % 11 === 0) col = W1; }
          else if (kind === 'q') { if (x % 3 === 0 || y % 4 === 0) col = mul(W0, .86); }
          else if (kind === 'S' && y > 2 && y < wallT - 2 && s % 6 < 1.4) col = mul(W0, .8);
          else if (kind === 'J' && y > 1 && y < wallT - 1 && s % 5 < 1) col = mul(W0, .7);
          else if ((kind === 'h' || kind === 'M' || kind === 'Y') && len > 8 && s % 7 > 4 && y > wallH * .25 && y < wallH * .8) { col = mul(pane, .9); li = hash(own + (s / 7 | 0)) % 3 ? lamp[1] : 0; }
          put(x, f - 1 - y, col, li, f + more); } }
    }
    // the roof
    if (o.bowl) { // a stadium: the stands go down to the grass
      const r0 = rings[0], cu = o.bowl[0], cv = o.bowl[1], ring = k => { const o2 = []; for (let i = 0; i < r0.length; i += 2) { const u = (cu + (r0[i] - cu) * k) / FINE - x0, v = (cv + (r0[i + 1] - cv) * k) / FINE - y0; o2.push(u, v); } return o2; }, up = (l, k) => { const q = []; for (let i = 0; i < l.length; i += 2) q.push(X(l[i], l[i + 1]), Y(l[i], l[i + 1]) - k); return q; };
      const steps = Math.max(6, Math.round(wallH * .9)), inner = .52, seats = [rgb('#c9ced6'), rgb(['#4a7db8', '#c8453a', '#dba83c', '#3f8f6a', '#8d97a5'][rnd % 5])], green = rgb(winter ? '#e8f0f2' : '#6fbf5e'), dark = mul(green, .92), rows = [[1, .9, wallH, mul(roof, 1.02)]]; for (let q = 0; q < steps; q++) { const a = .9 - (.9 - inner) * q / steps, e = .9 - (.9 - inner) * (q + 1) / steps; rows.push([a, e, wallH * (1 - q / steps) * .92 + 1, q % 4 === 3 ? mul(seats[1], .8) : seats[q % 7 < 5 ? 1 : 0]]); }
      const low = ring(inner), field = up(low, 1); spans([field], 1, 0, 0, (y, a, e) => { for (let x = Math.round(a); x < Math.round(e); x++) put(x, y, (x + 2 * y >> 3) & 1 ? green : dark, 0, y + 1); });
      for (const [a, e, k, col] of rows) spans([up(ring(a), k), up(ring(e), k)], 1, 0, 0, (y, p, q) => { for (let x = Math.round(p); x < Math.round(q); x++) put(x, y, x < half + (cu - cv) / FINE * S - (x0 - y0) * S ? col : mul(col, .86), 0, y + k); });
      return;
    }
    const flat = (scale, up, f, away) => { let cu = 0, cv = 0; const r0 = rings[0]; for (let i = 0; i < r0.length; i += 2) { cu += r0[i]; cv += r0[i + 1]; } cu /= r0.length / 2; cv /= r0.length / 2; const pr = rings.map(r => { const o2 = []; for (let i = 0; i < r.length; i += 2) { const q = away ? away(r[i], r[i + 1], scale) : null, u = (q ? q[0] : cu + (r[i] - cu) * scale) / FINE - x0, v = (q ? q[1] : cv + (r[i + 1] - cv) * scale) / FINE - y0; o2.push(X(u, v), Y(u, v) - up); } return o2; }); spans(pr, 1, 0, 0, (y, a, e) => { const x1 = Math.round(a), x2 = Math.round(e); for (let x = x1; x < Math.max(x2, x1 + (scale < .3 ? 1 : 0)); x++) f(x, y, x === x1, x === x2 - 1); }); };
    if (slope) { // one leaning face, unless it looks away
      const p = rings[0], pts = []; for (let i = 0; i < p.length; i += 2) { const u = p[i] / FINE - x0, v = p[i + 1] / FINE - y0, up = wallH + slope(p[i], p[i + 1]); pts.push([X(u, v), Y(u, v) - up, up]); }
      const far = facing(pts), c0 = mul(roof, Math.max(.6, Math.min(1.2, slope.li))), c1 = mul(c0, .7); spans([pts.flatMap(q => [q[0], q[1]])], 1, 0, 0, (y, a, e) => { for (let x = Math.round(a); x < Math.round(e); x++) put(x, y, steel && (x + y) % cell > 1 && (x - y + 9999 * cell) % cell > 1 ? c1 : c0, 0, far(x, y)); });
    } else if (hipped) { // every point as high as it is far from the nearest wall; column by column, the front first
      const E = [], up1 = hipped * meters * kz; for (const r of rings) for (let i = 0; i < r.length; i += 2) { const j = i + 2 < r.length ? i + 2 : 0, u0 = r[i] / FINE - x0, v0 = r[i + 1] / FINE - y0, du = (r[j] - r[i]) / FINE, dv = (r[j + 1] - r[i + 1]) / FINE, l2 = du * du + dv * dv; if (l2 < 1e-7) continue; const l = Math.sqrt(l2); let nu = dv / l, nv = -du / l; if (inside((u0 + du / 2 + nu * .03 + x0) * FINE, (v0 + dv / 2 + nv * .03 + y0) * FINE)) { nu = -nu; nv = -nv; } const c = mul(roof, .98 + .16 * nv - .2 * nu); E.push([u0, v0, du, dv, l2, c, mul(c, .94)]); }
      let xl = 1e9, xr = -1e9; for (const e of E) { const x = X(e[0], e[1]); if (x < xl) xl = x; if (x > xr) xr = x; } const cap = h - wallH, ridge = mul(roof, 1.2), hits = [];
      for (let x = Math.floor(xl); x <= xr; x++) { const c = (x + .5 - half) / S; hits.length = 0; for (const e of E) { const a = e[0] - e[1], b = a + e[2] - e[3]; if (a <= c !== b <= c) { const k = (c - a) / (b - a); hits.push(e[0] + e[1] + (e[2] + e[3]) * k); } } hits.sort((a, b) => b - a);
        for (let q = 0; q + 1 < hits.length; q += 2) { let low = Math.round(oy + hits[q] * S / 2 - z - wallH), last = null; for (let t = hits[q], back = hits[q + 1]; t >= back; t -= 2 / S) { const u = (t + c) / 2, v = (t - c) / 2; let m = 1e9, face = null; for (const e of E) { const pu = u - e[0], pv = v - e[1], k = Math.max(0, Math.min(1, (pu * e[2] + pv * e[3]) / e[4])), a = pu - e[2] * k, b = pv - e[3] * k, w = a * a + b * b; if (w < m) { m = w; face = e; } } const up = Math.min(cap, Math.sqrt(m) * up1), y0 = oy + t * S / 2 - z, y = Math.round(y0 - wallH - up); if (y >= low) continue; const col = last && last !== face && kind === 'h' && up > 2 ? ridge : 0; for (let yy = low - 1; yy >= y; yy--) put(x, yy, col && yy === y ? col : yy & 1 ? face[5] : face[6], 0, y0); low = y; last = face; } } }
    } else if (!rh || !box && (form < 3 || form === 5)) {
      const rim = mul(roof, 1.16), dark = mul(roof, .82), speck = mul(roof, .95); flat(1, wallH, (x, y, l, r) => put(x, y, l ? rim : r ? dark : (x * 5 + y * 3) % 23 === 0 ? speck : roof, 0, y + wallH + (lay ? layAt(x, y + wallH) : 0)));
      // a second, lower step: lift shafts and machines on large flat roofs
      const o0 = rings[0]; let ar = 0; for (let i = 0; i < o0.length; i += 2) { const j = i + 2 < o0.length ? i + 2 : 0; ar += o0[i] * o0[j + 1] - o0[j] * o0[i + 1]; } const size = Math.abs(ar) / 2 / FINE / FINE * meters * meters;
      if (onRoof && 'trRs'.includes(onRoof) && size > 35 && size < 900 && tall < 60 && (kind === 'R' || kind === 'd' || kind === 'C')) { // what people keep up there: tanks, a room over the stairs, washing, heaters
        const cu = Math.round(X(o.u, o.v)), cv = Math.round(Y(o.u, o.v) - wallH), n = 1 + (rnd >>> 6) % (size > 150 ? 3 : 2), wide = Math.sqrt(size) / meters * S * .55, far = cv + wallH + 1, box = (x, y, w, t, c) => { for (let a = 0; a < w * 2; a++) for (let e = 0; e < t; e++) put(x + a - w, y - e, mul(c, a < w ? 1 : .74), 0, far); for (let a = 0; a < w * 2; a++) put(x + a - w, y - t, mul(c, 1.14), 0, far); };
        for (let q = 0; q < n; q++) { const r = hash(own * 23 + q * 57), a = ((r % 100) / 50 - 1) * wide, e = ((r >>> 8) % 100 / 50 - 1) * wide * .4, x = Math.round(cu + a), y = Math.round(cv + e), what = onRoof === 'R' ? 'rtl'[(r >>> 16) % 3] : onRoof === 'r' ? 'rrl'[(r >>> 16) % 3] : onRoof;
          if (what === 'r') box(x, y, Math.max(1, Math.round(S / 9)), 2, wall); else if (what === 't') { const c = rgb((r >>> 14) % 3 ? '#eceff0' : '#33363d'); put(x, y, mul(c, .8), 0, far); put(x + 1, y, mul(c, .7), 0, far); put(x, y - 1, c, 0, far); put(x + 1, y - 1, mul(c, .86), 0, far); } else if (what === 's') { const c = rgb('#3d5273'); for (let a = 0; a < 3; a++) { put(x + a, y, c, 0, far); put(x + a, y - 1, a ? c : mul(c, 1.3), 0, far); } put(x, y - 2, rgb('#eceff0'), 0, far); put(x + 1, y - 2, rgb('#eceff0'), 0, far); } else for (let a = 0; a < 4; a++) put(x + a, y - (a >> 1), rgb(['#f4f1ea', '#d9534a', '#4a7db8', '#f2c14e', '#e88fb0'][(r >>> 12 + a) % 5]), 0, far); } }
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
      if (kind !== 'h' && (onRoof === 'C' || onRoof === 'c' && rnd % 2)) for (const at of onRoof === 'C' && a1 - a0 > 9 / meters * FINE ? [.12, .88] : [.7]) { const c0 = g2(a0 + (a1 - a0) * at, bm + (b1 - b0) * .12, top); for (let e = 0; e < 3; e++) { put(Math.round(c0[0]), Math.round(c0[1]) - e, rgb('#a0594a'), 0, c0[1] + top + 1); put(Math.round(c0[0]) + 1, Math.round(c0[1]) - e, rgb('#7c4238'), 0, c0[1] + top + 1); } }
    } else { // cones, domes and onions, layer by layer, lit from the left
      const steps = Math.max(2, Math.round(rh)); let xl = 1e9, xr = -1e9; const r = rings[0]; for (let i = 0; i < r.length; i += 2) { const x = X(r[i] / FINE - x0, r[i + 1] / FINE - y0); xl = Math.min(xl, x); xr = Math.max(xr, x); } const cx = (xl + xr) / 2, wide1 = Math.max(1, (xr - xl) / 2);
      const L = form === 3 ? [mul(roof, 1.08), mul(roof, .7)] : [1.02, 1.16, 1.06, .94, .82, .7].map(k => mul(roof, k)), N = L.length;
      const size = t => form === 3 ? 1 - t : form === 6 ? t < .5 ? .84 + .16 * Math.sin(t / .5 * Math.PI) : .84 * Math.pow(1 - (t - .5) / .5, 1.5) : Math.sqrt(Math.max(0, 1 - t * t));
      for (let q = 0; q <= steps; q++) { const sc = Math.max(.02, size(q / steps)), w = wide1 * sc; flat(sc, wallH + q, (x, y) => put(x, y, L[Math.max(0, Math.min(N - 1, ((x + .5 - cx) / w + 1) / 2 * N | 0))], 0, y + wallH + q)); }
      if (form !== 3 && wide1 > 5) for (let y = 0, e = Math.max(3, Math.round(wide1 * .3)); y < e; y++) put(Math.round(cx), Math.round(oy + (o.u + o.v) * S / 2 - z - wallH - steps - y), mul(roof, .8), 0, oy + (o.u + o.v) * S / 2 - z); // the finial
    }
    if (o.tower) { const { u, v, w, hh } = o.tower, px1 = Math.round(X(u / FINE - x0, v / FINE - y0)), py = Math.round(Y(u / FINE - x0, v / FINE - y0)) - wallH, at = py + wallH + w, cap = winter ? rgb('#cfe0dc') : [rgb('#5f9a88'), mul(roof, .8), rgb('#66707e')][rnd % 3], L = mul(wall, 1.04), D = mul(wall, .76), dark = mul(pane, .7), sp = Math.round(w * 3.2);
      for (let y = -w; y < hh; y++) for (let x = -w; x < w; x++) put(px1 + x, py - y, w > 2 && y > hh - 3 - w && y < hh - 2 && (x === -(w >> 1) - 1 || x === w >> 1) ? dark : x < 0 ? L : D, 0, at);
      for (let y = 0; y < sp; y++) { const e = Math.max(1, Math.round((w + 1) * (1 - y / sp))); for (let x = -e; x < e; x++) put(px1 + x, py - hh - y, mul(cap, x < 0 ? 1.12 : .74), 0, at); } }
  };

  // ---- trees in this square
  // crowns take the light of their slope
  const lit = new Map(), tones = (a, q) => { if (q === 3) return a; let l = lit.get(a); if (!l) lit.set(a, l = []); return l[q] = l[q] || { w: a.w, h: a.h, px: a.px.map((p, i) => i % 3 === 2 ? mul(p, [.66, .78, .9, 1, 1.09, 1.18][q]) : p) }; };
  const crown = trees(6.6 / d.meters * S * 1.25, winter, look.includes('P'), d.flora), T = []; for (let i = 0; i < d.trees.length; i += 3) { const u = d.trees[i] / FINE - x0, v = d.trees[i + 1] / FINE - y0; if (u > 0 && v > 0 && u < n && v < n) { if (hid(u, v, 10)) continue; let a = (l => l[hash(i) % l.length])(crown[d.trees[i + 2]]); if (hor) { const k = light(lift(u + 1.2, v) - lift(u - 1.2, v), lift(u, v + 1.2) - lift(u, v - 1.2)); a = tones(a, k > .97 && k < 1.05 ? 3 : k < .72 ? 0 : k < .84 ? 1 : k <= .97 ? 2 : k < 1.14 ? 4 : 5); } T.push({ u, v, k: u + v, a }); } } T.sort((a, b) => a.k - b.k); c.trees = T;
  const tree = (B, o, mark) => { const [x, y] = c.P(o.u, o.v), X = Math.round(x), Y = Math.round(y), p = o.a.px, at = oy + (o.u + o.v) * S / 2; for (let i = 0; i < p.length; i += 3) { const j = (Y + p[i + 1]) * W + X + p[i]; if (j < 0 || j >= B.px.length) continue; if (B.dep) { if (at < B.dep[j] + (B.own[j] === 65535 ? 0 : 1)) continue; B.dep[j] = at; } B.px[j] = p[i + 2]; B.lit[j] = 0; if (mark) B.own[j] = 65535; } if (mark) { const w = o.a.w; for (let q = 0; q < w; q++) { const j = Y * W + X + q; if (j > 0 && j < B.px.length && !B.own[j] && B.px[j]) B.px[j] = mul(B.px[j], .74); } } };

  // the box of a building on the picture, and the building alone in a buffer of that size
  c.box = o => { const r = o.b[7][0]; let xa = 1e9, xb = -1e9, ya = 1e9, yb = -1e9; for (let i = 0; i < r.length; i += 2) { const u = r[i] / FINE - x0, v = r[i + 1] / FINE - y0, x = half + (u - v) * S, y = oy + (u + v) * S / 2 - o.z; xa = Math.min(xa, x); xb = Math.max(xb, x); ya = Math.min(ya, o.drape ? y - Math.max(0, lift(u, v) - o.z) : y); yb = Math.max(yb, y + (R ? Math.max(0, o.z - lift(u, v)) : 0)); } xa = Math.floor(xa) - 4; ya = Math.floor(ya - o.h - 16 - Math.max(o.over || 0, 0)); return { x: xa, y: ya, w: Math.ceil(xb) + 4 - xa, h: Math.ceil(yb) + 1 - ya }; };
  c.sprite = (o, a) => { const B = { px: new Uint32Array(a.w * a.h), lit: new Uint32Array(a.w * a.h), w: a.w, h: a.h }; house(B, o, a.x, a.y); rimmed(B); return B.px; };
  c.crowns = [...new Set(crown.flat()), ...[...lit.values()].flat().filter(Boolean)];
  c.wood = () => { const B = { px: new Uint32Array(W * H), lit: new Uint32Array(W * H) }; for (const o of T) tree(B, o, false); return B.px; };
  // the nearest first: what they hide needs no drawing
  const HULL = ['#fbfbf7', '#f4f4ee', '#e9eef2', '#fbfbf7', '#3f6f9f', '#c8553f'].map(rgb), deck = rgb('#c9a878'), shade = rgb('#2b5f8c'), berths = d.boats || [];
  const moor = px => { if (px) for (let i = 0; i < berths.length; i += 2) { const u = berths[i] / FINE - x0, v = berths[i + 1] / FINE - y0; if (u < .1 || v < .1 || u > n - .1 || v > n - .1) continue; const q = hash(i * 13 + 5), X = Math.round(half + (u - v) * S), Y = Math.round(oy + (u + v) * S / 2 - lift(u, v)), l = 3 + q % 3, a = HULL[q % 6], at = Y * W + X; for (let k = -1; k < l; k++) px[at + W + k] = shade; for (let k = 0; k < l; k++) px[at + k] = a; px[at + 1 - W] = q % 3 ? a : deck; if (q % 5 === 0) for (let k = 1; k < 7; k++) px[at + 1 - W * k] = HULL[1]; } };
  // everything at once: the picture, the windows for the night, and the owner of every pixel
  c.finish = (say = () => {}, layers = false) => { const B = { px: new Uint32Array(W * H), lit: new Uint32Array(W * H), own: new Uint16Array(W * H), dep: new Int16Array(W * H), w: W, h: H }; let k = 0; if (layers) { B.bare = new Uint32Array(W * H); B.plain = new Uint32Array(W * H); } for (const _ of paint({ bare: B.bare, plain: B.plain, full: B.px })) if (!(k++ & 15)) say(k * 16 / W * .6); moor(B.px); moor(B.plain); let j = T.length - 1; k = 0; for (let i = list.length - 1; i >= 0; i--) { const o = list[i]; if (!(k++ & 511)) say(.6 + .4 * k / list.length); while (j >= 0 && T[j].k > o.k) tree(B, T[j--], true); house(B, o, 0, 0); } while (j >= 0) tree(B, T[j--], true); edged(B, list); return B; };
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
const MAPH = { M: '#d9b98a', J: '#d9b98a', T: '#d9b98a', H: '#d9b98a', Y: '#d9b98a', h: '#d9b98a', W: '#b8a98a', S: '#c9ced6', O: '#c9ced6', q: '#cfe6ea' }; Object.assign(MAPC, { 4: '#d5cbb8', 5: '#cbd6a0', 6: '#a9cdb0', 7: '#b3cc7c', 8: '#c5d68a', 9: '#cfe0b0', '!': '#f2f6f9', '%': '#d9d6dd', '=': '#ffffff', '&': '#e2b48c', '(': '#8fb8d0', ')': '#7cc0e4' });
const COL = {}; for (const k in MAPC) COL[k.charCodeAt(0)] = hex(MAPC[k]);
function chart(bytes) { // letters of the map to a picture of 1024 x 1024
  const S = 1024, im = new ImageData(S, S), o = im.data, house = [82, 67, 73];
  for (let i = 0; i < S * S; i++) { const k = bytes[i], v = COL[k] || COL[46]; let m = 1; if (house.includes(k)) { if (bytes[i + S] !== k || bytes[i + 1] !== k) m = .78; else if (bytes[i - 1] !== k || bytes[i - S] !== k) m = 1.07; } else if (k === 70 && ((i >> 1) * 7 + (i >> 11) * 13) % 11 === 0) m = .86; else if (k === 119 && bytes[i - S] !== 119) m = 1.12; o[i * 4] = v[0] * m; o[i * 4 + 1] = v[1] * m; o[i * 4 + 2] = v[2] * m; o[i * 4 + 3] = 255; }
  return im;
}

// the same model after quarter turns: a point (x, y) goes to (side - y, x)
function turned(d, turns) { // roofs that slope one way turn as well
  const q = (270 - (d.angle || 0)) * Math.PI / 180; let west = [Math.sin(q), -Math.cos(q)];
  for (; turns > 0; turns--) {
    west = [-west[1], west[0]];
    const T = d.tiles * FINE, M = d.pixels, G = d.ground, o = new Uint8Array(M * M), ring = r => { const q = new Array(r.length); for (let i = 0; i < r.length; i += 2) { q[i] = T - r[i + 1]; q[i + 1] = r[i]; } return q; };
    for (let y = 0; y < M; y++) { const from = (M - 1) * M + y; for (let x = 0, i = y * M; x < M; x++) o[i + x] = G[from - x * M]; }
    let relief = d.relief; if (relief) { const n = Math.round(Math.sqrt(d.relief.length)); relief = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) relief[y * n + x] = d.relief[(n - 1 - x) * n + y]; }
    const trees = new Array(d.trees.length); for (let i = 0; i < trees.length; i += 3) { trees[i] = T - d.trees[i + 1]; trees[i + 1] = d.trees[i]; trees[i + 2] = d.trees[i + 2]; }
    const tint = d.tint && { ...d.tint, ground: d.tint.ground.map((_, i) => d.tint.ground[(63 - i % 64) * 64 + (i / 64 | 0)]) }, boats = d.boats && ring(d.boats); d = { ...d, west, tint, boats, ground: o, relief, trees, buildings: d.buildings.map(b => { const c = b.slice(); c[7] = b[7].map(ring); if (b[3] % 10 >= 7 && b[3] !== 9) c[3] = b[3] % 10000 + 10000 * (((b[3] / 10000 | 0) + 9) % 36); return c; }), lines: d.lines.map(l => [l[0], l[1], ring(l[2])]) };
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
const facts = d => { const ground = d.ground.slice(), relief = d.relief ? Float32Array.from(d.relief) : null; return [{ meters: d.meters, angle: d.angle, tiles: d.tiles, pixels: d.pixels, titles: d.titles, names: d.names, look: d.look, taxi: d.taxi && d.taxi.map(c => '#' + c), land: d.land, flora: d.flora, ground, relief }, [ground.buffer, ...(relief ? [relief.buffer] : [])]]; };
const jobs = {
  async ping() { const c = sheet(1, 1); if (!c.getContext('2d') || typeof createImageBitmap === 'undefined') throw Error('old browser'); return [true]; },
  async drop({ key }) { shelf.delete(key); return [true]; },
  // a model of the page: JSON and a picture with letters
  async open({ key, json, png }) { const [d, x] = await Promise.all([get(json).then(r => r.json()), get(png).then(r => r.blob()).then(rgba)]); d.ground = letters(x); if (d.relief) d.relief = smooth(d.relief, d.tiles); shelf.set(key, d); return facts(d); },
  // a model that the app has just made
  async live({ key, buffer }) { const k = new DataView(buffer).getUint32(0), d = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, k))); d.ground = new Uint8Array(buffer, 4 + k); settle(d, d.look); if (d.relief) d.relief = smooth(d.relief, d.tiles); shelf.set(key, d); return facts(d); },
  // a place of the game: two lossless pictures in one file, the first holds JSON and says where it ends
  async place({ key, url, look }) {
    const blob = await (await get(url)).blob(), cut = new DataView(await blob.slice(4, 8).arrayBuffer()).getUint32(0, true) + 8, [x, y] = await Promise.all([rgba(blob.slice(0, cut, 'image/webp')), rgba(blob.slice(cut, blob.size, 'image/webp'))]);
    const raw = new Uint8Array(x.length / 4 * 3); for (let i = 0, j = 0; i < x.length; i += 4) { raw[j++] = x[i]; raw[j++] = x[i + 1]; raw[j++] = x[i + 2]; }
    const d = JSON.parse(new TextDecoder().decode(raw)), B = d.buildings; B[7].forEach(r => r.forEach(sums)); d.lines.forEach(l => sums(l[2])); d.buildings = B[0].map((_, i) => B.map(k => k[i]));
    const t = d.trees; d.trees = []; let u = 0, v = 0, n = 0, kind = 0; for (let i = 0; i < t.length; i += 2) { while (n >= d.treeKinds[kind]) { n = 0; kind++; } u += t[i]; v += t[i + 1]; d.trees.push(u, v, kind); n++; }
    d.ground = letters(y); settle(d, look); if (d.relief) d.relief = smooth(d.relief, d.tiles); shelf.set(key, d); return facts(d);
  },
  async map({ key }) { // seen from straight above
    const d = shelf.get(key), k = d.pixels / 1024, px = new Uint8Array(1024 * 1024); for (let y = 0; y < 1024; y++) for (let x = 0; x < 1024; x++) px[y * 1024 + x] = d.ground[(y * k | 0) * d.pixels + (x * k | 0)];
    const s = sheet(1024, 1024), c = s.getContext('2d'), q = 1024 / d.tiles / FINE, houses = []; c.putImageData(chart(px), 0, 0);
    for (const h of d.buildings) { if (h[8] >= 0) continue; const o = h[7][0]; houses.push(o[0] / FINE, o[1] / FINE); c.beginPath(); for (const r of h[7]) { for (let i = 0; i < r.length; i += 2) c[i ? 'lineTo' : 'moveTo'](r[i] * q, r[i + 1] * q); c.closePath(); } c.fillStyle = MAPH[h[0]] || MAPC[h[0] === 'q' || h[0] === 'm' || h[0] === 'x' || h[0] === 'W' || h[0] === 'T' ? 'C' : h[0]] || MAPC.R; c.fill('evenodd'); c.strokeStyle = '#2b214033'; c.lineWidth = .7; c.stroke(); }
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
    const N = 17, num = new Float32Array(list.length * N), kinds = 'RCIdghmaxpMJTHYSOqW', boxes = list.map(c.box); list.forEach((o, i) => num.set([o.id, o.k, o.u, o.v, o.z, o.h, o.g, 0, 0, 0, boxes[i].w, boxes[i].h, boxes[i].x, boxes[i].y, kinds.indexOf(o.b[0]), o.b[1], o.b[6]], i * N));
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
