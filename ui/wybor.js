'use strict';
// Choosing the square on the real map: a small map of OpenStreetMap tiles that the app's own server fetches and keeps.
function makePicker(K) {
  const { $, api } = K, cv = $('pm'), g = cv.getContext('2d'), T = 256, MAX = 18, NEAR = 11, WORLD = 40075016.7;
  let w = 0, h = 0, D = 1, cx = .5536, cy = .3295, z = 6, sq = null, size = 1, ghost = null, fly = null, dirty = false, on = false, busy = false, wait = 0;
  const tiles = new Map(), coming = new Set(), failed = new Map(); let batches = 0, offline = false;
  const lat = y => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI, north = a => { const s = Math.sin(a * Math.PI / 180); return .5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
  const scale = () => T * 2 ** z, wrap = x => x - Math.floor(x), least = () => Math.max(1, Math.log2(Math.max(w / 1.6, h) / T));
  const side = (y, i = size) => K.meters(i) / (WORLD * Math.cos(lat(y) * Math.PI / 180)); // of the square, as a part of the world
  const at = (x, y) => [wrap(cx + (x - w / 2) / scale()), cy + (y - h / 2) / scale()];
  const seen = p => { let dx = p.x - cx; dx -= Math.round(dx); return [w / 2 + dx * scale(), h / 2 + (p.y - cy) * scale()]; };
  const redraw = () => { if (!dirty && on) { dirty = true; requestAnimationFrame(draw); } };
  function hold() { z = Math.max(least(), Math.min(MAX, z)); cx = wrap(cx); const m = h / 2 / scale(); cy = Math.max(m, Math.min(1 - m, cy)); }

  /* ---------- tiles ---------- */
  const id = (l, x, y) => l + '/' + x + '/' + y;
  function want(list) { // only what is on the screen, the middle first
    if (batches >= 2) return; const now = performance.now(), l = list.filter(t => !coming.has(t.id) && !(failed.get(t.id) > now)).sort((a, b) => a.far - b.far).slice(0, 8); if (!l.length) return;
    batches++; for (const t of l) coming.add(t.id);
    fetchTiles(l).catch(() => { for (const t of l) if (!tiles.has(t.id)) failed.set(t.id, performance.now() + 5000); return 0; }).then(n => { batches--; for (const t of l) coming.delete(t.id); if (offline !== !n) { offline = !n; words(); } redraw(); if (!n) setTimeout(redraw, 5200); });
    if (batches < 2) want(list);
  }
  async function fetchTiles(l) {
    if (K.tile) return (await Promise.all(l.map(async t => { try { const im = await picture(await K.tile(t.l, t.x, t.y)); tiles.set(t.id, im); if (tiles.size > 500) { const [k, o] = tiles.entries().next().value; tiles.delete(k); o.close && o.close(); } redraw(); return 1; } catch { failed.set(t.id, performance.now() + 5000); return 0; } }))).reduce((a, b) => a + b, 0);
    // the answer: the length of every picture, then the pictures
    const b = await (await api('tiles', { tiles: l.map(t => [t.l, t.x, t.y]) })).arrayBuffer(), v = new DataView(b); let at = l.length * 4, got = 0;
    for (let i = 0; i < l.length; i++) { const n = v.getUint32(i * 4); if (!n) { failed.set(l[i].id, performance.now() + 5000); continue; } const im = await picture(new Blob([new Uint8Array(b, at, n)], { type: 'image/png' })); at += n; tiles.set(l[i].id, im); got++; }
    while (tiles.size > 500) { const [k, im] = tiles.entries().next().value; tiles.delete(k); im.close && im.close(); }
    return got;
  }
  async function picture(blob) { if (window.createImageBitmap) return createImageBitmap(blob); const im = new Image(), u = URL.createObjectURL(blob); im.src = u; await im.decode(); URL.revokeObjectURL(u); return im; }

  /* ---------- drawing ---------- */
  function box(p, i, fill, line, dash) { const s = side(p.y, i) * scale(), [x, y] = seen(p), a = Math.round(x - s / 2), b = Math.round(y - s / 2), q = Math.round(s); if (fill) { g.fillStyle = fill; g.fillRect(a, b, q, q); } g.setLineDash(dash || []); g.lineWidth = 7; g.strokeStyle = dash ? '#fff8e7aa' : '#2b2140'; g.strokeRect(a, b, q, q); g.lineWidth = 3; g.strokeStyle = line; g.strokeRect(a, b, q, q); g.setLineDash([]); return [a, b, q]; }
  function draw(now) {
    dirty = false; if (!on) return;
    if (fly) { const t = Math.min(1, (now - fly.t0) / fly.ms), e = t < .5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2, a = 2 ** -fly.z0, b = 2 ** -fly.z1; z = fly.z0 + (fly.z1 - fly.z0) * e; const k = Math.abs(a - b) < 1e-9 ? 1 - e : (2 ** -z - b) / (a - b); cx = fly.x1 + fly.dx * k; cy = fly.y1 + fly.dy * k; if (t >= 1) { fly = null; words(); } }
    hold(); const l = Math.max(0, Math.min(MAX, Math.round(z))), n = 2 ** l, S = scale() / n, ox = w / 2 - cx * scale(), oy = h / 2 - cy * scale(), need = [];
    g.setTransform(D, 0, 0, D, 0, 0); g.fillStyle = '#dfe8d8'; g.fillRect(0, 0, w, h); g.imageSmoothingEnabled = true;
    for (let y = Math.max(0, Math.floor(-oy / S)); y < n && oy + y * S < h; y++) for (let x = Math.floor(-ox / S); ox + x * S < w; x++) {
      const X = ((x % n) + n) % n, a = Math.round((ox + x * S) * D) / D, b = Math.round((oy + y * S) * D) / D, W = Math.round((ox + (x + 1) * S) * D) / D - a, H = Math.round((oy + (y + 1) * S) * D) / D - b, k = id(l, X, y), im = tiles.get(k);
      if (im) { tiles.delete(k); tiles.set(k, im); g.drawImage(im, a, b, W, H); continue; }
      need.push({ id: k, l, x: X, y, far: Math.hypot(a + S / 2 - w / 2, b + S / 2 - h / 2) });
      for (let u = 1; u <= Math.min(l, 8); u++) { const p = tiles.get(id(l - u, X >> u, y >> u)); if (!p) continue; const q = T / 2 ** u; g.drawImage(p, (X & 2 ** u - 1) * q, (y & 2 ** u - 1) * q, q, q, a, b, W, H); break; }
      for (let c = 0; c < 4; c++) { const p = tiles.get(id(l + 1, X * 2 + (c & 1), y * 2 + (c >> 1))); if (p) g.drawImage(p, a + (c & 1) * W / 2, b + (c >> 1) * H / 2, W / 2, H / 2); }
    }
    if (ghost && !drag && !fly && z >= NEAR) box({ x: ghost[0], y: ghost[1] }, size, '', '#e4523b', [9, 7]);
    if (sq) { const s = side(sq.y) * scale(); if (s >= 14) { const [a, b, q] = box(sq, size, '#ffc83d33', '#ffc83d'), t = K.label(size); if (q > 70) { g.font = '20px "Jersey 15"'; const m = g.measureText(t).width + 12; g.fillStyle = '#2b2140'; g.fillRect(a - 3, b - 27, m, 26); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(t, a + 3, b - 13); } } else pin(...seen(sq)); }
    if (need.length && !fly) { clearTimeout(wait); wait = setTimeout(() => on && want(need), 90); }
    if (fly) redraw();
  }
  function pin(x, y) { x = Math.round(x); y = Math.round(y); g.fillStyle = '#2b2140'; g.fillRect(x - 11, y - 36, 22, 24); g.fillRect(x - 3, y - 14, 6, 14); g.fillStyle = '#ffc83d'; g.fillRect(x - 8, y - 33, 16, 18); g.fillStyle = '#fff'; g.fillRect(x - 8, y - 33, 16, 3); }

  /* ---------- moving ---------- */
  function to(x, y, z1, ms = 650) { z1 = Math.max(least(), Math.min(MAX, z1)); let dx = cx - x; dx -= Math.round(dx); const far = Math.hypot(dx, cy - y) * T * 2 ** Math.min(z, z1) > 3 * Math.max(w, h); if (K.calm() || far) { fly = null; cx = x; cy = y; z = z1; } else fly = { t0: performance.now(), ms, z0: z, z1, x1: x, y1: y, dx, dy: cy - y }; words(); redraw(); }
  function zoom(d, x = w / 2, y = h / 2) { fly = null; const a = z; z = Math.max(least(), Math.min(MAX, z + d)); const k = 1 / (T * 2 ** a) - 1 / (T * 2 ** z); cx += (x - w / 2) * k; cy += (y - h / 2) * k; if (a < NEAR !== z < NEAR) words(); redraw(); }
  const fits = y => Math.log2(Math.min(w, h) * .36 / side(y) / T); // the zoom at which the square is easy to see
  const middle = p => { const s = T * 2 ** Math.max(least(), Math.min(MAX, z)), wide = w > 760 || h <= 520 && w >= 560; return [p.x + (wide ? 170 : 0) / s, p.y + (wide ? 0 : h * .2) / s]; };
  function show(p) { const old = z; z = fits(p.y); const [x, y] = middle(p), z1 = z; z = old; to(wrap(x), y, z1); }
  function put(x, y) { sq = { x: wrap(x), y: Math.max(north(80), Math.min(north(-80), y)) }; words(); K.note([392, 523], .05); redraw(); }
  function click(x, y) { const [a, b] = at(x, y); if (z < NEAR) { K.note([330], .04); return to(a, b, Math.min(z + 3, 13)); } put(a, b); if (side(sq.y) * scale() < 130) show(sq); }
  const inside = (x, y) => { if (!sq) return false; const s = side(sq.y) * scale() / 2, [a, b] = seen(sq); return s > 12 && Math.abs(x - a) < s && Math.abs(y - b) < s; };

  const pts = new Map(); let drag = null, moved = 0;
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); fly = null; pts.set(e.pointerId, [e.clientX, e.clientY]); moved = pts.size > 1 ? 99 : 0; drag = pts.size === 1 && inside(e.clientX, e.clientY) ? 'square' : 'map'; };
  cv.onpointermove = e => { const p = pts.get(e.pointerId), q = [e.clientX, e.clientY]; if (!p) { ghost = e.pointerType === 'mouse' && !inside(...q) ? at(...q) : null; cv.style.cursor = inside(...q) ? 'move' : z < NEAR ? 'zoom-in' : 'crosshair'; if (z >= NEAR) redraw(); return; }
    const dx = q[0] - p[0], dy = q[1] - p[1]; moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 1) { if (moved < 5) return; if (drag === 'square') { sq.x = wrap(sq.x + dx / scale()); sq.y = Math.max(north(80), Math.min(north(-80), sq.y + dy / scale())); } else { cx -= dx / scale(); cy -= dy / scale(); cv.style.cursor = 'grabbing'; } }
    else { const o = [...pts].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(q[0] - o[0], q[1] - o[1]); if (a > 0 && b > 0) zoom(Math.log2(b / a), (q[0] + o[0]) / 2, (q[1] + o[1]) / 2); }
    pts.set(e.pointerId, q); redraw(); };
  cv.onpointerup = e => { const one = pts.size === 1; pts.delete(e.pointerId); if (one && moved < 5 && !busy) click(e.clientX, e.clientY); else if (drag === 'square') words(); if (!pts.size) drag = null; ghost = null; cv.style.cursor = ''; redraw(); };
  cv.onpointercancel = e => { pts.delete(e.pointerId); drag = null; }; cv.onpointerleave = () => { ghost = null; redraw(); };
  cv.addEventListener('wheel', e => { e.preventDefault(); zoom(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? .02 : .008), e.clientX, e.clientY); }, { passive: false });
  cv.onkeydown = e => { const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (k) { e.preventDefault(); fly = null; const s = (sq && z >= NEAR ? 10 : 70) / scale(); if (sq && z >= NEAR) put(sq.x + k[0] * s, sq.y + k[1] * s); else { cx += k[0] * s; cy += k[1] * s; } redraw(); }
    if (e.key === '+' || e.key === '=') zoom(1); if (e.key === '-') zoom(-1); if (e.key === ' ') { e.preventDefault(); click(w / 2, h / 2); } if (e.key === 'Enter' && sq) done(); };
  $('pzi').onclick = () => zoom(1); $('pzo').onclick = () => zoom(-1);

  /* ---------- the panel ---------- */
  function words() { $('pok').disabled = !sq || busy; $('pok').textContent = busy ? 'Sprawdzam nazwę...' : 'Biorę ten kwadrat';
    $('pt').textContent = offline ? 'Nie mogę pobrać mapy. Sprawdź internet.' : sq ? 'Przeciągnij kwadrat albo kliknij inne miejsce.' : z < NEAR ? 'Klikaj w mapę, żeby się przybliżyć.' : 'Kliknij miejsce, z którego ma powstać miasto.'; }
  $('psz').onclick = e => { const b = e.target.closest('button'); if (!b) return; size = +b.dataset.i; marks(); K.note([392], .04); if (sq && z >= NEAR && side(sq.y) * scale() > Math.min(w, h) * .8) show(sq); redraw(); };
  const marks = () => [...$('psz').children].forEach((x, i) => x.setAttribute('aria-pressed', i === size));
  $('pf').onsubmit = async e => { e.preventDefault(); const q = $('pq').value.trim(); if (!q) return; $('pt').textContent = 'Szukam...'; try { const [a] = await (await api('search', { q })).json(); if (!on) return; if (!a) return void ($('pt').textContent = 'Nie znalazłem takiego miejsca.'); put((a.lon + 180) / 360, north(a.lat)); show(sq); } catch { $('pt').textContent = 'Wyszukiwarka nie odpowiada. Spróbuj za chwilę.'; } };
  async function done() { if (!sq || busy) return; busy = true; words(); const p = { lat: +lat(sq.y).toFixed(5), lon: +(sq.x * 360 - 180).toFixed(5) }, s = size; let n = {};
    try { n = await Promise.race([api('where', p).then(r => r.json()), new Promise((_, no) => setTimeout(no, 6000))]); } catch {}
    busy = false; words(); if (on) K.open([n.name || `${p.lat.toFixed(3)}, ${p.lon.toFixed(3)}`, n.address || 'Miejsce z mapy', p.lat, p.lon], s); }
  $('pok').onclick = done;
  function resize() { if (!on) return; D = Math.min(2, devicePixelRatio || 1); w = innerWidth; h = innerHeight; cv.width = Math.round(w * D); cv.height = Math.round(h * D); redraw(); }
  addEventListener('resize', resize);
  $('psz').innerHTML = K.sizes; marks();
  return { show() { on = true; resize(); words(); cv.focus({ preventScroll: true }); }, hide() { on = false; fly = null; ghost = null; clearTimeout(wait); } };
}
