"""Build the street surface tiles for nyc.html: roadbeds, sidewalks, medians, plazas and painted markings.

  python3 -I scripts/streets.py <workdir>     # needs shapely and mapbox-vector-tile; caches ~270 MB in <workdir>

Writes streets/<z>/<x>/<y>.pbf (Mapbox vector tiles, z13-z16) over the AREA polygon of scripts/tiles.py.

Sources:
  NYC Planimetric Database: Roadbed (i36f-5ih7), Sidewalk (52n9-sdep), Median (ees7-4ufv),
      Public Plazas (ue2e-9jm2), Parking Lot (7cgt-uhhz), Open Space (Parks) (y6ja-fw4f)
  OpenStreetMap (Overpass): marked crossings (footway=crossing) and two-way roads for centre lines

One layer per tile, 'street', one dissolved (multi)polygon or multiline per kind, so adjacent polygons
leave no antialiasing seams:
  road      asphalt: roadbed, intersections, shoulders, driveways
  lot       parking lots (asphalt, older)
  walk      concrete sidewalks
  path      paths inside parks (asphalt in NYC parks)
  plaza     public plazas (pavers)
  island    raised medians, traffic islands and barriers (concrete)
  verge     grass medians and Greenstreets planting
  hatch     painted medians (white hatching on asphalt)
  zebra     crosswalks, clipped to the roadbed; m = zebra | ladder | lines (OSM crossing:markings), drawn as bars
  centre    double yellow centre lines of two-way roads, cut at intersections and crossings
"""
import json, math, multiprocessing, os, shutil, subprocess, sys, urllib.parse
from concurrent.futures import ProcessPoolExecutor
import mapbox_vector_tile, numpy as np, shapely
from shapely import box, intersection, line_merge, make_valid, set_precision, simplify, unary_union, STRtree
from shapely.geometry import LineString, shape

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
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
M = 1 / (40075016.686 * math.cos(math.radians(40.78)))      # one metre in world units (0..1 Web Mercator) here


def merc(xy):
    """lng/lat array -> Web Mercator world units, y down."""
    x = (xy[:, 0] + 180) / 360
    y = (1 - np.log(np.tan(np.pi / 4 + np.radians(xy[:, 1]) / 2)) / np.pi) / 2
    return np.column_stack([x, y])


MARKED = {'zebra', 'ladder', 'lines', 'dashes', 'yes', 'marked', 'ladder:skewed', 'ladder:paired'}
TWO_WAY = {'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential'}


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
        if f['properties'].get('sub_code') == '350000':     # roadbed between intersections: where centre lines run
            add('midblock', shape(f['geometry']))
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

    roads = overpass(work, 'roads', 'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street)$"];')
    crossings = overpass(work, 'crossings', 'way["footway"="crossing"];')
    def line(e):
        return LineString([(p['lon'], p['lat']) for p in e['geometry']])
    for e in crossings:
        t = e['tags']
        m = t.get('crossing:markings') or ('zebra' if t.get('crossing') in (None, 'marked', 'zebra', 'uncontrolled', 'traffic_signals') else 'no')
        if m in MARKED and len(e['geometry']) > 1:
            add('lines' if m in ('lines', 'dashes') else 'ladder' if m.startswith('ladder') else 'zebra', line(e))
    for e in roads:
        t = e['tags']
        if (t['highway'] in TWO_WAY and t.get('oneway', 'no') in ('no', 'false', '0') and t.get('junction') != 'roundabout'
                and 'tunnel' not in t and t.get('area') != 'yes' and len(e['geometry']) > 1):
            add('centre', line(e))

    return {k: shapely.transform(make_valid(np.array(v, dtype=object)), merc) for k, v in out.items()}


DATA = {}
TREES = {}
POLYS = ['lot', 'plaza', 'walk', 'path', 'road', 'hatch', 'island', 'verge']
TOL = {13: 4, 14: 4, 15: 2, 16: 1}                         # simplification, in tile units (a tile is 4096 across)


