"""Build the street surface tiles for nyc.html: roadbeds, sidewalks, medians, plazas and painted markings.

  python3 -I scripts/streets.py <workdir>     # needs shapely and mapbox-vector-tile; caches ~270 MB in <workdir>

Writes streets/<z>/<x>/<y>.pbf (Mapbox vector tiles, z13-z16) over the AREA polygon of scripts/tiles.py.

Sources:
  NYC Planimetric Database: Roadbed (i36f-5ih7), Sidewalk (52n9-sdep), Median (ees7-4ufv),
      Public Plazas (ue2e-9jm2), Parking Lot (7cgt-uhhz), Open Space (Parks) (y6ja-fw4f)
  OpenStreetMap (Overpass): marked crossings (footway=crossing)
  roads.json (scripts/roads.py): the lanes that the paint follows, so run that first if the network changes
  river.json (scripts/river.py): the water, to take the big bridges' decks off it

Two layers per tile. 'street' is the surveyed ground, one dissolved (multi)polygon or multiline per kind, so adjacent
polygons leave no antialiasing seams:
  road      asphalt: roadbed, intersections, shoulders, driveways
  lot       parking lots (asphalt, older)
  walk      concrete sidewalks
  path      paths inside parks (asphalt in NYC parks)
  plaza     public plazas (pavers)
  island    raised medians, traffic islands and barriers (concrete)
  verge     grass medians and Greenstreets planting
  hatch     painted medians (white hatching on asphalt)
  zebra     crosswalks, clipped to the roadbed; m = zebra | ladder | lines (OSM crossing:markings), drawn as bars

'paint' (z16, on a grid twice as fine; bus and bike lanes from z15) is what wears, digs up and is painted on the roadbed
as NYC DOT does it, between the stop bars at either end of a block. Lines are drawn at their real width by city-map.js:
  wear      the oil-stained middle of each lane
  patch     asphalt dug up and laid again, polygons; m = dark | light
  cover     manholes, as a stroke too short to see under a round cap 0.75 m wide
  grate     sewer grates, by the kerb near corners
  bus, bike red bus lanes and green bike lanes, polygons
  lane      broken white lines between lanes going the same way. 3 m dashes and 9 m gaps start at the line's own start,
            so a line is only ever cut at a multiple of 12 m
  solid     thin white lines: the last 15 m before an avenue's signals, and beside bus, bike and parking lanes
  centre    double yellow centre lines
  stop      stop bars at signals
  arrow     which way the lanes of an avenue may go, polygons
  text      BUS ONLY, in strokes
"""
import json, math, multiprocessing, os, random, re, shutil, subprocess, sys, urllib.parse
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
import mapbox_vector_tile, numpy as np, shapely
from shapely import box, get_parts, intersection, make_valid, set_precision, simplify, unary_union, STRtree
from shapely.geometry import LineString, Polygon, shape
from shapely.ops import substring

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'streets')
ZOOMS = range(13, 17)
EXTENT = 4096
BUFFER = 64                                   # tile units of overlap, so lines and outlines don't end at tile edges
AREA = [(-74.03, 40.695), (-73.94, 40.69), (-73.935, 40.735), (-73.90, 40.745), (-73.895, 40.79), (-73.89, 40.82),
        (-73.895, 40.87), (-73.91, 40.885), (-73.935, 40.885), (-74.0, 40.80), (-74.03, 40.74)]   # = tiles.py


def curl(*args):
    return subprocess.run(['curl', '-sfL', '--retry', '5', '--retry-all-errors', '--max-time', '900', *args],
                          capture_output=True, check=True).stdout


