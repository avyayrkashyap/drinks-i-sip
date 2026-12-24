"""Trace the tidal water round Manhattan for terrain.js, which lays it flat.

  python3 scripts/river.py     # needs shapely and mapbox-vector-tile; takes a few seconds

Writes river.json: rings of [x, y, x, y, ...] in zoom 15 elevation pixels (~3.6 m) from the corner of tile
ORIGIN, to be filled even-odd. The shoreline is OpenFreeMap's, the one city-map.js draws the water with, so
the two agree. Lakes and ponds are left out: they have heights of their own.
"""
import json, math, os, subprocess
from concurrent.futures import ThreadPoolExecutor
import mapbox_vector_tile, shapely
from shapely.affinity import affine_transform
from shapely.geometry import shape

W, S, E, N = -74.08, 40.64, -73.82, 40.93      # the map's AREA and what shows beyond it
TIDAL = {'ocean', 'river', 'dock'}


def curl(url):
    return subprocess.run(['curl', '-sfL', '--compressed', '--retry', '3', '--max-time', '60', url], check=True, capture_output=True).stdout


def tile(lng, lat, z=14):
    y = (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
    return int((lng + 180) / 360 * 2 ** z), int(y * 2 ** z)


def main():
    url = json.loads(curl('https://tiles.openfreemap.org/planet'))['tiles'][0]
    (x0, y0), (x1, y1) = tile(W, N), tile(E, S)

    def water(at):
        x, y = at
        layer = mapbox_vector_tile.decode(curl(url.format(z=14, x=x, y=y)), default_options={'y_coord_down': True}).get('water')
        if not layer:
            return []
        k, cell = 512 / layer['extent'], shapely.box(0, 0, layer['extent'], layer['extent'])
        return [affine_transform(shapely.intersection(shapely.make_valid(shape(f['geometry'])), cell), [k, 0, 0, k, (x - x0) * 512, (y - y0) * 512])
                for f in layer['features'] if f['properties'].get('class') in TIDAL]

    with ThreadPoolExecutor(8) as pool:
        found = [g for gs in pool.map(water, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]) for g in gs]
    # a pixel wider, over the seams between tiles and the bad heights that straddle the shore
    rivers = shapely.simplify(shapely.union_all(found).buffer(1), 0.7)
    rings = [r for p in shapely.get_parts(rivers) if p.area > 100 for r in [p.exterior, *p.interiors] if shapely.Polygon(r).area > 20]
    for lng, lat, wet in [(-73.9923, 40.7091, 1), (-73.9905, 40.7070, 1), (-74.02, 40.75, 1), (-73.9301, 40.8423, 1),     # the rivers, bridges and all
                          (-73.9855, 40.7580, 0), (-73.9626, 40.7850, 0), (-73.9510, 40.7614, 0), (-74.0445, 40.6892, 0)]:  # Times Square, the Reservoir, two islands
        n, s = 2 ** 15 * 256, math.radians(lat)
        p = shapely.Point((lng + 180) / 360 * n - x0 * 512, (1 - math.log(math.tan(math.pi / 4 + s / 2)) / math.pi) / 2 * n - y0 * 512)
        assert rivers.contains(p) == bool(wet), (lng, lat)
    out = {'origin': [2 * x0, 2 * y0], 'rings': [[round(v) for p in r.coords[:-1] for v in p] for r in rings]}
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'river.json')
    with open(path, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print(len(rings), 'rings,', sum(len(r) for r in out['rings']) // 2, 'points,', os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    main()
