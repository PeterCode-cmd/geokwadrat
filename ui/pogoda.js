'use strict';
// The weather over a finished city. Everything here is drawn over the ready picture, so a change costs nothing.
const WEATHER = {
  sun: ['Słońce', {}], cloud: ['Chmury', { cloud: 1, wind: .3 }], fog: ['Mgła', { cloud: .5, fog: 1 }], rain: ['Deszcz', { cloud: .8, rain: .4, wind: .2 }],
  pour: ['Ulewa', { cloud: 1, rain: 1, wind: .45, dark: .4 }], storm: ['Burza', { cloud: 1, rain: .85, wind: .7, dark: 1, bolt: 1 }], snow: ['Śnieg', { cloud: .35, snow: .45, wind: .1 }], blizzard: ['Śnieżyca', { cloud: 1, snow: 1, wind: 1, fog: .55 }],
};
function makeWeather(K) { // K.look() gives the canvas, the camera and the city of this moment
  const now = { dusk: 0, cloud: 0, rain: 0, snow: 0, fog: 0, wind: 0, dark: 0, bolt: 0 }, frac = x => x - Math.floor(x), rnd = (a, b) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.5453), mix = (a, b, t) => a + (b - a) * t;
  let kind = 'sun', dusk = 0, fall = 0, drift = 0, clock = 0, bow = 0, hit = null, wait = 3;
  const dirt = pic(60, 22, c => { c.fillStyle = '#1d2036'; for (const [x, y, w, h] of [[8, 8, 44, 10], [16, 3, 20, 14], [32, 5, 16, 12], [2, 12, 56, 6]]) c.fillRect(x, y, w, h); });
  const grey = pic(60, 22, c => { for (const [f, x, y, w, h] of [['#b9c3cc', 8, 8, 44, 10], ['#b9c3cc', 16, 3, 20, 14], ['#b9c3cc', 32, 5, 16, 12], ['#b9c3cc', 2, 12, 56, 6], ['#98a4b0', 4, 17, 52, 2], ['#98a4b0', 18, 14, 14, 2]]) { c.fillStyle = f; c.fillRect(x, y, w, h); } });
  const FW = 128, FH = 80, mist = pic(FW, FH, c => { // soft noise that fits its own edges, in four steps like old pixel art
    const im = c.createImageData(FW, FH), at = (x, y, s) => { const w = FW / s, h = FH / s, X = x / s, Y = y / s, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, p = (a, b) => rnd((a % w) + s * 7, (b % h) + s * 13), k = t => t * t * (3 - 2 * t); return mix(mix(p(i, j), p(i + 1, j), k(u)), mix(p(i, j + 1), p(i + 1, j + 1), k(u)), k(v)); };
    for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) { const v = at(x, y, 16) * .6 + at(x, y, 8) * .4 + ((x + y & 1) - .5) * .05, i = (y * FW + x) * 4; im.data[i] = 226; im.data[i + 1] = 233; im.data[i + 2] = 238; im.data[i + 3] = [0, 70, 130, 185][Math.max(0, Math.min(3, Math.floor((v - .3) * 7.5)))]; } c.putImageData(im, 0, 0); });
  const arch = pic(240, 120, c => { const cols = ['#e4523b', '#f09a3e', '#ffd95a', '#6fbf5b', '#4f9fd8', '#7a62c0']; for (let y = 0; y < 120; y++) for (let x = 0; x < 240; x++) { const r = 118 - Math.hypot(x - 119.5, y - 121), i = Math.floor(r / 2.2); if (i >= 0 && i < 6) { c.fillStyle = cols[i]; c.fillRect(x, y, 1, 1); } } });

  /* ---------- sounds: rain and thunder out of noise ---------- */
  let hush = null, loud = 0; const noise = a => { const b = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
  function hear() { const a = K.audio(), v = a ? Math.round((now.rain * .06 + now.snow * now.wind * .03) * 200) / 200 : 0; if (v === loud) return; loud = v; try { if (!hush) { if (!a) return; const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = noise(a); s.loop = true; f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = .4; g.gain.value = 0; s.connect(f).connect(g).connect(a.destination); s.start(); hush = g; } hush.gain.setTargetAtTime(v, hush.context.currentTime, .3); } catch {} }
  function thunder() { const a = K.audio(); if (!a) return; try { const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(), t = a.currentTime + .3 + Math.random(); s.buffer = noise(a); s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(70, t + 2.4); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.4, t + .06); g.gain.exponentialRampToValueAtTime(.0001, t + 2.6); s.connect(f).connect(g).connect(a.destination); s.start(t); s.stop(t + 2.7); } catch {} }

  function strike() { // into something tall that can be seen
    const { W, H, D, cam, city: c } = K.look(); if (!c || !c.num) return; let best = null; const a = c.num, n = a.length / 17;
    for (let i = 0; i < 40; i++) { const o = (Math.random() * n | 0) * 17, [x, y] = c.P(a[o + 2], a[o + 3]), X = (x - cam.x) * cam.z + W / 2, Y = (y - a[o + 5] - cam.y) * cam.z + H / 2; if (X > W * .05 && X < W * .95 && Y > H * .15 && Y < H * .9 && (!best || a[o + 5] > best[2])) best = [X, Y, a[o + 5]]; }
    if (!best) return; const line = (x0, y0, x1, y1, k, wild) => { const p = [[x0, y0]]; for (let i = 1; i < k; i++) p.push([mix(x0, x1, i / k) + (Math.random() - .5) * wild, mix(y0, y1, i / k)]); p.push([x1, y1]); return p; };
    const [x, y] = best, main = line(x + (Math.random() - .5) * W * .3, -10 * D, x, y, 11, 70 * D), q = main[4 + (Math.random() * 3 | 0)]; hit = { t: 0, main, side: line(q[0], q[1], q[0] + (Math.random() - .5) * 260 * D, q[1] + H * .22, 5, 40 * D) }; thunder();
  }
  function step(dt, on, winter) {
    const calm = K.calm(), goal = on ? WEATHER[kind][1] : winter ? WEATHER.snow[1] : {}, f = calm ? 1 : 1 - Math.exp(-dt * 2.2); for (const k in now) { const v = k === 'dusk' ? on ? dusk : 0 : goal[k] || 0; now[k] += (v - now[k]) * f; if (Math.abs(now[k] - v) < .004) now[k] = v; }
    if (!calm) { clock += dt; fall += dt * (1 + now.snow * now.wind * 1.6); drift += dt * now.wind; } bow = on ? Math.max(0, bow - dt) : 0; hear();
    if (hit && (hit.t += dt) > .5) hit = null; if (on && !calm && now.bolt > .9 && (wait -= dt) < 0) { wait = 4 + Math.random() * 7; strike(); }
  }
  // the light of this moment; `night` runs from 0 to 1
  function tint(night) { const { dusk: d, cloud: c, rain: r, dark: k } = now, m = [[70, 77, 160], [255, 196, 158], [212, 220, 232], [226, 234, 246], [168, 176, 204]], t = [night, d * (1 - night), c * .8, r, k], o = [1, 1, 1]; m.forEach((q, i) => { for (let j = 0; j < 3; j++) o[j] *= mix(1, q[j] / 255, t[i]); }); return o.some(v => v < .995) ? o : null; }
  const lights = night => Math.max(night, now.dusk * .6, now.dark * .55);
  function sky(rgb, night) { const l = 1 - night; let o = rgb.map((v, i) => mix(v, [244, 160, 120][i], now.dusk * .8 * l)); o = o.map((v, i) => mix(v, [148, 162, 174][i] * (1 - .72 * night), now.cloud * .75)); return o.map((v, i) => mix(v, [84, 92, 116][i] * (1 - .7 * night), now.dark * .7)); }
  function behind(night) { // between the sky and the city
    const { g, W, H, D } = K.look(), clear = 1 - now.cloud; g.imageSmoothingEnabled = false;
    if (night > .3 && clear > .1) { g.fillStyle = '#fff4d0'; for (let i = 0; i < 90; i++) { g.globalAlpha = (night - .3) * clear * (.45 + .5 * Math.abs(Math.sin(clock * .8 + i))); const s = (i % 7 ? 1 : 2) * Math.ceil(D); g.fillRect(rnd(i, 1) * W | 0, rnd(i, 2) * H | 0, s, s); } }
    if (now.cloud > .02) { g.globalAlpha = now.cloud * (1 - night * .75); for (let i = 0; i < 9; i++) { const s = (3 + i % 4) * D, w = 60 * s, x = (i * 331 * D + (clock * 9 + drift * 60) * (1 + i % 3 * .5) * D) % (W + w) - w; g.drawImage(grey, Math.round(x), Math.round((i * 53 % 100) / 100 * H * .8 - 20 * D), w, 22 * s); } }
    if (bow > 0) { g.globalAlpha = .6 * Math.min(1, bow / 3, (16 - bow) / 2) * (1 - night); const w = Math.max(W * .92, H * 1.2); g.drawImage(arch, Math.round((W - w) / 2), Math.round(H * .06), Math.round(w), Math.round(w / 2)); }
    g.globalAlpha = 1;
  }
  function shadows(night) { // of clouds, on the ground; the caller has set the camera
    const { g, city: c } = K.look(), a = now.cloud * .17 * (1 - night) * (1 - now.fog); if (a < .01) return; g.save(); g.beginPath(); for (const [i, p] of [[0, 0], [c.n, 0], [c.n, c.n], [0, c.n]].entries()) g[i ? 'lineTo' : 'moveTo'](c.w / 2 + (p[0] - p[1]) * c.S, c.oy + (p[0] + p[1]) * c.S / 2); g.closePath(); g.clip(); g.globalAlpha = a; g.imageSmoothingEnabled = false;
    for (let i = 0; i < 6; i++) { const s = c.w / 60 * (.2 + i % 3 * .07), w = 60 * s, x = (rnd(i, 5) * c.w + (clock * 22 + drift * 90) * c.S / 16) % (c.w + w) - w; g.drawImage(dirt, x, c.oy + (i + .3) / 6 * c.n * c.S - 11 * s, w, 22 * s); } g.restore();
  }
  const wrap = (v, m) => (v % m + m) % m;
  function over(night) { // between the city and the eye
    const { g, W, H, D, cam, city: c } = K.look(), calm = K.calm(); g.setTransform(1, 0, 0, 1, 0, 0);
    if (now.fog > .01) { const dim = 1 - night * .55, s = 9 * Math.max(1, D), w = FW * s, h = FH * s; g.globalAlpha = now.fog * .3 * dim; g.fillStyle = '#dde5ea'; g.fillRect(0, 0, W, H); g.imageSmoothingEnabled = false;
      for (const [v, a, off] of [[11, .8, 0], [-7, .55, h * .45]]) { g.globalAlpha = now.fog * a * dim; const x0 = -wrap(-(clock * v + drift * v * 9) * D, w); for (let y = off - h; y < H; y += h) if (y > -h) for (let x = x0; x < W; x += w) g.drawImage(mist, Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h)); } }
    if (now.rain > .01 && !calm) {
      const area = Math.min(1.6, W * H / D / D / 1e6), n = Math.round(620 * now.rain * area), lean = .1 + now.wind * .45, wide = W + lean * H;
      if (c && c.own) { g.fillStyle = '#e4f2ff'; g.globalAlpha = .75; const k = Math.max(1, Math.round(Math.min(2.4, cam.z * 1.3) * D)); for (let i = 0; i < 230 * now.rain; i++) { const t = clock * 2.2 + rnd(i, 3), turn = Math.floor(t), p = t - turn; if (p > .6) continue; const u = rnd(i, turn) * c.n, v = rnd(turn + 7, i) * c.n, [x, y] = c.P(u, v), X = Math.round((x - cam.x) * cam.z + W / 2), Y = Math.round((y - cam.y) * cam.z + H / 2); if (X < 0 || Y < 0 || X > W || Y > H || c.own[Math.round(y) * c.w + Math.round(x)]) continue; if (p < .2) g.fillRect(X, Y - k, k, k); else { const e = p < .4 ? k : 2 * k; g.fillRect(X - e, Y - (p < .4 ? k : 0), k, k); g.fillRect(X + e, Y - (p < .4 ? k : 0), k, k); } } }
      for (let l = 0; l < 3; l++) { const len = (5 + l * 3) * D, v = (640 + l * 210) * D, th = Math.max(1, Math.round((l > 1 ? 2 : 1) * D)); g.globalAlpha = .3 + l * .13; g.fillStyle = night > .5 ? '#9db6dc' : '#dcebfa'; for (let i = l; i < n; i += 3) { const y = wrap(rnd(i, 9) * H + fall * v * (.9 + rnd(i, 4) * .2), H + 60 * D) - 40 * D, x = wrap(rnd(i, 6) * wide - y * lean, wide); for (let q = 0; q < 3; q++) g.fillRect(Math.round(x - q * len * lean), Math.round(y + q * len), th, Math.ceil(len)); } }
    }
    if (now.snow > .01 && !calm) { g.globalAlpha = 1; g.fillStyle = '#fff'; for (let i = 0; i < 390 * now.snow; i++) { const s = Math.round((1 + i % 3) * D), v = 26 + i % 5 * 11; g.fillRect(wrap((i * 197.3 + Math.sin(clock * .7 + i) * 14 - drift * (150 + i % 4 * 60)) * D, W) | 0, (i * 91.7 + fall * v) * D % H | 0, s, s); } }
    if (hit) { const t = hit.t, a = t < .16 ? 1 : t < .22 ? .25 : Math.max(0, 1 - (t - .22) / .28); g.globalAlpha = .3 * Math.max(0, 1 - t / .4); g.fillStyle = '#eef0ff'; g.fillRect(0, 0, W, H); g.globalAlpha = a; g.lineJoin = 'miter'; for (const [p, w] of [[hit.main, 1], [hit.side, .55]]) for (const [col, k] of [['#b9b4ff', 9], ['#ffffff', 4]]) { g.strokeStyle = col; g.lineWidth = k * w * D; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](Math.round(x), Math.round(y))); g.stroke(); } }
    g.globalAlpha = 1;
  }
  return { now, step, tint, lights, sky, behind, shadows, over, get kind() { return kind; }, get dusk() { return !!dusk; },
    set(k, dark) { if (kind !== k && k === 'sun' && now.rain > .3 && !dark) bow = 16; else if (k !== 'sun') bow = 0; kind = k; wait = 1.2; }, evening(v) { dusk = v ? 1 : 0; } };
}
// how high the sun stands over a place, in degrees
function sunHeight(lat, lon, date = new Date()) { const r = Math.PI / 180, d = date / 864e5 - 10957.5, l = (280.46 + .9856474 * d) * r, m = (357.528 + .9856003 * d) * r, e = l + (1.915 * Math.sin(m) + .02 * Math.sin(2 * m)) * r, dec = Math.asin(Math.sin(23.44 * r) * Math.sin(e)), ra = Math.atan2(Math.cos(23.44 * r) * Math.sin(e), Math.cos(e)), h = (280.46061837 + 360.98564736629 * d + lon) * r - ra; return Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(h)) / r; }
