#!/usr/bin/env python3
"""Packs the models of the game: small lossless pictures instead of JSON. Needs Pillow."""
import io, json, math, pathlib, sys
from PIL import Image
here = pathlib.Path(__file__).parent
target = pathlib.Path(sys.argv[1])
source_dir = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else here / 'data'
target.mkdir(parents=True, exist_ok=True)
delta = lambda r: r[:2] + [r[i] - r[i - 2] for i in range(2, len(r))]
total = 0
for source in sorted(source_dir.glob('*.json')):
    if source.stem == 'mapa' or (target / (source.stem + '.webp')).exists():
        continue
    d = json.loads(source.read_text())
    for b in d['buildings']:
        b[7] = [delta(r) for r in b[7]]
    for l in d['lines']:
        l[2] = delta(l[2])
    t = d['trees']
    trees = sorted(zip(t[1::3], t[::3], t[2::3]), key=lambda t: (t[2], t[0] // 24, t[1]))
    x = y = 0
    d['trees'] = []
    for v, u, kind in trees:
        d['trees'] += [u - x, v - y]
        x, y = u, v
    d['treeKinds'] = [sum(k == kind for _, _, k in trees) for kind in range(3)]
    # columns compress better than rows
    b = d['buildings']
    d['buildings'] = [[h[k] for h in b] for k in range(9)]
    raw = json.dumps(d, ensure_ascii=False, separators=(',', ':')).encode()
    n = math.ceil(math.sqrt(len(raw) / 3))
    one, two = io.BytesIO(), io.BytesIO()
    Image.frombytes('RGB', (n, n), raw + b' ' * (3 * n * n - len(raw))).save(one, 'webp', lossless=True, quality=100, method=6, exact=True)
    Image.open(source.with_suffix('.png')).convert('RGB').save(two, 'webp', lossless=True, quality=90, method=5)
    # both pictures in one file, one after the other
    (target / (source.stem + '.webp')).write_bytes(one.getvalue() + two.getvalue())
    print(source.stem, len(one.getvalue()) // 1024, len(two.getvalue()) // 1024, 'KB', flush=True)