def soda(work, dataset):
    """Every feature of a planimetric layer that touches AREA, as GeoJSON, paged and cached."""
    path = os.path.join(work, f'{dataset}.geojson')
    if os.path.exists(path):
        return json.load(open(path))
    wkt = 'POLYGON((' + ','.join(f'{x} {y}' for x, y in AREA + AREA[:1]) + '))'
    feats, offset = [], 0
    while True:
        q = urllib.parse.urlencode({'$select': 'the_geom,sub_code', '$where': f"intersects(the_geom,'{wkt}')",
                                    '$order': ':id', '$limit': 10000, '$offset': offset})
        page = json.loads(curl(f'https://data.cityofnewyork.us/resource/{dataset}.geojson?{q}'))['features']
        feats += page
        print(f'  {dataset}: {len(feats)}', flush=True)
        if len(page) < 10000:
            break
        offset += 10000
    json.dump(feats, open(path, 'w'))
    return feats


def overpass(work, name, query):
    path = os.path.join(work, f'osm-{name}.json')
    if os.path.exists(path):
        return json.load(open(path))['elements']
    lngs, lats = zip(*AREA)
    q = f'[out:json][timeout:300][bbox:{min(lats)},{min(lngs)},{max(lats)},{max(lngs)}];{query}out geom tags;'
    for endpoint in ('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'):
        try:
            # POST with a plain client name: overpass-api.de turns away curl's default agent
            data = json.loads(curl('-A', 'nyc-model-tiles/1.0', '--data-urlencode', f'data={q}', endpoint))
            open(path, 'w').write(json.dumps(data))
            return data['elements']
        except (subprocess.CalledProcessError, ValueError):
            continue
    raise SystemExit('Overpass unavailable')


# ------------------------------------------------------------------ geometry
def merc(xy):
    """lng/lat array -> Web Mercator world units, y down."""
    x = (xy[:, 0] + 180) / 360
    y = (1 - np.log(np.tan(np.pi / 4 + np.radians(xy[:, 1]) / 2)) / np.pi) / 2
    return np.column_stack([x, y])


ORIGIN = (-73.965, 40.782)                                 # roads.json is in metres from here, S world units (0..1 Web
S = 1 / (2 * math.pi * 6371008.8 * math.cos(math.radians(ORIGIN[1])))   # Mercator) each: = roads.py
SPANS = re.compile('Tunnel$|(Brooklyn|Manhattan|Williamsburg|Queensboro|George Washington) Bridge')
HELL_GATE = (808614661, 808614662)                         # the one span of the Triborough that landmarks/ models
MARKED = {'zebra', 'ladder', 'lines', 'dashes', 'yes', 'marked', 'ladder:skewed', 'ladder:paired'}


