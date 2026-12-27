#!/usr/bin/env python3
"""Makes src/kraje.bin: which country lies where, a quarter of a degree at a time (borders from ui/gra/mapa.json, Natural Earth).
First the codes, 3 letters each, then a zero, then row by row from 90 N runs: number of the country, length."""
import json, sys
import numpy as np
from PIL import Image, ImageDraw
N = 4; H, W = 180 * N, 360 * N; K = 5                             # five points across a cell
world = json.load(open('ui/gra/mapa.json'))['world']
codes = sorted({c for c, _ in world}); assert len(codes) < 255
im = Image.new('L', (W * K, H * K), 0); d = ImageDraw.Draw(im)
def size(rings): return -sum(abs(sum(r[2::2])) + len(r) for r in rings)
for c, rings in sorted(world, key=lambda c: -sum(len(r) for r in c[1])):
    for r in rings:
        p = np.cumsum(np.array(r).reshape(-1, 2), 0) / 50
        d.polygon([((x + 180) * N * K, (90 - y) * N * K) for x, y in p], fill=codes.index(c) + 1)
for c in ('SGP', 'HKG', 'MAC', 'MCO', 'VAT', 'SMR', 'LIE', 'AND', 'MLT', 'LUX', 'BHR', 'GIB', 'MDV', 'BRN', 'JEY', 'GGY', 'IMN'):   # the smallest: their middle at least
    for q, rings in world:
        if q == c:
            for r in rings:
                p = np.cumsum(np.array(r).reshape(-1, 2), 0) / 50; x, y = (p.max(0) + p.min(0)) / 2; X, Y = int((x + 180) * N) * K, int((90 - y) * N) * K
                if c not in ('VAT', 'SMR', 'MCO', 'LIE'): d.rectangle([X, Y, X + K - 1, Y + K - 1], fill=codes.index(c) + 1)
a = np.array(im).reshape(H, K, W, K).transpose(0, 2, 1, 3).reshape(H, W, K * K)
g = np.zeros((H, W), int); best = np.zeros((H, W), int)
for i in range(1, len(codes) + 1):
    n = (a == i).sum(-1); m = n > best; g[m] = i; best[m] = n[m]
for _ in range(2 * N):                                            # the sea belongs to the nearest shore, two degrees out
    for s, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
        near = np.roll(g, s, ax); g = np.where((g == 0) & (near > 0), near, g)
out = bytearray(''.join(codes).encode() + b'\0')
for y in range(H):
    x = 0
    while x < W:
        e = x
        while e < W and g[y, e] == g[y, x] and e - x < 255: e += 1
        out += bytes([g[y, x], e - x]); x = e
open('src/kraje.bin', 'wb').write(out); print(len(out), 'bytes')
if len(sys.argv) > 1:
    got = {}
    for l in open(sys.argv[1]):
        c = l.split('|'); i = g[int((90 - float(c[1])) * N), int((float(c[2]) + 180) * N)]; got.setdefault(codes[i - 1] if i else '-', []).append(c[0] + ':' + c[4].split(',')[0])
    for c in sorted(got): print(c, ' '.join(got[c]) if len(got[c]) < 30 else len(got[c]))
