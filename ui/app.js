'use strict';
{
const $ = id => document.getElementById(id), N = 256, body = document.body;
const calm = matchMedia('(prefers-reduced-motion:reduce)');
// On a Mac a key in the address opens the app's own server. In a browser the core of the app runs in the page: see silnik.js.
const KEY = new URLSearchParams(location.search).get('k'), NATIVE = !!KEY, own = NATIVE ? null : engine(), T = LANG.tr;
async function api(path, data, raw) {
  if (own) return own(path, data, raw);
  const r = await fetch('/api/' + path, { method: 'POST', headers: { 'X-Kwadrat': KEY }, body: raw || JSON.stringify(data || {}) });
  if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || 'Coś poszło nie tak.');
  return r;
}
const WORLD = [['Ochota', 'Warszawa', 52.2136, 20.9778], ['Stare Miasto', 'Kraków', 50.0617, 19.9373], ['Brooklyn Bridge', 'Nowy Jork', 40.7061, -73.9969], ['Kazimierz Dolny', 'nad Wisłą', 51.3220, 21.9470], ['Wieża Eiffla', 'Paryż', 48.8584, 2.2945], ['Grachtengordel', 'Amsterdam', 52.3702, 4.8904], ['Eixample', 'Barcelona', 41.3917, 2.1649], ['Długi Targ', 'Gdańsk', 54.3486, 18.6533], ['Ostrów Tumski', 'Wrocław', 51.1146, 17.0466], ['Zakopane', 'pod Tatrami', 49.2992, 19.9496], ['San Francisco', 'Telegraph Hill', 37.8024, -122.4058], ['Lizbona', 'Alfama', 38.7119, -9.1300], ['Wenecja', 'Canal Grande', 45.4371, 12.3326], ['Palmanova', 'miasto w kształcie gwiazdy', 45.9054, 13.3099], ['Stare Miasto', 'Toruń', 53.0104, 18.6046], ['Nowa Huta', 'Kraków', 50.0717, 20.0374], ['Bazylea', 'nad Renem', 47.5576, 7.5919], ['Chicago', 'The Loop', 41.8830, -87.6290], ['Rynek Wielki', 'Zamość', 50.7170, 23.2527], ['Tokio', 'Asakusa', 35.7120, 139.7960]];
const SIZES = [['Osiedle', '1,5 km', 77], ['Okolica', '2,5 km', 128], ['Dzielnica', '4,5 km', 230]];
const view = $('view'), g = view.getContext('2d');
let W = 0, H = 0, D = 1, screen = 'start', place = null, size = 1, name = '', data = {}, city = null, build = null;
let sq = { x: 64, y: 64 }, sh = { x: 64, y: 64, n: 128 }, cam = { x: 0, y: 0, z: 1 }, to = { x: 0, y: 0, z: 1 };
let night = 0, nightTo = 0, labels = true, cmp = false, game = null, split = .5, sound = false, winter = false, pick = null, fade = 1;
const num = LANG.num, pct = v => Math.round(v * 100) + '%';
let toastT; function toast(t, ms = 3800) { $('toast').textContent = t; $('toast').className = ''; void $('toast').offsetWidth; $('toast').className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => $('toast').className = '', ms); }

/* ---------- the map ---------- */
const shop = workshop(), here = f => new URL(f, document.baseURI).href;
const tidy = (key, d) => Object.assign(d, { key, signs: d.names.map(s => [s[0] / FINE, s[1] / FINE, s[2]]) });
async function load(id) { // the city of the first screen comes with the page
  return data[id] = data[id] || tidy(id, await shop('place', { key: id, url: here('data/' + id + '.webp?12'), look: 't' }));
}
function paint(d, bytes) { d.px = bytes; d.map.getContext('2d').putImageData(chart(bytes), 0, 0); }
const nap = ms => new Promise(r => setTimeout(r, ms));
let poll = 0, seen = 0, loadN = 0, loadT = 0;
async function open(p, big = 1) { // p: name, address, lat, lon
  $('mback').dataset.go = screen === 'pick' ? 'pick' : 'start';
  const mine = ++poll; seen = 0; place = { live: true, name: p[0], city: p[1], angle: 0, signs: [], houses: [], ready: false, map: pic(1024, 1024, c => { c.fillStyle = '#dfe8c4'; c.fillRect(0, 0, 1024, 1024); }) };
  const d = place, t0 = performance.now(); let late = 0; reset(big); progress([false, false, false, false], 0); go('map');
  try { await api('open', { name: p[0], address: p[1], lat: p[2], lon: p[3], meters: SIZES[big][2] * 5000 / N }); } catch (e) { return broken(e.message); }
  while (mine === poll) {
    try {
      const s = await (await api('state')).json(); if (mine !== poll) return; const k = s.drawn;
      progress([...s.parts, s.details], performance.now() - t0, s.pause);
      if (s.info && k > seen) { d.angle = s.info.angle; d.signs = s.info.names; d.houses = s.info.houses; d.sharp = s.sharp; paint(d, new Uint8Array(await (await api('map')).arrayBuffer())); seen = k; stats(); note([523], .04); }
      if (s.parts.every(Boolean) && seen === 3 && (s.details || (late = late || performance.now()) + 25000 < performance.now())) { d.ready = true; ahead(); $('map').classList.remove('loading'); if (!d.houses.length && !d.signs.length) return toast('Tu nic nie ma: to pewnie morze albo pustkowie. Wybierz inne miejsce.', 8000); $('goBuild').disabled = false; note([523, 659, 784]); return; }
      if (s.problem) return broken(s.problem);
    } catch (e) { return broken(e.message); }
    await new Promise(r => setTimeout(r, 600));
  }
}
function progress(p, ms, rest = 0) { const all = p.filter(Boolean).length; $('lb').style.width = Math.round((all + (all < 4 ? .85 * (1 - Math.exp(-(ms - loadT) / 25000)) : 0)) * 25) + '%'; if (all !== loadN) { loadN = all; loadT = ms; } $('map').classList.add('loading'); $('goBuild').disabled = true; $('lt').textContent = 'Rozkładam mapę'; $('lp').innerHTML = ['Ulice i tory', 'Parki i rzeki', 'Budynki', 'Drzewa i ścieżki'].map((t, i) => `<div class="${p[i] ? '' : 'w'}"><span>${t}</span><i>${p[i] ? 'jest' : '...'}</i></div>`).join(''); $('lm').textContent = rest > 2 ? `Darmowe serwery map proszą o chwilę przerwy. Spróbuję sam za ${rest} s, nie musisz nic robić.` : ms > 45000 ? 'To trwa dłużej niż zwykle. Próbuję dalej, a gdy trzeba, proszę o mapę drugi serwer.' : own ? 'Zwykle trwa to kilka albo kilkanaście sekund.' : 'Zwykle trwa to kilka sekund. Potem mapa zostaje na dysku.'; }
function broken(t) { poll++; $('map').classList.add('loading'); $('lt').textContent = 'Nie udało się'; $('lp').innerHTML = ''; $('lm').textContent = 'Serwer map nie odpowiada albo nie ma internetu. Wróć i spróbuj jeszcze raz za chwilę. (' + t + ')'; }

