'use strict';
// The core of the app in the browser. The same file is the page's side (`engine`) and the thread that runs it.
// The core asks for data by address; the thread fetches everything it asks for at once and calls it again.
if (typeof document === 'undefined') {
  let core = null, place = null, count = 0, orders = 0; const STORE = 'geokwadrat-mapa-1', enc = new TextEncoder(), dec = new TextDecoder();
  const wake = file => core = core || fetch(file).then(r => { if (!r.ok) throw Error('Nie udało się wczytać programu. Odśwież stronę.'); return r.arrayBuffer(); }).then(b => WebAssembly.instantiate(b, {})).then(w => w.instance.exports);
  const give = (w, b) => { const p = w.room(b.length) >>> 0; new Uint8Array(w.memory.buffer, p, b.length).set(b); return p; };
  function call(w, o) { const b = enc.encode(JSON.stringify(o)), p = w.call(give(w, b), b.length) >>> 0, v = new DataView(w.memory.buffer, p, 8), kind = v.getUint32(0, true), n = v.getUint32(4, true), out = new Uint8Array(w.memory.buffer, p + 8, n).slice(); w.free(p, n + 8); return [kind, out]; }

  /* ---------- data from the world map, kept in the browser for the next visit ---------- */
  let box; const cache = () => box = box || (async () => { try { const e = await navigator.storage.estimate(); if (e.usage > 350e6) await caches.delete(STORE); return await caches.open(STORE); } catch { return null; } })();
  let busy = 0; const line = [], turn = () => busy < 10 ? (busy++, Promise.resolve()) : new Promise(r => line.push(r)), done = () => { const n = line.shift(); if (n) n(); else busy--; };
  async function grab(key) {
    const i = key.lastIndexOf('#'), range = i > 0 && /^\d+-\d+$/.test(key.slice(i + 1)) ? key.slice(i + 1) : null, url = range ? key.slice(0, i) : key, listing = url.includes('list-type'), name = 'https://mapa.geokwadrat/' + encodeURIComponent(listing ? key + '&day=' + (Date.now() / 864e5 | 0) : key), keep = !/wms|ImageServer|MapServer/i.test(url), c = keep && await cache();
    if (c) { const old = await c.match(name).catch(() => null); if (old) return new Uint8Array(await old.arrayBuffer()); }
    await turn(); try {
      for (let n = 0; n < 3; n++) { try { const stop = new AbortController(), t = setTimeout(() => stop.abort(), keep ? 45000 : 14000), r = await fetch(url, { signal: stop.signal, headers: range ? { Range: 'bytes=' + range } : {} }), b = r.ok ? new Uint8Array(await r.arrayBuffer()) : null; clearTimeout(t); if (b && (!range || r.status === 206)) { if (c) c.put(name, new Response(b)).catch(() => {}); return b; } if (r.status >= 400 && r.status < 500 && r.status !== 429) return null; } catch { if (!keep) return null; } await new Promise(r => setTimeout(r, 500 * (n + 1))); }
      return null; } finally { done(); }
  }
  // run a step to its end; `alive` tells whether anyone still waits for it
  async function run(o, alive = () => true, wait = () => {}) {
    const w = await core; for (;;) { if (!alive()) throw Error('gone'); const [kind, out] = call(w, o); if (kind === 0) return out; if (kind === 2) throw Error(dec.decode(out)); wait(true);
      await Promise.all(JSON.parse(dec.decode(out)).map(async key => { const b = await grab(key); if (!alive()) return; const k = enc.encode(key), body = b || new Uint8Array(0); w.put(give(w, k), k.length, give(w, body), body.length, b ? 1 : 0); })); wait(false); }
  }
  const split = b => { const n = new DataView(b.buffer, b.byteOffset, 4).getUint32(0); return [JSON.parse(dec.decode(b.subarray(4, 4 + n))), b.subarray(4 + n)]; };

  const jobs = {
    async wake({ file }) { await wake(file); return true; },
    async open({ lat, lon }) {
      const mine = ++count, p = place = { number: mine, parts: [false, false, false], drawn: 0, details: false, problem: null, info: null, map: null, sharp: false }, alive = () => mine === count; orders++;
      const w = await core; if (!alive()) return {}; call(w, { step: 'open', lat, lon }); p.sharp = call(w, { step: 'sharp', lat, lon })[1][0] === 1;
      Promise.all([0, 1, 2].map(async part => { await run({ step: 'part', part }, alive); p.parts[part] = true; if (!p.parts[0]) return; const [info, map] = split(await run({ step: 'region' }, alive)); p.info = info; p.map = map; p.drawn = p.parts.filter(Boolean).length; }))
        .then(() => { if (alive()) { call(w, { step: 'tidy' }); p.details = true; } }, e => { if (alive()) p.problem = e.message; });
      return {};
    },
    async state() { const { map, ...p } = place || {}; return p; },
    async map() { if (!place || !place.map) throw Error('no map yet'); return place.map.slice().buffer; },
    async build({ x, y, size, small }) { const mine = ++orders; step = 3; const b = await run({ step: 'plan', x, y, size, small }, () => mine === orders, on => { step = on ? 4 : 5; }); return b.buffer; },
    async progress() { return { step }; },
    async reality({ small }) { const [head, px] = split(await run({ step: 'reality', small })), im = await createImageBitmap(new ImageData(new Uint8ClampedArray(px.buffer, px.byteOffset, px.length), head.w, head.h)); return { head, im }; },
    async save({ name }) { return (await run({ step: 'save', name })).buffer; },
  };
  let step = 0;
  self.onmessage = async e => { const { id, job, args } = e.data; try { const out = await jobs[job](args); self.postMessage({ id, out }, out instanceof ArrayBuffer ? [out] : out && out.im ? [out.im] : []); } catch (x) { self.postMessage({ id, error: x.message || String(x) }); } };
}

