"""Trace the subway where it runs in the open, for subway.js: the tracks, how high they are, and what holds them up.

  python3 scripts/subway.py <workdir>     # needs numpy, Pillow and shapely; caches in <workdir>, a minute from cold

Sources:
  OpenStreetMap (Overpass, railway=subway): the tracks. Yards, sidings, crossovers and spurs are left out.
  MTA Subway Stations (data.ny.gov 39hk-dx4f): where the elevated stations are
  AWS Terrarium elevation, z15, as city-worker.js reads it: the street under them
  NYC Planimetric Database, Roadbed (i36f-5ih7): the kerbs, where the columns stand
  roads.json (run scripts/roads.py first): the lanes, which they keep out of
  landmarks/manhattan-bridge.js and williamsburg-bridge.js: the decks the trains cross on (deck() below repeats their numbers)

OSM has no heights, so they're worked out: rails RISE above the street, held level across its dips, as steep as
GRADE on the way down to a portal, and DEEP under the street at its mouth.

Writes subway.json: { step, stretches:[{ name, div:'A' | 'B', routes, xy, z, g, kind, tracks, bents, stations }] }, a stretch
being tracks that run side by side, cut across every `step` metres along the first of them. Lengths are in decimetres:
  xy        the first section's x, y in the scene (see scripts/tiles.py), then the step to each next one
  z, g      the rails, and the street or bridge deck under them, above sea level: the first, then the change
  kind      a letter a section: T tunnel, C open cut, R ramp between walls, V viaduct, W viaduct over water,
            and on the bridges D on top of the deck, B inside the truss, H slung under the approach
  tracks    [{ d, o }]: d which way its trains run (1 along xy, -1 back, 0 none: a spare middle track), o how far it is to the
            right of xy at each section: the first, then the change; NONE where it has not begun or has ended.
            up, if it's there: how far above z it runs, where two tracks are one over the other
  bents     [section, left, right, ...]: where a pair of columns stands, and how far to each side of xy
  stations  [name, metres along xy]
"""
import collections, itertools, json, math, os, subprocess, sys
import numpy as np, shapely
from PIL import Image
from shapely.geometry import LineString, Point, Polygon, shape

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
AREA = [(-74.03, 40.695), (-73.94, 40.69), (-73.935, 40.735), (-73.90, 40.745), (-73.895, 40.79), (-73.89, 40.82),
        (-73.895, 40.87), (-73.91, 40.885), (-73.935, 40.885), (-74.0, 40.80), (-74.03, 40.74)]   # = tiles.py
ORIGIN = (-73.965, 40.782)                    # = city-map.js
STEP, TUNNEL, BEYOND = 10, 190, 250           # metres: between sections, of tunnel past a portal, and of track past AREA's edge
RISE, GRADE, DIP, DEEP, LEVEL = 7.3, 0.04, 0.012, 4.9, 6
WIDE, NONE = 14, 999
C = 2 * math.pi * 6371008.8