def load(work):
    """kind -> array of shapely geometries in world units."""
    out = {}
    def add(kind, g):
        out.setdefault(kind, []).append(g)

    parks = [shape(f['geometry']) for f in soda(work, 'y6ja-fw4f') if f['properties'].get('sub_code') == '498000']
    in_park = STRtree(parks)
    for code, f in ((f['properties'].get('sub_code'), f) for f in soda(work, 'y6ja-fw4f')):
        if code == '498500':                                  # Greenstreets: planted triangles and islands
            add('verge', shape(f['geometry']))
    for f in soda(work, 'i36f-5ih7'):
        add('road', shape(f['geometry']))
    for f in soda(work, '7cgt-uhhz'):
        add('lot', shape(f['geometry']))
    for f in soda(work, 'ue2e-9jm2'):
        add('plaza', shape(f['geometry']))
    for f in soda(work, '52n9-sdep'):
        g = shape(f['geometry'])
        # interior sidewalks inside a park are its paths, which NYC Parks pave with asphalt
        park = f['properties'].get('sub_code') == '380010' and len(in_park.query(g.representative_point(), 'within'))
        add('path' if park else 'walk', g)
    for f in soda(work, 'ees7-4ufv'):
        code = f['properties'].get('sub_code')
        add({'360010': 'hatch', '360050': 'verge'}.get(code, 'island'), shape(f['geometry']))

    crossings = overpass(work, 'crossings', 'way["footway"="crossing"];')
    def line(e):
        return LineString([(p['lon'], p['lat']) for p in e['geometry']])
    for e in crossings:
        t = e['tags']
        m = t.get('crossing:markings') or ('zebra' if t.get('crossing') in (None, 'marked', 'zebra', 'uncontrolled', 'traffic_signals') else 'no')
        if m in MARKED and len(e['geometry']) > 1:
            add('lines' if m in ('lines', 'dashes') else 'ladder' if m.startswith('ladder') else 'zebra', line(e))

    ground = {k: shapely.transform(make_valid(np.array(v, dtype=object)), merc) for k, v in out.items()}

    # The survey also lays out the decks of bridges and the tubes of tunnels, flat on the river. Those landmarks/ models, or
    # nobody would see, go; the rest stay, as all there is of their bridge. ponytail: over water only. On land the decks'
    # approaches still lie on the streets under them, until something says which roadbed is the upper one.
    river = json.load(open(os.path.join(ROOT, 'river.json')))   # rings in z15 pixels from its origin tile, filled even-odd
    wet = Polygon()
    for r in river['rings']:
        wet = wet.symmetric_difference(make_valid(Polygon((np.array(r, float).reshape(-1, 2) / 256 + river['origin']) / 2 ** 15)))
    roads = overpass(work, 'roads', 'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)$"];')
    decks = [line(e) for e in roads if len(e['geometry']) > 1 and (SPANS.search(e['tags'].get('bridge:name') or e['tags'].get('name', '')) or e['id'] in HELL_GATE)
             and {'bridge', 'tunnel'} & set(e['tags'])]
    gone = intersection(unary_union(shapely.transform(np.array(decks), merc)).buffer(22 * S), wet)
    shapely.prepare(gone)
    for k in ('road', 'walk', 'path', 'island', 'hatch', 'verge'):
        hit = shapely.intersects(gone, ground[k])
        ground[k][hit] = shapely.difference(ground[k][hit], gone)
    return ground


# ------------------------------------------------------------------ paint
PITCH = 12                                                 # a dash and its gap, metres
# strokes on a grid 2 wide and 4 high
LETTERS = {'B': [[(0, 0), (0, 4), (1.6, 4), (2, 3.5), (2, 2.5), (1.6, 2), (0, 2)], [(1.6, 2), (2, 1.5), (2, 0.5), (1.6, 0), (0, 0)]],
           'U': [[(0, 4), (0, 0), (2, 0), (2, 4)]], 'S': [[(2, 4), (0, 4), (0, 2), (2, 2), (2, 0), (0, 0)]],
           'O': [[(0, 0), (0, 4), (2, 4), (2, 0), (0, 0)]], 'N': [[(0, 0), (0, 4), (2, 0), (2, 4)]],
           'L': [[(0, 4), (0, 0), (2, 0)]], 'Y': [[(0, 4), (1, 2), (2, 4)], [(1, 2), (1, 0)]]}
# arrows as (right, ahead) in metres; the ones turning left are these mirrored
AHEAD = [(-0.12, 0), (0.12, 0), (0.12, 2.2), (0.45, 2.2), (0, 3.6), (-0.45, 2.2), (-0.12, 2.2)]
TURN = [(-0.42, 0), (-0.18, 0), (-0.18, 1.75), (0.25, 1.75), (0.25, 1.3), (1.05, 1.9), (0.25, 2.5), (0.25, 2.05), (-0.42, 2.05)]
BOTH = [(-0.12, 0), (0.12, 0), (0.12, 0.85), (0.6, 0.85), (0.6, 0.45), (1.3, 1), (0.6, 1.55), (0.6, 1.15), (0.12, 1.15), *AHEAD[2:]]


