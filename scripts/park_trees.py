"""Find every tree in Central Park from the 2017 NYC topobathymetric LiDAR -> park-trees.json.

Source: NOAA's Entwine copy of the scan (dataset 9306, UTM 18N metres). Only the point
tiles touching the park are downloaded. Ground points give the bare earth; the highest
non-ground return per square metre minus that ground is the canopy height. Each local
peak in the canopy is a tree; its crown is how far the canopy stays above half its height.

  python -I scripts/park_trees.py <workdir>          # how much each depth would download
  python -I scripts/park_trees.py <workdir> <depth>  # download to that depth, write park-trees.json

Needs: laspy[lazrs] numpy pyproj pillow.
"""
import json, os, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
import laspy, numpy as np
from PIL import Image, ImageDraw
from pyproj import Transformer

EPT = 'https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/geoid18/9306/'
SODA = 'https://data.cityofnewyork.us/resource/'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'park-trees.json')
MIN_H = 4.0                      # m; anything lower is a shrub, bench or person
GROUND, SKIP = 2, {2, 7, 9, 17, 18}   # ground, noise, water, bridge deck, high noise

to_utm = Transformer.from_crs(4326, 6347, always_xy=True)
to_ll = Transformer.from_crs(6347, 4326, always_xy=True)


def get(url, path=None):
    if path and os.path.exists(path):
        return open(path, 'rb').read()
    with urllib.request.urlopen(url, timeout=120) as r:
        b = r.read()
    if path:
        open(path, 'wb').write(b)
    return b


def soda(dataset, where, select, path):
    q = urllib.parse.urlencode({'$where': where, '$select': select, '$limit': 50000})
    return json.loads(get(f'{SODA}{dataset}.geojson?{q}', path))


def rings(geom):
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    return [r for p in polys for r in p]


class Grid:
    """A raster over the park's bounding box in UTM metres."""
    def __init__(self, x0, y0, x1, y1, res):
        self.x0, self.y1, self.res = x0, y1, res
        self.w, self.h = int(np.ceil((x1 - x0) / res)), int(np.ceil((y1 - y0) / res))

    def ij(self, x, y):
        return ((self.y1 - y) / self.res).astype(int), ((x - self.x0) / self.res).astype(int)

    def paint(self, lnglat_rings):   # ponytail: fills inner rings too; fine while masks have no holes
        img = Image.new('1', (self.w, self.h))
        d = ImageDraw.Draw(img)
        for ring in lnglat_rings:
            x, y = to_utm.transform(*np.array(ring)[:, :2].T)
            d.polygon(list(zip((x - self.x0) / self.res, (self.y1 - y) / self.res)), fill=1)
        return np.array(img, bool)


def nodes_in(mask5, g5, bounds):
    """Every EPT node (key -> point count) whose footprint touches the park."""
    bx0, by0, _, bx1, _, _ = bounds
    size = bx1 - bx0

    def touches(key):
        d, x, y, _ = map(int, key.split('-'))
        s = size / 2 ** d
        nx0, ny0 = bx0 + x * s, by0 + y * s
        i0, j0 = g5.ij(np.array(nx0), np.array(ny0 + s))
        i1, j1 = g5.ij(np.array(nx0 + s), np.array(ny0))
        i0, j0, i1, j1 = max(i0, 0), max(j0, 0), min(i1 + 1, g5.h), min(j1 + 1, g5.w)
        return i0 < i1 and j0 < j1 and mask5[i0:i1, j0:j1].any()

    found, pages = {}, ['0-0-0-0']
    while pages:
        with ThreadPoolExecutor(16) as ex:
            got = list(ex.map(lambda k: json.loads(get(f'{EPT}ept-hierarchy/{k}.json')), pages))
        pages = []
        for page in got:
            for k, n in page.items():
                if not touches(k):
                    continue
                if n == -1:
                    pages.append(k)
                elif n > 0:
                    found[k] = n
    return found


def maxfilter(a, r):
    p = np.pad(a, r, constant_values=-np.inf)
    v = np.lib.stride_tricks.sliding_window_view(p, 2 * r + 1, axis=0).max(-1)
    return np.lib.stride_tricks.sliding_window_view(v, 2 * r + 1, axis=1).max(-1)


def fill(a):
    """Fill NaN holes (ground under buildings and dense canopy) from their neighbours."""
    a = a.copy()
    while np.isnan(a).any():
        p = np.pad(a, 1, constant_values=np.nan)
        nb = np.stack([p[1 + di:1 + di + a.shape[0], 1 + dj:1 + dj + a.shape[1]]
                       for di in (-1, 0, 1) for dj in (-1, 0, 1) if di or dj])
        cnt = (~np.isnan(nb)).sum(0)
        hole = np.isnan(a) & (cnt > 0)
        a[hole] = np.nansum(nb, 0)[hole] / cnt[hole]
    return a