def mercator(lng, lat):
    return (lng + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2


OX, OY = mercator(*ORIGIN)
S = 1 / (C * math.cos(math.radians(ORIGIN[1])))        # mercator units a metre


def scene(lng, lat):
    x, y = mercator(lng, lat)
    return (x - OX) / S, (OY - y) / S


def curl(url, path):
    if not os.path.exists(path):
        subprocess.run(['curl', '-sfL', '--retry', '3', '--max-time', '300', '-A', 'nyc-model-tiles/1.0', '-o', path, *url], check=True)
    return path


# ------------------------------------------------------------------ the street
class Ground:
    def __init__(self, work):
        self.work, self.tiles = work, {}
        r = json.load(open(os.path.join(ROOT, 'river.json')))
        (ox, oy), rings = r['origin'], [np.reshape(x, (-1, 2)) for x in r['rings']]
        n = 2 ** 15
        # even-odd: symmetric difference of all the rings, in scene metres
        polys = [shapely.make_valid(Polygon(np.column_stack([((a[:, 0] / 256 + ox) / n - OX) / S, (OY - (a[:, 1] / 256 + oy) / n) / S]))) for a in rings if len(a) > 2]
        polys.sort(key=lambda p: -p.area)
        water = polys[0]
        for p in polys[1:]:
            water = water.symmetric_difference(p)
        self.water = water
        shapely.prepare(water)

    def tile(self, x, y):
        if (x, y) not in self.tiles:
            p = curl([f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/15/{x}/{y}.png'], os.path.join(self.work, f'dem-15-{x}-{y}.png'))
            a = np.asarray(Image.open(p).convert('RGB')).astype(float)
            self.tiles[x, y] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
        return self.tiles[x, y]

    def __call__(self, p):
        if self.water.contains(Point(p)):
            return 0.0
        fx, fy = (OX + p[0] * S) * 2 ** 15, (OY - p[1] * S) * 2 ** 15
        x, y = int(fx), int(fy)
        u, v = (min(max((f % 1) * 256 - 0.5, 0), 254.999) for f in (fx, fy))
        i, j, a = int(u), int(v), self.tile(x, y)
        u, v = u - i, v - j
        return max(0.0, (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v)


# ------------------------------------------------------------------ the bridges
def lerp(pts, x):
    return float(np.interp(x, *zip(*pts)))


def frame(lng, lat, bearing):
    """Scene metres -> a landmark's x along the bridge and y to its left."""
    (ax, ay), t = scene(lng, lat), math.radians(90 - bearing)
    return lambda p: ((p[0] - ax) * math.cos(t) + (p[1] - ay) * math.sin(t), (p[1] - ay) * math.cos(t) - (p[0] - ax) * math.sin(t))


MANHATTAN, WILLIAMSBURG = frame(-73.9904663, 40.7069704, 337.16), frame(-73.9721308, 40.7135809, 291.83)


def deck(bridge, p):
    """(kind, rails, deck) where a landmark carries the tracks at p, or None: `top` in its own file, plus its z."""
    if bridge == 'manhattan':
        x, ax = MANHATTAN(p)[0], abs(MANHATTAN(p)[0])
        if x < -873.5 or x > 941.5:
            return None
        top = (48.5 - 2.5 * (x / 222.5) ** 2 if ax <= 222.5 else 46 - 5 * (ax - 222.5) / 253 if ax <= 475.5
               else lerp([(-873.5, 25.5), (-475.5, 41)], x) if x < 0 else lerp([(475.5, 41), (941.5, 17.8)], x)) - 5.05
        # on the floor of the 7.3 m truss, then low enough to clear the approach's girders and cross beams
        return 'B' if ax < 505 else 'H', top - lerp([(475.5, 6.6), (530, 7.8)], ax), top
    x, ax = WILLIAMSBURG(p)[0], abs(WILLIAMSBURG(p)[0])
    if x < -992.8 or x > 1097.2:
        return None
    top = (53.3 - 3 * (x / 243.75) ** 2 if ax <= 243.75 else 50.3 - 4 * (ax - 243.75) / 219 if ax <= 462.75
           else lerp([(-992.8, 15.8), (-462.75, 46.3)], x) if x < 0 else lerp([(462.75, 46.3), (1097.2, 8.6)], x)) - 0.76
    # on the deck; at the Brooklyn end they leave it to stay up over Broadway
    return 'D' if x > -800 else 'V', top + 0.35 if x > -800 else None, top


# ------------------------------------------------------------------ the tracks
def overpass(work):
    lngs, lats = zip(*AREA)
    q = f'[out:json][timeout:300][bbox:{min(lats)},{min(lngs)},{max(lats)},{max(lngs)}];way["railway"="subway"];out geom tags;'
    path = curl(['--data-urlencode', f'data={q}', 'https://overpass-api.de/api/interpreter'], os.path.join(work, 'osm-subway.json'))
    return [e for e in json.load(open(path))['elements'] if not e['tags'].get('service') and len(e['geometry']) > 1]


class Tracks:
    def __init__(self, ways):
        self.ways = ways
        self.key = [[(p['lat'], p['lon']) for p in e['geometry']] for e in ways]
        self.ends = collections.defaultdict(list)
        for i, k in enumerate(self.key):
            self.ends[k[0]].append(i)
            self.ends[k[-1]].append(i)
        self.near = Polygon([scene(*p) for p in AREA]).buffer(BEYOND)

    def open(self, i):
        return self.ways[i]['tags'].get('tunnel') in (None, 'no')

    def pts(self, i):
        return [scene(lon, lat) for lat, lon in self.key[i]]

    def chain(self, i):
        """The track through way i both ways, straight on at every switch, to TUNNEL m past a portal or BEYOND the
        area's edge: [(x, y)], and whether each piece between them is in the open."""
        P, O, used = self.pts(i), [self.open(i)] * (len(self.key[i]) - 1), {i}
        for _ in range(2):                         # forward, then turned round and forward again
            node, under = self.key[i][-1] if _ == 0 else self.key[i][0], 0
            while under < TUNNEL and self.near.contains(Point(P[-1])):
                d = np.subtract(P[-1], P[-2])
                best = None
                for j in self.ends[node]:
                    if j in used:
                        continue
                    q = self.pts(j) if self.key[j][0] == node else self.pts(j)[::-1]
                    e = np.subtract(q[1], q[0])
                    cos = float(d @ e / np.linalg.norm(d) / np.linalg.norm(e))
                    if cos > 0.8 and (best is None or cos > best[0]):
                        best = cos, j, q
                if not best:
                    break
                _c, j, q = best
                used.add(j)
                under = 0 if self.open(j) else under + LineString(q).length
                P += q[1:]
                O += [self.open(j)] * (len(q) - 1)
                node = self.key[j][-1] if self.key[j][0] == node else self.key[j][0]
            P, O = P[::-1], O[::-1]
        return P, O, used

    def way(self, name, ref, at):
        """The open way of a line's track that passes nearest to (lng, lat)."""
        p = Point(scene(*at))
        return min((i for i, e in enumerate(self.ways) if self.open(i) and e['tags'].get('name', '').startswith(name) and e['tags'].get('railway:track_ref') == ref),
                   key=lambda i: LineString(self.pts(i)).distance(p))


def cut(P, O):
    """A track as sections STEP apart: points, the unit normal to the right at each, and which are in the open. Ends trimmed to
    TUNNEL past the last portal."""
    line, along = LineString(P), np.cumsum([0] + [math.dist(a, b) for a, b in zip(P, P[1:])])
    opened = [(along[i], along[i + 1]) for i, o in enumerate(O) if o]
    s0, s1 = max(0, opened[0][0] - TUNNEL), min(line.length, opened[-1][1] + TUNNEL)
    s = np.arange(s0, s1, STEP)
    pts = np.array([line.interpolate(x).coords[0] for x in s]).round(1)
    # smoothed a little: OSM's corners are sharper than any train could take
    for _ in range(2):
        pts[1:-1] = (pts[:-2] + 2 * pts[1:-1] + pts[2:]) / 4
    pts = pts.round(1)
    return pts, normals(pts), np.array([any(a - 1 <= x <= b + 1 for a, b in opened) for x in s])


def normals(pts):                                  # subway.js works them out the same way
    d = np.empty_like(pts)
    d[1:-1], d[0], d[-1] = pts[2:] - pts[:-2], pts[1] - pts[0], pts[-1] - pts[-2]
    d /= np.linalg.norm(d, axis=1)[:, None]
    return np.column_stack([d[:, 1], -d[:, 0]])


def offsets(pts, nrm, P):
    """How far to the right of each section another track crosses it, or NONE."""
    line, out = LineString(P), []
    for p, n in zip(pts, nrm):
        hit = shapely.get_parts(line.intersection(LineString([p - n * WIDE, p + n * WIDE])))
        d = [float((np.array(h.coords[0]) - p) @ n) for h in hit if not h.is_empty]
        out.append(min(d, key=abs) if d else NONE)
    return np.array(out)


# ------------------------------------------------------------------ heights
def profile(g, tunnel, fixed, level):
    """Rails for sections STEP apart over ground g. fixed: heights already settled (on a bridge), or None. level: straight from
    portal to portal, as over a valley the street drops into. The street is cleared by RISE except within reach of a portal."""
    n = len(g)
    mouths = [i for i in range(1, n - 1) if tunnel[i] and (not tunnel[i - 1] or not tunnel[i + 1])]
    pins = dict([(i, g[i] - DEEP) for i in mouths] + [(i, z) for i, z in enumerate(fixed) if z is not None])
    z = np.array([pins.get(i, 0.0) for i in range(n)])
    free = [i for i in range(n) if i not in pins and not tunnel[i]]
    for run in np.split(free, np.flatnonzero(np.diff(free) > 1) + 1) if free else []:
        ends = [i for i in (run[0] - 1, run[-1] + 1) if i in pins]
        want = [] if level else [j for j in run if all(g[j] + RISE - z[i] <= GRADE * STEP * abs(i - j) for i in ends)]
        for i in run:
            if want:
                h = max(g[j] + RISE - DIP * STEP * abs(i - j) for j in want)
                z[i] = min([h] + [z[e] + GRADE * STEP * abs(i - e) for e in ends])
            else:
                z[i] = np.interp(i, ends, z[ends])
    under = [i for i in range(n) if tunnel[i]]                                 # on down past the mouth, and well under the street
    for i in under:
        m = min(mouths, key=lambda j: abs(j - i))
        by = next((z[j] for j in (m - 1, m + 1) if fixed[j] is not None), z[m])
        z[i] = min(by - min(0.03 * STEP * abs(i - m), 3), g[i] - DEEP - 0.02 * STEP * abs(i - m) + (by - z[m]))
    for _ in range(18):                                                        # eased into the changes of grade, over ~60 m
        e = z.copy()
        e[1:-1] = (z[:-2] + 2 * z[1:-1] + z[2:]) / 4
        for i, pz in enumerate(fixed):
            if pz is not None:
                e[i] = pz
        z = e
    return z


def upper(T, Q, used, pts):
    """OSM's layer for a track at each section."""
    ways = [i for i in used if T.open(i)]
    tree = shapely.STRtree([LineString(T.pts(i)) for i in ways])
    return np.array([int(T.ways[ways[k]]['tags'].get('layer', 0)) for k in tree.nearest([Point(p) for p in pts])])


def lifts(rows, layers):
    """How far above z each track runs: a storey for one of the outer two where they're one over the other (Queensboro Plaza),
    eased down to the other's level either side. The one OSM has on the higher layer goes up."""
    ups, (a, b) = [np.zeros(len(r)) for r in rows], (rows[0], rows[-1])
    over = np.flatnonzero((np.abs(a - b) < 2.5) & (a != NONE) & (b != NONE))
    if len(over) * STEP >= 100:                                                 # not just a switch
        i = np.arange(len(a))
        t = np.clip(1 - np.maximum(np.maximum(over[0] - i, i - over[-1]), 0) * STEP / 220, 0, 1)
        ups[0 if layers[0][over].sum() > layers[-1][over].sum() else -1] = LEVEL * t * t * (3 - 2 * t)
    return ups


def apart(rows, ups, least):
    """Room for two trains to pass, where OSM's lines are nearer than that: each moved off its neighbour, away from the first track (at 0)."""
    ref = next(k for k, r in enumerate(rows) if np.abs(r[r != NONE]).max() < 1)
    for k in [*range(ref + 1, len(rows)), *range(ref - 1, -1, -1)]:
        side = 1 if k > ref else -1
        for j in range(ref, k, side):
            both = (rows[k] != NONE) & (rows[j] != NONE)
            room = rows[j] + side * least * (1 - np.abs(ups[k] - ups[j]) / LEVEL)
            rows[k][both] = side * np.maximum(side * rows[k], side * room)[both]


# ------------------------------------------------------------------ what holds them up
def lanes():
    """Where roads.json has cars driving and parking, as lines down the middle of each."""
    out = []
    for e in json.load(open(os.path.join(ROOT, 'roads.json')))['edges']:
        line = LineString(np.cumsum(np.array(e[16]).reshape(-1, 3), 0)[:, :2] / 10)
        out += [line.offset_curve(-o / 10) for o in e[9] + e[10] + e[11] if o is not None]
    return shapely.STRtree(out)


def bents(pts, nrm, z, g, kind, lo, hi, road, cars):
    """Pairs of columns every ~15 m, on the kerbs where there are any near, or between two lanes, and none in the middle of a crossing."""
    out, last = [], -99
    for i in range(1, len(pts) - 1):
        if kind[i] != 'V' or z[i] - g[i] < 3:
            continue
        gap, sides = (i - last) * STEP, []
        if gap < 15:
            continue
        for sign, edge in ((-1, -lo[i]), (1, hi[i])):
            in_road = lambda d: road.contains(Point(pts[i] + nrm[i] * sign * d))
            # from under the deck's edge outward to the first spot off the roadbed; in the road if there's none near
            spot = next((d for d in np.arange(edge + 0.6, edge + 6, 0.5) if not in_road(d - 0.4) and not in_road(d + 0.4)), None)
            d = spot if spot is not None else edge + 0.6
            clear = [c for c in np.arange(max(edge - 3, 1), edge + 6, 0.1) if not len(cars.query(Point(pts[i] + nrm[i] * sign * c), 'dwithin', 1.35))]
            sides.append((min(clear, key=lambda c: abs(c - d), default=d), spot is None))
        if (sides[0][1] or sides[1][1]) and gap < 30:                         # a crossing: span it if we can
            continue
        out += [i, round(-sides[0][0] * 10), round(sides[1][0] * 10)]
        last = i
    return out


def main():
    work = sys.argv[1]
    ground, T = Ground(work), Tracks(overpass(work))
    stations = json.load(open(curl(['https://data.ny.gov/resource/39hk-dx4f.json?$limit=600'], os.path.join(work, 'mta-stations.json'))))
    roads = json.load(open(os.path.join(work, 'i36f-5ih7.geojson')))          # cached by streets.py
    roads = roads if isinstance(roads, list) else roads['features']
    #        name, division, routes each way, line, track, a point on it, other lines' names at its stations, bridge, level
    WANT = [('Manhattan Valley', 'A', ['1'], 'IRT Broadway', '4', (-73.9584, 40.8155), 'Broadway - 7Av', None, True),
            ('Inwood', 'A', ['1'], 'IRT Broadway', '4', (-73.9188, 40.8646), 'Broadway - 7Av', None, False),
            ('Manhattan Bridge, south', 'B', ['N', 'Q'], 'BMT Brighton', '2', (-73.9905, 40.7070), None, 'manhattan', False),
            ('Manhattan Bridge, north', 'B', ['B', 'D'], 'BMT Brighton', '4', (-73.9905, 40.7070), None, 'manhattan', False),
            ('Williamsburg', 'B', ['J', 'M'], 'BMT Jamaica', '1', (-73.9721, 40.7136), 'Jamaica', 'williamsburg', False),
            ('Hunters Point', 'A', ['7'], 'IRT Flushing', '1', (-73.9453, 40.7470), 'Flushing', None, False),
            ('Astoria', 'B', ['N', 'W'], 'BMT Astoria', '1', (-73.9255, 40.7618), 'Astoria', None, False),
            ('Jerome Avenue', 'A', ['4'], 'IRT Jerome', '1', (-73.9258, 40.8280), 'Jerome Av', None, False)]
    out, cars = [], lanes()
    for name, div, routes, line, ref, at, st_line, bridge, level in WANT:
        P, O, _ = T.chain(T.way(line, ref, at))
        if (P[0][1], P[0][0]) > (P[-1][1], P[-1][0]):                          # all run from their south end
            P, O = P[::-1], O[::-1]
        pts, nrm, opened = cut(P, O)
        # the tracks beside it, straight through every switch
        box, rows, ids, seen = LineString(pts).buffer(WIDE), [], [], set()
        for i in range(len(T.ways)):
            if i in seen or not T.open(i) or not box.intersects(LineString(T.pts(i))):
                continue
            Q, _, used = T.chain(i)
            seen |= used
            if LineString(Q).intersection(box).length < 0.25 * STEP * len(pts):
                continue
            o = offsets(pts, nrm, Q)
            if (o != NONE).sum() > 20 and not any(np.abs((r - o)[(r != NONE) & (o != NONE)]).mean() < 1 for r in rows):
                rows.append(o)
                ids.append(upper(T, Q, used, pts))
        order = sorted(range(len(rows)), key=lambda k: float(np.median(rows[k][rows[k] != NONE])))
        if name.startswith('Manhattan Bridge'):                                # the two pairs share the bridge: each its own
            order = [k for k in order if abs(np.median(rows[k][rows[k] != NONE])) < 7]
        rows, ids = [rows[k] for k in order], [ids[k] for k in order]
        for r in rows:                                                         # OSM's little gaps, and its wobbles
            ok = np.flatnonzero(r != NONE)
            r[ok[0]:ok[-1] + 1] = np.interp(np.arange(ok[0], ok[-1] + 1), ok, r[ok])
            k = slice(ok[0] + 1, ok[-1])
            r[k] = (r[ok[0]:ok[-1] - 1] + 2 * r[k] + r[ok[0] + 2:ok[-1] + 1]) / 4
        for r in rows[1:-1]:                                                   # a spare track ends where it joins another
            r[np.min([np.abs(r - q) for q in (rows[0], rows[-1])], axis=0) < 1.5] = NONE
        up = lifts(rows, ids)
        apart(rows, up, 3.6 if div == 'A' else 3.9)
        lo = np.array([min(r[i] for r in rows if r[i] != NONE) for i in range(len(pts))]) - 2.2
        hi = np.array([max(r[i] for r in rows if r[i] != NONE) for i in range(len(pts))]) + 2.2
        wet = np.array([ground.water.contains(Point(p)) for p in pts])
        across = np.array([[ground(p + n * d) for d in (a, (a + b) / 2, b)] for p, n, a, b in zip(pts, nrm, lo, hi)])
        g = np.where(opened, across[:, 1], across.max(axis=1))
        on = [deck(bridge, p) if bridge else None for p in pts]
        fixed = [d[1] if d else None for d in on]
        # past the bridge's portals the street decides again
        fixed = [None if z is not None and z < h - DEEP else z for z, h in zip(fixed, g)]
        tunnel = ~opened if not bridge == 'manhattan' else np.array([f is None for f in fixed])
        z = profile(g, tunnel, fixed, level)
        g = np.where(z - across.max(axis=1) < 1.5, across.max(axis=1), g)      # where it runs into a slope, what has to be cut away
        base = np.array([d[2] if d and d[0] in 'DV' and z[i] > d[2] else h for i, (d, h) in enumerate(zip(on, g))])
        kind = ''.join(d[0] if d and fixed[i] is not None and not (d[0] == 'H' and h < 1) else 'T' if h < -DEEP - 0.01 else 'C' if h < 1 else 'R' if h < 3.6 else 'W' if wet[i] else 'V'
                       for i, (d, h) in enumerate(zip(on, z - base)))
        kind = ''.join('C' if k in 'RVW' and 'C' in kind[max(i - 1, 0):i + 2] else k for i, k in enumerate(kind))   # and a section to spare: the ground drawn is coarser
        road = shapely.union_all([p for p in (shapely.transform(shape(f['geometry']), lambda a: np.array([scene(*q) for q in a])) for f in roads
                                              if box.bounds and near(f, pts)) if p.intersects(box)])
        shapely.prepare(road)
        L = LineString(pts)
        halts = [[s['stop_name'], round(L.project(Point(q)))] for s in stations if s['line'] == st_line and s['structure'] != 'Subway'
                 for q in [scene(float(s['gtfs_longitude']), float(s['gtfs_latitude']))] if L.distance(Point(q)) < 60 and 100 < L.project(Point(q)) < L.length - 100] if st_line else []
        halts.sort(key=lambda h: h[1])
        delta = lambda a: [int(a[0]), *(int(v) for v in np.diff(a))]
        dm = lambda a: np.round(np.asarray(a) * 10).astype(int)
        q = dm(pts)
        out.append({'name': name, 'div': div, 'routes': routes, 'xy': [int(v) for v in np.vstack([q[:1], np.diff(q, axis=0)]).ravel()],
                    'z': delta(dm(z)), 'g': delta(dm(base)), 'kind': kind,
                    'tracks': [{'d': 1 if r is rows[-1] else -1 if r is rows[0] else 0, 'o': delta(np.where(r == NONE, NONE, dm(r))), **({'up': delta(dm(u))} if u.any() else {})}
                               for r, u in zip(rows, up)],
                    'bents': bents(pts, nrm, z, base, kind, lo, hi, road, cars), 'stations': halts})
        slope = np.abs(np.diff(z)) / STEP
        print(f"{name}: {len(pts) * STEP} m, {len(rows)} tracks, steepest {slope[[k not in 'BDHT' for k in kind[1:]]].max():.3f}, highest {(z - base).max():.1f} m, "
              f"{len(out[-1]['bents']) // 3} bents, {', '.join(h[0] for h in halts)}\n  "
              + ' '.join(f'{k}{len(list(v))}' for k, v in itertools.groupby(kind)), flush=True)
    path = os.path.join(ROOT, 'subway.json')
    json.dump({'step': STEP, 'stretches': out}, open(path, 'w'), separators=(',', ':'), ensure_ascii=False)
    print(os.path.getsize(path) // 1024, 'KB')


# whether a roadbed's first corner is near enough to be worth reading the rest of it
def near(f, pts):
    c = f['geometry']['coordinates'][0][0]
    x, y = scene(*c[0][:2]) if isinstance(c[0], list) else scene(*c[:2])
    return np.min(np.abs(pts[:, 0] - x) + np.abs(pts[:, 1] - y)) < 900


if __name__ == '__main__':
    main()