def clip(kind, b):
    idx = TREES[kind].query(b) if kind in TREES else []
    return intersection(DATA[kind][idx], b) if len(idx) else np.array([])


def tile(args):
    z, x, y = args
    size = 1 / 2 ** z
    pad = size * BUFFER / EXTENT
    x0, y0 = x * size, y * size
    b = box(x0 - pad, y0 - pad, x0 + size + pad, y0 + size + pad)
    tol, feats = TOL[z], []

    def emit(kind, g, **props):
        g = shapely.transform(g, lambda p: (p - (x0, y0)) / size * EXTENT)
        g = set_precision(simplify(g, tol), 1)
        if g.is_empty:
            return
        # drop crumbs: polygons under ~2 px square and lines under ~half a pixel at the tile's own zoom
        parts = [p for p in shapely.get_parts(g) if (p.area > 16 * tol * tol if p.geom_type == 'Polygon' else p.length > 4 * tol)]
        if parts:
            feats.append({'geometry': unary_union(parts) if len(parts) > 1 else parts[0], 'properties': {'kind': kind, **props}})

    road = None
    for kind in POLYS:
        parts = clip(kind, b)
        if len(parts):
            g = unary_union(parts)
            emit(kind, g)
            if kind == 'road':
                road = g
    if road is not None and z >= 15:
        cross = []
        for kind in ('zebra', 'ladder', 'lines'):
            parts = clip(kind, b)
            if len(parts):
                g = intersection(unary_union(parts), road)
                cross.append(g)
                emit('zebra', g, m=kind)
        mid = clip('midblock', b)
        centre = clip('centre', b)
        if z == 16 and len(mid) and len(centre):
            g = intersection(unary_union(centre), unary_union(mid))
            if cross:                                       # stop at the stop bar, ~1 m short of the crosswalk
                g = g.difference(unary_union(cross).buffer(3.5 * M, cap_style='flat'))
            emit('centre', line_merge(g) if g.geom_type == 'MultiLineString' else g)
    if not feats:
        return 0
    data = mapbox_vector_tile.encode([{'name': 'street', 'features': feats}],
                                     default_options={'y_coord_down': True, 'extents': EXTENT})
    path = os.path.join(ROOT, 'streets', str(z), str(x), f'{y}.pbf')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, 'wb').write(data)
    return len(data)


def main():
    work = sys.argv[1]
    os.makedirs(work, exist_ok=True)
    DATA.update(load(work))
    for k, v in DATA.items():
        TREES[k] = STRtree(v)
        print(f'{k}: {len(v)}', flush=True)
    xs, ys = zip(*merc(np.array(AREA)))
    jobs = []
    for z in ZOOMS:
        n = 2 ** z
        jobs += [(z, x, y) for x in range(int(min(xs) * n), int(max(xs) * n) + 1)
                 for y in range(int(min(ys) * n), int(max(ys) * n) + 1)]
    shutil.rmtree(os.path.join(ROOT, 'streets'), ignore_errors=True)
    # fork, so workers share DATA instead of reloading it
    with ProcessPoolExecutor(mp_context=multiprocessing.get_context('fork')) as pool:
        sizes = list(pool.map(tile, jobs, chunksize=4))
    for z in ZOOMS:
        s = [n for (tz, _, _), n in zip(jobs, sizes) if tz == z and n]
        print(f'z{z}: {len(s)} tiles, {sum(s) / 1e6:.1f} MB', flush=True)
    print(f'total {sum(sizes) / 1e6:.1f} MB')
    # smoke check: Times Square's z16 tile has roadbed, sidewalk and crosswalks
    d = mapbox_vector_tile.decode(open(os.path.join(ROOT, 'streets/16/19299/24629.pbf'), 'rb').read())
    assert {'road', 'walk', 'zebra'} <= {f['properties']['kind'] for f in d['street']['features']}


if __name__ == '__main__':
    main()
