"""Build roads.json: the street network that traffic, signals and work zones run on (roads.js), and whose lanes streets.py paints.

  python3 scripts/roads.py <workdir>     # shares <workdir>, and its downloads, with streets.py; needs shapely and Pillow

Sources:
  OpenStreetMap (Overpass): centre lines, class, one-way, lanes, bus and bike lanes, marked crossings, traffic signals
  NYC Planimetric Database: Roadbed (i36f-5ih7) and Median (ees7-4ufv), for where the kerbs really are
  NYC DOT: Street Closures due to Construction Activities by Block (i6b5-j7bu) and Street Construction Permits (tqtj-sjs8),
      a snapshot, for where the cones and Con Edison's steam stacks stand
  AWS Terrarium elevation (z15), the tiles the ground is draped over

Units are metres from ORIGIN, x east and y north, as in city.js, written as whole decimetres. An edge is a street between
two junctions; offsets across it are metres to the right of its line, going a -> b. One-way streets always run a -> b.
"""
import json, math, multiprocessing, os, re, sys, urllib.parse
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np, shapely
from PIL import Image
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import substring
from streets import AREA, MARKED, ROOT, curl, overpass, soda

ORIGIN = (-73.965, 40.782)                                 # = city-map.js
S = 1 / (2 * math.pi * 6371008.8 * math.cos(math.radians(ORIGIN[1])))   # mercator units per metre, as sceneOf in city.js
CLASS = {'motorway': 0, 'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 3}   # anything else: 4
WIDTH = [11, 16, 13, 11, 9]                                # kerb to kerb where the survey can't say, by class
LANE, PARK, BIKE = 2.9, 2.3, 1.8                           # the narrowest travel lane; a parking lane; a bike lane
WAVE = 11                                                  # m/s: signals along an avenue turn green one after another at 25 mph


def mercator(lng, lat):
    return (lng + 180) / 360, (1 - np.log(np.tan(np.pi / 4 + np.radians(lat) / 2)) / np.pi) / 2


OX, OY = mercator(*ORIGIN)


def metres(p):
    """[[lng, lat]...] -> [[x, y]...]"""
    x, y = mercator(p[:, 0], p[:, 1])
    return np.column_stack([(x - OX) / S, (OY - y) / S])


def geoms(feats):
    return shapely.transform(shapely.make_valid(np.array([shape(f['geometry']) for f in feats], dtype=object)), metres)


# ------------------------------------------------------------------ elevation
class Ground:
    def __init__(self, work):
        self.dir, self.tiles = os.path.join(work, 'terrarium'), {}
        os.makedirs(self.dir, exist_ok=True)

    def tile(self, k):
        path = os.path.join(self.dir, f'15-{k[0]}-{k[1]}.png')
        if not os.path.exists(path):
            open(path, 'wb').write(curl(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/15/{k[0]}/{k[1]}.png'))
        r, g, b = np.moveaxis(np.asarray(Image.open(path).convert('RGB'), float), 2, 0)
        return np.maximum(r * 256 + g + b / 256 - 32768, 0)       # terrain.js lays everything below the sea at 0

    def __call__(self, p):
        """Heights at [[x, y]...]: bilinear within each tile, exactly as city-worker.js samples them."""
        gx, gy = (OX + p[:, 0] * S) * 2 ** 15, (OY - p[:, 1] * S) * 2 ** 15
        tx, ty = gx.astype(int), gy.astype(int)
        need = sorted(set(zip(tx.tolist(), ty.tolist())) - set(self.tiles))
        with ThreadPoolExecutor(16) as pool:
            self.tiles.update(zip(need, pool.map(self.tile, need)))
        out = np.empty(len(p))
        for k in set(zip(tx.tolist(), ty.tolist())):
            m, i = self.tiles[k], (tx == k[0]) & (ty == k[1])
            fx, fy = (np.clip((g[i] - t) * 256 - 0.5, 0, 254.999) for g, t in ((gx, k[0]), (gy, k[1])))
            x0, y0 = fx.astype(int), fy.astype(int)
            u, v = fx - x0, fy - y0
            out[i] = (m[y0, x0] * (1 - u) + m[y0, x0 + 1] * u) * (1 - v) + (m[y0 + 1, x0] * (1 - u) + m[y0 + 1, x0 + 1] * u) * v
        return out


# ------------------------------------------------------------------ network
def flip(tags):
    """The same street's tags, read from its other end."""
    swap = {'left': 'right', 'right': 'left', 'forward': 'backward', 'backward': 'forward'}
    return {':'.join(swap.get(w, w) for w in k.split(':')): v for k, v in tags.items()}


def network(work):
    """-> node positions [(x, y)...], edges [{ a, b, line, cls, one, tags }...]"""
    roads = overpass(work, 'roads', 'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)$"];')
    ways, seen = [], defaultdict(int)
    for e in roads:
        t = e['tags']
        shut = t.get('motor_vehicle', t.get('access')) == 'no' and t.get('bus') != 'yes' or t.get('motor_vehicle') == 'private'   # Central Park's drives, Fulton Mall
        if t.get('tunnel', 'no') != 'no' or t.get('area') == 'yes' or len(e['geometry']) < 2 or shut:
            continue
        cls, one = CLASS.get(t['highway'], 4), t.get('oneway', 'no')
        keys = [(p['lon'], p['lat']) for p in e['geometry']]
        if one == '-1':
            keys, t = keys[::-1], flip(t)
        one = one in ('yes', '-1', 'reversible') or t.get('junction') == 'roundabout' or t['highway'] == 'motorway'
        ways.append((keys, cls, one, t))
        for k in keys:
            seen[k] += 1
        seen[keys[0]] += 1; seen[keys[-1]] += 1              # an end is always a node

    area = Polygon(metres(np.array(AREA)))
    river = json.load(open(os.path.join(ROOT, 'river.json')))   # rings in z15 pixels from its origin tile, filled even-odd
    wet = Polygon()
    for r in river['rings']:
        q = (np.array(r, float).reshape(-1, 2) / 256 + river['origin']) / 2 ** 15
        wet = wet.symmetric_difference(shapely.make_valid(Polygon(np.column_stack([(q[:, 0] - OX) / S, (OY - q[:, 1]) / S]))))
    shapely.prepare(area); shapely.prepare(wet)

    edges = []
    for keys, cls, one, t in ways:
        cuts = [i for i, k in enumerate(keys) if seen[k] > 1]
        for i, j in zip(cuts, cuts[1:]):
            line = LineString(metres(np.array(keys[i:j + 1])))
            bridge = t.get('bridge', 'no') != 'no'
            # The ground is one surface, so nothing runs on a deck above it, and the river bridges have their own models.
            if line.length < 1 or not area.contains(line.interpolate(0.5, True)) or bridge and (cls == 0 or line.length > 60) \
                    or wet.intersects(line) and wet.intersection(line).length > 30:
                continue
            edges.append({'a': keys[i], 'b': keys[j], 'line': line, 'cls': cls, 'one': one, 'tags': t})

    # OSM splits a street wherever a tag changes; join the pieces back up at nodes where nothing else meets.
    ends = defaultdict(set)
    for i, e in enumerate(edges):
        ends[e['a']].add(i); ends[e['b']].add(i)
    for k, touching in list(ends.items()):
        if len(touching) != 2:
            continue
        i, j = touching
        A, B = edges[i], edges[j]
        if A['cls'] != B['cls'] or A['one'] != B['one'] or A['a'] == A['b'] or B['a'] == B['b']:
            continue
        def turned(e): return {**e, 'a': e['b'], 'b': e['a'], 'line': e['line'].reverse(), 'tags': flip(e['tags'])}
        if A['one']:
            if A['b'] != k: i, j, A, B = j, i, B, A
            if A['b'] != k or B['a'] != k: continue           # two one-ways meeting head on
        else:
            if A['b'] != k: A = turned(A)
            if B['a'] != k: B = turned(B)
        line = LineString(list(A['line'].coords) + list(B['line'].coords)[1:])
        edges[i] = {**A, 'b': B['b'], 'line': line, 'tags': (A if A['line'].length >= B['line'].length else B)['tags']}
        edges[j] = None
        ends[B['b']].discard(j); ends[B['b']].add(i)
        del ends[k]
    edges = [e for e in edges if e]
    ids = {k: n for n, k in enumerate(dict.fromkeys(k for e in edges for k in (e['a'], e['b'])))}
    for e in edges:
        e['a'], e['b'] = ids[e['a']], ids[e['b']]
    return metres(np.array(list(ids))), edges


# ------------------------------------------------------------------ kerbs
JOB = []


def job(k):
    return JOB[-1](k)


def fan(fn, items):
    """[fn(i) for i in items] on several cores; forked, so workers share the survey instead of reloading it."""
    JOB.append(fn)
    with ProcessPoolExecutor(6, mp_context=multiprocessing.get_context('fork')) as pool:
        return list(pool.map(job, items, chunksize=500))


def kerbs(work, edges):
    """Give each edge L and R, the metres from its line to the kerb on either side: the middle of measurements every
       ~12 m, each a line across the street cut by the surveyed roadbed, by medians, and halfway to a twin carriageway."""
    beds = geoms(soda(work, 'i36f-5ih7'))
    raised = [f for f in soda(work, 'ees7-4ufv') if f['properties'].get('sub_code') != '360010']   # which is only paint: the hatching beside a protected bike lane
    medians, refuge = geoms(raised), [f['properties'].get('sub_code') == '360080' for f in raised]  # islands at a crosswalk, a few metres long: the kerb is beyond them
    bed_tree, median_tree, edge_tree = STRtree(beds), STRtree(medians), STRtree([e['line'] for e in edges])
    own, mid, dirs = [], [], []
    for i, e in enumerate(edges):
        n = e['line'].length
        lo = min(12, n * 0.3)
        for s in np.linspace(lo, n - lo, int(min(max((n - 2 * lo) / 12, 1), 9))):
            p, q = (e['line'].interpolate(max(s - 1, 0)), e['line'].interpolate(min(s + 1, n)))
            d = np.array([q.x - p.x, q.y - p.y])
            own.append(i); mid.append(((p.x + q.x) / 2, (p.y + q.y) / 2)); dirs.append(d / np.hypot(*d))
    own, mid, dirs = np.array(own), np.array(mid), np.array(dirs)
    right, REACH = np.column_stack([dirs[:, 1], -dirs[:, 0]]), 28
    across = shapely.linestrings(np.stack([mid - right * REACH, mid + right * REACH], 1))
    where = defaultdict(list)
    for k, b in zip(*bed_tree.query(shapely.points(mid), 'intersects')):
        where[k].append(b)
    cut, isle = defaultdict(list), defaultdict(list)
    for k, m in zip(*median_tree.query(across, 'intersects')):
        (isle if refuge[m] else cut)[k].append(m)
    twins = defaultdict(list)
    for k, j in zip(*edge_tree.query(across, 'intersects')):
        if j != own[k]:
            twins[k].append(j)
    def measure(k):
        g = across[k].intersection(shapely.union_all([*beds[where[k]], *medians[isle[k]]]))   # (the roadbed has holes where they stand)
        if cut[k]:
            g = g.difference(shapely.union_all(medians[cut[k]]))
        # the piece of roadway this line is on, as distances to the right of it
        spans = [sorted(((np.array(q.coords)[[0, -1]] - mid[k]) @ right[k]).tolist()) for q in shapely.get_parts(g) if q.length > 0]
        spans = [(a, b) for a, b in spans if a < 0.5 and b > -0.5]
        if not spans:
            return np.nan, np.nan
        a, b = max(spans, key=lambda q: q[1] - q[0])
        for j in twins[k]:
            for q in shapely.get_parts(shapely.shortest_line(edges[j]['line'].intersection(across[k]), Point(mid[k]))):
                off = (np.array(q.coords[0]) - mid[k]) @ right[k]
                s = edges[j]['line'].project(Point(q.coords[0]))
                u, v = edges[j]['line'].interpolate(max(s - 1, 0)), edges[j]['line'].interpolate(s + 1)
                w = np.array([v.x - u.x, v.y - u.y])
                if abs(w @ dirs[k]) > 0.94 * np.hypot(*w) and abs(off) > 2:      # within 20 degrees: running alongside
                    a, b = (a, min(b, off / 2)) if off > 0 else (max(a, off / 2), b)
        return -a, b
    keys = sorted(where)
    L, R = np.full((2, len(own)), np.nan)
    L[keys], R[keys] = np.array(fan(measure, keys)).T
    for i, e in enumerate(edges):
        j = own == i
        l, r = (np.nanmedian(q[j]) if np.isfinite(q[j]).any() else np.nan for q in (L, R))
        if not (np.isfinite(l) and 4.5 <= l + r <= 40):
            l = r = WIDTH[e['cls']] / 2
        e['L'], e['R'] = float(l), float(r)
    return beds, medians, bed_tree, median_tree


def corners(survey, edges):
    """How far the kerb is on the right where each edge leaves a junction, at a and then (its other side) at b: where the signals
    stand. The street can be wider there than along the block."""
    beds, medians, bed_tree, median_tree = survey
    def measure(k):
        e, end = edges[k // 2], k % 2
        wide = e['L'] if end else e['R']
        s = max((e['s1'] if end else e['s0']) - 1.5, 2)
        s = max(e['line'].length - s, 0) if end else min(s, e['line'].length)
        p, q = e['line'].interpolate(max(s - 1, 0)), e['line'].interpolate(s + 1)
        d = np.array([q.x - p.x, q.y - p.y]); d = d / max(np.hypot(*d), 1e-6)
        out, mid = np.array([d[1], -d[0]]) * (-1 if end else 1), np.array([(p.x + q.x) / 2, (p.y + q.y) / 2])
        ray = LineString([mid, mid + out * (wide + 10)])
        road = ray.intersection(shapely.union_all([*beds[bed_tree.query(ray, 'intersects')], *medians[median_tree.query(ray, 'intersects')]]))
        piece = [g for g in shapely.get_parts(road) if g.length and g.distance(Point(mid)) < 1]
        far = max((np.hypot(*(np.array(g.coords[-1]) - mid)) for g in piece), default=wide)
        return far if wide < far < wide + 9.9 else wide      # no kerb in reach: this is looking down a side street
    keys = [2 * i + end for i, e in enumerate(edges) for end in (0, 1)]
    return fan(measure, keys)


def parking(survey, edges, shut):
    """Where along each kerb a parked car really fits: on the roadbed, clear of planted islands, kerbs built out, junctions and works."""
    beds, medians, bed_tree, median_tree = survey
    taken = {w[0]: w for w in shut}
    def spots(i):
        e, out = edges[i], [[], []]
        line, lo, hi = e['line'], e['s0'] + 3, e['line'].length - e['s1'] - 3
        if hi - lo < 6 or e['park'] == [None, None]: return out
        reach = line.buffer(max(e['L'], e['R']) + 1)
        bed = shapely.union_all(beds[bed_tree.query(reach)]).difference(shapely.union_all(medians[median_tree.query(reach)]))
        for k, o in enumerate(e['park']):
            if o is None: continue
            strip = line.offset_curve(-o).buffer(0.9, cap_style='flat')
            gaps = [[line.project(Point(c)) for c in shapely.get_coordinates(q)] for q in shapely.get_parts(strip.difference(bed)) if q.area > 0.4]
            gaps = [(min(g) - 1, max(g) + 1) for g in gaps]
            if i in taken and taken[i][1] == (1 if k else -1): gaps.append((taken[i][2] - 12, taken[i][3] + 4))
            a = lo
            for g, h in sorted(gaps) + [(hi, hi)]:
                if min(g, hi) - a > 5.5: out[k] += [round(a, 1), round(min(g, hi), 1)]
                a = max(a, h)
        return out
    for e, k in zip(edges, fan(spots, range(len(edges)))): e['kerb'] = k


def protect(edges):
    """The map calls a protected bike lane a plain one for a block here and there (6 Av, 8 Av, 1 Av). On a one-way street up to
    400 m of 'lane', with 'track' on the same side at both ends, is protected too, or it would swap places with the parked cars."""
    named = lambda e: e['tags'].get('name')
    ahead = {(e['a'], named(e)): i for i, e in enumerate(edges) if e['one'] and named(e)}
    for name in ('left', 'right'):
        kind = lambda e: e['tags'].get(f'cycleway:{name}') or e['tags'].get('cycleway:both') or (e['tags'].get('cycleway') if name == 'right' else None)
        for e in edges:
            if not e['one'] or kind(e) != 'track': continue
            run, far, k = [], 0, ahead.get((e['b'], named(e)))
            while k is not None and kind(edges[k]) == 'lane' and far < 400:
                run.append(k); far += edges[k]['line'].length; k = ahead.get((edges[k]['b'], named(e)))
            if k is not None and kind(edges[k]) == 'track':
                for j in run: edges[j]['tags'] = {**edges[j]['tags'], f'cycleway:{name}': 'track'}


def lanes(e):
    """Lay the street out from kerb to kerb: parking, bike lane, bus lane, travel lanes. Both markings and cars follow it."""
    t, cls, one = e['tags'], e['cls'], e['one']
    def tag(name, side): return t.get(f'{name}:{side}') or t.get(f'{name}:both') or (t.get(name) if side == 'right' or not one else None)
    def num(v):
        try: return int(float(v))
        except (TypeError, ValueError): return 0
    e['park'], e['bike'] = [None, None], []

    def side(name, width):
        """What lines the kerb on one side of a half (or whole) street `width` wide -> metres it takes up."""
        sign, kerb, used = (1, e['R'], 0) if name == 'right' else (-1, e['L'], 0)
        bike, parked = tag('cycleway', name), t.get(f'parking:{name}') or t.get('parking:both')
        bike = bike if bike in ('lane', 'track') and width > 6.2 else None
        if bike == 'track':                                  # New York's protected lanes run between the kerb and the parked cars
            e['bike'].append(sign * (kerb - 1.1)); used += 2.9
        if cls and parked != 'no' and width - used > (6 if parked else 6.4):
            e['park'][name == 'right'] = sign * (kerb - used - PARK / 2 - 0.1); used += PARK + 0.1
        if bike == 'lane' and width - used > BIKE + LANE:
            e['bike'].append(sign * (kerb - used - BIKE / 2 - 0.1)); used += BIKE + 0.2
        return used

    def spread(lo, hi, cap):
        """Travel lanes between two offsets, evenly."""
        w = hi - lo
        n = max(1, int(w / LANE))
        n = min(n, cap or max(1, round(w / 3.3)))
        if cls == 4 and w < 6.4: n = 1
        step = min(w / n, 3.7)
        return [round((lo + hi) / 2 + (i - (n - 1) / 2) * step, 2) for i in range(n)]

    W = e['L'] + e['R']
    if one:
        left = side('left', W / 2 + 1.4) if W > 7.4 else 0
        right = side('right', W - left)
        e['f'], e['back'] = spread(left - e['L'], e['R'] - right, num(t.get('lanes'))), []
    else:
        mid, cap = (e['R'] - e['L']) / 2, num(t.get('lanes')) // 2
        left, right = side('left', W / 2 + 1.4), side('right', W / 2 + 1.4)
        e['f'], e['back'] = spread(mid + 0.2, e['R'] - right, num(t.get('lanes:forward')) or cap), spread(left - e['L'], mid - 0.2, num(t.get('lanes:backward')) or cap)
    bus = num(t.get('lanes:bus')) or 'designated' in t.get('bus:lanes', '') or t.get('busway:right') == 'lane' or t.get('busway') == 'lane'
    e['bus'] = bool(bus) and len(e['f']) > 1


# ------------------------------------------------------------------ junctions
def heading(e, end):
    """The way an edge points at one of its ends, a -> b."""
    line, n = e['line'], e['line'].length
    p, q = (line.interpolate(0), line.interpolate(min(15, n))) if end == 'a' else (line.interpolate(max(n - 15, 0)), line.interpolate(n))
    d = np.array([q.x - p.x, q.y - p.y])
    return d / max(np.hypot(*d), 1e-6)


def junctions(work, nodes, edges):
    """Stop bars, and signals: which junctions have them, when each cycle starts, and which of its two halves each approach goes in."""
    crossings = overpass(work, 'crossings', 'way["footway"="crossing"];')
    walks = [LineString(metres(np.array([(p['lon'], p['lat']) for p in c['geometry']]))) for c in crossings if len(c['geometry']) > 1
             and (c['tags'].get('crossing:markings') or ('zebra' if c['tags'].get('crossing') in (None, 'marked', 'zebra', 'uncontrolled', 'traffic_signals') else 'no')) in MARKED]
    walk_tree = STRtree(walks)
    touching = defaultdict(list)
    for i, e in enumerate(edges):
        touching[e['a']].append((i, 'a')); touching[e['b']].append((i, 'b'))
    for i, e in enumerate(edges):
        n = e['line'].length
        for end, key in (('a', 's0'), ('b', 's1')):
            others = [(j, x) for j, x in touching[e[end]] if j != i]
            if len(others) < 2:                              # a street carrying on, or a dead end: nowhere to stop
                e[key] = 0
                continue
            reach = substring(e['line'], 0, min(45, n * 0.45)) if end == 'a' else substring(e['line'], n, max(n - 45, n * 0.55))
            hits = [reach.project(q) for j in walk_tree.query(reach, 'intersects') for q in shapely.get_parts(reach.intersection(walks[j]).centroid)]
            hits = [h for h in hits if h > 3]
            if hits:
                e[key] = min(hits) + 3.5                     # 1.5 m short of a 4 m crosswalk
            else:
                h, wide = heading(e, end), [0]
                for j, x in others:
                    o = heading(edges[j], x)
                    if abs(h @ o) < 0.7: wide.append(max(edges[j]['L'], edges[j]['R']) / math.sqrt(1 - (h @ o) ** 2))
                e[key] = max(wide) + 2.5
            e[key] = min(e[key], n * 0.45)

    signals = overpass(work, 'signals', 'node["highway"="traffic_signals"];')
    lamps = STRtree(shapely.points(metres(np.array([(s['lon'], s['lat']) for s in signals]))))
    busy = [i for i in range(len(nodes)) if len(touching[i]) >= 3 and any(edges[j]['cls'] for j, _ in touching[i])]
    lit = {busy[k] for k in np.unique(lamps.query(shapely.points(nodes[busy]), 'dwithin', distance=28)[0])}

    # Twin carriageways meet a cross street at two or more nodes a few metres apart: one junction, one signal.
    root = {i: i for i in lit}
    def find(i):
        while root[i] != i: root[i] = i = root[root[i]]
        return i
    for e in edges:
        if e['a'] in lit and e['b'] in lit and e['line'].length < 36:
            root[find(e['a'])] = find(e['b'])
    groups = defaultdict(list)
    for i in lit: groups[find(i)].append(i)
    offset = {}
    for e in edges: e['pa'] = e['pb'] = -1
    for members in groups.values():
        arms = [(j, x) for i in members for j, x in touching[i] if not (edges[j]['a'] in members and edges[j]['b'] in members)]
        if not arms: continue
        j, x = min(arms, key=lambda q: (edges[q[0]]['cls'], -(edges[q[0]]['L'] + edges[q[0]]['R']), q[0]))   # the bigger street leads
        main = heading(edges[j], x)
        # one bearing for all of an avenue, so its lights line up: the grid's 29 degrees if it's near that
        deg = math.degrees(math.atan2(main[0], main[1]))
        near = min((29, 119, 209, 299, -61, -151), key=lambda g: abs((deg - g + 180) % 360 - 180))
        deg = math.radians(near if abs((deg - near + 180) % 360 - 180) < 20 else round(deg / 15) * 15)
        c = nodes[members].mean(0)
        start = (c[0] * math.sin(deg) + c[1] * math.cos(deg)) / WAVE
        for i in members: offset[i] = round(start % 90, 1)
        for e in {j for i in members for j, _ in touching[i]} - {j for j, _ in arms}:
            edges[e].update(inner=1, s0=0, s1=0, park=[None, None], bike=[])
        for j, x in arms:
            group = 0 if abs(heading(edges[j], x) @ main) > 0.707 else 1
            if edges[j]['back' if x == 'a' else 'f']: edges[j]['pa' if x == 'a' else 'pb'] = group
    return offset


def saved(work, name, dataset, **query):
    path = os.path.join(work, f'{name}.json')
    if not os.path.exists(path):
        q = urllib.parse.urlencode({f'${k}': v for k, v in {**query, 'limit': 20000}.items()})
        data = curl(f'https://data.cityofnewyork.us/resource/{dataset}.json?{q}')
        open(path, 'wb').write(data)
    return json.load(open(path))


def plain(name):
    """A street's name the way both the city and OpenStreetMap can be made to write it: 'EAST   59 STREET', 'East 59th Street' -> EAST 59 STREET."""
    n = re.sub(r'(\d+)(ST|ND|RD|TH)\b', r'\1', re.sub(r'\s+', ' ', name.upper().strip()))
    return {'AVENUE OF THE AMERICAS': '6 AVENUE', 'ADAM CLAYTON POWELL JR BOULEVARD': 'ADAM CLAYTON POWELL JR. BOULEVARD'}.get(n, n)


def works(work, edges):
    """Real works in the roadway, each on the block it names: [edge, side, from, to, closed lane or -1, a steam stack?]."""
    sites = {}                                               # edge -> steam stack?
    tree = STRtree([e['line'] for e in edges])
    for c in saved(work, 'closures', 'i6b5-j7bu', select='segmentid,onstreetname,purpose,the_geom'):
        if any(w in c.get('purpose', '') for w in ('SIDEWALK', 'PEDESTRIAN', 'SIGNS')) or 'the_geom' not in c:
            continue
        line = max(shapely.get_parts(shapely.transform(shape(c['the_geom']), metres)), key=lambda q: q.length)
        p, d = line.interpolate(0.5, True), np.subtract(line.coords[-1], line.coords[0])
        near = [i for i in tree.query(p, 'dwithin', distance=14) if abs(heading(edges[i], 'a') @ d) > 0.9 * np.hypot(*d)]
        if near: sites.setdefault(int(min(near, key=lambda i: edges[i]['line'].distance(p))), 0)
    closed = len(sites)

    # The permits only name their block: the street it's on, and the two that cross it at either end.
    blocks, names = defaultdict(list), defaultdict(set)
    for e in edges:
        for k in 'ab': names[e[k]].add(plain(e['tags'].get('name', '')))
    for i, e in enumerate(edges):
        for u in names[e['a']]:
            for v in names[e['b']]: blocks[plain(e['tags'].get('name', '')), frozenset((u, v))].append(i)
    today = "issuedworkstartdate <= '2026-12-20' and issuedworkenddate >= '2026-12-20'"      # a day's snapshot: move it on to refresh
    kinds = "'PLACE STEAM STACKS','OCCUPANCY OF ROADWAY AS STIPULATED','D.D.C. CONTRACTOR MAJOR RECONSTRUCTION','CONSTRUCT OR ALTER MANHOLE &/OR CASTING'"
    permits = saved(work, 'permits', 'tqtj-sjs8', select='permittypedesc,onstreetname,fromstreetname,tostreetname',
                    where=f"boroughname='MANHATTAN' and permitstatusid='006' and {today} and permittypedesc in ({kinds})")
    found = 0
    for c in permits:
        at = blocks.get((plain(c.get('onstreetname', '')), frozenset(plain(c.get(k, '')) for k in ('fromstreetname', 'tostreetname'))))
        if not at: continue
        found += 1
        i, stack = at[0], c['permittypedesc'] == 'PLACE STEAM STACKS'
        sites[i] = max(sites.get(i, 0), int(stack))
    print(f'works: {closed} closed blocks, {found} of {len(permits)} permits placed, {sum(sites.values())} steam stacks', flush=True)

    out = []
    for i, stack in sorted(sites.items()):
        e = edges[i]
        lo, hi, h = e['s0'] + 10, e['line'].length - e['s1'] - 14, (i * 2654435761 % 2 ** 32) / 2 ** 32
        if hi - lo < 14 or e.get('inner') or not e['cls']: continue
        side = -1 if e['one'] and h < 0.4 else 1
        room = e['park'][side > 0] is not None
        n = min(hi - lo, 14 + 6 * (h * 7 % 1) if stack else 20 + 25 * (h * 7 % 1))
        start = lo + (hi - lo - n) * (h * 13 % 1)
        lane = (len(e['f']) - 1 if side > 0 else 0) if len(e['f']) > 1 and (h * 5 % 1 < 0.4 or not room) else -1
        if lane < 0 and not room: continue                   # nowhere to put it without shutting the street
        out.append([i, side, round(start, 1), round(start + n, 1), lane, stack])
    return out


def main():
    work = sys.argv[1]
    nodes, edges = network(work)
    print(f'{len(nodes)} nodes, {len(edges)} edges, {sum(e["line"].length for e in edges) / 1000:.0f} km', flush=True)
    survey = kerbs(work, edges)
    protect(edges)
    for e in edges: lanes(e)
    offset = junctions(work, nodes, edges)
    shut = works(work, edges)
    parking(survey, edges, shut)
    turns = corners(survey, edges)

    ground, flat = Ground(work), []
    for e in edges:                                          # no more than 0.25 m off, a point every 25 m to follow the hills
        line = shapely.segmentize(e['line'].simplify(0.25), 25)
        e['pts'] = np.array(line.coords)
        flat.append(e['pts'])
    z = ground(np.concatenate(flat + [nodes]))
    dm = lambda v: int(round(v * 10))
    rows, k = [], 0
    for e in edges:
        n = len(e['pts'])
        pts = np.rint(np.column_stack([e['pts'], z[k:k + n]]) * 10).astype(int)
        k += n
        pts[1:] -= pts[:-1].copy()                           # the first point, then steps
        rows.append([e['a'], e['b'], e['cls'], dm(e['L']), dm(e['R']), dm(e['s0']), dm(e['s1']), e['pa'], e['pb'], [dm(o) for o in e['f']], [dm(o) for o in e['back']],
                     [None if p is None else dm(p) for p in e['park']], int(e['bus']), [dm(o) for o in e['bike']], [[dm(v) for v in k] for k in e['kerb']], e.get('inner', 0), pts.ravel().tolist()])
    flatn = [v for (x, y), h, i in zip(nodes, z[k:], range(len(nodes))) for v in (dm(x), dm(y), dm(h), dm(offset[i]) if i in offset else -1)]
    path = os.path.join(ROOT, 'roads.json')
    text = json.dumps({'origin': ORIGIN, 'nodes': flatn, 'edges': rows, 'works': shut, 'corners': [dm(v) for v in turns]}, separators=(',', ':'))
    open(path, 'w').write(text)
    print(f'{len(offset)} signalled nodes, {len(shut)} work zones, {os.path.getsize(path) / 1e6:.2f} MB')

    # smoke check: 5th Avenue at the Flatiron runs one way downtown, kept to its surveyed width, with parked cars and a signal
    p = Point(metres(np.array([(-73.98905, 40.74175)]))[0])
    e = min((e for e in edges if e['cls'] < 4), key=lambda e: e['line'].distance(p))
    assert e['one'] and heading(e, 'a')[1] < 0 and 9 < e['L'] + e['R'] < 26 and max(e['pa'], e['pb']) >= 0, e
    assert all(-e['L'] < o < e['R'] for e in edges for o in e['f'] + e['back'] + e['bike']), 'a lane outside the kerbs'
    assert sum(1 for e in edges if any(b - a < 2.4 for a, b in zip(sorted(e['f'] + e['back']), sorted(e['f'] + e['back'])[1:]))) < 0.02 * len(edges), 'lanes on top of each other'


if __name__ == '__main__':
    main()