class Street:
    """One edge of roads.json, to lay things along."""
    def __init__(self, row):
        (self.a, self.b, self.cls, L, R, s0, s1, self.pa, self.pb, f, back, park, self.bus, bike, _, self.inner, p) = row
        m = lambda v: None if v is None else v / 10
        self.L, self.R, self.s0, self.s1 = map(m, (L, R, s0, s1))
        self.f, self.back, self.park, self.bike = ([m(o) for o in v] for v in (f, back, park, bike))
        self.p = np.cumsum(np.array(p, float).reshape(-1, 3)[:, :2], 0) / 10
        d = np.diff(self.p, axis=0)
        n = np.hypot(*d.T)
        self.cum, self.d = np.append(0, np.cumsum(n)), d / np.maximum(n, 1e-6)[:, None]
        self.len = self.cum[-1]
        r = np.column_stack([self.d[:, 1], -self.d[:, 0]])    # to the right of each stretch, and of the bend between two
        bend = r[:-1] + r[1:]
        self.right, self.bend = r, 2 * bend / np.maximum((bend ** 2).sum(1), 0.5)[:, None]

    def at(self, s):
        i = min(max(int(np.searchsorted(self.cum, s, 'right')) - 1, 0), len(self.d) - 1)
        return self.p[i] + self.d[i] * (s - self.cum[i]), self.d[i], self.right[i]

    def lay(self, o, s, e):
        """The points of a line o metres to the right of the street's, from s to e metres along it."""
        (p, _, r), (q, _, t) = self.at(s), self.at(e)
        k = np.flatnonzero((self.cum[1:-1] > s + 0.1) & (self.cum[1:-1] < e - 0.1))
        return np.vstack([p + r * o, self.p[k + 1] + self.bend[k] * o, q + t * o])

    def strip(self, lo, hi, s, e):
        return np.vstack([self.lay(lo, s, e), self.lay(hi, s, e)[::-1]])

    def put(self, shape, s, o, way=1):
        """A small shape given as (right, ahead), set down whole; way -1 faces it b -> a."""
        p, d, r = self.at(s)
        shape = np.array(shape, float) * way
        return p + r * (o + shape[:, :1]) + d * shape[:, 1:]


def exits(streets):
    """For each end of a street (edge, end): the ways out of the junction there, as headings of the streets that can be entered."""
    root = {}
    def find(n):
        while root.setdefault(n, n) != n: n = root[n]
        return n
    for e in streets:                                        # twin carriageways share one junction
        if e.inner: root[find(e.a)] = find(e.b)
    out = defaultdict(list)
    for i, e in enumerate(streets):
        if e.inner: continue
        if e.f: out[find(e.a)].append((i, e.d[0]))
        if e.back: out[find(e.b)].append((i, -e.d[-1]))
    return lambda i, end: [d for j, d in out[find(getattr(streets[i], end))] if j != i]