// what the page sees: the same requests that the app on a Mac answers
function engine() {
  const here = f => new URL(f, document.baseURI).href, open = new Map(); let w = null, ids = 0, ready = null, home = null;
  const send = (job, args) => new Promise((ok, no) => { const id = ++ids; open.set(id, [ok, no]); w.postMessage({ id, job, args }); });
  const start = () => ready = ready || (async () => { w = new Worker(here('silnik.js')); w.onerror = e => { for (const [, no] of open.values()) no(Error('Budowanie przerwane. Odśwież stronę i spróbuj jeszcze raz.')); open.clear(); }; w.onmessage = e => { const o = open.get(e.data.id); open.delete(e.data.id); if (o) e.data.error ? o[1](Error(e.data.error)) : o[0](e.data.out); }; await send('wake', { file: here('kwadrat.wasm') }); })();
  const small = () => innerWidth <= 760, own = () => { try { return JSON.parse(localStorage.getItem('geokwadrat-miejsca') || '[]'); } catch { return []; } }, lang = () => document.documentElement.lang || 'pl';
  const ask = async url => { const r = await fetch(url); if (!r.ok) throw Error('brak odpowiedzi ' + r.status); return r.json(); };
  const hand = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  const file = (name, end) => (name.replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/^\.+/, '').trim() || 'miasto') + end;
  let title = 'Miasto'; const N = 'https://nominatim.openstreetmap.org/', say = { json: v => ({ json: async () => v }), data: v => ({ arrayBuffer: async () => v }) };
  const paths = {
    async search({ q }) { const n = q.split(',').map(s => s.trim() === '' ? NaN : +s); if (n.length === 2 && n.every(Number.isFinite)) { if (Math.abs(n[0]) > 80 || Math.abs(n[1]) > 180) return say.json([]); const t = n.map(v => v.toFixed(4)).join(', '); let a = {}; try { a = await (await paths.where({ lat: n[0], lon: n[1] })).json(); } catch {} return say.json([{ lat: n[0], lon: n[1], name: a.name || t, address: a.address || t }]); }
      return say.json((await ask(`${N}search?format=json&limit=6&accept-language=${lang()},en&q=${encodeURIComponent(q)}`)).map(h => ({ lat: +h.lat, lon: +h.lon, name: h.name || h.display_name.split(',')[0], address: h.display_name }))); },
    async where({ lat, lon }) { const a = (await ask(`${N}reverse?format=jsonv2&zoom=14&accept-language=${lang()},en&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`)).address || {}, pick = k => k.map(q => a[q]).find(Boolean), town = pick(['city', 'town', 'village', 'municipality', 'county', 'state']), name = pick(['neighbourhood', 'quarter', 'suburb', 'city_district', 'village', 'town', 'hamlet', 'city', 'municipality']) || town; return say.json({ name, address: [town, a.country].filter(t => t && t !== name).join(', ') }); },
    async open(p) { await start(); home = p; await send('open', { lat: p.lat, lon: p.lon }); return say.json({}); },
    async state() { const s = await send('state'); if (s.drawn === 3 && home && (s.info.houses.length || s.info.names.length)) { const h = home; home = { ...h, kept: true }; if (!h.kept) try { localStorage.setItem('geokwadrat-miejsca', JSON.stringify([{ name: h.name, address: h.address, lat: h.lat, lon: h.lon }, ...own().filter(o => o.name !== h.name)].slice(0, 8))); } catch {} } return say.json(s); },
    async map() { return say.data(await send('map')); },
    async build(p) { return say.data(await send('build', { ...p, small: small() })); },
    async progress() { return say.json(await send('progress')); },
    async name({ name }) { title = name; return say.json({}); },
    async reality() { return say.data(await send('reality', { small: small() })); },
    async save() { const name = file(title, '.sc2'); hand(new Blob([await send('save', { name: title })], { type: 'application/octet-stream' }), name); return say.json({ file: name, web: true }); },
    async postcard(_, raw) { hand(raw, file('Geokwadrat ' + title, '.png')); return say.json({}); },
    async recent() { return say.json(own()); },
    async weather() { const lat = home.lat.toFixed(2), lon = home.lon.toFixed(2), h = (await ask(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`)).properties.timeseries[0].data, d = h.instant.details; return say.json({ symbol: (h.next_1_hours || h.next_6_hours).summary.symbol_code, temperature: d.air_temperature, wind: d.wind_speed, lat: +lat, lon: +lon }); },
  };
  const get = (path, data, raw) => paths[path](data || {}, raw);
  get.tile = async (z, x, y) => { const r = await fetch(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`); if (!r.ok) throw Error('no tile'); return r.blob(); };
  get.start = start; return get;
}
