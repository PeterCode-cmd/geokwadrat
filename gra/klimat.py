#!/usr/bin/env python3
"""Makes src/flora.bin: which plants grow where, half a degree at a time.
Climate zones after Koppen and Geiger (F. Rubel et al. 2017), read with the package kgcpy; the kinds of plants are our own choice.
Row by row from 90 N, each run is a letter and a length."""
import importlib.resources as r, io, sys
import numpy as np, kgcpy
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
a = np.array(Image.open(io.BytesIO((r.files('kgcpy') / 'kmz_int_reshape.png').read_bytes())))
Z = dict(enumerate('- Af Am As Aw BSh BSk BWh BWk Cfa Cfb Cfc Csa Csb Csc Cwa Cwb Cwc Dfa Dfb Dfc Dfd Dsa Dsb Dsc Dsd Dwa Dwb Dwc Dwd EF ET Ocean'.split()))


def flora(z, lat, lon):
    america, africa = lon < -30, -20 < lon < 52 and lat < 17 or 31 < lon < 52 and lat < 13
    india, east = 60 < lon < 92 and 5 < lat < 34.5, 100 < lon < 150 and lat > 20
    australia, zealand = 112 < lon < 155 and lat < -10.5, lon > 165 and lat < -33
    if z in ('EF', 'ET', 'Cfc', 'Dfd', 'Dsd', 'Dwd'):
        return 'l' if abs(lat) > 49 or lat < -40 else 'k' if abs(lat) > 40 else 'p'                     # moss and bushes; the high Andes and Tibet
    if australia:
        return 'a' if z in ('Af', 'Am') else 'm'                 # eucalyptus
    if zealand:
        return 'n'                                               # tree ferns
    if z in ('Af', 'Am'):
        return 'a'                                               # rain forest
    if z in ('Aw', 'As'):
        return 'c' if africa else 'q' if india else 'b'          # savanna with acacias, India, other tropics
    if z in ('BWh', 'BSh') or z == 'BWk' and abs(lat) < 34:
        if america: return 'e' if lat > 12 else 'd'                                   # cacti
        if z == 'BSh': return 'c' if africa else 'q' if india else 'f' if lat > 30 else 'd'
        return 'q' if india and z == 'BSh' else 'd'              # date palms
    if z in ('BSk', 'BWk'):
        if america and -38 < lat < -28 and lon < -69: return 'f'
        if -10 < lon < 30 and lat > 30: return 'f'
        return 'e' if america and 20 < lat < 38.5 else 'k' if america and lat > 38.5 else 'p' if america and lat > -30 and lat < 20 else 'o'   # steppe with poplars
    if z in ('Csa', 'Csb', 'Csc', 'Dsa'):
        if india: return 'q'
        if america and lat > 38.5 and lon > -119: return 'k'
        if america and lat > 42 or z == 'Csb' and lon > 60: return 'k' if america else 'o'
        return 'f'                                               # cypresses, stone pines, olives
    if z in ('Cwa', 'Cwb', 'Cwc', 'Cfa', 'Cfb') and abs(lat) < 24.5:
        if india: return 'q'
        if z in ('Cwa', 'Cfa'): return 'b' if america or 95 < lon < 125 else 'c' if africa else 'a'
        return 'p'                                               # cool highlands of the tropics
    if z in ('Cwa', 'Cwb', 'Cwc'):
        return 'g' if east else 'q' if india else 'c' if africa and z == 'Cwa' else 'p' if africa else 'h' if america and lat < 0 else 'e' if america else 'q'
    if z == 'Cfa':
        return 'g' if lon > 100 else 'q' if india else 'v' if america and lat > 36.3 else 'h' if america else 'c' if africa and lat < 0 else 'f' if lat < 46 and 6 < lon < 20 else 'i'
    if z == 'Cfb':
        if lon > 100: return 'g'
        if lat < 0 and africa and lon > 28: return 'c'
        if america: return 'k' if lat > 45 and lon < -100 else 'h' if lat < 0 and lat > -38 else 'i'
        if africa or lat < 0: return 'p'
        return 'j' if lon > 13.5 and lat > 47 else 'i'
    if z in ('Dwa', 'Dwb') or z in ('Dfa', 'Dfb') and lon > 125:
        return 'g' if lon > 100 and lat < 46 else 'k'
    if z in ('Dfa', 'Dfb', 'Dsb'):
        return 'v' if america else 'j'                           # maples of North America; birches and limes
    return 'k'                                                   # spruce


N = 4                                                            # cells to a degree
if __name__ == '__main__':
    k = a.shape[0] // (180 * N)
    H, W = 180 * N, 360 * N
    b = a.reshape(H, k, W, k).transpose(0, 2, 1, 3).reshape(H, W, k * k)
    count = np.stack([(b == i).sum(-1) for i in range(1, 32)], -1)
    grid = np.where(count.sum(-1) > 0, count.argmax(-1) + 1, 0)
    # the sea takes what grows on the nearest shore, up to three degrees away
    for _ in range(3 * N):
        for d, ax in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            near = np.roll(grid, d, ax); grid = np.where((grid == 0) & (near > 0), near, grid)
    out = bytearray()
    for y in range(H):
        row = ''.join(flora(Z[int(g)], 90 - (y + .5) / N, (x + .5) / N - 180) if g else 'b' if abs(90 - (y + .5) / N) < 24 else 'i' for x, g in enumerate(grid[y]))
        x = 0
        while x < W:
            e = x
            while e < W and row[e] == row[x] and e - x < 255: e += 1
            out += bytes([ord(row[x]), e - x]); x = e
    open('src/flora.bin', 'wb').write(out); print(len(out), 'bytes')
    # which place gets what
    if len(sys.argv) > 1:
        rows, got = [], {}
        i = 0
        for y in range(H):
            s = ''
            while len(s) < W: s += chr(out[i]) * out[i + 1]; i += 2
            rows.append(s)
        for l in open(sys.argv[1]):
            c = l.split('|'); lat, lon = float(c[1]), float(c[2])
            got.setdefault(rows[int((90 - lat) * N)][int((lon + 180) * N)], []).append(c[0])
        for f in sorted(got): print(f, len(got[f]), ' '.join(got[f]))
