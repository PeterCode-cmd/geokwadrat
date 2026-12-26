#!/usr/bin/env python3
"""Lists the packed places for the game and the places of every day."""
import datetime, json, pathlib, random, sys
here, target = pathlib.Path(__file__).parent, pathlib.Path(sys.argv[1])

out = {}
for area, name in (('world', 'miejsca.txt'), ('poland', 'polska.txt')):
    rows = [l.split('|') for l in (here / name).read_text().splitlines() if l and l[0] != '#']
    out[area] = [dict(id=r[0], lat=float(r[1]), lon=float(r[2]), name=r[3], where=r[4], look=r[5], nameEn=r[6], whereEn=r[7]) for r in rows if (target / (r[0] + '.webp')).exists()]
    print(area, len(out[area]), 'z', len(rows))

# Daily: world, Poland, world, Poland, world. A day once written down never changes, new days are added at the end.
FIRST, DAYS = datetime.date(2026, 12, 26), 1100
file = here / 'daily.txt'
days = [l.split() for l in file.read_text().splitlines()] if file.exists() else []
today = (datetime.date.today() - FIRST).days
if '--od-nowa' in sys.argv:  # new places join from the day after tomorrow
    days = days[:max(0, today + 2)]
chance = random.Random(len(days) + 7)
names = {p['id']: p['name'] for a in out.values() for p in a}
bags = {a: [] for a in out}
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
out['daily'] = dict(first=FIRST.isoformat(), days=[' '.join(d) for d in days])
(target / 'lista.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
