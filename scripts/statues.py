"""Cast the city's statues: give each record in tiles/ the right figure, and the way it faces.

  python3 -I scripts/statues.py <monuments.json>      # after scripts/tiles.py; run it as often as you like

<monuments.json> is NYC Parks' monument list, https://data.cityofnewyork.us/resource/6rrm-vxj9.json?$limit=2000 .

tiles.py sorts monuments into broad kinds (figure, bust, equestrian...) by their description. This knows them by
name: soldiers, generals, women, the ones whose record misleads (a horse trough filed as "equestrian"), the ones taken
down since. It rewrites each statue's kind, drops some, and appends its bearing (degrees clockwise from north; street
grid south if unknown), then a 1 if it's floodlit. Anything unnamed keeps its broad kind.
ponytail: which way most of them face isn't recorded; the well-known ones are here, the rest look down the avenues.
"""
import glob, json, math, re, sys

# STATUE_KINDS in city-worker.js is the same list; the first eight are tiles.py's kinds
SPOTLIT = r'sherman$|^columbus monument'       # those with lights trained on them; the rest have only the street and park lamps
KINDS = ['statesman', 'seated', 'bust', 'rider', 'dog', 'obelisk', 'flagstaff', 'bethesda', 'orator', 'scholar', 'general',
         'soldier', 'woman', 'washington', 'sherman', 'bear', 'eagle', 'putto']
DROP = (r'horse trough|^theodore roosevelt$|tablet horses|gates?$|playground gate|zoo gate|delacorte clock|lombard lamp|tree of hope|'
        r'arbol de esperanza|bound hands|stead memorial|bust \(original\)|finley walk|ellison|bethesda|washington square arch|snow babies')
# the first pattern a monument's name matches: its figure, and optionally its bearing and [height, pedestal height, width, depth, material]
CAST = [
    (r'sherman$', 'sherman', 209), (r'^george washington$', 'washington', 209), (r'maine national', 'woman', 225, [4.6, 13.4, 3.4, 3.4, 1]),
    (r'worth monument', 'obelisk', 209, [12.8, 2.7, 3.2, 3.2, 3]), (r'^columbus monument', 'scholar', 180, [3.96, 19.2, 5.5, 5.5, 2]), (r'henry hudson memorial$', 'scholar', None, [5.18, 30.5, 7, 7, 0]), (r'bolivar|san martin|jos[eé] julian', 'rider', 209),
    (r'robert burns', 'seated', 119), (r'walter scott', 'seated', 299), (r'seward', 'seated'), (r"women's rights|alice in", 'seated'),
    (r'east coast memorial', 'eagle', 209, [5.6, 1.5, 3, 3, 0]), (r'eagles and prey|seal of the state', 'eagle'), (r'honey bear|group of bears', 'bear'),
    (r'^balto', 'dog', 150, [1.7, 0, 1.5, 1.5, 0]),
    (r'freedom square|greenpoint war|brooklyn war|athena|pulitzer|loeb|straus|firemen|temperance|union square drinking', 'woman'),
    (r'doughboy|infantry|regiment|war memorial|world war|bushwick', 'soldier'), (r'burnett|bird flying|mother goose', 'putto'),
    (r'general (?!jose|win)|admiral|sheridan|garibaldi|lafayette|artigas|duarte|bonif[aá]cio|kossuth|sigel|coast guard|monitor', 'general'),
    (r'cox$|falconer|beecher|douglass|discus|peter pan|sun yat', 'orator'), (r'shakespeare|dante|columbus|verrazz|stuyvesant|pilgrim|gandhi|hudson|tempest|romeo|bruno', 'scholar')]

def cast(kind, monument, x, y):
    """-> None to drop it, or (kind, bearing or None, sizes or None)."""
    name = (monument or {}).get('name') or ''
    if monument and re.search(DROP, name, re.I):
        return None
    for pattern, figure, *rest in CAST if monument else ():
        if re.search(pattern, name, re.I) and kind != 'flagstaff' and (kind != 'bust' or figure == 'obelisk') and not (kind == 'obelisk' and figure != 'obelisk'):
            return figure, *(rest + [None, None])[:2]
    if kind == 'statesman' and not monument:                       # OpenStreetMap's: statues of no one we know, so a mix
        kind = ['statesman', 'scholar', 'woman', 'orator', 'scholar'][(x * 7 + y * 13) % 5]
    return kind, None, None

