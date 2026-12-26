#!/usr/bin/env python3
"""Names of towns for the map of the game: miasta.py <ne_10m_populated_places.geojson> <cities5000.json from geonamescache> <ui/gra>
Natural Earth knows the Polish names, GeoNames (CC BY 4.0) adds the smaller towns. Poland has its own list in mapa.json."""
import json, math, sys, unicodedata
from pathlib import Path

ne, geo, target = sys.argv[1], sys.argv[2], Path(sys.argv[3])
plain = lambda s: ''.join(c for c in unicodedata.normalize('NFD', s.lower()) if c.isalnum())
km = lambda a, b: math.hypot((a[0] - b[0]) * 111 * math.cos(math.radians(a[1])), (a[1] - b[1]) * 111)
grid = {}


def add(lon, lat, name, zoom, en, pop, top=0):
    q = [round(lon, 3), round(lat, 3), name, round(zoom, 1), top, '', en, pop]
    grid.setdefault((int(lon // 1), int(lat // 1)), []).append(q)


def near(lon, lat):
    return (q for x in (-1, 0, 1) for y in (-1, 0, 1) for q in grid.get((int(lon // 1) + x, int(lat // 1) + y), []))


for f in json.load(open(ne))['features']:
    p = f['properties']
    if p['ADM0_A3'] == 'POL' and p['MIN_ZOOM'] > 6:
        continue
    z = p['MIN_ZOOM'] - .4
    add(p['LONGITUDE'], p['LATITUDE'], p.get('NAME_PL') or p['NAME'], z if z < 3 else 3 + (z - 3) * .72, p.get('NAME_EN') or p['NAME'], p['POP_MAX'], int(p['FEATURECLA'].startswith('Admin-0 cap')))
    grid[(int(p['LONGITUDE'] // 1), int(p['LATITUDE'] // 1))][-1][5] = 'POL' if p['ADM0_A3'] == 'POL' else ''

# the game's own places: a town that can be the answer has to be on the map
for p in (p for a in json.load(open(target / 'lista.json'))['world'] for p in [a]):
    if not any(km((p['lon'], p['lat']), q) < 9 for q in near(p['lon'], p['lat'])):
        add(p['lon'], p['lat'], p['name'], 6.4, p['nameEn'], 20000)

rows = json.load(open(geo))
rows = sorted(rows.values() if isinstance(rows, dict) else rows, key=lambda c: -c['population'])
for c in rows:
    pop, lon, lat = c['population'], c['longitude'], c['latitude']
    if c['countrycode'] == 'PL' or pop < (8000 if c['timezone'].startswith('Europe') else 20000):
        continue
    c['name'] = c['name'].replace('Universitäts- und Hansestadt ', '').replace('Hansestadt ', '').replace('Lutherstadt ', '')
    names = {plain(c['name']), *map(plain, c['alternatenames'])}
    # a district of a big city, or a town that is there already
    if any((d := km((lon, lat), q)) < (12 if q[7] > 1e6 else 8 if q[7] > 2e5 else 3) or d < 25 and (plain(q[2]) in names or plain(q[6]) in names) for q in near(lon, lat)):
        continue
    add(lon, lat, c['name'], 3.8 if pop > 1e6 else 4.5 if pop > 3e5 else 5.2 if pop > 1e5 else 5.9 if pop > 5e4 else 6.6 if pop > 2e4 else 7.4, c['name'], pop)

out = sorted((q for l in grid.values() for q in l), key=lambda q: (q[3], -q[4], -q[7]))
text = json.dumps([q[:6] + ([q[6]] if q[6] != q[2] else []) for q in out], ensure_ascii=False, separators=(',', ':'))
(target / 'miasta.json').write_text(text)
print(len(out), 'miast,', len(text) // 1000, 'KB')