/* ---------- a city from a square of the map ---------- */
const KIND = { church: 'Kościół', school: 'Szkoła', hospital: 'Szpital', college: 'Uczelnia', museum: 'Muzeum', library: 'Biblioteka', police: 'Policja', fire: 'Straż pożarna', station: 'Stacja kolejowa', bus: 'Dworzec autobusowy', tower: 'Wieża ciśnień', mall: 'Galeria handlowa', stadium: 'Stadion', treat: 'Filtry i wodociągi' };
const HOUSE = { R1low: 'Domek', R1: 'Kamienica', R2: 'Kamienica', R2t: 'Blok', R3: 'Wysoki blok', C1: 'Sklepy i usługi', C2: 'Pawilon', C2t: 'Biurowiec', C3: 'Duży budynek usługowy', C3t: 'Biurowiec', C3x: 'Wieżowiec', I1: 'Warsztat', I2: 'Magazyn', I3: 'Fabryka' };
const KINDS = { R: 'Dom mieszkalny', C: 'Usługi i biura', I: 'Zakład lub magazyn', d: 'Dom', g: 'Garaż lub szopa', h: 'Świątynia', m: 'Zabytek', a: 'Zabytek', p: 'Zabytek', x: 'Stalowa konstrukcja', M: 'Meczet', J: 'Świątynia', T: 'Świątynia', H: 'Świątynia', Y: 'Świątynia', S: 'Stadion', O: 'Zbiornik lub wieża', q: 'Szklarnia', W: 'Mury i baszty' };
const LAND = { w: 'Woda', p: 'Park', F: 'Las', s: 'Boisko', S: 'Bieżnia', a: 'Ogródki działkowe', c: 'Cmentarz', y: 'Teren kolejowy', 1: 'Główna ulica', 2: 'Ulica', d: 'Główna ulica', 3: 'Ścieżka', k: 'Chodnik', T: 'Tory kolejowe', t: 'Tory tramwajowe', '.': 'Trawnik', g: 'Trawnik', P: 'Plac', I: 'Plac magazynowy', K: 'Parking', b: 'Plaża', u: 'Basen', f: 'Wodociągi' };
const NUM = 17, HK = 'RCIdghmaxpMJTHYSOqW'; // a building in `num`: id k u v z h owner page ax ay w h x y kind height title
async function plan(d, x0, y0, n, anim, ask = shop, turns = 0, say) { // the city of a square, made in the workshop
  const fine = innerWidth > 760 && (d.hd || n * d.meters > 3500), snow = winter, c = await ask('city', { key: d.key, x0, y0, n, winter: snow, wide: fine ? 6144 : 4096, anim: anim && !calm.matches, frame: [W * .97, H - (d.hd ? 260 : 150) * D, W < H && !d.hd ? 1.6 : 1], turns }, [], say);
  c.d = d; c.turns = turns; c.args = [d, x0, y0, n, false, ask]; c.lift = lifter(turns ? c.relief : d.relief, d.tiles, c.x0, c.y0, c.low * 10, c.kh); c.P = (u, v) => [c.w / 2 + (u - v) * c.S, c.oy + (u + v) * c.S / 2 - c.lift(u, v)];
  c.signs = d.names.map(s => { let u = s[0] / FINE, v = s[1] / FINE; for (let i = 0; i < turns; i++) [u, v] = [d.tiles - v, u]; return [u - c.x0, v - c.y0, s[2]]; }).filter(s => s[0] > 0 && s[1] > 0 && s[0] < n && s[1] < n);
  if (c.A) { c.blocks = []; for (let v = 0; v < n; v += 4) for (let u = 0; u < n; u += 4) { const w = Math.min(4, n - u), h = Math.min(4, n - v), p = [[u, v], [u + w, v], [u + w, v + h], [u, v + h]].map(q => c.P(...q)); c.blocks.push({ p, k: Math.hypot(u + 2 - n / 2, v + 2 - n / 2) + Math.random() * 9 }); } c.blocks.sort((a, b) => a.k - b.k); } else c.ready = true;
  traffic(c); if (c.A) await warm(c); return c;
}
// pictures go to the graphics card one per frame before the show starts, not in the middle of it
const tiny = pic(4, 4, () => {}).getContext('2d'), beat = () => new Promise(r => { const t = setTimeout(r, 120); requestAnimationFrame(() => { clearTimeout(t); r(); }); });
async function warm(c) { for (const b of [c.A, c.R, c.T, c.crown, ...c.pages, c.F2]) { if (!b || !b.width) continue; tiny.drawImage(b, 0, 0, 4, 4); await beat(); } }
// every side of a city, in summer and in winter; the oldest ones make room
const sideKey = (turns, snow) => turns + (snow ? 's' : ''), room = c => innerWidth <= 760 || c.w > 5000 ? 2 : 4;
function shelve(c, family) { c.family = family || c.family || new Map(); const k = sideKey(c.turns, c.winter); c.family.delete(k); c.family.set(k, c); for (const [q, o] of c.family) { if (c.family.size <= room(c)) break; if (o === c || o === city || o.ready === undefined || turn && (o === turn.from || o === turn.to)) continue; c.family.delete(q); for (const b of [o.F, o.F2, o.L, o.L2]) b && b.close && b.close(); } return c; }
function other(c, turns, snow) { // a side that is ready, or one that is being made
  c.family = c.family || new Map([[sideKey(c.turns, c.winter), c]]); const k = sideKey(turns, snow), have = c.family.get(k); if (have) return Promise.resolve(have); c.coming = c.family.coming = c.family.coming || new Map(); if (c.coming.has(k)) return c.coming.get(k);
  const was = winter; winter = snow; const p = plan(...c.args, turns); winter = was; c.coming.set(k, p); const f = c.family; return p.then(o => { f.coming.delete(k); if (f.gone) throw Error('gone'); return shelve(o, f); }, e => { f.coming.delete(k); throw e; });
}
let turn = null, asked = false;
// on a big screen the next side is made before anyone asks
async function soon() { const c = city; await new Promise(r => setTimeout(r, 900)); if (c && city === c && screen === 'city' && !build && c.ready && innerWidth > 760 && !document.hidden) other(c, (c.turns + 1) % 4, c.winter).catch(() => {}); }
async function rotate(dir) { // a quarter turn: 1 clockwise, -1 back
  const c = city; if (screen !== 'city' || !c || !c.ready || build || turn || asked) return; asked = true; closePick(); if (cmp) setCmp(false); let told = false; const late = setTimeout(() => { told = true; toast('Obracam miasto...', 5000); }, 350);
  try { const next = await other(c, (c.turns + dir + 4) % 4, c.winter); if (city !== c || !inCity()) return;
    if (next.roads.length === c.roads.length) next.cars = c.cars.map(q => ({ ...q, l: next.roads[q.l.i] })); next.air = c.air; note(dir > 0 ? [330, 440] : [440, 330], .05);
    const mid = o => [o.w / 2, o.oy + o.n * o.S / 2], [ax, ay] = mid(c), [bx, by] = mid(next), swing = q => { const x = q.x - ax, y = q.y - ay; q.x = bx - 2 * y * dir; q.y = by + x / 2 * dir; };
    const from = { ...cam }; swing(cam); swing(to); city = next; fade = 1; if (!calm.matches) turn = { from: c, to: next, dir, t: 0, x: from.x - ax, y: from.y - ay }; tools(); soon();
  } catch (e) { if (e.message !== 'gone') toast(e.message); } finally { clearTimeout(late); if (told) $('toast').className = ''; asked = false; }
}
function drawTurn(dt) { // the ground of an isometric picture turns by a plain matrix, so both pictures swing together
  const q = turn; q.t = Math.min(1, q.t + dt / .42); const e = q.t < .5 ? 2 * q.t * q.t : 1 - 2 * (1 - q.t) ** 2, z = cam.z, part = (o, a, alpha) => { if (alpha <= 0) return; const k = Math.cos(a), s = Math.sin(a), cx = o.w / 2, cy = o.oy + o.n * o.S / 2; g.globalAlpha = alpha; g.setTransform(z * k, z * s / 2, -2 * z * s, z * k, W / 2 - z * px1, H / 2 - z * py1); g.drawImage(o.F2, -cx, -cy, o.w, o.h); };
  const a = q.dir * Math.PI / 2 * e, px1 = q.x * Math.cos(a) - 2 * q.y * Math.sin(a), py1 = q.x * Math.sin(a) / 2 + q.y * Math.cos(a), mix = Math.max(0, Math.min(1, (e - .3) / .4));
  g.imageSmoothingEnabled = true; part(q.from, a, mix < 1 ? 1 : 0); part(q.to, a - q.dir * Math.PI / 2, mix); g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0); dim(); if (q.t >= 1) turn = null;
}
function traffic(c) { c.cars = []; c.air = []; if (calm.matches) return; const L = c.lines, roads = []; let all = 0;
  for (let i = 0; i < L.at.length / 4; i++) { const from = L.at[i * 4], n = L.at[i * 4 + 1], l = { from, n, one: L.at[i * 4 + 2], k: L.at[i * 4 + 3], len: L.dist[from + n - 1], i }; roads.push(l); if (l.len > 1) all += l.len; }
  c.roads = roads; const long = roads.filter(l => l.len > 1); c.some = () => { let r = Math.random() * all; return long.find(l => (r -= l.len) < 0) || long[0]; };
  if (long.length) for (let i = 0; i < Math.min(innerWidth < 760 ? 160 : 250, all / 8); i++) { const l = c.some(); c.cars.push({ l, d: l.one || Math.random() < .5 ? 1 : -1, t: Math.random() * l.len, v: (l.k > 1 ? 9 : 14) * (.8 + Math.random() * .4) / c.d.meters, ...vehicle(c.d, i) }); }
  c.air = [0, 1].map(i => ({ x: Math.random() * c.w, y: c.oy + c.h * (.15 + .6 * Math.random()), s: balloon[i], v: 9 + i * 4 })); }
