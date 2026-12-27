// "Gdzie to jest?": a city without its name, a map, and a pin.
'use strict';
function makeGame(K) {
  const { $, note, num } = K, still = K.calm, ROUNDS = 5, TAU = Math.PI * 2;
  const T = LANG.tr, called = p => LANG.names(p), DAY = 864e5;
  const AREA = { world: { t: 'Świat', reach: 2000, free: 15, ring: 2500, view: [12, 28, 1] }, poland: { t: 'Polska', reach: 130, free: 3, ring: 200, view: [19.3, 52.05, 0] } };
  const TIMES = [[0, 'Bez limitu'], [120, '2 minuty'], [60, '1 minuta'], [30, '30 sekund']];
  let store = { seen: [], best: {}, daily: {} }; try { store = { ...store, ...JSON.parse(localStorage.getItem('kwadrat-gra') || '{}') }; } catch {}
  const keep = () => { try { localStorage.setItem('kwadrat-gra', JSON.stringify(store)); } catch {} };
  let list = null, land = null, set = { area: 'world', time: 0 }, G = null, next = null; const plans = {};
  const area = () => !G || !G.daily ? set.area : G.state === 'sum' ? 'world' : G.places[G.round].area, limited = () => G && G.daily ? 0 : set.time;

  /* ---------- the cities, made ahead of time in a thread of the game ---------- */
  let shop = null;
  async function make(p) { shop = shop || K.workshop(); const d = K.tidy(p.id, await shop('place', { key: p.id, url: K.here('gra/' + p.id + '.webp' + (p.v ? '?' + p.v : '')), look: p.look })), name = [p.name, p.nameEn || p.name].map(s => s.toLowerCase()); d.names = d.names.filter(s => !name.some(q => s[2].toLowerCase().includes(q))); d.name = p.name; return K.plan(d, 0, 0, 128, true, shop); }
  const leave = c => { if (c) { shop('drop', { key: c.d.key }).catch(() => {}); K.forget(c); } };
  // a promise that knows whether it is ready
  function prepare(p) { const o = { p, city: null, bad: null }; o.wait = make(p).then(c => { o.city = c; }, e => { o.bad = e; }); return o; }

  /* ---------- the map ---------- */
  const mx = lon => (lon + 180) / 360, my = lat => { const s = Math.sin(lat * Math.PI / 180); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const lonOf = x => x * 360 - 180, latOf = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;
  const trace = (path, r, k, close) => { let x = r[0], y = r[1]; path.moveTo(mx(x / k), my(Math.max(-85, y / k))); for (let i = 2; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; path.lineTo(mx(x / k), my(Math.max(-85, y / k))); } if (close) path.closePath(); };
  const TINT = ['#a9d67c', '#c4de84', '#93c973', '#dcd98a', '#b6cf90', '#e6cf8c', '#9fcf94'], tint = a => TINT[[...a].reduce((s, c) => s * 31 + c.charCodeAt(0) >>> 0, 7) % TINT.length];
  const thin = (l, k, to) => l.map(r => { let x = r[0], y = r[1], a = Math.round(x / k * to), b = Math.round(y / k * to); const o = [a, b]; for (let i = 2; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; const c = Math.round(x / k * to), d = Math.round(y / k * to); if (c !== a || d !== b) { o.push(c - a, d - b); a = c; b = d; } } return o; }).filter(r => r.length > 6);
  let drawing = null; const atlas = () => drawing = drawing || (async () => {
    const d = await (await fetch('gra/mapa.json')).json(), rest = () => new Promise(r => setTimeout(r)), one = (l, k, c) => { const p = new Path2D(); l.forEach(r => trace(p, r, k, c)); return p; }, many = (l, k) => { const m = new Map(); for (const [a, r] of l) { const t = tint(a), p = m.get(t) || m.set(t, new Path2D()).get(t); r.forEach(q => trace(p, q, k, true)); } return [...m]; };
    const o = { towns: d.towns, cities: d.cities, order: [...d.lands].sort((a, b) => a[3] - b[3]), box: [mx(11.3), my(57.2), mx(26.7), my(46.8)] };
    o.far = [many(d.world.map(([a, r]) => [a, thin(r, 50, 5)]), 5), one(thin(d.lakes, 50, 5), 5, true), one([], 5)]; await rest();
    o.mid = [many(d.world, 50)]; await rest(); o.mid.push(one(d.lakes, 50, true), one(d.rivers, 50)); await rest(); o.near = [many(d.near, 400), one(d.nearLakes, 400, true), one(d.nearRivers, 400)]; o.voiv = one(d.voiv, 400, true); land = o; drawn = '';
    // the smaller towns come after the map, so that the first round does not wait for them
    fetch('gra/miasta.json').then(r => r.json()).then(l => { for (const q of l) { q.x = mx(q[0]); q.y = my(q[1]); } o.many = l; drawn = ''; }).catch(() => {});
    return o; })();
  /* finer things, fetched only when the player comes closer: coasts, borders, rivers and lakes of the world (Natural Earth 1:10m), waters of Poland (OpenStreetMap), shaded hills */
  const more = {}, still404 = new Set(), want = (id, get) => { if (more[id] !== undefined || still404.has(id)) return more[id]; more[id] = null; get().then(v => { more[id] = v; drawn = ''; }).catch(() => { delete more[id]; still404.add(id); setTimeout(() => still404.delete(id), 20000); }); return null; };
  const HILLY = '0 17f8 7ffc ffff ffff ffbd 7fdc 3ffa f77b e770 c870 0'.split(' ').map(x => parseInt(x, 16)); let looks = 0;
  const hills = (file, tile) => async () => { const r = await fetch('gra/' + file); if (!r.ok) throw 0; const f = await r.blob(), im = await createImageBitmap(f); let half = im; if (tile) return { im }; try { half = await createImageBitmap(f, { resizeWidth: im.width >> 2, resizeHeight: im.height >> 2, resizeQuality: 'high' }); } catch {} return { im, half }; };
  // a line that knows its frame and draws itself when somebody looks there
  const strip = (r, k, close) => { const n = r.length >> 1, p = new Float32Array(n * 2), o = { p, a: 9, b: 9, c: -9, d: -9, close }; let x = 0, y = 0; for (let i = 0; i < n; i++) { x += r[i * 2]; y += r[i * 2 + 1]; const X = p[i * 2] = mx(x / k), Y = p[i * 2 + 1] = my(Math.max(-85, y / k)); if (X < o.a) o.a = X; if (X > o.c) o.c = X; if (Y < o.b) o.b = Y; if (Y > o.d) o.d = Y; } return o; };
  const run = (path, p, back, on) => { const n = p.length / 2; for (let j = on ? 1 : 0; j < n; j++) { const i = (back ? n - 1 - j : j) * 2; if (j || on) path.lineTo(p[i], p[i + 1]); else path.moveTo(p[i], p[i + 1]); } }, way = o => { if (!o.path) { o.path = new Path2D(); run(o.path, o.p, false, false); if (o.close) o.path.closePath(); } return o.path; };
  async function details() {
    const d = await (await fetch('gra/szczegoly.json')).json(), rest = () => new Promise(r => setTimeout(r)), k = d.k, arcs = []; for (let i = 0; i < d.arcs.length; i++) { arcs.push(strip(d.arcs[i], k)); arcs[i].coast = d.coast[i] === '1'; if (i % 700 === 699) await rest(); }
    const land = d.land.map(([a, l]) => [tint(a), l.map(q => { const o = { a: 9, b: 9, c: -9, d: -9, q }; for (const i of q) { const e = arcs[i < 0 ? ~i : i]; o.a = Math.min(o.a, e.a); o.b = Math.min(o.b, e.b); o.c = Math.max(o.c, e.c); o.d = Math.max(o.d, e.d); } return o; })]); await rest();
    const rivers = []; for (let i = 0; i < d.rivers.length; i++) { rivers.push([d.rivers[i][0], strip(d.rivers[i][1], k)]); if (i % 900 === 899) await rest(); } const lakes = d.lakes.flatMap(([z, l]) => [[z, l.map(r => strip(r, k, true))]]); return { arcs, land, rivers, lakes };
  }
  async function waters() { const d = await (await fetch('gra/woda-pl.json')).json(); return { rivers: d.rivers.map(([z, r]) => [z, strip(r, d.k)]), lakes: d.lakes.map(([z, r]) => [z, strip(r, d.k, true)]) }; }
  const cv = $('gm'), ctx = cv.getContext('2d'), low = document.createElement('canvas'), lg = low.getContext('2d');
  let v = { x: .5, y: .4, z: 400 }, t = { ...v }, size = [0, 0], drawn = '', pin = null, D = 1;
  const least = () => Math.max(size[0], size[1] * 1.25, 200), limit = q => { q.z = Math.max(least(), Math.min(3e5, q.z)); const w = size[0] / 2 / q.z, h = size[1] / 2 / q.z; q.x = Math.max(w, Math.min(1 - w, q.x)); q.y = Math.max(Math.min(.5, .1 + h), Math.min(Math.max(.5, .78 - h), q.y)); return q; };
  const at = (lon, lat) => [(mx(lon) - v.x) * v.z + size[0] / 2, (my(lat) - v.y) * v.z + size[1] / 2], geo = (x, y) => [lonOf((x - size[0] / 2) / v.z + v.x), latOf((y - size[1] / 2) / v.z + v.y)];
  function show(points, room, jump) { const X = points.map(p => mx(p[0])), Y = points.map(p => my(p[1])), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), e = Math.max(...Y); t.x = (a + b) / 2; t.y = (c + e) / 2; t.z = Math.min((size[0] - room[0]) / Math.max(1e-6, b - a), (size[1] - room[1]) / Math.max(1e-6, e - c), area() === 'poland' ? 26000 : 9000); limit(t); if (jump) Object.assign(v, t); }
  const home = jump => { const a = AREA[area()].view; if (a[2]) { t = limit({ x: mx(a[0]), y: my(a[1]), z: 0 }); if (jump) v = { ...t }; } else show([[14.1, 49], [24.2, 54.9]], [10, 10], jump); };
  // land, water and names go to a buffer half as large again as the window; moving only shifts it
  const buf = document.createElement('canvas'), bg = buf.getContext('2d'); let B = null;
  function ground(b) { // in big pixels
    const q = 2, w = Math.ceil(b.w / q), h = Math.ceil(b.h / q), g = lg; if (low.width !== w || low.height !== h) { low.width = w; low.height = h; }
    const s = b.z / q, level = Math.log2(b.z / 256), near = level > 5.4 || area() === 'poland' && level > 4.4; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#4a9fd3'; g.fillRect(0, 0, w, h); g.fillStyle = '#5cabdb'; const ox = Math.round(b.x * s), oy = Math.round(b.y * s); for (let y = -(oy % 14) - 14; y < h; y += 14) for (let x = -(ox % 22) - 22; x < w; x += 22) g.fillRect(x + (Math.round((y + oy) / 14) & 1) * 11, y, 4, 1);
    const layer = ([l, lakes, rivers]) => { g.lineJoin = 'bevel'; g.lineWidth = (level > 3 ? 3 : 2) / s; g.strokeStyle = '#2f76a6'; for (const [, p] of l) g.stroke(p); for (const [c, p] of l) { g.fillStyle = c; g.fill(p, 'evenodd'); } g.lineWidth = 1 / s; g.strokeStyle = '#4a9fd3'; if (level > 2.6) g.stroke(rivers); g.fillStyle = '#4a9fd3'; g.fill(lakes); g.strokeStyle = '#7d5a5f'; for (const [, p] of l) g.stroke(p); };
    const X = b.w / 2 / b.z, Y = b.h / 2 / b.z, seen = o => o.a < b.x + X && o.c > b.x - X && o.b < b.y + Y && o.d > b.y - Y, fine = level > 3.3 ? want('fine', details) : more.fine, world = want('hills', hills('gory.webp'));
    const place = () => g.setTransform(s, 0, 0, s, w / 2 - b.x * s, h / 2 - b.y * s);
    // shaded hills: one picture of the whole world, and closer by tiles, 16 across the world, everywhere alike. A tile on its way is stood in for by its part of the big picture
    const shade = () => {
      if (!world) return; const T = 459 / 4096, V = 2382 / 4096; g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true;
      if (level < 5.9) g.drawImage(s < world.im.width * .45 ? world.half : world.im, 0, T, 1, V); // from far away the smaller picture: no specks
      else { g.setTransform(1, 0, 0, 1, 0, 0); const px = i => Math.round((i / 16 - b.x) * s + w / 2), py = i => Math.round((i / 16 - b.y) * s + h / 2);
        for (let j = Math.max(0, (b.y - Y) * 16 | 0); j <= Math.min(11, (b.y + Y) * 16); j++) for (let i = Math.max(0, (b.x - X) * 16 | 0); i <= Math.min(15, (b.x + X) * 16); i++) { if (!(HILLY[j] >> i & 1)) continue; const t = want('t' + i + '_' + j, hills(`gory/${i}_${j}.webp`, true)), x = px(i), y = py(j), W = px(i + 1) - x, H = py(j + 1) - y, im = world.im; if (t) { t.used = ++looks; g.drawImage(t.im, x, y, W, H); } else g.drawImage(im, i / 16 * im.width, (j / 16 - T) / V * im.height, im.width / 16, im.height / 16 / V, x, y, W, H); }
        const l = Object.keys(more).filter(k => k[0] === 't' && more[k]); if (l.length > 24) for (const k of l.sort((x, y) => more[x].used - more[y].used).slice(0, l.length - 24)) { more[k].im.close(); delete more[k]; } place(); }
      g.globalCompositeOperation = 'source-over';
    };
    const closer = () => {
      const arcs = fine.arcs.filter(seen), wet = want('water', waters), P = land.box, home = P[0] < b.x + X && P[2] > b.x - X && P[1] < b.y + Y && P[3] > b.y - Y; g.lineJoin = 'bevel'; g.lineWidth = 3 / s; g.strokeStyle = '#2f76a6'; for (const o of arcs) if (o.coast) g.stroke(way(o));
      for (const [c, l] of fine.land) { let p = null; for (const r of l) if (seen(r)) { if (!r.path) { r.path = new Path2D(); r.q.forEach((i, j) => run(r.path, fine.arcs[i < 0 ? ~i : i].p, i < 0, j > 0)); r.path.closePath(); } (p = p || new Path2D()).addPath(r.path); } if (p) { g.fillStyle = c; g.fill(p, 'evenodd'); } }
      shade(); g.strokeStyle = g.fillStyle = '#4a9fd3'; for (const [z, o] of fine.rivers) { if (z > level + .4) break; if (seen(o)) { g.lineWidth = (z < level - 1.6 ? 2 : 1) / s; g.stroke(way(o)); } }
      for (const [z, l] of fine.lakes) { if (z > level + .6) break; if (seen(l[0])) { const p = new Path2D(); for (const r of l) p.addPath(way(r)); g.fill(p, 'evenodd'); } }
      if (home && wet) { const at = [0, 5.6, 6.7, 7.5]; for (const [z, o] of wet.rivers) { if (level < at[z]) break; if (seen(o)) { g.lineWidth = (level > at[z] + 1.1 && z < 3 || !z && level > 5.3 ? 2 : 1) / s; g.stroke(way(o)); } } for (const [z, o] of wet.lakes) if (level >= at[z] - .1 && seen(o)) g.fill(way(o)); }
      g.lineWidth = 1 / s; if (home && near) { g.strokeStyle = '#7d5a5f66'; g.stroke(land.voiv); } g.strokeStyle = '#7d5a5f'; for (const o of arcs) g.stroke(way(o));
    };
    place(); if (fine && level > 3.9) return closer();
    // until the finer map is here
    layer(level < 3 ? land.far : land.mid); shade();
    if (near) { const x = land.box; g.save(); g.beginPath(); g.rect(x[0], x[1], x[2] - x[0], x[3] - x[1]); g.clip(); g.fillStyle = '#4a9fd3'; g.fillRect(x[0], x[1], x[2] - x[0], x[3] - x[1]); layer(land.near); g.strokeStyle = '#7d5a5f66'; g.lineWidth = 1 / s; g.stroke(land.voiv); g.restore(); }
  }
  function names(b, c) {
    const en = LANG.now === 'en', level = Math.log2(b.z / 256), used = [], put = (lon, lat, text, px, color, dot) => { const x = (mx(lon) - b.x) * b.z + b.w / 2, y = (my(lat) - b.y) * b.z + b.h / 2; if (x < 0 || y < 0 || x > b.w || y > b.h) return; c.font = `${px}px "Jersey 15",monospace`; const w = c.measureText(text).width, X = dot ? x + 6 : x - w / 2, Y = y; if (used.some(u => X < u[2] + 6 && X + w + 6 > u[0] && Y - px / 2 < u[3] + 2 && Y + px / 2 + 2 > u[1])) return; used.push([dot ? x - 4 : X, Y - px / 2, X + w, Y + px / 2]); if (dot) { c.fillStyle = '#2b2140'; c.fillRect(Math.round(x) - 3, Math.round(y) - 3, 6, 6); c.fillStyle = '#fff8e7'; c.fillRect(Math.round(x) - 1.5, Math.round(y) - 1.5, 3, 3); } c.lineWidth = 3; c.strokeStyle = '#fff8e7cc'; c.lineJoin = 'round'; c.strokeText(text, X, Y); c.fillStyle = color; c.fillText(text, X, Y); };
    c.textBaseline = 'middle'; c.textAlign = 'left';
    // the tiny countries give way to the cities once the map is close enough
    const lands = big => { if (level < 6.3) for (const q of land.order) if (q[3] <= level + .9 && (level < 4 || q[3] <= 4 === big)) put(q[0], q[1], en ? q[4] : q[2], q[3] <= 2 ? 19 : 16, '#7c3a4c', false); };
    lands(true);
    if (level > 6.1) { let n = 0; for (const q of land.towns) { if (q[3] < 9e5 / 2 ** ((level - 5) * 1.9)) break; put(q[0], q[1], en && q[2] === 'Warszawa' ? 'Warsaw' : q[2], q[3] > 2e5 ? 18 : 16, '#2b2140', true); if (++n > 1500) break; } }
    if (land.many) { // the bigger first; a small one only where there is room
      const X = b.w / 2 / b.z, Y = b.h / 2 / b.z; let n = 0;
      for (const q of land.many) { if (q[3] > level || level < 2.4) break; if (Math.abs(q.x - b.x) > X || Math.abs(q.y - b.y) > Y || level > 6.1 && q[5] === 'POL') continue; put(q[0], q[1], en && q[6] || q[2], q[4] ? 18 : q[3] > 5.6 && q[3] > level - 1 ? 14 : 16, '#2b2140', true); if (++n > 1500) break; }
    } else if (level > 2.4) for (const q of land.cities) { if (q[3] > level + .4) break; if (level > 6.1 && q[5] === 'POL') continue; put(q[0], q[1], en ? q[6] : q[2], q[4] ? 18 : 16, '#2b2140', true); }
    if (level >= 4) lands(false);
  }
  function refill() {
    const b = { x: v.x, y: v.y, z: v.z, w: Math.ceil(size[0] * 1.5), h: Math.ceil(size[1] * 1.5), D }, W = Math.round(b.w * D), H = Math.round(b.h * D); if (buf.width !== W || buf.height !== H) { buf.width = W; buf.height = H; }
    ground(b); bg.setTransform(D, 0, 0, D, 0, 0); bg.imageSmoothingEnabled = false; bg.drawImage(low, 0, 0, low.width * 2, low.height * 2); names(b, bg); B = b;
  }
  // is the window inside the buffer?
  const holds = () => { if (!B || B.D !== D) return false; const k = v.z / B.z; return k > .55 && k < 2.6 && Math.abs(v.x - B.x) * v.z + size[0] / 2 <= B.w / 2 * k + 1 && Math.abs(v.y - B.y) * v.z + size[1] / 2 <= B.h / 2 * k + 1; };
  function needle(x, y, color, s = 1) { x = Math.round(x); y = Math.round(y); const r = (c, a, b, w, h) => { ctx.fillStyle = c; ctx.fillRect(x + a * s, y + b * s, w * s, h * s); }; r('#2b214055', -5, -1, 10, 3); r('#2b2140', -1.5, -12, 3, 12); r('#2b2140', -8, -28, 16, 16); r('#2b2140', -10, -26, 20, 12); r(color, -6, -26, 12, 12); r(color, -8, -24, 16, 8); r('#ffffffaa', -5, -24, 4, 4); }
  let tick = 0, calmFor = 0;
  function mapFrame(dt) {
    if (!land || !G || !size[0]) return; const f = still() ? 1 : 1 - Math.exp(-dt * 11); for (const k of ['x', 'y']) v[k] += (t[k] - v[k]) * f; v.z *= (t.z / v.z) ** f; if (Math.abs(t.z / v.z - 1) < 1e-3) v.z = t.z; tick += dt;
    const key = [v.x.toFixed(7), v.y.toFixed(7), v.z.toFixed(1), size, D].join(), moves = G.pins.length || (pin && pin.t < .4); calmFor = key === drawn ? calmFor + dt : 0; const blurry = B && B.z !== v.z && calmFor > .09; if (key === drawn && !moves && !blurry) return; if (!drawn || !holds() || blurry) refill(); drawn = key;
    ctx.setTransform(D, 0, 0, D, 0, 0); { const k = v.z / B.z, x = size[0] / 2 + (B.x - v.x) * v.z - B.w / 2 * k, y = size[1] / 2 + (B.y - v.y) * v.z - B.h / 2 * k; ctx.imageSmoothingEnabled = k !== 1; ctx.drawImage(buf, k === 1 ? Math.round(x * D) / D : x, k === 1 ? Math.round(y * D) / D : y, B.w * k, B.h * k); }
    if (G.ring && G.state === 'guess') for (const s of [0, -360, 360]) { const q = G.ring.map(o => at(o[0] + s, o[1])); if (Math.max(...q.map(o => o[0])) < 0 || Math.min(...q.map(o => o[0])) > size[0]) continue; ctx.beginPath(); if (!s) ctx.rect(-9, -9, size[0] + 18, size[1] + 18); q.forEach((o, i) => i ? ctx.lineTo(...o) : ctx.moveTo(...o)); ctx.closePath(); if (!s) { ctx.fillStyle = '#2b214038'; ctx.fill('evenodd'); } ctx.beginPath(); q.forEach((o, i) => i ? ctx.lineTo(...o) : ctx.moveTo(...o)); ctx.lineWidth = 6; ctx.strokeStyle = '#2b2140'; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = '#ffc83d'; ctx.stroke(); }
    for (const p of G.pins) { p.t += dt; const a = still() ? 1 : Math.min(1, Math.max(0, p.t - p.wait) / .9), [x1, y1] = at(p.to.lon, p.to.lat); if (p.at) { const [x0, y0] = at(...p.at), e = 1 - (1 - a) ** 3; ctx.setLineDash([8, 6]); ctx.lineDashOffset = -tick * 14; ctx.lineWidth = 5; ctx.strokeStyle = '#2b2140'; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e); ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = '#ffc83d'; ctx.stroke(); ctx.setLineDash([]); needle(x0, y0, '#e4523b'); } if (a >= 1 || !p.at) needle(x1, y1 - (still() ? 0 : Math.abs(Math.sin(Math.min(1, (p.t - p.wait - .9) * 2.4) * Math.PI)) * 12), '#4f9d4a'); }
    if (pin && !G.pins.length) { pin.t += dt; const [x, y] = at(...pin.at), a = still() ? 1 : Math.min(1, pin.t / .25); needle(x, y - (1 - a) * 40, '#e4523b'); }
  }
  new ResizeObserver(() => { D = Math.min(2, devicePixelRatio || 1); const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; size = [w, h]; cv.width = Math.round(w * D); cv.height = Math.round(h * D); if (G && G.fresh) home(true); limit(t); limit(v); drawn = ''; if (G && G.after) G.after(); }).observe(cv);
  const pts = new Map(); let moved = 0; const zoomMap = (k, x = size[0] / 2, y = size[1] / 2) => { if (G) G.fresh = false; const z = Math.max(least(), Math.min(3e5, t.z * k)), r = 1 / t.z - 1 / z; t.x += (x - size[0] / 2) * r; t.y += (y - size[1] / 2) * r; t.z = z; limit(t); };
  const spot = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left - cv.clientLeft, e.clientY - b.top - cv.clientTop]; };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, spot(e)); moved = pts.size > 1 ? 99 : 0; };
  cv.onpointermove = e => { const p = pts.get(e.pointerId); if (!p) return; const q = spot(e); moved += Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]); if (pts.size === 1) { if (moved > 5) { if (G) G.fresh = false; t.x -= (q[0] - p[0]) / v.z; t.y -= (q[1] - p[1]) / v.z; limit(t); v.x = t.x; v.y = t.y; } } else { const o = [...pts.entries()].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(q[0] - o[0], q[1] - o[1]); if (a > 0) { zoomMap(b / a, (q[0] + o[0]) / 2, (q[1] + o[1]) / 2); Object.assign(v, t); } } pts.set(e.pointerId, q); };
  cv.onpointerup = e => { const tap = pts.size === 1 && moved < 6; pts.delete(e.pointerId); if (!tap || !G || G.state !== 'guess') return; if (!$('gmap').classList.contains('big')) { grow(true); if (e.pointerType !== 'mouse') return; } pin = { at: geo(...spot(e)), t: 0 }; $('gok').disabled = false; $('gok').textContent = 'Zgaduję!'; note([523, 392], .04); };
  cv.onpointercancel = e => pts.delete(e.pointerId);
  cv.addEventListener('wheel', e => { e.preventDefault(); zoomMap(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .008), ...spot(e)); }, { passive: false });
  cv.onkeydown = e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (k) { if (G) G.fresh = false; t.x += k[0] * 60 / t.z; t.y += k[1] * 60 / t.z; limit(t); e.preventDefault(); } if (e.key === '+' || e.key === '=') zoomMap(1.6); if (e.key === '-') zoomMap(1 / 1.6); if ((e.key === 'Enter' || e.key === ' ') && G && G.state === 'guess') { e.preventDefault(); if (e.key === 'Enter' && pin) return guess(); pin = { at: [lonOf(t.x), latOf(t.y)], t: 0 }; $('gok').disabled = false; $('gok').textContent = 'Zgaduję!'; } };
  let shrink; const grow = big => { clearTimeout(shrink); $('gmap').classList.toggle('big', big); document.body.classList.toggle('mapbig', big); if (big) K.hush(); $('gopen').setAttribute('aria-expanded', big); };
  $('gopen').onclick = () => { grow(true); note([392, 523], .04); }; $('view').addEventListener('pointerdown', () => { if (G && G.state === 'guess') grow(false); }); // a touch of the city folds the map
  $('gmap').onpointerenter = e => { if (e.pointerType === 'mouse' && G && G.state === 'guess') grow(true); };
  $('gmap').onpointerleave = e => { if (e.pointerType === 'mouse' && !pts.size && G && G.state === 'guess') { clearTimeout(shrink); shrink = setTimeout(() => G && G.state === 'guess' && grow(false), 450); } };
  $('gin').onclick = () => zoomMap(2); $('gout').onclick = () => zoomMap(.5); $('gless').onclick = () => grow(false);

  /* ---------- a game of five rounds ---------- */
  const shuffle = l => { l = [...l]; for (let i = l.length; i > 1;) { const j = Math.random() * i-- | 0; [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const open = area => list[area].filter(p => !p.day || p.day < today()); // a new place shows up in Daily first and joins the game the day after
  function pickPlaces(area) { const all = open(area), fresh = shuffle(all.filter(p => !store.seen.includes(p.id))), old = shuffle(all.filter(p => store.seen.includes(p.id))), out = []; for (const p of [...fresh, ...old]) if (out.length < ROUNDS && !out.some(o => o.name === p.name)) out.push(p); return out; }
  function setup() {
    const row = (id, items, on) => $(id).innerHTML = items.map(([k, a]) => `<button data-v="${k}" aria-pressed="${k == on}">${a}</button>`).join('');
    row('garea', Object.entries(AREA).map(([k, a]) => [k, a.t]), set.area); row('gtime', TIMES, set.time); const b = store.best[set.area + set.time]; $('gbest').textContent = b ? `Twój rekord w tym trybie: ${num(b)} z ${num(ROUNDS * 5000)}` : 'W tym trybie nie masz jeszcze rekordu.';
  }
  $('garea').onclick = e => { const b = e.target.closest('button'); if (b) { set.area = b.dataset.v; setup(); ahead(); note([392], .04); } };
  $('gtime').onclick = e => { const b = e.target.closest('button'); if (b) { set.time = +b.dataset.v; setup(); note([392], .04); } };
  const roster = async () => { if (list) return list; const l = await (await fetch('gra/lista.json')).json(); for (const a in AREA) for (const p of l[a]) p.area = a; return list = l; };
  // the places of the next game are drawn as soon as the menu opens, and the first city is on its way
  async function plot(area) { await roster(); const q = plans[area]; if (q && !q.first.bad) return q; const places = pickPlaces(area); return plans[area] = { places, first: prepare(places[0]) }; }
  const ahead = () => { atlas().catch(() => {}); plot(set.area).catch(() => {}); };
  async function begin(q, daily) { // the first city is ready: leave the menu
    if (G) leave(G.city); K.snow(false); next = q.first; G = { places: q.places, round: 0, total: 0, done: [], pins: [], state: 'load', ...daily }; return round();
  }
  const again = () => !G || !G.daily ? 'Jeszcze raz' : G.live ? 'Zagraj w zwykłą grę' : 'Inny dzień';
  async function start() {
    if (G && G.daily && !G.live) { leave(G.city); G = null; next = null; document.body.dataset.g = ''; return archive(); }
    if (G && G.daily) { G.state === 'sum' && leave(G.city); G = null; next = null; document.body.dataset.g = ''; setup(); ahead(); return K.go('setup'); }
    const b = $('gstart'), a = $('gagain'); b.disabled = a.disabled = true; b.textContent = a.textContent = 'Szukam miejsca...'; const area = set.area;
    try { await atlas(); const q = await plot(area); await q.first.wait; if (q.first.bad) throw q.first.bad; if (area !== set.area) return; plans[area] = null; begin(q); }
    catch (e) { plans[area] = null; K.toast(e.message || 'Nie udało się zacząć gry. Sprawdź internet.'); }
    finally { b.disabled = a.disabled = false; b.textContent = 'Zaczynamy'; a.textContent = again(); }
  }
  async function round() {
    const g = G, p = g.places[g.round]; if (!next || next.p !== p || next.bad) next = prepare(p);
    if (!next.city) { $('gnext').disabled = true; $('gnext').textContent = 'Lecimy dalej...'; await next.wait; $('gnext').disabled = false; $('gnext').textContent = 'Następna runda'; } if (G !== g) return;
    if (next.bad) { K.toast(next.bad.message); return; }
    const c = next.city; pin = null; g.pins = []; g.after = null; g.hint = false; g.paid = 0; g.ring = null; g.told = {}; g.state = 'fly'; g.left = limited();
    K.go('game', () => { if (G !== g) return; document.body.dataset.g = 'fly'; $('gmap').className = 'win'; $('ginfo').hidden = true; $('gsum').hidden = true; tips(false); $('gok').disabled = true; $('gok').textContent = 'Postaw pinezkę'; { const pl = g.daily && p.area === 'poland'; $('gr').textContent = innerWidth <= 560 ? `${g.round + 1}/${ROUNDS}` + (pl ? ' Polska' : '') : `Runda ${g.round + 1} z ${ROUNDS}` + (pl ? ', Polska' : ''); } $('gp').textContent = num(g.total) + ' pkt'; clock(); home(true); drawn = ''; compass(c); K.build(c); if (g.city !== c) leave(g.city); g.city = c;
      const after = g.places[g.round + 1]; next = after ? prepare(after) : null; });
  }
  function ready() { if (!G || G.state !== 'fly') return; G.state = 'guess'; document.body.dataset.g = 'guess'; G.fresh = true; size = [cv.clientWidth, cv.clientHeight]; home(true); if (!store.seen.length && !G.round) K.toast('Przeciągaj i przybliżaj miasto. Gdy wiesz, gdzie to jest, wbij pinezkę na mapie.', 7000); }
  function clock() { const e = $('gt'); e.hidden = !limited(); if (!limited()) return; const s = Math.max(0, Math.ceil(G.left)); e.textContent = (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); e.classList.toggle('hot', s <= 10); }
  function compass(o) { const c = $('gn'), g = c.getContext('2d'), a = -o.d.angle * Math.PI / 180; const dx = Math.sin(a), dy = -Math.cos(a); const x = dx - dy, y = (dx + dy) / 2, l = Math.hypot(x, y); g.clearRect(0, 0, 88, 88); g.save(); g.translate(44, 44); const X = x / l * 26, Y = y / l * 26; g.lineWidth = 8; g.lineCap = 'square'; g.strokeStyle = '#d9c9a3'; g.beginPath(); g.moveTo(-X, -Y); g.lineTo(0, 0); g.stroke(); g.strokeStyle = '#e4523b'; g.beginPath(); g.moveTo(0, 0); g.lineTo(X, Y); g.stroke(); g.fillStyle = '#2b2140'; g.fillRect(-4, -4, 8, 8); g.font = '26px "Jersey 15"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = '#fff8e7'; g.strokeText('N', X * 1.15, Y * 1.15); g.fillText('N', X * 1.15, Y * 1.15); g.restore(); }
  const km = (a, b) => { const r = Math.PI / 180, h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  const dist = d => d < 1 ? 'mniej niż kilometr' : d < 10 ? num(Math.round(d * 10) / 10) + ' km' : num(Math.round(d)) + ' km';
  function guess() {
    if (!G || G.state !== 'guess') return; const p = G.places[G.round], a = AREA[area()], d = pin ? km(pin.at, [p.lon, p.lat]) : null; let pts = d === null ? 0 : Math.round(5000 * Math.exp(-Math.max(0, d - a.free) / a.reach)); pts = Math.round(pts * (100 - G.paid) / 100); tips(false); G.ring = null;
    G.state = 'result'; document.body.dataset.g = 'result'; K.hush(); G.total += pts; const r = { p, d, pts, at: pin && pin.at }; if (G.paid) r.paid = G.paid; G.done.push(r); if (!store.seen.includes(p.id)) store.seen.push(p.id); if (!G.daily && open(p.area).every(q => store.seen.includes(q.id))) store.seen = store.seen.filter(i => !list[p.area].some(q => q.id === i)); if (G.daily) mark(); keep();
    G.fresh = false; G.pins = [{ at: r.at, to: p, t: 0, wait: .7 }]; grow(false); $('gmap').classList.add('full'); $('ginfo').hidden = false; [$('gname').textContent, $('gwhere').textContent] = called(p); $('gfar').textContent = d === null ? 'Czas minął, a pinezki nie było.' : 'Pudło o ' + dist(d); if (d !== null && d <= a.free) $('gfar').textContent = 'W punkt! ' + dist(d).replace(/^./, c => c.toUpperCase()) + ' od środka.'; $('gcost').hidden = !G.paid; $('gcost').textContent = `Podpowiedzi zabrały ${G.paid}% punktów.`; $('gsee').textContent = 'Obejrzyj miasto'; $('gnext').textContent = G.round + 1 < ROUNDS ? 'Następna runda' : 'Zobacz wynik';
    const room = () => [Math.min(200, size[0] * .3), Math.min(size[1] * .8, $('ginfo').offsetHeight + $('ghud').offsetHeight + 90)]; G.after = () => { show(r.at ? [r.at, [p.lon, p.lat]] : [[p.lon - 3, p.lat - 2], [p.lon + 3, p.lat + 2]], room()); t.y += ($('ginfo').offsetHeight - $('ghud').offsetHeight - 20) / 2 / t.z; }; G.after();
    count($('gpts'), pts, ' pkt', () => { $('gp').textContent = num(G ? G.total : 0) + ' pkt'; note(pts > 4000 ? [523, 659, 784, 1047] : pts > 1500 ? [440, 554, 659] : [294, 220], .09); }); $('gbar').style.width = '0'; setTimeout(() => $('gbar').style.width = pts / 50 + '%', 60);
  }
  function count(e, n, unit, then) { if (still()) { e.textContent = num(n) + unit; return then && then(); } const t0 = performance.now(), run = now => { const a = Math.min(1, Math.max(0, now - t0 - 500) / 1100); e.textContent = num(Math.round(n * (1 - (1 - a) ** 3))) + unit; if (a < 1) requestAnimationFrame(run); else then && then(); }; requestAnimationFrame(run); }
  function see() { const m = $('gmap'), on = m.classList.toggle('away'); $('gsee').textContent = on ? 'Wróć do mapy' : 'Obejrzyj miasto'; K.closePick(); }
  function follow() { if (!G) return; if (G.state === 'sum') return; if (G.round + 1 >= ROUNDS) return summary(); G.round++; round().then(() => { if (G && next && next.bad) G.round--; }); }
  const GRADES = [[24000, 'Nawigator satelity'], [20000, 'Pilot liniowy'], [15000, 'Kierowca autokaru'], [10000, 'Turysta z mapą'], [5000, 'Turysta bez mapy'], [0, 'Zgubiony bagaż']];
  function summary() {
    const g = G, key = set.area + set.time, record = !g.daily && g.total > (store.best[key] || 0); if (record) { store.best[key] = g.total; keep(); } g.state = 'sum'; $('gday').hidden = $('gnew').hidden = !g.live; $('gagain').textContent = again(); $('gshare').textContent = canShare ? 'Wyślij wynik' : 'Kopiuj wynik'; $('gsum').classList.toggle('daily', !!g.daily); document.body.dataset.g = 'sum'; $('ginfo').hidden = true; $('gsum').hidden = false; $('gmap').classList.remove('away'); $('gmap').classList.add('full');
    $('gst').textContent = GRADES.find(q => g.total >= q[0])[1]; if (g.live) board(); $('grec').textContent = g.daily ? (g.live ? 'Daily, ' : 'Archiwum, ') + g.date : `${AREA[set.area].t}, ${TIMES.find(q => q[0] === set.time)[1].toLowerCase()}. ` + (record ? 'Nowy rekord!' : `Rekord: ${num(store.best[key] || 0)} pkt`); count($('gsp'), g.total, ' z ' + num(ROUNDS * 5000), () => record && note([523, 659, 784, 1047, 1319], .1));
    $('grows').replaceChildren(...g.done.map(r => { const e = document.createElement('div'), a = document.createElement('span'), b = document.createElement('small'), c = document.createElement('b'); a.textContent = called(r.p)[0]; b.textContent = r.d === null ? 'bez pinezki' : dist(r.d); c.textContent = num(r.pts); e.append(a, b, c); return e; }));
    if (!g.daily) ahead(); g.pins = g.done.map((r, i) => ({ at: r.at, to: r.p, t: 0, wait: .3 + i * .35 })); g.after = () => { const side = size[0] > 800; show(g.done.flatMap(r => [[r.p.lon, r.p.lat], ...(r.at ? [r.at] : [])]), side ? [640, 170] : [60, Math.min(size[1] * .85, $('gsum').offsetHeight + 130)]); if (side) t.x -= 235 / t.z; else t.y += ($('gsum').offsetHeight - 70) / 2 / t.z; }; g.after();
  }
  function quit() { if (G) leave(G.city); G = null; next = null; document.body.dataset.g = ''; K.go('start'); }
  $('gstart').onclick = start; $('gok').onclick = guess; $('gnext').onclick = follow; $('gsee').onclick = see; $('gquit').onclick = quit; $('gmenu').onclick = quit; $('gagain').onclick = start;
  /* ---------- hints: each has its price, in any order. A simulation of three kinds of players set the prices: whoever is lost gains, whoever knows loses ---------- */
  const PRICE = { a: 10, c: 20, b: 30 }, hour = tz => new Date().toLocaleTimeString('pl', { hour: '2-digit', minute: '2-digit', ...(tz && { timeZone: tz }) });
  function tips(on) {
    const g = G, p = g.places[g.round], sea = p.area === 'poland', t = g.told; $('gtips').hidden = !on; $('ghint').setAttribute('aria-expanded', on); $('ghint').textContent = g.paid ? `Podpowiedzi −${g.paid}%` : 'Podpowiedzi';
    for (const b of $('gtips').querySelectorAll('button')) { const k = b.dataset.t, got = k in t; b.className = got ? 'got' : ''; b.disabled = got; b.firstChild.textContent = got ? t[k] : k === 'a' ? sea ? 'Jak daleko stąd do morza?' : 'Która jest tam godzina?' : k === 'b' ? 'Zaznacz okolicę na mapie' : 'Pokaż nazwy ulic i miejsc'; b.lastChild.textContent = got ? '✓' : `−${PRICE[k]}%`; }
    $('gmax').textContent = `Ta runda da najwyżej ${num(50 * (100 - g.paid))} punktów.`;
  }
  // a circle that holds the place, but not in the middle; the same for everybody
  function around(p) {
    const R = AREA[area()].ring, h = [...p.id].reduce((s, c) => Math.imul(s ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261), go = (lat, lon, d, a) => { const r = Math.PI / 180, x = d / 6371, f = lat * r, n = Math.asin(Math.sin(f) * Math.cos(x) + Math.cos(f) * Math.sin(x) * Math.cos(a)); return [lon + Math.atan2(Math.sin(a) * Math.sin(x) * Math.cos(f), Math.cos(x) - Math.sin(f) * Math.sin(n)) / r, n / r]; };
    const [lon, lat] = go(p.lat, p.lon, R * .82 * Math.sqrt((h % 997) / 997), (h >>> 10) / 4194304 * 2 * Math.PI); return Array.from({ length: 73 }, (_, i) => go(lat, lon, R, i / 72 * 2 * Math.PI));
  }
  function tell1(k) {
    const g = G; if (!g || g.state !== 'guess' || k in g.told) return; const p = g.places[g.round]; g.paid += PRICE[k];
    if (k === 'a') g.told.a = p.area === 'poland' ? p.sea < 3 ? 'Morze jest tuż obok.' : `Do morza jest stąd ${num(p.sea)} km.` : `Tam jest teraz ${hour(p.tz)}, u Ciebie ${hour()}.`;
    if (k === 'b') { g.told.b = 'Miejsce leży w kole na mapie.'; g.ring = around(p); g.fresh = true; drawn = ''; g.after = () => { if (g.fresh && g.ring) show(g.ring.map(q => [Math.max(-180, Math.min(180, q[0])), Math.max(-72, Math.min(78, q[1]))]), [24, 24], true); }; g.after(); }
    if (k === 'c') { g.told.c = 'Nazwy są na mapie miasta.'; g.hint = true; }
    tips(true); note([660, 880], .05);
  }
  $('ghint').onclick = () => { if (G && G.state === 'guess') { K.hush(); tips($('gtips').hidden); note([392], .04); } };
  $('gtips').onclick = e => { const b = e.target.closest('button'); if (b) tell1(b.dataset.t); };
  $('view').addEventListener('pointerdown', () => { if (G && !$('gtips').hidden) tips(false); });
  const canShare = !!navigator.share && matchMedia('(pointer:coarse)').matches;
  $('gshare').onclick = async () => {
    const line = G.done.map(r => r.pts > 4000 ? '🟩' : r.pts > 1500 ? '🟨' : '🟥').join('') + (G.done.some(r => r.paid) ? ' 💡' : ''), en = LANG.now === 'en', sum = num(G.total) + ' / ' + num(ROUNDS * 5000), s = `Geokwadrat ${G.daily ? 'Daily #' + G.daily : (en ? 'Where is it? ' : 'Gdzie to jest? ') + T(AREA[set.area].t)}\n${line} ${sum}\nhttps://geokwadrat.pl`;
    if (canShare) try { return await navigator.share({ text: s }); } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(s); K.toast('Wynik skopiowany.'); } catch { K.toast(s, 7000); }
  };

  /* ---------- Daily: five places a day, the same for everybody ---------- */
  const today = () => { const n = new Date(), a = list.daily.first.split('-').map(Number); return Math.round((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(a[0], a[1] - 1, a[2])) / DAY) + 1; }; // the first day is number 1
  const dateOf = n => { const a = list.daily.first.split('-').map(Number); return new Date(a[0], a[1] - 1, a[2] + n - 1).toLocaleDateString('pl', { day: 'numeric', month: 'long' }); };
  const placesOf = n => { const l = list.daily.days, all = [...list.world, ...list.poland]; return l[((n - 1) % l.length + l.length) % l.length].split(' ').map(i => all.find(p => p.id === i)); };
  const past = store.daily.past = store.daily.past || {}; if (store.daily.day && store.daily.done) { past[store.daily.day] = store.daily.done; delete store.daily.day; delete store.daily.done; }
  const played = (n = today()) => past[n] || [], total = o => o.reduce((a, r) => a + r.pts, 0);
  // the day is written down after every round, so a closed window loses nothing
  function mark() { const s = store.daily; past[G.daily] = G.done.map(r => ({ ...(r.paid && { paid: r.paid }), d: r.d && Math.round(r.d * 10) / 10, pts: r.pts, at: r.at && r.at.map(v => Math.round(v * 1e3) / 1e3) })); if (G.done.length < ROUNDS || !G.live) return; s.row = s.last === G.daily - 1 ? (s.row || 0) + 1 : 1; s.last = G.daily; s.days = (s.days || 0) + 1; s.sum = (s.sum || 0) + G.total; s.top = Math.max(s.top || 0, G.total); }
  function board() { const s = store.daily; $('gday').innerHTML = [['Dni z rzędu', s.row], ['Zagrane dni', s.days], ['Średnia', Math.round(s.sum / s.days)], ['Najlepszy', s.top]].map(([a, b]) => `<div><b>${num(b || 0)}</b><small>${a}</small></div>`).join(''); left(); }
  let leftT = 0; function left() { clearTimeout(leftT); if (!G || !G.live || G.state !== 'sum') return; const n = new Date(), s = Math.max(0, (new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1) - n) / 1000 | 0), two = v => String(v).padStart(2, '0'); $('gnew').textContent = G.daily !== today() ? 'Dzisiejsza gra się skończyła. Zagraj w nową.' : `Nowe miejsca za ${s / 3600 | 0}:${two(s / 60 % 60 | 0)}:${two(s % 60)}`; leftT = setTimeout(left, 1000); }
  async function daily(day) { // today, or a day from the archive
    const b = $('goDaily'); if (b.disabled) return; b.disabled = true; if (day) K.toast('Szukam miejsca...', 20000); else $('dsub').textContent = 'Szukam miejsca...';
    try {
      await Promise.all([atlas(), roster()]); const n = day || today(), places = placesOf(n), old = played(n), done = old.map((r, i) => ({ ...r, p: places[i] })), extra = { live: n === today(), daily: n, date: dateOf(n), done, total: done.reduce((a, r) => a + r.pts, 0), round: Math.min(done.length, ROUNDS - 1) };
      if (done.length >= ROUNDS) { if (G) leave(G.city); next = null; G = { places, pins: [], city: null, ...extra }; G.state = 'sum'; document.body.dataset.g = 'sum'; return K.hush(), K.go('game', () => { size = [cv.clientWidth, cv.clientHeight]; $('gr').textContent = ''; summary(); }); }
      const first = !day && plans.daily && plans.daily.p === places[extra.round] && !plans.daily.bad ? plans.daily : prepare(places[extra.round]); if (!day) plans.daily = null; await first.wait; if (first.bad) throw first.bad; if (day) K.hush(); begin({ places, first }, extra);
    } catch (e) { K.toast(e.message || 'Nie udało się zacząć gry. Sprawdź internet.'); } finally { b.disabled = false; tell(); }
  }
  /* ---------- the archive: every day so far ---------- */
  async function archive() {
    try { await roster(); } catch { return K.toast('Nie udało się zacząć gry. Sprawdź internet.'); }
    const days = []; for (let n = today() - 1; n > 0; n--) days.push(n);
    $('adays').replaceChildren(...days.map(n => { const o = played(n), b = document.createElement('button'), t = document.createElement('span'), s = document.createElement('small'), full = o.length >= ROUNDS; t.textContent = '#' + n + ' '; t.append(Object.assign(document.createElement('i'), { textContent: dateOf(n) })); s.textContent = full ? num(total(o)) + ' pkt' : o.length ? `Zagrane ${o.length} z 5` : 'Zagraj'; b.className = full ? 'done' : o.length ? 'half' : ''; b.append(t, s); b.onclick = () => daily(n); return b; }));
    $('aempty').hidden = !!days.length; K.go('arch');
  }
  $('goArch').onclick = archive;
  // the button on the first screen tells what is left of the day
  async function tell() { try { await roster(); } catch { return; } const o = played(), n = o.length; $('dnum').textContent = '#' + today(); $('dsub').textContent = n >= ROUNDS ? 'Dzisiejszy wynik: ' + num(total(o)) + ' pkt' : n ? `Zagrane ${n} z 5` : '5 miejsc na dziś, te same dla wszystkich'; }
  $('goDaily').onclick = () => daily(); $('goDaily').onpointerenter = async () => { try { atlas(); await roster(); if (played().length < ROUNDS && !plans.daily) plans.daily = prepare(placesOf(today())[played().length]); } catch {} }; tell();
  $('goGame').onclick = () => { setup(); ahead(); K.go('setup'); };
  addEventListener('keydown', e => { if (!G || K.screen() !== 'game' || e.target.closest('button,dialog')) return; if (e.key === 'Enter' && G.state === 'guess' && pin && document.activeElement !== cv) guess(); else if ((e.key === 'Enter' || e.key === ' ') && G.state === 'result') { e.preventDefault(); if (!$('gnext').disabled) follow(); } else if (e.key === 'Escape' && G.state === 'guess') { tips(false); grow(false); } });
  let beep = 0;
  return {
    ready, today: tell, speak() { drawn = ''; tell(); if (!$('setup').hidden && list) setup(); if (G && G.done.length && G.state === 'result') [$('gname').textContent, $('gwhere').textContent] = called(G.done[G.done.length - 1].p); }, get on() { return !!G && K.screen() === 'game'; }, get names() { return !!G && (G.hint || G.state === 'result'); }, get covers() { return !!G && K.screen() === 'game' && (G.state === 'result' || G.state === 'sum') && !$('gmap').classList.contains('away') && $('gmap').classList.contains('full'); }, get open() { return !!G && G.state === 'result'; },
    frame(dt) { if (!G) return; mapFrame(dt); if (G.state === 'guess' && limited()) { G.left -= dt; const s = Math.ceil(G.left); if (s !== beep) { beep = s; clock(); if (s <= 10 && s > 0) note([s <= 3 ? 880 : 660], .05); } if (G.left <= 0) { if (!pin) K.toast('Czas minął!'); guess(); } } },
  };
}