def paint():
    """What is painted on, worn into and dug out of every street, kind -> array of geometries in world units."""
    streets = [Street(row) for row in json.load(open(os.path.join(ROOT, 'roads.json')))['edges']]
    ways, out = exits(streets), defaultdict(list)
    for i, e in enumerate(streets):
        lo, hi, rnd = e.s0, e.len - e.s1, random.Random(i)
        if e.inner or hi - lo < 8: continue                  # a scrap of road inside a junction
        lanes, wide = sorted(e.back + e.f), e.cls <= 3
        for o in lanes: out['wear'].append(e.lay(o, lo, hi))

        # what each way's lanes can fill: between the parking (or the kerb), the bike lane and the centre line
        mid = (max(e.back) + min(e.f)) / 2 if e.back and e.f else None
        edges = [0.3 - e.L, e.R - 0.3, *(o + w for o in e.bike for w in (-0.95, 0.95))]
        if wide: edges += [o - math.copysign(1.3, o) for o in e.park if o is not None]
        if mid is not None: edges += [mid - 0.2, mid + 0.2]
        red = (e.f[-2] + e.f[-1]) / 2 if e.bus and len(e.f) > 1 else None
        for side, end, way in ((sorted(e.f), e.pb, 1), (sorted(e.back), e.pa, -1)):
            if not side: continue
            # lines between lanes. An avenue's are solid for the last 15 m before its signals, where changing lanes is over
            stop = min(15, (hi - lo) / 2) if wide and end >= 0 else 0
            for o in ((p + q) / 2 for p, q in zip(side, side[1:])):
                if o == red: out['solid'].append(e.lay(o, lo, hi)); continue
                out['lane'].append(e.lay(o, lo, hi - stop) if way > 0 else e.lay(o, lo + stop, hi))
                if stop: out['solid'].append(e.lay(o, hi - stop, hi) if way > 0 else e.lay(o, lo, lo + stop))
            if end >= 0:                                     # the bar cars stop at, its near edge where they stop
                p, _, r = e.at(hi + 0.25 if way > 0 else lo - 0.25)
                left, right = max((o for o in edges if o < side[0]), default=side[0] - 1.6), min((o for o in edges if o > side[-1]), default=side[-1] + 1.6)
                out['stop'].append(np.array([p + r * left, p + r * right]))
        if mid is not None and e.L + e.R > 7.5: out['centre'].append(e.lay(mid, lo, hi))

        for o in e.bike:
            out['bike'].append(e.strip(o - 0.9, o + 0.9, lo, hi))
            for q in (o - 0.95, o + 0.95):
                if min(q + e.L, e.R - q) > 0.4: out['solid'].append(e.lay(q, lo, hi))   # none in the gutter
        for o in e.park if wide else ():
            if o is None or any(o * b > 0 and abs(b) < abs(o) for b in e.bike): continue   # the bike lane's edge does for both
            out['solid'].append(e.lay(o - math.copysign(1.3, o), lo, hi))

        if red is not None:
            o, half = e.f[-1], e.f[-1] - red - 0.15
            out['bus'].append(e.strip(o - half, o + half, lo, hi))
            for s in np.arange(lo + 9, hi - 16, 70):         # read from the bus: BUS first, ONLY beyond it
                for word, up, w, gap in (('BUS', 0, 0.55, 0.27), ('ONLY', 3.6, 0.44, 0.22)):
                    x = -(len(word) * (w + gap) - gap) / 2
                    for c in word:
                        out['text'] += [e.put([(x + u * w / 2, up + v * 0.6) for u, v in stroke], s, o) for stroke in LETTERS[c]]
                        x += w + gap

        # arrows on avenues with three lanes or more each way they go, at the lights
        for side, end, node, way in ((e.f, e.pb, 'b', 1), (e.back, e.pa, 'a', -1)):
            side = sorted((o for o in side if not (e.bus and o == e.f[-1])), key=lambda o: o * way)
            if len(side) < 3 or end < 0 or e.cls > 2 or hi - lo < 25: continue
            d = e.d[-1] if way > 0 else -e.d[0]
            turns = [(d @ w, d[0] * w[1] - d[1] * w[0]) for w in ways(i, node)]   # (ahead, to the left) of each way out
            ahead = any(c > 0.7 for c, _ in turns)
            for k, o in enumerate(side):
                turn = -1 if k == 0 and any(l > 0.7 for _, l in turns) else 1 if k == len(side) - 1 and any(l < -0.7 for _, l in turns) else 0
                shape = (BOTH if ahead else TURN) if turn else AHEAD
                if not (turn or ahead): continue
                out['arrow'].append(e.put([(x * (turn or 1), y) for x, y in shape], hi - 9 if way > 0 else lo + 9, o, way))

        # the asphalt: dug up and patched here and there, a manhole every 45 m or so, sewer grates at some corners
        for _ in range(int((hi - lo) / 110 + rnd.random())):
            trench, tone = rnd.random() < 0.4, 'dark' if rnd.random() < 0.6 else 'light'
            n, w = (rnd.uniform(12, 35), 0.9) if trench else (rnd.uniform(2, 6), rnd.uniform(1.2, 2.6))
            if trench and rnd.random() < 0.5: n, w = 1, min(e.L + e.R - 0.8, rnd.uniform(5, 12))   # across the street, not along it
            if n > hi - lo - 4 or w > e.L + e.R - 0.6: continue
            s, o = rnd.uniform(lo + 2, hi - n - 2), rnd.uniform(0.3 - e.L, e.R - w - 0.3)
            q = e.strip(o, o + w, s, s + n)
            out['patch-' + tone].append(q + [[rnd.uniform(-0.12, 0.12) for _ in 'xy'] for _ in q])
        for _ in range(int((hi - lo) / 45 + rnd.random())):
            p, d, r = e.at(rnd.uniform(lo + 2, hi - 2))
            p = p + r * (rnd.choice(lanes) + rnd.uniform(-0.8, 0.8))
            out['cover'].append(np.array([p, p + d * 0.1]))
        for s, end in ((lo + 1.5, e.s0), (hi - 1.5, e.s1)):
            for o in (0.4 - e.L, e.R - 0.4):
                if end and rnd.random() < 0.35: out['grate'].append(e.lay(o, s - 0.65, s + 0.65))

    ox, oy = merc(np.array([ORIGIN]))[0]
    def world(kind, rings):
        n = np.repeat(np.arange(len(rings)), [len(r) for r in rings])
        p = np.concatenate(rings) * (S, -S) + (ox, oy)
        return make_valid(shapely.polygons(shapely.linearrings(p, indices=n))) if kind in AREAS else shapely.linestrings(p, indices=n)
    return {k: world(k, v) for k, v in out.items()}