const rgbs = ['#e4523b', '#f7f4ea', '#3f7fd0', '#c9ced6', '#2f3646', '#c9ced6', '#7d8694', '#f7f4ea', '#8f3a34', '#f7f4ea', '#4c5a72', '#b9a98a'];
/* What drives where: the taxis, buses and three-wheelers of a country are a clue. Length, width, height in metres, then the cabin: from, to, floor. */
const WHEELS = { car: [4.6, 2, 1.55, -1.7, 1, .85], taxi: [4.6, 2, 1.55, -1.7, 1, .85], van: [5.6, 2.1, 2.3, -2.6, 2, 1.2], pick: [5.6, 2.1, 1.9, -.4, 1.5, 1], truck: [8, 2.5, 3.2, 2.4, 3.8, 1.4], bus: [11, 2.6, 3.1, -5.4, 5.4, 1.3], deck: [10.5, 2.6, 4.5, -5.1, 5.1, 1.1], jeep: [7, 2.2, 2.5, -3.2, 2.2, 1.2], tuk: [3.1, 1.7, 2, -1.2, 1.1, .8], bike: [2.2, 1, 1.7, -.6, .5, .8] };
const FLEET = { IND: [['tuk', '#3fa04f', '#f2c81e', 30], ['bus', '#c8362f', '#f4f1ea', 7], ['bike', '#c9463a', '#33363d', 12]], LKA: [['tuk', '#c8362f', '#2b2b2f', 30], ['bus', '#c8362f', '#f4f1ea', 7]], BGD: [['tuk', '#2f8f4f', '#2f6f3f', 34]], PAK: [['tuk', '#3f7fd0', '#2b2b2f', 24]], NPL: [['bike', '#c9463a', '#33363d', 24]], THA: [['tuk', '#3f6fd0', '#f2c11d', 14], ['bike', '#e85a5a', '#33363d', 16]], KHM: [['tuk', '#8f3a34', '#4f8a62', 26], ['bike', '#4c7ac0', '#33363d', 20]], VNM: [['bike', '#e85a5a', '#33363d', 26], ['bike', '#4c7ac0', '#f4f1ea', 24]], TWN: [['bike', '#f4f1ea', '#e85a5a', 26]], IDN: [['bike', '#3fa04f', '#33363d', 34], ['tuk', '#3f7fd0', '#e8743a', 8]], PHL: [['jeep', '#c9ced6', '#d64f3c', 14], ['jeep', '#3f7fd0', '#f2c11d', 10], ['tuk', '#4fae6f', '#c9ced6', 10]], GBR: [['deck', '#c8302a', '#c8302a', 11]], IRL: [['deck', '#f2c11d', '#3f7fd0', 9]], HKG: [['deck', '#c8302a', '#e8b83a', 12]], SGP: [['deck', '#5fae4f', '#5fae4f', 9]], USA: [['bus', '#f2a81d', '#f2a81d', 5], ['pick', '#3f5f8f', '#3f5f8f', 9], ['pick', '#c9ced6', '#c9ced6', 9]], CAN: [['bus', '#f2a81d', '#f2a81d', 5], ['pick', '#7d8694', '#7d8694', 12]], AUS: [['pick', '#f4f1ea', '#f4f1ea', 14]], NGA: [['van', '#f2c11d', '#f2c11d', 20], ['tuk', '#f2c11d', '#2f8f4f', 12]], GHA: [['van', '#e8b83a', '#c8362f', 14]], KEN: [['van', '#e4523b', '#3f7fd0', 14]], ZAF: [['van', '#f7f4ea', '#f7f4ea', 18]], SEN: [['van', '#f2c11d', '#3f7fd0', 14]], EGY: [['van', '#f7f4ea', '#f7f4ea', 14], ['tuk', '#2b2b2f', '#e8b83a', 8]], CUB: [['car', '#4fb8c6', '#f4f1ea', 14], ['car', '#e88fb0', '#f4f1ea', 12], ['car', '#7fc48a', '#f4f1ea', 10]], PER: [['tuk', '#c8362f', '#3f7fd0', 12]], JPN: [['bus', '#5fa07a', '#f4f1ea', 5], ['truck', '#f4f1ea', '#f4f1ea', 10]], NLD: [['bike', '#33363d', '#e8743a', 24]], DNK: [['bike', '#33363d', '#c8302a', 20]], POL: [['bus', '#c8302a', '#f2c11d', 6]] };
function vehicle(d, i) { const r = i * 2654435761 >>> 0, own = FLEET[d.land] || []; let p = (r >>> 8) % 100; for (const [kind, c, top, share] of own) { if (p < share) return { kind, c, top }; p -= share; } const q = (r >>> 16) % 100, c = rgbs[(r >>> 20) % rgbs.length], bus = own.some(o => o[0] === 'bus' || o[0] === 'deck'); if (q < 13) { const t = d.taxi ? d.taxi[(r >>> 5) % d.taxi.length] : '#f7f4ea'; return { kind: 'taxi', c: t, top: t }; } if (q < 18 && !bus) return { kind: 'bus', c: ['#c8453a', '#3f7fd0', '#f4f1ea', '#5fa07a'][(r >>> 4) % 4], top: '#f4f1ea' }; if (q < 26) return { kind: 'truck', c, top: '#e9e4d8' }; if (q < 35) return { kind: 'van', c: '#f7f4ea', top: '#f7f4ea' }; return { kind: 'car', c, top: c }; }
// a small solid thing seen from above at a slant, layer upon layer, in one of sixteen directions; drawn once
const garage = new Map(), tint = (c, k) => { const n = parseInt(c.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * k)))); };
function wheels(kind, c, top, way, k) { const id = kind + c + top + way + '|' + k.toFixed(2); let s = garage.get(id); if (s) return s;
  const [L, B, H, c0, c1, floor] = WHEELS[kind], a = way * Math.PI / 8, ca = Math.cos(a), sa = Math.sin(a), up = k * .95, R = Math.ceil(L * k * .75) + 2, w = R * 2, h = Math.ceil(R + H * up) + 3, cy = h - (R >> 1) - 2, px = new Uint8ClampedArray(w * h * 4), set = (x, y, q, al = 255) => { const i = (y * w + x) * 4; px[i] = q[0]; px[i + 1] = q[1]; px[i + 2] = q[2]; px[i + 3] = al; };
  const N = Math.max(2, Math.round(H * up)), glass = [43, 51, 80], pane = [86, 104, 140], cargo = kind === 'truck', open = kind === 'tuk' || kind === 'jeep';
  for (let z = -1; z <= N; z++) { const m = z / up, high = m > floor, last = z === N; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = (x + .5 - w / 2) / k, Y = (y + .5 - cy + Math.max(0, z)) * 2 / k, u = (X + Y) / 2, v = (Y - X) / 2, p = u * ca + v * sa, q = -u * sa + v * ca;
    if (z < 0) { if (Math.abs(p - .3) < L / 2 + .2 && Math.abs(q + .2) < B / 2 + .35) set(x, y, [30, 24, 48], 110); continue; }
    if (Math.abs(q) > B / 2 + .12) continue; if (kind === 'bike') { if (high ? p > c0 && p < c1 : Math.abs(p) < L / 2) set(x, y, last || m > 1.3 ? tint(top, 1.1) : high ? tint(c, .95) : [40, 40, 50]); continue; }
    if (cargo) { if (p > 1.9 && p < L / 2 ? m < 2.6 : p > -L / 2 && p < 1.7) set(x, y, p > 1.9 ? m > floor && m < 2.2 ? glass : tint(c, m > 2.2 ? 1.1 : .85) : last ? tint(top, 1.04) : z < 1 ? [40, 40, 50] : tint(top, .82)); continue; }
    if (high ? p < c0 || p > c1 : Math.abs(p) > L / 2) continue;
    const band = kind === 'deck' ? m > 1.1 && m < 2 || m > 3 && m < 3.9 : high && !last; set(x, y, last || !band && high && m > H - .9 / up - .1 ? tint(top, 1.1) : band ? (open ? glass : q > 0 ? pane : glass) : z === 0 ? tint(c, .6) : tint(c, high ? 1 : z / up > floor - 1 / up ? 1.02 : .84)); } }
  if (kind === 'taxi') { const y = cy - N - 1, x = w >> 1; for (const e of [0, 1]) set(x + e - 1, y, [255, 244, 190]); }
  s = document.createElement('canvas'); s.width = w; s.height = h; s.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0); s.cx = w >> 1; s.cy = cy; if (garage.size > 900) garage.clear(); garage.set(id, s); return s; }
let side = 1; // cars keep to the right, or to the left where people do
const at3 = [0, 0, false];
function spot(c, q) { const l = q.l, A = c.lines.dist, P = c.lines.pts, t = q.d > 0 ? q.t : l.len - q.t, end = l.from + l.n - 1; let i = l.from + 1; while (i < end && A[i] < t) i++; const part = A[i] - A[i - 1] || 1, s = Math.min(1, Math.max(0, (t - A[i - 1]) / part)), ax = P[i * 2 - 2], ay = P[i * 2 - 1], dx = P[i * 2] - ax, dy = P[i * 2 + 1] - ay, e = l.one ? 0 : side * .13 * q.d / part; at3[0] = ax + dx * s - dy * e; at3[1] = ay + dy * s + dx * e; at3[2] = Math.round(Math.atan2(dy * q.d, dx * q.d) / Math.PI * 8) & 15; return at3; }
function drive(c, dt) { for (const q of c.cars) { q.t += dt * q.v; if (q.t < q.l.len) continue; const next = c.lines.next[q.l.i * 2 + (q.d > 0 ? 1 : 0)]; q.t = 0; if (next.length) { const e = (Math.random() * next.length / 2 | 0) * 2; q.l = c.roads[next[e]]; q.d = next[e + 1]; } else if (!q.l.one) q.d = -q.d; else { q.l = c.some(); q.d = 1; } } for (const b of c.air) { b.x += b.v * dt; if (b.x > c.w + 60) b.x = -60; } }

/* ---------- building it tile by tile ---------- */
const STEPS = [['Rozlewam rzeki i sieję trawę', 1300, 'blocks', 'kawałków'], ['Wytyczam ulice', 1700, 'blocks', 'kawałków'], ['Sadzę drzewa', 1200, 'blocks', 'kawałków'], ['Stawiam domy', 4600, 'houses', 'brył']];
// the bar while the city is being planned: the app says which step it is at, and within a step the bar slows down but never stops
const PLAN = [['Zaczynam', 0, .03, 2], ['Zbieram drzewa i ścieżki', .03, .12, 6], ['Wytyczam ulice i działki', .12, .3, 5], ['Mierzę wzgórza', .3, .42, 5], ['Sprawdzam kolory dachów na zdjęciu', .42, .56, 6], ['Ustawiam budynki', .56, .75, 3]];
function waiting(q) {
  const w = $('wait'), t0 = performance.now(), base = q.live ? .75 : 0; let at = 0, since = t0, shown = 0, over = false; $('map').classList.add('plan'); w.hidden = false;
  const tick = () => { const p = PLAN[at], v = q.part < 0 ? p[1] + (p[2] - p[1]) * (1 - Math.exp(-(performance.now() - since) / 1000 / p[3])) : base + (1 - base) * q.part; shown = Math.max(shown, v); const k = Math.round(shown * 100); w.querySelector('i').style.width = k + '%'; w.querySelector('b').textContent = k + '%'; w.setAttribute('aria-valuenow', k); w.querySelector('span').textContent = q.part < 0 ? p[0] : 'Rysuję miasto'; };
  const beat = setInterval(tick, 100); tick();
  (async () => { while (!over && q.part < 0) { try { const s = (await (await api('progress')).json()).step; if (s > at && PLAN[s]) { at = s; since = performance.now(); tick(); } } catch {} await nap(250); } })();
  return { end() { over = true; clearInterval(beat); w.hidden = true; w.querySelector('i').style.width = 0; $('map').classList.remove('plan'); } };
}
// the city of the chosen square is made ahead, while the player still looks at the map
let job = null, aheadT = 0;
const spare = c => { for (const b of [c.F, c.F2, c.L, c.L2, c.A, c.R, c.T, c.crown, ...(c.pages || [])]) b && b.close && b.close(); };
function order() { // the job for the square of this moment: the one on its way, or a new one
  const d = place, x = sq.x, y = sq.y, n = SIZES[size][2], live = d.live; if (job && job.d === d && job.x === x && job.y === y && job.n === n && job.winter === winter && !job.bad) return job;
  scrap(); const q = job = { d, x, y, n, winter, part: live ? -1 : 0, live };
  q.city = (async () => {
    let args = [d, x, y, n];
    if (live) { const buffer = await (await api('build', { x, y, size: n })).arrayBuffer(); if (q.gone) throw Error('gone'); q.key = 'live' + ++liveCount; args = [tidy(q.key, await shop('live', { key: q.key, buffer }, [buffer])), 0, 0, 128]; q.part = 0; if (q.gone) throw Error('gone'); }
    // the player's own city is drawn finer than those of the game
    args[0].hd = true; const c = await plan(...args, true, shop, 0, p => q.part = p); if (q.gone) { spare(c); throw Error('gone'); } return c;
  })(); q.city.catch(() => { q.bad = true; if (q.gone && q.key) shop('drop', { key: q.key }); }); return q;
}
function scrap() { const q = job; job = null; if (!q || q.used) return; q.gone = true; q.city.then(c => { spare(c); if (q.key) shop('drop', { key: q.key }); }, () => {}); }
function ahead() { clearTimeout(aheadT); aheadT = setTimeout(() => { if (screen === 'map' && place && place.ready && !grab && !document.hidden) order(); }, 900); }
async function startBuild() {
  const b = $('goBuild'); if (b.disabled) return; clearTimeout(aheadT); b.disabled = true; const q = order(), bar = waiting(q);
  try {
    const c = await q.city; if (screen !== 'map' || q !== job) return; q.used = true; const old = city; city = c;
    if (q.live) { c.d.name = name; await api('name', { name }); if (lastLive) shop('drop', { key: lastLive }); lastLive = q.key; }
    if (old && old !== first && old.family) setTimeout(() => { old.family.gone = true; for (const o of old.family.values()) if (o !== city && o !== first) spare(o); }, 1500);
    job = null;
  } catch (e) { return void (e.message !== 'gone' && toast(e.message.includes('no streets') ? 'Nie ma tu żadnej ulicy, więc miasto nie powstanie. Przesuń kwadrat.' : e.message)); } finally { b.disabled = false; bar.end(); }
  if (place.sharp) develop(city.d); fit(true, true);
  go('build', () => { if (city.ready) end(); else raise(1); });
}
let liveCount = 0, lastLive = null, stage = null;
function raise(fast, wait = 0) { // the stage is one canvas that every city uses in turn, as large as the pictures of this city
  const c = city, w = c.A.width, h = c.A.height; stage = stage || pic(1, 1, () => {}); if (stage.width !== w || stage.height !== h) { stage.width = w; stage.height = h; }
  const v = c.v = stage.getContext('2d'); v.setTransform(1, 0, 0, 1, 0, 0); v.clearRect(0, 0, w, h); v.setTransform(w / c.w, 0, 0, h / c.h, 0, 0); v.imageSmoothingEnabled = w < c.w; v.imageSmoothingQuality = 'medium';
  c.V = stage; c.grain = c.w / w; c.fills = [c.A, c.R, c.T].map(im => v.createPattern(im, 'no-repeat')); build = { s: 0, t0: performance.now() + wait, i: 0, live: [], j: 0, fast, said: 0 };
}
async function develop(d) { // the real place in 3D comes while the city grows
  d.wait = true; try { const b = await (await api('reality')).arrayBuffer(); let head, im; if (b.im) ({ head, im } = b); else { const k = new DataView(b).getUint32(0); head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, k))); im = new Image(); im.src = URL.createObjectURL(new Blob([new Uint8Array(b, 4 + k)], { type: 'image/png' })); await im.decode(); } d.real = { ...head, im, tiles: 128, credit: head.credit + '. Ściany i okna są umowne.' }; if (d.ask && screen === 'city' && city.d === d) setCmp(true); } catch (e) { d.fail = true; if (d.ask) toast('Nie udało się pobrać zdjęcia: ' + e.message, 6000); } d.wait = false; tools(); }