def fit(kind, sizes):
    """A pedestal in proportion: the recorded width is often that of the steps or terrace round it, and one of "bronze" its plaques'."""
    fh, ph, length, depth, fm, pm = sizes
    if kind not in ('obelisk', 'flagstaff', 'bethesda') and ph < 15:        # (a taller one is a column)
        mounted = kind in ('rider', 'washington', 'sherman')
        widest = fh * (2.2 if ph < 0.6 else 1.25 if mounted or kind == 'bust' else 0.9)
        length = round(min(length, widest), 2)
        depth = round(min(depth, length * 0.6 if mounted else widest), 2)
    return [fh, ph, length, depth, fm, 3 if pm < 2 else pm]

def main(path):
    monuments = [(m, *m['shape']['coordinates']) for m in json.load(open(path)) if m.get('shape')]
    n = 1 << json.load(open('tiles/index.json')).get('z', 15)
    count, dropped = {}, 0
    for f in glob.glob('tiles/15/*/*.json'):
        text = open(f).read(); tile = json.loads(text)
        if not tile.get('s'):
            continue
        tx, ty = map(int, re.search(r'(\d+)/(\d+)\.json$', f).groups()); out = []
        for s in tile['s']:
            lng = (tx + s[0] / 8192) / n * 360 - 180; lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + s[1] / 8192) / n))))
            here = [m for m, a, b in monuments if math.hypot((a - lng) * 84300, (b - lat) * 111000) < 1]
            word = {'rider': 'equestrian', 'dog': 'animal|eagle|canine|bird'}.get(KINDS[s[2]], KINDS[s[2]])
            here.sort(key=lambda m: not re.search(word, m.get('descrip') or '', re.I))      # two at one spot: the one it was made from
            role = cast(KINDS[s[2]], here[0] if here else None, s[0], s[1])
            if not role or any(o[:2] == s[:2] for o in out) and role[0] != 'flagstaff':     # gone, or listed twice
                dropped += 1; continue
            kind, bearing, sizes = role
            s = s[:2] + [KINDS.index(kind)] + (sizes[:4] + [sizes[4]] + s[8:9] if sizes else s[3:9]) + ([bearing] if bearing is not None else s[9:10])
            s[3:9] = fit(kind, s[3:9])
            if here and re.search(SPOTLIT, here[0].get('name') or '', re.I):
                s = (s + [209])[:10] + [1]
            out.append(s); count[kind] = count.get(kind, 0) + 1
        tile['s'] = out
        new = json.dumps(tile, separators=(',', ':'), ensure_ascii=not re.search(r'[^\x00-\x7f]', text))
        if new != text:
            open(f, 'w').write(new)
    print(dropped, 'dropped;', ', '.join(f'{v} {k}' for k, v in sorted(count.items(), key=lambda c: -c[1])))

if __name__ == '__main__':
    assert cast('rider', {'name': 'Edith Bowdoin ASPCA Horse Trough'}, 0, 0) is None
    assert cast('rider', {'name': 'George Washington'}, 0, 0)[0] == 'washington' and cast('rider', {'name': 'George Washington at Valley Forge'}, 0, 0)[0] == 'rider'
    assert cast('bust', {'name': 'Brigadier General Winfield Scott Hancock'}, 0, 0)[0] == 'bust' and cast('statesman', {'name': 'Woodside Doughboy'}, 0, 0)[0] == 'soldier'
    assert fit('sherman', [4.72, 2.7, 12.95, 9.35, 1, 3]) == [4.72, 2.7, 5.9, 3.54, 1, 3] and fit('bust', [0.8, 2, 0.8, 0.8, 0, 0])[-1] == 3
    main(sys.argv[1])