def main():
    work = sys.argv[1]
    depth = int(sys.argv[2]) if len(sys.argv) > 2 else None
    os.makedirs(os.path.join(work, 'ept'), exist_ok=True)

    park = soda('enfh-gkve', "signname='Central Park'", 'multipolygon', os.path.join(work, 'park.geojson'))
    park_rings = rings(park['features'][0]['geometry'])
    xs, ys = to_utm.transform(*np.concatenate([np.array(r)[:, :2] for r in park_rings]).T)
    box = (xs.min() - 10, ys.min() - 10, xs.max() + 10, ys.max() + 10)

    meta = json.loads(get(EPT + 'ept.json', os.path.join(work, 'ept.json')))
    g5 = Grid(*box, 5.0)
    nodes = nodes_in(g5.paint(park_rings), g5, meta['bounds'])

    if depth is None:
        by = {}
        for k, n in nodes.items():
            by.setdefault(int(k.split('-')[0]), 0)
            by[int(k.split('-')[0])] += n
        tot = 0
        for d in sorted(by):
            tot += by[d]
            print(f'depth {d}: {by[d]:>11,} pts   up to here {tot:>11,} pts')
        return

    keys = [k for k in nodes if int(k.split('-')[0]) <= depth]
    print(f'{len(keys)} tiles, {sum(nodes[k] for k in keys):,} points')

    g = Grid(*box, 1.0)
    top = np.full((g.h, g.w), -np.inf)
    gsum, gcnt = np.zeros((g.h, g.w)), np.zeros((g.h, g.w))

    def load(k):
        path = os.path.join(work, 'ept', k + '.laz')
        get(f'{EPT}ept-data/{k}.laz', path)
        return laspy.read(path)

    done = 0
    with ThreadPoolExecutor(12) as ex:
        for las in ex.map(load, keys):
            x, y, z, c = np.asarray(las.x), np.asarray(las.y), np.asarray(las.z), np.asarray(las.classification)
            i, j = g.ij(x, y)
            ok = (i >= 0) & (i < g.h) & (j >= 0) & (j < g.w)
            gr = ok & (c == GROUND)
            np.add.at(gsum, (i[gr], j[gr]), z[gr])
            np.add.at(gcnt, (i[gr], j[gr]), 1)
            veg = ok & ~np.isin(c, list(SKIP))
            np.maximum.at(top, (i[veg], j[veg]), z[veg])
            done += 1
            if done % 50 == 0:
                print(f'  {done}/{len(keys)}', flush=True)

    ground = fill(np.where(gcnt > 0, gsum / np.maximum(gcnt, 1), np.nan))
    chm = np.where(np.isfinite(top), top - ground, 0).clip(0, 60)

    # Only canopy inside the park and off any building (the Met, Belvedere, Delacorte...).
    bldg = soda('5zhs-2jue', "intersects(the_geom,'POLYGON((%s))')" % ','.join(
        f'{lng} {lat}' for lng, lat in zip(*to_ll.transform(
            [box[0], box[2], box[2], box[0], box[0]], [box[1], box[1], box[3], box[3], box[1]]))),
        'the_geom', os.path.join(work, 'buildings.geojson'))
    roofs = g.paint([r for f in bldg['features'] for r in rings(f['geometry'])])
    roofs = maxfilter(roofs.astype(float), 2) > 0
    chm[~g.paint(park_rings) | roofs] = 0

    # Smooth 3x3, then a peak is the highest point within a window that grows with height.
    p = np.pad(chm, 1, mode='edge')
    sm = sum(p[1 + di:1 + di + g.h, 1 + dj:1 + dj + g.w] for di in (-1, 0, 1) for dj in (-1, 0, 1)) / 9
    sm += np.random.default_rng(0).random(sm.shape) * 1e-3          # break plateau ties
    win = np.clip(np.round(1 + 0.12 * sm), 2, 5).astype(int)
    peak = np.zeros_like(sm, bool)
    for r in range(2, 6):
        peak |= (win == r) & (sm >= maxfilter(sm, r))
    pi, pj = np.nonzero(peak & (sm >= MIN_H))

    trees = []
    dirs = [(np.cos(a), np.sin(a)) for a in np.arange(8) * np.pi / 4]
    for i, j in zip(pi, pj):
        h = chm[i, j]
        reach = []
        for di, dj in dirs:
            prev, s = h, 1
            while s <= 12:
                ii, jj = int(round(i + di * s)), int(round(j + dj * s))
                if not (0 <= ii < g.h and 0 <= jj < g.w):
                    break
                v = sm[ii, jj]
                if v < 0.5 * h or v > prev + 0.5:                   # left the crown or climbed a neighbour
                    break
                prev, s = v, s + 1
            reach.append(s - 0.5)
        rad = float(np.mean(reach))
        if rad < 1.5:                                               # lamp posts, flagpoles
            continue
        x, y = g.x0 + (j + 0.5), g.y1 - (i + 0.5)
        lng, lat = to_ll.transform(x, y)
        trees.append([round(lng, 6), round(lat, 6), round(float(h), 1), round(rad, 1)])

    json.dump({'source': '2017 NYC Topobathymetric LiDAR (NOAA OCM dataset 9306), canopy peaks',
               'fields': ['lng', 'lat', 'height_m', 'crown_radius_m'], 'trees': trees},
              open(OUT, 'w'), separators=(',', ':'))
    hs = np.array([t[2] for t in trees])
    print(f'{len(trees)} trees  height median {np.median(hs):.1f} m, max {hs.max():.1f} m -> {OUT}')


if __name__ == '__main__':
    main()