function tools() { const d = city && city.d; $('cmp').hidden = !d || !!city.turns || !(d.real || d.wait) || !!d.fail; }
function end() { build = null; const c = city, play = game && game.on; if (!c || c.shown || !play && screen === 'game') return; c.shown = c.ready = true; c.old = c.V; for (const b of [c.A, c.R, c.T, c.crown, ...(c.pages || [])]) b && b.close && b.close(); c.A = c.R = c.T = c.V = c.crown = c.pages = c.trees = c.blocks = c.fills = null; fade = calm.matches || !c.old ? 1 : 0; note([523, 659, 784, 1047]); fit(); if (play) game.ready(); else { go('city'); soon(); } }
const back = t => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
// pieces of the ground: many at once are one shape filled with the picture, which is far cheaper than cutting them out one by one
function blocks(c, G, s, list, dy = 0) { if (!list.length) return; const e = c.grain, f = c.fills[s]; f.setTransform(new DOMMatrix([e, 0, 0, c.h / c.V.height, 0, dy])); G.fillStyle = f; G.beginPath(); for (const o of list) { const p = o.p; G.moveTo(p[0][0], p[0][1] + dy - e); G.lineTo(p[1][0] + e, p[1][1] + dy); G.lineTo(p[2][0], p[2][1] + dy + e); G.lineTo(p[3][0] - e, p[3][1] + dy); G.closePath(); } G.fill(); }
function houseItem(c, G, i, s = 1) { const a = c.num, o = i * NUM, w = a[o + 10], H = a[o + 11], h = s === 1 ? H : Math.max(1, Math.round(H * s)); const q = c.pk; G.drawImage(c.pages[a[o + 7]], a[o + 8] * q, a[o + 9] * q, w * q, H * q, a[o + 12], a[o + 13] + H - h, w, h); }
function woods(c, b, k) { const t = c.trees, n = t.length / 4; for (; b.j < n && t[b.j * 4 + 3] <= k; b.j++) { const o = b.j * 4; c.v.drawImage(c.crown, t[o + 2] * c.cw, 0, c.cw, c.ch, t[o], t[o + 1], c.cw, c.ch); } }
const LIVE = 420, AGES = 7; // so many houses grow before your eyes at a time, the others are there right after them
function buildFrame(now) {
  const c = city, b = build, st = STEPS[b.s], houses = b.s === 3, total = houses ? c.count : c.blocks.length, age = (now - b.t0) * b.fast, life = (houses ? 420 : 240) / Math.sqrt(b.fast);
  const want = Math.min(total, Math.ceil(total * Math.min(1, age / st[1]))), share = houses ? Math.min(1, LIVE / (total * life / st[1])) : 1; const done = [];
  while (b.i < want) { const o = houses ? b.i : c.blocks[b.i]; b.i++; b.live.push([o, now, Math.floor(b.i * share) !== Math.floor((b.i - 1) * share)]); if (houses && b.i % 60 === 0) note([200 + b.i % 400], .03); }
  let k = 0; while (k < b.live.length && now - b.live[k][1] >= life) done.push(b.live[k++][0]); if (k) b.live.splice(0, k); if (houses) for (const o of done) { woods(c, b, c.num[o * NUM + 1]); houseItem(c, c.v, o); } else blocks(c, c.v, b.s, done);
  if (screen === 'build') {
    const share = (b.s + b.i / total) / 4, on = Math.round(share * 24);
    if (b.on !== on) { [...$('prog').children].forEach((e, i) => e.classList.toggle('on', i < on)); b.on = on; }
    if (b.shown !== b.s) { $('bt').textContent = st[0]; b.shown = b.s; }
    if (now - b.said > 90 || b.i >= total) b.said = now, $('bn').textContent = num(b.i) + ' z ' + num(total) + ' ' + st[3];
  }
  if (b.i >= total && !b.live.length && age > st[1]) { b.s++; b.i = 0; b.t0 = now; if (b.s === 1) c.v.drawImage(c.A, 0, 0, c.w, c.h); if (b.s === 2 || b.s === 3) c.v.drawImage(c.R, 0, 0, c.w, c.h); if (b.s > 3) { woods(c, b, 1e9); build = null; setTimeout(() => city === c && end(), 200); } }
}

