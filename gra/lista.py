#!/usr/bin/env python3
"""Lists the packed places for the game and the places of every day."""
import datetime, json, pathlib, random, sys, zlib
here, target = pathlib.Path(__file__).parent, pathlib.Path(sys.argv[1])

out, fresh = {}, {}
for area, name, first in (('world', 'miejsca.txt', 'daily-swiat.txt'), ('poland', 'polska.txt', 'daily-polska.txt')):
    rows = [l.split('|') for f in (name, first) for l in (here / f).read_text().splitlines() if l and l[0] != '#']
    new = {l.split('|')[0] for l in (here / first).read_text().splitlines() if l and l[0] != '#'}
    out[area] = [dict(id=r[0], lat=float(r[1]), lon=float(r[2]), name=r[3], where=r[4], look=r[5], nameEn=r[6], whereEn=r[7]) for r in rows if (target / (r[0] + '.webp')).exists()]
    fresh[area] = [p['id'] for p in out[area] if p['id'] in new]
    print(area, len(out[area]), 'z', len(rows), 'w tym dla Daily', len(fresh[area]))

# Daily: world, Poland, world, Poland, world. A day once written down never changes, new days are added at the end.
FIRST, DAYS = datetime.date(2026, 12, 26), 1100
file = here / 'daily.txt'
days = [l.split() for l in file.read_text().splitlines()] if file.exists() else []
today = (datetime.date.today() - FIRST).days
if '--od-nowa' in sys.argv:  # new places join from tomorrow
    days = days[:max(0, today + 1)]
chance = random.Random(len(days) + 7)
names = {p['id']: p['name'] for a in out.values() for p in a}
bags = {a: [i for i in fresh[a] if not any(i in d for d in days)] for a in out}  # new places first: Daily shows them before the game does
for a in bags:
    chance.shuffle(bags[a])
used = {a: [i for d in days[-15:] for i in d if any(p['id'] == i for p in out[a])] for a in out}


def draw(area, taken):
    """The next place of a shuffled bag; a new bag starts with places that were not there lately."""
    if not bags[area]:
        late = set(used[area][-len(out[area]) // 3:])
        ids = [p['id'] for p in out[area]]
        chance.shuffle(ids)
        bags[area] = sorted(ids, key=lambda i: i in late)
    i = next((i for i in bags[area] if names[i] not in taken), bags[area][0])
    bags[area].remove(i)
    used[area].append(i)
    taken.add(names[i])
    return i


while len(days) < DAYS:
    taken = set()
    days.append([draw(a, taken) for a in ('world', 'poland', 'world', 'poland', 'world')])
file.write_text(''.join(' '.join(d) + '\n' for d in days))
# the day when a new place shows up for the first time
for a in fresh:
    for p in out[a]:
        if p['id'] in fresh[a]:
            p['day'] = next((n + 1 for n, d in enumerate(days) if p['id'] in d), 10 ** 6)
# browsers keep the pictures for a week: a changed picture needs a new address
for a in ('world', 'poland'):
    for p in out[a]:
        p['v'] = f"{zlib.crc32((target / (p['id'] + '.webp')).read_bytes()):x}"
out['daily'] = dict(first=FIRST.isoformat(), days=[' '.join(d) for d in days])
(target / 'lista.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