DATA, PAINT, TREES = {}, {}, {}
AREAS = ('patch-dark', 'patch-light', 'bus', 'bike', 'arrow')
ASPHALT = ('wear', 'patch-dark', 'patch-light', 'cover', 'grate')
SMALL = ('cover', 'grate', 'text')
POLYS = ['lot', 'plaza', 'walk', 'path', 'road', 'hatch', 'island', 'verge']
TOL = {13: 4, 14: 4, 15: 2, 16: 1}                         # simplification, in tile units (a tile is 4096 across)


def clip(kind, b):
    idx = TREES[kind].query(b) if kind in TREES else []
    return intersection(DATA[kind][idx], b) if len(idx) else np.array([])


def painted(z, b, road, hatch, place):
    """The paint in a tile, kept to its roadbed and off the painted medians, whose hatching wins."""
    feats, kerb, grain = [], shapely.transform(road.boundary, place), 2 * EXTENT * S * 2 ** z     # grain: a metre, in tile units
    clear = road if hatch is None else road.difference(hatch)
    shapely.prepare([road, clear])
    for kind in PAINT if z == 16 else ('bus', 'bike'):
        src = PAINT[kind][TREES[kind].query(b, 'intersects')]
        bed, poly = road if kind in ASPHALT else clear, kind in AREAS
        if kind in ('arrow', 'text'): src = src[shapely.covers(clear, src) | ~shapely.covers(b, src)]    # whole or not at all
        g = intersection(src, b)
        off = ~shapely.covers(bed, g)
        g[off] = intersection(g[off], bed)
        g, own = get_parts(g, return_index=True)
        keep = (shapely.get_type_id(g) == (3 if poly else 1)) & ~shapely.is_empty(g)     # not where something only touches the edge
        g, own = g[keep], own[keep]
        if kind == 'lane':                                  # back to where the dash it was cut in, or the next one, begins
            s, e = np.sort([shapely.line_locate_point(src[own], shapely.get_point(g, n)) for n in (0, -1)], 0) / S
            s = np.where(s % PITCH < 3, s // PITCH, np.ceil(s / PITCH)) * PITCH
            g = np.array([LineString() if v <= u else substring(q, u * S, v * S) for q, u, v in zip(src[own], s, e)], dtype=object)
        g = shapely.transform(simplify(shapely.transform(g, place), 1), np.rint)
        g = g[shapely.area(g) > 30 if poly else shapely.length(g) > (0 if kind in SMALL else grain)]
        if kind == 'grate': g = g[shapely.distance(g, kerb) < 0.9 * grain]      # the street widens or narrows there: it would float
        if len(g):
            kind, _, m = kind.partition('-')
            feats.append({'geometry': (shapely.multipolygons if poly else shapely.multilinestrings)(g), 'properties': {'kind': kind, **({'m': m} if m else {})}})
    return feats


def tile(args):
    z, x, y = args
    size = 1 / 2 ** z
    pad = size * BUFFER / EXTENT
    x0, y0 = x * size, y * size
    b = box(x0 - pad, y0 - pad, x0 + size + pad, y0 + size + pad)
    tol, feats, marks = TOL[z], [], []

    def emit(kind, g, **props):
        g = shapely.transform(g, lambda p: (p - (x0, y0)) / size * EXTENT)
        g = set_precision(simplify(g, tol), 1)
        if g.is_empty:
            return
        # drop crumbs: polygons under ~2 px square and lines under ~half a pixel at the tile's own zoom
        parts = [p for p in shapely.get_parts(g) if (p.area > 16 * tol * tol if p.geom_type == 'Polygon' else p.length > 4 * tol)]
        if parts:
            feats.append({'geometry': unary_union(parts) if len(parts) > 1 else parts[0], 'properties': {'kind': kind, **props}})

    road = hatch = None
    for kind in POLYS:
        parts = clip(kind, b)
        if len(parts):
            g = unary_union(parts)
            emit(kind, g)
            if kind == 'road':
                road = g
            if kind == 'hatch':
                hatch = g
    if road is not None and z >= 15:
        for kind in ('zebra', 'ladder', 'lines'):
            parts = clip(kind, b)
            if len(parts):
                emit('zebra', intersection(unary_union(parts), road), m=kind)
        marks = painted(z, b, road, hatch, lambda p: (p - (x0, y0)) / size * 2 * EXTENT)
    if not feats:
        return 0
    data = mapbox_vector_tile.encode([{'name': 'street', 'features': feats}], default_options={'y_coord_down': True, 'extents': EXTENT})
    if marks:                                               # a second layer is just more bytes on the end
        data += mapbox_vector_tile.encode([{'name': 'paint', 'features': marks}], default_options={'y_coord_down': True, 'extents': 2 * EXTENT})
    path = os.path.join(OUT, str(z), str(x), f'{y}.pbf')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(data)
    return len(data)


def main():
    work = sys.argv[1]
    os.makedirs(work, exist_ok=True)
    DATA.update(load(work))
    PAINT.update(paint())
    for k, v in [*DATA.items(), *PAINT.items()]:
        TREES[k] = STRtree(v)
        print(f'{k}: {len(v)}', flush=True)
    xs, ys = zip(*merc(np.array(AREA)))
    jobs = []
    for z in ZOOMS:
        n = 2 ** z
        jobs += [(z, x, y) for x in range(int(min(xs) * n), int(max(xs) * n) + 1)
                 for y in range(int(min(ys) * n), int(max(ys) * n) + 1)]
    shutil.rmtree(OUT, ignore_errors=True)
    # fork, so workers share DATA instead of reloading it
    with ProcessPoolExecutor(mp_context=multiprocessing.get_context('fork')) as pool:
        sizes = list(pool.map(tile, jobs, chunksize=4))
    for z in ZOOMS:
        s = [n for (tz, _, _), n in zip(jobs, sizes) if tz == z and n]
        print(f'z{z}: {len(s)} tiles, {sum(s) / 1e6:.1f} MB', flush=True)
    print(f'total {sum(sizes) / 1e6:.1f} MB')
    # smoke check: Times Square's z16 tile has roadbed, sidewalk and crosswalks, and an avenue's paint
    d = mapbox_vector_tile.decode(open(os.path.join(OUT, '16/19299/24629.pbf'), 'rb').read())
    kinds = {layer: {f['properties']['kind'] for f in d[layer]['features']} for layer in d}
    assert {'road', 'walk', 'zebra'} <= kinds['street'] and {'lane', 'solid', 'stop', 'arrow', 'bike', 'wear'} <= kinds['paint'], kinds


if __name__ == '__main__':
    main()