/* ---------- drawing ---------- */
const inCity = () => screen === 'city' || screen === 'game';
const sx = x => (x - cam.x) * cam.z + W / 2, sy = y => (y - cam.y) * cam.z + H / 2;
const base = () => g.setTransform(cam.z, 0, 0, cam.z, Math.round(sx(0)), Math.round(sy(0)));
const dim = () => { const t = wx.tint(night); if (!t) return; g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${t.map(v => Math.round(v * 255))})`; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; };
function drawCity(now) {
  const c = city; if (!c || !(c.ready || c.V)) return; const u = c.S / 16, far = cam.z < .62;
  g.imageSmoothingEnabled = cam.z < 1; g.imageSmoothingQuality = 'medium'; base();
  if (c.ready) { if (fade < 1) { if (c.old) g.drawImage(c.old, 0, 0, c.w, c.h); g.globalAlpha = Math.max(0, fade); } if (far) g.drawImage(c.F2, 0, 0, c.w, c.h); else g.drawImage(c.F, 0, 0); g.globalAlpha = 1; } else g.drawImage(c.V, 0, 0, c.w, c.h);
  if (build) { const b = build, life = (b.s === 3 ? 420 : 240) / Math.sqrt(b.fast);
    if (b.s === 3) { const front = b.live.length ? c.num[b.live[0][0] * NUM + 1] : 0, y = Math.min(c.h, Math.max(0, Math.round(c.oy + front * c.S / 2 - 8))); const q = c.T.height / c.h; if (y < c.h) g.drawImage(c.T, 0, y * q, c.T.width, c.T.height - y * q, 0, y, c.w, c.h - y); }
    if (b.s < 3) { const ages = Array.from({ length: AGES }, () => []); for (const [o, t] of b.live) ages[Math.min(AGES - 1, (now - t) / life * AGES | 0)].push(o); ages.forEach((l, i) => { const a = (i + .5) / AGES; g.globalAlpha = a; blocks(c, g, b.s, l, Math.round((1 - a) * (b.s ? -10 : 26))); }); g.globalAlpha = 1; }
    else for (const [o, t, grows] of b.live) if (grows) houseItem(c, g, o, Math.max(.05, back(Math.min(1, (now - t) / life))));
  }
  const cars = [], fine = cam.z > 1.9 ? 2 : 1, seenX = W / 2 / cam.z + 12, seenY = H / 2 / cam.z + 12; let some = c.cars.length * Math.min(1, .4 + cam.z * .45); /* from far away fewer: the whole city moves in the window at once */ if (c.ready && !build) for (const q of c.cars) { if (some-- <= 0) break; const [a, b, wide] = spot(c, q); if (a < .3 || b < .3 || a > c.n - .3 || b > c.n - .3) continue; const X = Math.round(c.w / 2 + (a - b) * c.S), Y = Math.round(c.oy + (a + b) * c.S / 2 - c.lift(a, b)); if (Math.abs(X - cam.x) > seenX || Math.abs(Y - cam.y) > seenY) continue; if (c.hor && c.hor[Math.round((a - b + c.n) * 2) * (4 * c.n + 1) + Math.min(4 * c.n, Math.round((a + b + 1.5) * 2))] < Y - c.oy - 2) continue; if (c.own[Y * c.w + X] || c.own[(Y - 2) * c.w + X]) continue; cars.push([X, Y]); const v = wheels(q.kind, q.c, q.top, wide, Math.max(1.3, c.S / c.d.meters * 2.1) * fine); g.drawImage(v, X - v.cx / fine, Y - v.cy / fine, v.width / fine, v.height / fine); }
  if (c.ready && !build) { base(); wx.shadows(night); } dim(); const lit = wx.lights(night);
  if (lit > .01) { base(); g.globalAlpha = lit; if (c.ready) { const L = far ? c.L2 : c.L; g.drawImage(L, 0, 0, c.w, c.h); g.globalCompositeOperation = 'lighter'; if (cam.z < 1) { g.globalAlpha = lit * .35; g.drawImage(L, 0, 0, c.w, c.h); g.globalAlpha = lit; } } for (const [X, Y] of cars) { g.fillStyle = '#ffe9a855'; g.fillRect(X - 5, Y - 4, 10, 5); g.fillStyle = '#ffe9a8'; g.fillRect(X - 1, Y - 2, 2, 1); } g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  const calmAir = 1 - Math.max(wx.now.rain, wx.now.dark, wx.now.fog, wx.now.wind) * 1.6; if (screen !== 'build' && calmAir > .05) for (const b of c.air || []) { g.globalAlpha = Math.min(1, calmAir); const Y = Math.round(b.y + Math.sin(day * .8 + b.v) * 5); g.fillStyle = '#2b214030'; g.fillRect(Math.round(b.x) - 9, Y + 170, 20, 5); g.drawImage(b.s, Math.round(b.x) - 18, Y, b.s.width * 2, b.s.height * 2); } g.globalAlpha = 1;
  g.setTransform(1, 0, 0, 1, 0, 0);
}
function realCut(c) { // the photo in the outline of this square
  const r = c.d.real; if (c.real === r) return c.K; c.real = r; const s = c.S / r.fine, e = c.n;
  return c.K = pic(c.w, c.h, k => { const L = f => { for (let i = 0; i <= 32; i++) k.lineTo(...f(i / 32 * e)); }; k.beginPath(); k.moveTo(0, 0); k.lineTo(c.w, 0); L(t => c.P(e, t)); L(t => c.P(e - t, e)); k.closePath(); k.clip(); k.imageSmoothingQuality = 'high'; const x = c.w / 2 - (r.tiles + c.x0 - c.y0) * c.S, y = c.oy - r.top * s - (c.x0 + c.y0) * c.S / 2 + (c.low - r.low) * c.kh; k.drawImage(r.im, x, y, (r.im.naturalWidth || r.im.width) * s, (r.im.naturalHeight || r.im.height) * s); k.globalCompositeOperation = 'destination-in'; k.drawImage(c.F, 0, 0); });
}
function drawReal() { // the real place: a picture of the same view
  const r = city.d.real, cut = split * W; if (!(r.im.naturalWidth || r.im.width)) return; const k = realCut(city);
  g.save(); g.beginPath(); g.rect(0, 0, cut, H); g.clip(); sky(); base(); g.imageSmoothingEnabled = true; g.drawImage(k, 0, 0); g.restore(); g.setTransform(1, 0, 0, 1, 0, 0);
}
const widths = new Map(); const wide = t => { const k = g.font + t; let w = widths.get(k); if (w === undefined) widths.set(k, w = g.measureText(t).width); return w; };
function plates(list, pos, fs, gap = 4) { gap *= D; const used = []; g.font = `${fs * D}px "Jersey 15",monospace`; g.textBaseline = 'middle'; g.textAlign = 'center';
  for (const s of list) { const [x, y] = pos(s), w = wide(s[2]) + 12 * D, h = (fs + 7) * D, X = Math.round(x - w / 2), Y = Math.round(y - h - 12 * D); if (x < -w || y < 0 || x > W + w || Y > H || used.some(u => X < u[0] + u[2] + gap && u[0] < X + w + gap && Y < u[1] + u[3] + gap && u[1] < Y + h + gap)) continue; used.push([X, Y, w, h]);
    g.fillStyle = '#2b2140'; g.fillRect(Math.round(x) - D, Y + h, 2 * D, 12 * D); g.fillRect(X, Y, w, h); g.fillStyle = '#fff8e7'; g.fillText(s[2], x, Y + h / 2 + D); } }
const cloud = pic(60, 22, c => { for (const [x, y, w, h] of [[8, 8, 44, 10], [16, 3, 20, 14], [32, 5, 16, 12], [2, 12, 56, 6]]) px(c, '#fff', x, y, w, h); for (const [x, y, w] of [[4, 17, 52], [18, 14, 14]]) px(c, '#d9f0f2', x, y, w, 2); });
let day = 0;
const wx = makeWeather({ calm: () => calm.matches, audio: () => audio(), look: () => ({ g, W, H, D, cam, city }) });
function sky() { const n = night, s0 = winter ? [176, 205, 222] : [127, 208, 214]; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = `rgb(${wx.sky([s0[0] * (1 - .71 * n), s0[1] * (1 - .76 * n), s0[2] * (1 - .54 * n)], n).map(Math.round)})`; g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = false; g.globalAlpha = (1 - n * .8) * (1 - wx.now.cloud); for (let i = 0; i < 6; i++) { const s = (2 + i % 3) * D, w = 60 * s, x = (i * 397 * D + day * (6 + i * 3) * D) % (W + w) - w; g.drawImage(cloud, Math.round(x), Math.round((i * 137 % 100) / 100 * H * .8), w, 22 * s); } g.globalAlpha = 1; wx.behind(n); }
let ants = 0;
// the panel stands beside the map on wide screens and on phones that lie down, otherwise under it
const beside = () => innerWidth > 760 || innerHeight <= 520 && innerWidth >= 560, panel = () => innerWidth > 760 && innerHeight > 520 ? 350 : 280;
let under = 300; new ResizeObserver(() => { under = $('map').querySelector('.win').offsetHeight || under; }).observe($('map').querySelector('.win')); // how much the panel takes at the bottom of a phone
const mapBox = () => { const wide = beside(), s = wide ? Math.min((W / D - panel() - 30), H / D - 40) : Math.min(W / D - 16, H / D - under - 90), S = Math.max(120, s) * D; return { S, x: wide ? Math.max(16 * D, (W - panel() * D - S) / 2) : (W - S) / 2, y: wide ? (H - S) / 2 : 66 * D, k: S / N }; };
function drawMap() {
  const d = place; if (!d) return; const b = mapBox(), k = b.k, X = b.x + sh.x * k, Y = b.y + sh.y * k, n = sh.n * k;
  g.fillStyle = '#2b214055'; g.fillRect(b.x + 8 * D, b.y + 8 * D, b.S, b.S); g.fillStyle = '#2b2140'; g.fillRect(b.x - 4 * D, b.y - 4 * D, b.S + 8 * D, b.S + 8 * D);
  g.imageSmoothingEnabled = k < 4; g.drawImage(d.map, b.x, b.y, b.S, b.S);
  g.fillStyle = '#2b214080'; g.fillRect(b.x, b.y, b.S, Y - b.y); g.fillRect(b.x, Y + n, b.S, b.y + b.S - Y - n); g.fillRect(b.x, Y, X - b.x, n); g.fillRect(X + n, Y, b.x + b.S - X - n, n);
  g.lineWidth = 4 * D; g.strokeStyle = '#2b2140'; g.strokeRect(X, Y, n, n); g.setLineDash([10 * D, 10 * D]); g.lineDashOffset = -ants; g.strokeStyle = '#ffc83d'; g.strokeRect(X, Y, n, n); g.setLineDash([]);
  for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = '#2b2140'; g.fillRect(X + u * n - 8 * D, Y + v * n - 8 * D, 16 * D, 16 * D); g.fillStyle = '#e4523b'; g.fillRect(X + u * n - 5 * D, Y + v * n - 5 * D, 10 * D, 10 * D); }
  g.save(); g.beginPath(); g.rect(b.x, b.y, b.S, b.S); g.clip(); plates(d.signs.slice(0, 30), s => [b.x + s[0] * k, b.y + s[1] * k], 18); g.restore();
  g.save(); g.translate(b.x + b.S - 34 * D, b.y + 34 * D); g.fillStyle = '#fff8e7'; g.fillRect(-24 * D, -24 * D, 48 * D, 48 * D); g.rotate(-d.angle * Math.PI / 180); g.fillStyle = '#e4523b'; g.beginPath(); g.moveTo(0, -19 * D); g.lineTo(7 * D, 2 * D); g.lineTo(-7 * D, 2 * D); g.fill(); g.fillStyle = '#2b2140'; g.font = `${18 * D}px "Jersey 15"`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', 0, 12 * D); g.restore();
}
// a slow screen gets fewer pixels instead of fewer frames
let last = 0, maxD = 2, slow = 0;
function pace(dt) { slow = dt > .03 ? slow + 1 : Math.max(0, slow - 1.5); if (slow < 50 || maxD <= 1 || build) return; slow = 0; const old = D; maxD = Math.max(1, Math.min(maxD, D) - .5); resize(true); const k = D / old; for (const q of [cam, to]) q.z *= k; }
function frame(now) {
  requestAnimationFrame(frame); if (!W) return; const dt = Math.min(.05, (now - last) / 1000); last = now;
  const still = calm.matches; if (!still) { day += dt; ants += dt * 30 * D; }
  const f = still ? 1 : 1 - Math.exp(-dt * 11); for (const k of ['x', 'y', 'z']) cam[k] += (to[k] - cam[k]) * f; if (Math.abs(cam.z - to.z) < .002) cam.z = to.z;
  sh.x += (sq.x - sh.x) * f; sh.y += (sq.y - sh.y) * f; sh.n += (SIZES[size][2] - sh.n) * f; night += (nightTo - night) * (still ? 1 : dt * 4);
  wx.step(dt, screen === 'city', winter); pace(dt); const hidden = screen === 'pick' || game && game.covers;
  if (city && city.ready && !still && !build && !hidden) drive(city, dt); if (fade < 1 && !build && city && city.ready && (screen === 'city' || screen === 'start' || screen === 'game')) { fade = Math.min(1, fade + dt * 1.6); if (fade === 1) city.old = null; }
  if (build) buildFrame(now); if (game && screen === 'game') game.frame(dt);
  if (hidden) return;
  sky();
  if (screen === 'map') return drawMap();
  if ((screen === 'start' || screen === 'setup' || screen === 'arch') && !still && city) { to.x = city.w * (.5 + .16 * Math.sin(day / 17)); to.y = city.oy + city.n * city.S * (.5 + .14 * Math.sin(day / 23)); }
  if (turn) { if (turn.to === city && inCity()) { drawTurn(dt); wx.over(night); return; } turn = null; }
  scene(now, labels);
  if (pick && inCity()) { const [x, y] = city.P(pick.u, pick.v), Y = sy(y - pick.h) + Math.sin(day * 7) * 4 * D - 8 * D, X = sx(x); g.fillStyle = '#2b2140'; g.beginPath(); g.moveTo(X, Y + 3 * D); g.lineTo(X - 13 * D, Y - 17 * D); g.lineTo(X + 13 * D, Y - 17 * D); g.fill(); g.fillStyle = '#ffc83d'; g.beginPath(); g.moveTo(X, Y - 3 * D); g.lineTo(X - 8 * D, Y - 14 * D); g.lineTo(X + 8 * D, Y - 14 * D); g.fill(); const w = $('who'); w.style.transform = `translate(${Math.max(8, Math.min(innerWidth - w.offsetWidth - 8, X / D - w.offsetWidth / 2))}px,${Math.max(70, Y / D - w.offsetHeight - 22)}px)`; }
}
function scene(now, names) {
  drawCity(now);
  if (inCity()) { if (screen === 'game') names = game.names && !build; if (cmp && city.d.real) drawReal(); wx.over(night); if (names && city) plates(city.signs.slice(0, Math.max(9, Math.round(16 * cam.z * cam.z * 6 / D / D))), s => { const p = city.P(s[0], s[1]); return [sx(p[0]), sy(p[1])]; }, 18, 26); }
  if (!inCity()) wx.over(night);
}

/* ---------- moving between screens ---------- */
$('wipe').innerHTML = [...Array(16)].map((_, i) => `<i style="--i:${i}"></i>`).join('');
$('prog').innerHTML = '<i></i>'.repeat(24);
function wipe(f) { if (calm.matches) return f(); const w = $('wipe'); w.classList.remove('on'); void w.offsetWidth; w.classList.add('on'); note([330, 247], .05); setTimeout(f, 370); setTimeout(() => w.classList.remove('on'), 1050); }
function go(s, then) { const f = () => { screen = s; body.dataset.s = s; closePick(); side = 1; if (s !== 'city') setCmp(false); if (s === 'pick') { poll++; picker.show(); } else picker.hide(); if (s === 'map') openMap(); else if (s !== 'build') scrap(); if (s === 'city') { $('plate').textContent = name; tools(); } else openWx(false); if ((s === 'setup' || s === 'arch') && (!city || !first || city !== first)) showStart(); if (s === 'start') { if (game) game.today(); build = null; poll++; nightTo = 0; night = 0; wx.set('sun'); wx.evening(false); dressed(); showStart(); list(); } then && then(); }; if (s === 'city' && screen === 'build') f(); else wipe(f); }
function fit(jump, low) { const c = city; if (!c) return; to.z = Math.min(W / c.w * .97, (H - (low ? 260 : 150) * D) / (c.h - Math.max(0, c.oy - 60))); if (W < H && !low) to.z *= 1.6; to.x = c.w / 2; to.y = c.oy + c.n * c.S / 2 - 20 + (low ? 75 * D / to.z : 0); if (jump) Object.assign(cam, to); }
let first = null; const lead = () => { to.z = Math.max(1, Math.round(D)) * (W / D < 760 ? .75 : 1); to.x = city.w / 2; to.y = city.oy + city.h / 2; Object.assign(cam, to); };
async function showStart() { const d = data.ochota; if (!d) return; if (first && first.winter === winter) { city = first; return lead(); } if (city) lead(); try { first = await plan(d, d.tiles / 2 - 64, d.tiles / 2 - 64, 128, false); } catch (e) { return toast(e.message); } if (screen !== 'start' && screen !== 'setup' && screen !== 'arch') return; city = first; fade = calm.matches ? 1 : 0; lead(); }
function openMap() { $('mt').textContent = place.name; $('ms').textContent = place.city; $('nm').value = name; stats(); }
function reset(big = 1) { name = place.name.slice(0, 24); size = big; sq = { x: 64, y: 64 }; const m = (N - SIZES[size][2]) / 2; sq.x = sq.y = m; clamp(); marks(); }
let stT; function stats() { ahead(); clearTimeout(stT); stT = setTimeout(() => {
  const n = SIZES[size][2], v = {}, p = place.px, c = { houses: 0 }; if (p) for (let y = sq.y * 4 | 0; y < (sq.y + n) * 4; y += 2) for (let x = sq.x * 4 | 0; x < (sq.x + n) * 4; x += 2) { const k = String.fromCharCode(p[y * 1024 + x]); v[k] = (v[k] || 0) + 1; } const t = (n * 2) ** 2, sum = s => [...s].reduce((a, k) => a + (v[k] || 0), 0) / t; c.green = sum('pFsacg'); c.water = sum('w'); c.street = sum('rq12d'); const h = place.houses; for (let i = 0; i < h.length; i += 2) if (h[i] >= sq.x && h[i + 1] >= sq.y && h[i] < sq.x + n && h[i + 1] < sq.y + n) c.houses++;
  const rows = [['Budynki', Math.min(1, c.houses / 6000), num(c.houses), '#e2a07e'], ['Zieleń', c.green, pct(c.green), '#6cab57'], ['Woda', c.water, pct(c.water), '#4a9fd3'], ['Ulice', c.street, pct(c.street), '#6b6a78']];
  if (!$('stats').children.length) $('stats').innerHTML = rows.map(r => `<div><dt>${r[0]}</dt><dd class="bar"><i style="background:${r[3]}"></i></dd><b></b></div>`).join('');
  [...$('stats').children].forEach((e, i) => { e.querySelector('i').style.width = rows[i][1] * 100 + '%'; e.querySelector('b').textContent = rows[i][2]; }); }, 90); }
$('sizes').innerHTML = SIZES.map(([a, b], i) => `<button data-i="${i}" aria-pressed="${i === size}">${a}<small>${b}</small></button>`).join('');
const marks = () => [...$('sizes').children].forEach((x, i) => x.setAttribute('aria-pressed', i === size));
const clamp = () => { const m = N - SIZES[size][2]; sq.x = Math.max(0, Math.min(m, Math.round(sq.x / 2) * 2)); sq.y = Math.max(0, Math.min(m, Math.round(sq.y / 2) * 2)); };
$('sizes').onclick = e => { const b = e.target.closest('button'); if (!b) return; const o = SIZES[size][2]; size = +b.dataset.i; const n = SIZES[size][2]; sq.x += (o - n) / 2; sq.y += (o - n) / 2; clamp(); marks(); stats(); note([392], .04); };
$('nm').oninput = e => { name = e.target.value.trim() || place.name; };
$('goBuild').onclick = startBuild;
$('skip').onclick = () => { if (!build) return; end(); };
body.addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

/* ---------- finding a place ---------- */
const el = (t, p) => Object.assign(document.createElement(t), p);
function rows(title, items) { $('ht').textContent = title; $('hits').replaceChildren(...items.map(([a, b, thumb, act]) => { const x = el('button', { onclick: act }), s = el('span', { textContent: a }); s.append(el('small', { textContent: b })); if (thumb) { const c = el('canvas', { width: 40, height: 40 }); c.getContext('2d').drawImage(thumb, 312, 312, 400, 400, 0, 0, 40, 40); x.append(c); } x.append(s); return x; })); }
let listed = 0; // the newest wish fills the list, also when an older answer comes late
async function list() {
  const mine = ++listed;
  let old = []; try { old = await (await api('recent')).json(); } catch {} if (mine !== listed) return;
  $('sn').textContent = 'Wpisz adres albo wybierz miejsce z listy.';
  const fresh = WORLD.filter(w => !old.some(o => o.name === w[0])).slice(0, Math.max(1, 4 - old.length));
  rows(old.length ? 'Ostatnio i na start' : 'Na dobry początek', [...old.slice(0, 4).map(o => [o.name, o.address, null, () => open([o.name, o.address, o.lat, o.lon])]), ...fresh.map(w => [w[0], w[1], null, () => open(w)])]);
}
$('find').onsubmit = async e => { e.preventDefault(); const q = $('q').value.trim(); if (!q) return list();
  const mine = ++listed; $('sn').textContent = 'Szukam...'; try { const l = await (await api('search', { q })).json(); if (mine !== listed) return; $('sn').textContent = l.length ? '' : 'Nie znalazłem takiego miejsca. Spróbuj dodać miasto.'; rows(l.length ? 'Znalezione' : '', l.map(h => [h.name, h.address, null, () => open([h.name, h.address, h.lat, h.lon])])); } catch (x) { $('sn').textContent = 'Wyszukiwarka nie odpowiada. Sprawdź internet i spróbuj jeszcze raz.'; } };
$('q').oninput = () => { if (!$('q').value.trim()) list(); };
$('luck').onclick = () => open(WORLD[Math.random() * WORLD.length | 0]);

/* ---------- the city screen ---------- */
function setSplit(v) { split = Math.max(.02, Math.min(.98, v)); $('knob').style.left = split * 100 + '%'; $('ta').style.right = `calc(${100 - split * 100}% + 14px)`; $('tb').style.left = `calc(${split * 100}% + 14px)`; }
function setCmp(v) { if (v && !city.d.real) { city.d.ask = true; toast('Wywołuję zdjęcie i stawiam prawdziwe budynki...', 6000); return; } cmp = v; $('city').classList.toggle('cmp', v); $('cmp').setAttribute('aria-pressed', v); if (!v) return; closePick(); $('src').textContent = city.d.real.credit; if (calm.matches) return setSplit(.5); const t0 = performance.now(), run = t => { const a = Math.min(1, (t - t0) / 900); setSplit(.02 + .48 * (1 - (1 - a) ** 3)); if (a < 1 && cmp && !held) requestAnimationFrame(run); }; requestAnimationFrame(run); }
let held = false;
$('cmp').onclick = () => { setCmp(!cmp); note(cmp ? [440, 660] : [660, 440], .06); };
$('knob').onpointerdown = e => { held = true; $('knob').setPointerCapture(e.pointerId); }; $('knob').onpointermove = e => { if (held) setSplit(e.clientX / innerWidth); }; $('knob').onpointerup = $('knob').onpointercancel = () => held = false;
$('knob').onkeydown = e => { const k = { ArrowLeft: -.04, ArrowRight: .04 }[e.key]; if (k) { setSplit(split + k); e.preventDefault(); } };
// the weather panel
const DAYS = [['Dzień', 0, 0], ['Zachód', 0, 1], ['Noc', 1, 0]];
const ICON = { sun: ['..y..y..', '...yy...', 'y.yyyy.y', '.yyyyyy.', '.yyyyyy.', 'y.yyyy.y', '...yy...', '..y..y..'], cloud: ['........', '..www...', '.wwwww..', 'wwwwwwww', 'wwwwwwww', '.gggggg.', '........', '........'], fog: ['........', '.gggggg.', '........', 'wwwwwww.', '........', '.ggggggg', '........', 'wwwwww..'], rain: ['..www...', '.wwwww..', 'wwwwwwww', '.gggggg.', '........', '.b...b..', '...b...b', '........'], pour: ['..ggg...', '.ggggg..', 'gggggggg', '.gggggg.', 'b.b.b.b.', 'b.b.b.b.', '.b.b.b.b', '.b.b.b.b'], storm: ['..ggg...', '.ggggg..', 'gggggggg', '.ggyygg.', '...yy...', '..yyyy..', '...yy...', '...y....'], snow: ['..www...', '.wwwww..', 'wwwwwwww', '.gggggg.', '.s...s..', '...s...s', '.s...s..', '........'], blizzard: ['s..s..s.', '.gggg..s', 'gggggg..', '.....s.s', 's.ggggg.', '..s..ggg', '.s.gg...', 's....s.s'] };
$('wk').append(...Object.entries(WEATHER).map(([k, [t]]) => { const b = el('button', { onclick: () => setWx(k) }), c = pic(8, 8, c => ICON[k].forEach((r, y) => [...r].forEach((p, x) => { if (p !== '.') { c.fillStyle = { y: '#f0a81e', w: '#aebdca', g: '#7b8796', b: '#3f7fd0', s: '#69a9d8' }[p]; c.fillRect(x, y, 1, 1); } }))); b.dataset.k = k; b.append(c, t); return b; }));
$('wd').append(...DAYS.map(([t, n, d]) => el('button', { textContent: t, onclick: () => setDay(n, d) }))); $('wy').append(...['Lato', 'Zima'].map((t, i) => el('button', { textContent: t, onclick: () => { if (winter === !!i) return; season(!!i).then(ok => { if (ok && (i ? wx.kind === 'sun' : ['snow', 'blizzard'].includes(wx.kind))) { wx.set(i ? 'snow' : 'sun', true); dressed(); } }); } })));
function dressed() { for (const b of $('wk').children) b.setAttribute('aria-pressed', b.dataset.k === wx.kind); [...$('wd').children].forEach((b, i) => b.setAttribute('aria-pressed', DAYS[i][1] === nightTo && !!DAYS[i][2] === wx.dusk)); [...$('wy').children].forEach((b, i) => b.setAttribute('aria-pressed', winter === !!i)); }
function openWx(v) { if (v) closePick(); $('wx').hidden = !v; $('wxb').setAttribute('aria-expanded', v); $('wxb').setAttribute('aria-pressed', v); if (v) dressed(); }
$('wxb').onclick = () => openWx($('wx').hidden); $('wxc').onclick = () => { openWx(false); $('wxb').focus(); };
function setDay(n, d) { nightTo = n; wx.evening(d); dressed(); note(n ? [330, 262, 196] : d ? [392, 330, 294] : [262, 330, 392], .08); }
async function setWx(k) { const cold = k === 'snow' || k === 'blizzard'; wx.set(k, nightTo > 0); dressed(); note(cold ? [784, 988, 1175] : k === 'sun' ? [392, 494, 587] : [294, 247, 220], .08); if (cold && !winter) await season(true); }
async function season(snow) { // the same city with or without snow on the ground
  const c = city; if (turn || asked || !c || !c.ready) return false; asked = true; let ok = false; const bs = [...$('wy').children]; for (const b of bs) b.disabled = true; const late = setTimeout(() => toast(snow ? 'Zbieram śnieg...' : 'Topię śnieg...', 6000), 300);
  try { const two = await other(c, c.turns, snow); if (city === c && screen === 'city') { ok = true; wipe(() => { winter = snow; closePick(); city = two; fade = 1; tools(); $('toast').className = ''; dressed(); }); } } catch (x) { toast(x.message); }
  clearTimeout(late); for (const b of bs) b.disabled = false; asked = false; return ok;
}
$('wn').onclick = async e => { // the weather that the place has at this moment
  const b = e.currentTarget, c = city; b.disabled = true; b.textContent = 'Sprawdzam...';
  try { const r = await (await api('weather')).json(); if (city !== c && screen !== 'city') return; const s = r.symbol, has = t => s.includes(t), k = has('thunder') ? 'storm' : has('snow') ? has('heavy') ? 'blizzard' : 'snow' : has('rain') || has('sleet') ? has('heavy') ? 'pour' : 'rain' : has('fog') ? 'fog' : s.startsWith('cloudy') ? 'cloud' : 'sun', h = sunHeight(r.lat, r.lon), n = h < -6 ? 1 : 0;
    const cold = k === 'snow' || k === 'blizzard'; if (winter !== cold) await season(cold); setDay(n, !n && h < 5 ? 1 : 0); wx.set(k, true); dressed(); toast(`${name} teraz: ${Math.round(r.temperature)}°C, ${k === 'sun' ? n ? 'pogodna noc' : 'słonecznie' : WEATHER[k][0].toLowerCase()}, wiatr ${Math.round(r.wind * 3.6)} km/h. Dane: MET Norway`, 7000);
  } catch { toast('Nie udało się sprawdzić pogody. Spróbuj za chwilę.'); } b.disabled = false; b.textContent = 'Jak teraz naprawdę'; };
for (const [id, dir] of [['rl', -1], ['rr', 1]]) $(id).onclick = () => rotate(dir);
addEventListener('keydown', e => { if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,dialog') || screen !== 'city') return; const k = e.key.toLowerCase(); if (k === 'q') rotate(-1); if (k === 'e') rotate(1); });
$('lab').onclick = e => { labels = !labels; e.currentTarget.setAttribute('aria-pressed', labels); };
$('snd').onclick = e => { sound = !sound; e.currentTarget.setAttribute('aria-pressed', sound); note([523, 784]); };
const zoom = (k, x = W / 2, y = H / 2) => { if (!inCity()) return; const z = Math.max(.15, Math.min(5, to.z * k)), r = 1 / to.z - 1 / z; to.x += (x - W / 2) * r; to.y += (y - H / 2) * r; to.z = z; };
$('zi').onclick = () => zoom(1.5); $('zo').onclick = () => zoom(1 / 1.5);
function closePick() { pick = null; $('who').style.display = 'none'; }
function inspect(px0, py0) { // what is under the pointer: the front building first
  if (cmp || !city || !city.ready) return; const c = city, X = (px0 - W / 2) / cam.z + cam.x, Y = (py0 - H / 2) / cam.z + cam.y;
  const own = X >= 0 && Y >= 0 && X < c.w && Y < c.h ? c.own[(Y | 0) * c.w + (X | 0)] : 0; let hit = null;
  if (own && own < 65535) { let o = 0; const a = c.num; while (o < a.length && a[o] !== own - 1) o += NUM; const t = (c.d.titles[a[o + 16]] || '').split('\n'), kind = KINDS[HK[a[o + 14]]]; hit = { u: a[o + 2], v: a[o + 3], h: a[o + 5], t: t[0] || kind, sub: [t[1], t[0] ? kind : '', 'Wysokość: ' + num(Math.round(a[o + 15] / 10)) + ' m'].filter(Boolean).join('\n') }; }
  if (!hit) { let u = 0, v = 0; const a = (X - c.w / 2) / c.S; let z = 0; for (let i = 0; i < 6; i++) { const b = (Y + z - c.oy) / (c.S / 2); u = (a + b) / 2; v = (b - a) / 2; z = c.lift(u, v); } if (u < 0 || v < 0 || u >= c.n || v >= c.n) return closePick(); const M = c.d.pixels / c.d.tiles, k = String.fromCharCode((c.ground || c.d.ground)[((v + c.y0) * M | 0) * c.d.pixels + ((u + c.x0) * M | 0)]); let near = null, best = 9; if ('12dk'.includes(k)) for (const s of c.signs) { const q = Math.hypot(s[0] - u, s[1] - v); if (q < best) { best = q; near = s[2]; } } hit = { u, v, h: 4, t: LAND[k] || 'Teren', sub: near ? 'W pobliżu: ' + near : '' }; }
  pick = hit; $('wt').textContent = hit.t; $('ws').textContent = hit.sub || ''; $('who').style.display = 'block'; note([660], .04);
}
function dialog({ title, text, img, go: label, act }) { $('dh').textContent = title; $('dt').textContent = text; $('di').hidden = !img; if (img) $('di').src = img; $('dc').textContent = label || 'Super'; $('d2').hidden = !act; $('dc').onclick = () => { $('dlg').close(); act && act(); }; $('dlg').showModal(); $('dlg').scrollTop = 0; }
for (const b of document.querySelectorAll('[data-src]')) b.onclick = () => dialog({ title: 'Skąd są dane?', text: 'Budynki, ulice i drzewa: © współtwórcy OpenStreetMap, Overture Maps Foundation, licencja ODbL (openstreetmap.org/copyright, overturemaps.org). Część budynków spoza OpenStreetMap: Microsoft, Google, Esri.\nMapa świata: Natural Earth. Mniejsze miasta: GeoNames, CC BY 4.0.\nWysokość terenu: Mapzen Terrain Tiles.\nPogoda na teraz: MET Norway, CC BY 4.0.\nBarwy ziemi, wody i części dachów w grze: Sentinel-2 cloudless, https://s2maps.eu, EOX IT Services GmbH, CC BY 4.0 (zawiera zmienione dane Copernicus Sentinel 2016 i 2017).\nTypowa wysokość domów w grze: WSF 3D, © DLR.\nRośliny według stref klimatu Köppena i Geigera (F. Rubel i in., 2017).\nStyl domów, drzewa i samochody są typowe dla kraju, a nie odwzorowane jeden do jednego.\nKolory części dachów ze zdjęć: IGN (Licence Ouverte 2.0), Instituto Geográfico Nacional de España (PNOA, CC BY 4.0), swisstopo, Beeldmateriaal Nederland / PDOK (CC BY 4.0), USGS.\nKolory, których nie ma na mapie ani na zdjęciu, są wymyślone.', go: 'Jasne' });
$('d2').onclick = () => $('dlg').close();
const tell = e => toast(e.message, 6000);
$('save').onclick = async () => {
  try { const r = await (await api('save')).json(); note([523, 659, 784, 1047]);
    if (r.web) dialog({ title: 'Miasto zapisane', text: `Plik „${r.file}” jest w pobranych plikach.\nOtworzysz go w SimCity 2000 (File → Load City) albo w darmowym Reticulating Splines. Potrzebna jest własna kopia gry.\n\nGra zna tylko kratki i swoje budynki, więc miasto jest tam prostsze niż tutaj. Gęstość zabudowy i ulice zostają.` });
    else if (r.game) dialog({ title: 'Miasto czeka w grze', text: `Zapisałem „${r.file}” w folderze gry.\nW grze wybierz File → Open City i kliknij ten plik.\n\nGra zna tylko kratki i swoje budynki, więc miasto jest tam prostsze niż tutaj. Gęstość zabudowy i ulice zostają.`, go: 'Zagraj teraz', act: () => api('play').catch(tell) });
    else dialog({ title: 'Miasto zapisane', text: `Plik „${r.file}” jest w Dokumentach, w folderze Kwadrat. Nie widzę na tym komputerze folderu gry Reticulating Splines.`, go: 'Pokaż plik', act: () => api('show').catch(tell) });
  } catch (e) { tell(e); } };
$('card').onclick = async () => { // a postcard of what the window shows
  closePick(); sky(); scene(performance.now(), false); const cw = 1600, ch = 1120, m = 46, s = Math.max((cw - 2 * m) / W, (ch - 2 * m - 130) / H), c = pic(cw, ch, () => {}), k = c.getContext('2d');
  k.fillStyle = '#fff8e7'; k.fillRect(0, 0, cw, ch); k.save(); k.beginPath(); k.rect(m, m, cw - 2 * m, ch - 2 * m - 130); k.clip(); k.imageSmoothingEnabled = s < 1; k.drawImage(view, cw / 2 - W * s / 2, m + (ch - 2 * m - 130) / 2 - H * s / 2, W * s, H * s); k.restore(); k.strokeStyle = '#2b2140'; k.lineWidth = 6; k.strokeRect(m, m, cw - 2 * m, ch - 2 * m - 130);
  k.fillStyle = '#2b2140'; k.textBaseline = 'alphabetic'; k.font = '84px "Jersey 15"'; k.fillText(T('Pozdrowienia z: ' + name), m, ch - 84, cw - 2 * m - 190); k.font = '34px "Jersey 15"'; k.fillText(T(num(city.houses) + ' budynków. Mapa: © współtwórcy OpenStreetMap, Overture Maps') + (cmp ? '. ' + city.d.real.credit.split('.')[0] : ''), m, ch - 38, cw - 2 * m - 190);
  k.fillStyle = '#e4523b'; k.fillRect(cw - m - 150, ch - 150, 150, 116); k.fillStyle = '#fff8e7'; k.fillRect(cw - m - 138, ch - 138, 126, 92); k.imageSmoothingEnabled = false; k.drawImage(balloon[0], cw - m - 102, ch - 136, 54, 84);
  note([784, 1047], .07); const img = c.toDataURL('image/png');
  // nothing lands on the device before a clear yes: on phones a stray tap used to fill the gallery
  dialog({ title: 'Pocztówka gotowa', text: '', img, go: 'Zapisz obrazek', act: async () => { try { await api('postcard', null, await (await fetch(img)).blob()); toast(own ? 'Pocztówka jest w pobranych plikach.' : 'Jest w Obrazach, w folderze Kwadrat.'); } catch (e) { tell(e); } } }); };
let ac; const audio = () => sound ? ac = ac || new AudioContext() : null; function note(fs, len = .09) { if (!sound) return; try { ac = ac || new AudioContext(); fs.forEach((f, i) => { const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime + i * len; o.type = 'square'; o.frequency.value = f; v.gain.setValueAtTime(.035, t); v.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(v).connect(ac.destination); o.start(t); o.stop(t + len); }); } catch {} }

/* ---------- pointer and keys ---------- */
const pts = new Map(); let grab = null, moved = 0;
view.onpointerdown = e => { view.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = pts.size > 1 ? 99 : 0;
  if (screen === 'map') { const b = mapBox(), x = (e.clientX * D - b.x) / b.k, y = (e.clientY * D - b.y) / b.k, n = SIZES[size][2]; if (x < 0 || y < 0 || x > N || y > N) return; if (x < sq.x || y < sq.y || x > sq.x + n || y > sq.y + n) { sq.x = x - n / 2; sq.y = y - n / 2; clamp(); stats(); } grab = [x - sq.x, y - sq.y]; } };
view.onpointermove = e => { const p = pts.get(e.pointerId); if (!p) return; const q = [e.clientX, e.clientY]; moved += Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]);
  if (screen === 'map' && grab) { const b = mapBox(), a = sq.x + ',' + sq.y; sq.x = (q[0] * D - b.x) / b.k - grab[0]; sq.y = (q[1] * D - b.y) / b.k - grab[1]; clamp(); if (a !== sq.x + ',' + sq.y) { stats(); note([160], .015); } }
  if (inCity()) { if (pts.size === 1) { to.x -= (q[0] - p[0]) * D / to.z; to.y -= (q[1] - p[1]) * D / to.z; cam.x = to.x; cam.y = to.y; } else { const o = [...pts.entries()].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(q[0] - o[0], q[1] - o[1]); if (a > 0) zoom(b / a, (q[0] + o[0]) / 2 * D, (q[1] + o[1]) / 2 * D); } }
  pts.set(e.pointerId, q); };
view.onpointerup = e => { if (screen === 'game' && build && moved < 6) end(); else  if ((screen === 'city' || screen === 'game' && game.open) && pts.size === 1 && moved < 6) inspect(e.clientX * D, e.clientY * D); pts.delete(e.pointerId); grab = null; if (screen === 'map') ahead(); };
view.onpointercancel = e => { pts.delete(e.pointerId); grab = null; };
view.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .006), e.clientX * D, e.clientY * D); }, { passive: false });
view.onkeydown = e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (k) { e.preventDefault(); if (screen === 'map') { sq.x += k[0] * 4; sq.y += k[1] * 4; clamp(); stats(); } else { to.x += k[0] * 60 * D / to.z; to.y += k[1] * 60 * D / to.z; } } if (e.key === '+' || e.key === '=') zoom(1.5); if (e.key === '-') zoom(1 / 1.5); if (e.key === 'Escape') { closePick(); openWx(false); } };
function resize(soft) { D = Math.min(maxD, devicePixelRatio || 1); const w = Math.round(innerWidth * D), h = Math.round(innerHeight * D); if (w === W && h === H) return; W = view.width = w; H = view.height = h; if (!soft && (inCity() || screen === 'build')) fit(true, screen === 'build'); }
new ResizeObserver(() => resize()).observe(body);
const picker = makePicker({ tile: own && own.tile, $, api, note, open, calm: () => calm.matches, meters: i => SIZES[i][2] * 5000 / N, label: i => T(SIZES[i][0]) + ', ' + T(SIZES[i][1]), sizes: $('sizes').innerHTML });
game = makeGame({ hush: () => $('toast').className = '', site: !NATIVE, $, note, num, toast, go, closePick, calm: () => calm.matches, screen: () => screen, snow: v => { winter = v; night = nightTo = 0; wx.set('sun'); wx.evening(false); dressed(); },
  workshop, plan, tidy, here, forget(c) { const f = c.family; if (!f) return; f.gone = true; for (const o of f.values()) if (o !== city) for (const b of [o.F, o.F2, o.L, o.L2]) b && b.close && b.close(); f.clear(); },
  build(c) { side = c.d.look.includes('L') ? -1 : 1; city = c; fit(true); if (c.ready) return end(); raise(3.2, 200); } });
$('gsnd').onclick = () => { $('snd').onclick({ currentTarget: $('snd') }); $('gsnd').setAttribute('aria-pressed', sound); }; $('gzi').onclick = () => zoom(1.5); $('gzo').onclick = () => zoom(1 / 1.5);
setSplit(.5); requestAnimationFrame(frame);
if (NATIVE) for (const e of [document.querySelector('#start h1'), $('tb')]) e.textContent = 'Kwadrat'; // the app keeps its short name
// the language: Polish or English, and the page keeps its state
const flag = () => { $('lang').textContent = LANG.now === 'pl' ? 'EN' : 'PL'; }; $('lang').onclick = () => { LANG.set(LANG.now === 'pl' ? 'en' : 'pl'); note([523, 659], .05); };
LANG.on(() => { flag(); game.speak(); if (screen === 'map' || $('stats').children.length) stats(); }); LANG.start(); flag();
list(); load('ochota').then(() => { if (screen === 'start') return showStart(); }).catch(e => { $('sn').textContent = 'Nie udało się wczytać map. Odśwież stronę.'; throw e; });
}
