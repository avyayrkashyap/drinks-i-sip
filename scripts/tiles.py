"""Build the streaming tiles for nyc.html: Manhattan plus the edges of Brooklyn, Queens and the Bronx.

  python3 -I scripts/tiles.py <workdir>       # needs pyproj, numpy, shapely; caches ~0.6 GB of downloads in <workdir>

Writes tiles/index.json and tiles/15/<x>/<y>.json, one per z15 map tile (~0.93 km a side).

Sources, all NYC open data:
  Building Footprints (5zhs-2jue)      outline, roof height, year, DOITT ID, BIN, tax lot
  DoITT 3D Building Model (2014)       every roof level -> setbacks, podiums, bulkheads
  LPC Building Database (gpmc-yuvp)    facade material of designated buildings
  PLUTO (64uk-42ks)                    floor count, building class, year
  Forestry Tree Points (hn5i-inap)     street trees
  park-trees.json                      Central Park trees from the 2017 LiDAR (scripts/park_trees.py)
  NYC Parks Monuments (6rrm-vxj9)      statues: kind, recorded dimensions, materials
  OpenStreetMap (Overpass)             statues, busts and obelisks NYC Parks doesn't look after
  Street Centerline (inkn-q76z)        which walls face a street

Tile: {"b": [building, ...], "t": [tree, ...], "s": [statue, ...]}. Coordinates are integers in 1/8192 of the tile,
from its north-west corner (~0.11 m).
  building = [material, floors, class, year, [level, ...], bin]
             bin is the Building Identification Number (0 if unknown), always last
  level    = [height_m, [x0, y0, x1, y1, ...], walls]
             one per roof level, each extruded from the ground; a ring may be followed by its
             courtyard holes (height -1). Outer rings run counter-clockwise on the map, holes clockwise.
             walls is optional (omitted when all '0'): one character per edge, edge i running from
             point i to point i+1 (the last back to the first):
               '0' open: a yard, court or gap        '1' party wall against another building
               '2' blank: against a part of the same building, or a rooftop bulkhead
               '3' street front
  tree     = [x, y, kind (0 broadleaf, 1 conifer), height_m, crown_radius_m, '#rrggbb' or 0]
  statue   = [x, y, kind, figure_h, pedestal_h, pedestal_w, pedestal_d, figure_material, pedestal_material]
             kind and materials index STATUE_KINDS and STATUE_MATERIALS; sizes in metres
"""
import io, json, math, os, re, subprocess, sys, urllib.parse, zlib, zipfile
import xml.etree.ElementTree as ET
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import shapely
from pyproj import Transformer

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
Z = 15
Q = 8192
# Manhattan, Roosevelt and Randall's Islands, and about a kilometre into the boroughs across the rivers.
AREA = [(-74.03, 40.695), (-73.94, 40.69), (-73.935, 40.735), (-73.90, 40.745), (-73.895, 40.79), (-73.89, 40.82),
        (-73.895, 40.87), (-73.91, 40.885), (-73.935, 40.885), (-74.0, 40.80), (-74.03, 40.74)]
MODEL = 'https://s-media.nyc.gov/agencies/oti/DA_WISE_GML.zip'
DELIVERY_AREAS = [5, 9, 10, 12, 13, 14, 15, 19, 20]      # the model's tiles that touch AREA


# ------------------------------------------------------------------ helpers
def curl(*args):
    return subprocess.run(['curl', '-sfL', '--retry', '5', '--retry-all-errors', '--max-time', '900', *args],
                          capture_output=True, check=True).stdout


def soda(work, dataset, select, where):
    """Every matching row, paged and cached. curl, not urllib: python.org builds on macOS lack root certs."""
    path = os.path.join(work, f'{dataset}.json')
    if os.path.exists(path):
        return json.load(open(path))
    rows, offset = [], 0
    while True:
        q = urllib.parse.urlencode({'$select': select, '$where': where, '$order': ':id',
                                    '$limit': 50000, '$offset': offset})
        page = json.loads(curl(f'https://data.cityofnewyork.us/resource/{dataset}.json?{q}'))
        rows += page
        print(f'  {dataset}: {len(rows)}', flush=True)
        if len(page) < 50000:
            break
        offset += 50000
    json.dump(rows, open(path, 'w'))
    return rows


def mercator(lng, lat):
    return (lng + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + lat * math.pi / 360)) / math.pi) / 2


def lot(bbl):
    try:
        return int(float(bbl))
    except (TypeError, ValueError):
        return 0


def simplify(ring, tol):
    """Drop points that sit within tol of the line through their neighbours (ring in metres, open)."""
    out = list(ring)
    changed = True
    while changed and len(out) > 3:
        changed = False
        for i in range(len(out)):
            (ax, ay), (bx, by), (cx, cy) = out[i - 1], out[i], out[(i + 1) % len(out)]
            dx, dy = cx - ax, cy - ay
            d = math.hypot(dx, dy)
            off = abs(dx * (ay - by) - dy * (ax - bx)) / d if d > 1e-9 else math.hypot(bx - ax, by - ay)
            if off < tol:
                del out[i]
                changed = True
                break
    return out


# LPC writes materials as prose ("Rusticated Limestone", "Iron-Spot Roman Brick"); first match wins.
MATERIALS = [(r'brownstone', 'brownstone'), (r'granite', 'granite'), (r'concrete|cast stone', 'concrete'),
             (r'marble|limestone|sandstone|ashlar|stone', 'limestone'),
             (r'terra.?cotta', 'terracotta'), (r'stucco', 'stucco'), (r'glass|metal|steel|alumin', 'glass'),
             (r'\b(buff|tan|yellow|white|light|cream|beige|grey|gray|ivory)\b.*brick', 'pale_brick'), (r'brick', 'brick')]


def material(text):
    text = (text or '').lower()
    return next((cat for pat, cat in MATERIALS if re.search(pat, text)), '')


CONIFER = re.compile(r'^(Pinus|Picea|Abies|Tsuga|Thuja|Juniperus|Cedrus|Pseudotsuga|Chamaecyparis|Cryptomeria|'
                     r'Taxodium|Metasequoia|Cupressus|Taxus)\b')
NARROW = re.compile(r'^(Pyrus|Ginkgo|Carpinus|Quercus palustris|Liquidambar|Ostrya)\b')
# summer leaf colour of the commonest street genera; the rest get a park green in the browser
GREEN = {'Gleditsia': '#7f9443', 'Ginkgo': '#8a9b48', 'Platanus': '#5b7634', 'Quercus': '#4b6530', 'Tilia': '#5f7d36',
         'Pyrus': '#4f6d2f', 'Zelkova': '#5a7a3a', 'Acer': '#557334', 'Ulmus': '#4d6a30', 'Sophora': '#6a8a3c',
         'Styphnolobium': '#6a8a3c', 'Pinus': '#2f4a2c', 'Picea': '#2b4433', 'Taxus': '#263d28'}


# ------------------------------------------------------------------ statues
STATUE_KINDS = ['figure', 'seated', 'bust', 'equestrian', 'animal', 'obelisk', 'flagstaff', 'bethesda']
STATUE_MATERIALS = ['bronze', 'gilded', 'marble', 'granite', 'limestone', 'bluestone', 'brownstone']
# figure height, pedestal height, width, depth when NYC Parks recorded none (metres)
STATUE_DEFAULTS = {'figure': (2.4, 2.4, 1.8, 1.8), 'seated': (2.0, 2.2, 2.2, 2.2), 'bust': (0.8, 1.5, 0.8, 0.8),
                   'equestrian': (4.3, 3.5, 6.0, 2.6), 'animal': (1.2, 0.6, 1.6, 1.0), 'obelisk': (6.0, 0.8, 1.6, 1.6),
                   'flagstaff': (15.0, 1.0, 1.6, 1.6), 'bethesda': (7.6, 0, 29.3, 29.3)}


def statue_kind(name, descrip, categories):
    t, c = (descrip or '').lower(), (categories or '').lower()
    if (name or '').strip().lower() == 'bethesda fountain':
        return 'bethesda'
    if 'equestrian' in t or 'equestrian' in c:
        return 'equestrian'
    for k in ('obelisk', 'flagstaff', 'bust'):
        if k in t:
            return k
    if not re.search(r'fig(ure|ue)|statue|group', t):          # 'figue': a typo in Columbus Circle's record
        return None                                  # plaques, tablets, reliefs, benches, boulders
    if 'seated' in t:
        return 'seated'
    beast = re.search(r'canine|bears?\b|eagle|lion|dog|deer|elk|bird|animal', t)
    person = re.search(r'figure|statue', t)
    if beast and (not person or beast.start() < person.start()):    # "Canine figure", not "Figure and dog"
        return 'animal'
    return 'figure'


def to_metres(value):
    """14'6" -> 4.42; 2'6¼" -> 0.77; 15" -> 0.38."""
    ft = re.search(r"(\d+(?:\.\d+)?)\s*'", value)
    inch = re.search(r"(?:'\s*|^\s*)(\d+(?:\.\d+)?)\s*([¼½¾])?\s*\"", value)
    if not ft and not inch:
        return None
    v = float(ft.group(1)) * 12 if ft else 0
    if inch:
        v += float(inch.group(1)) + {'¼': .25, '½': .5, '¾': .75}.get(inch.group(2), 0)
    return round(v * 0.0254, 2)


def statue_dims(text):
    """Figure height and pedestal height, length, depth from NYC Parks' prose, e.g.
    'Figure H: 8'; pedestal H: 6'2" W: 4' D: 4'; Total H: 14'2"'. Several figure heights
    (horse, rider, group) keep the tallest; stacked supports (plinth, base, pedestal, column)
    add up."""
    out = {}
    for part in (text or '').split(';'):
        p = part.lower()
        role = ('figure' if re.search(r'figure|statue|bust|horse|group|angel|sculpture', p) else
                'pedestal' if re.search(r'pedestal|base|plinth|socle|die|column|shaft', p) else
                'total' if re.search(r'total|overall', p) or re.match(r'\s*h:', p) else None)
        if not role:
            continue
        sizes = {}
        for key, val in re.findall(r'\b(H|W|L|D|Diameter|Total)\s*:\s*([^A-Za-z;]*)', part):
            m = to_metres(val)
            if m:
                for k in {'Diameter': 'WD', 'Total': 'H'}.get(key, key):
                    sizes[k] = max(sizes.get(k, 0), m)
        for k, m in sizes.items():
            name = f'{role}_{k}'
            out[name] = out.get(name, 0) + m if role == 'pedestal' and k == 'H' else max(out.get(name, 0), m)
    return out


def statue_material(text, part):
    t = (text or '').lower()
    seg = re.search(rf'(?:{part})[^;,]*?--\s*([a-z ()]+)', t)
    seg = seg.group(1) if seg else t
    if 'gild' in seg:
        return 'gilded'
    return next((m for m in STATUE_MATERIALS if m.replace('stone', ' ?stone') and re.search(m.replace('stone', ' ?stone'), seg)),
                'bronze' if 'figure' in part else 'granite')


def statue_record(kind, dims, materials):
    fh, ph, pw, pd = STATUE_DEFAULTS[kind]
    total, whole = dims.get('total_H'), kind in ('obelisk', 'flagstaff', 'bethesda')
    fh = dims.get('figure_H') or (total if whole else None) or \
        (total - dims['pedestal_H'] if total and dims.get('pedestal_H') else None) or fh
    if fh < 0.5 and kind in ('figure', 'seated', 'equestrian'):    # 'Figure H: 7"' means feet
        fh = round(fh * 12, 2)
    ph = 0 if kind == 'bethesda' else dims.get('pedestal_H') or (max(total - fh, 0.3) if total and not whole else ph)
    length = dims.get('pedestal_L') or dims.get('pedestal_W')
    depth = (dims.get('pedestal_W') if dims.get('pedestal_L') else None) or dims.get('pedestal_D') or length
    pw, pd = length or pw, depth or pd
    fig = statue_material(materials, 'figure|statue|bust|group|sculpture|angel')
    ped = statue_material(materials, 'pedestal|base|plinth|pool|column')
    return [STATUE_KINDS.index(kind), round(min(fh, 60), 2), round(min(ph, 30), 2), round(min(pw, 30), 2),
            round(min(pd, 30), 2), STATUE_MATERIALS.index(fig), STATUE_MATERIALS.index(ped)]


def overpass(work):
    path = os.path.join(work, 'osm-statues.json')
    if os.path.exists(path):
        return json.load(open(path))['elements']
    lngs, lats = zip(*AREA)
    bbox = f'{min(lats)},{min(lngs)},{max(lats)},{max(lngs)}'
    q = (f'[out:json][timeout:120];(nwr["historic"="memorial"]["memorial"~"^(statue|bust|obelisk)$"]({bbox});'
         f'nwr["tourism"="artwork"]["artwork_type"~"^(statue|bust)$"]({bbox});nwr["man_made"="obelisk"]({bbox}););out center tags;')
    for endpoint in ('https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'):
        try:
            data = json.loads(curl('-G', endpoint, '--data-urlencode', f'data={q}'))
            open(path, 'w').write(json.dumps(data))
            return data['elements']
        except (subprocess.CalledProcessError, ValueError):
            continue
    raise SystemExit('Overpass unavailable')


# ------------------------------------------------------- DoITT 3D building model
class Remote(io.RawIOBase):
    """A seekable view of a remote file, read with HTTP range requests (enough for zipfile's directory)."""
    def __init__(self, url):
        self.url, self.pos = url, 0
        head = subprocess.run(['curl', '-sIL', url], capture_output=True, text=True).stdout
        self.size = int([l for l in head.splitlines() if l.lower().startswith('content-length')][-1].split(':')[1])
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos
    def seek(self, o, whence=0):
        self.pos = o if whence == 0 else self.pos + o if whence == 1 else self.size + o
        return self.pos
    def readinto(self, b):
        if self.pos >= self.size:
            return 0
        data = curl('-r', f'{self.pos}-{min(self.pos + len(b), self.size) - 1}', self.url)
        b[:len(data)] = data
        self.pos += len(data)
        return len(data)


class Inflate(io.RawIOBase):
    """Stream a raw-deflate file as its decompressed bytes."""
    def __init__(self, path):
        self.f, self.z, self.buf = open(path, 'rb'), zlib.decompressobj(-15), b''
    def readable(self): return True
    def readinto(self, b):
        while not self.buf:
            chunk = self.f.read(1 << 20)
            if not chunk:
                self.buf = self.z.flush()
                break
            self.buf = self.z.decompress(chunk)
        n = min(len(b), len(self.buf))
        b[:n], self.buf = self.buf[:n], self.buf[n:]
        return n


def download_model(work):
    """Fetch only our delivery areas' compressed bytes out of the 916 MB zip."""
    z = zipfile.ZipFile(io.BufferedReader(Remote(MODEL), buffer_size=1 << 16))
    for da in DELIVERY_AREAS:
        out = os.path.join(work, f'DA{da}.deflate')
        info = z.getinfo(f'DA_WISE_GMLs/DA{da}_3D_Buildings_Merged.gml')
        if os.path.exists(out) and os.path.getsize(out) == info.compress_size:
            continue
        assert info.compress_type == zipfile.ZIP_DEFLATED
        head = curl('-r', f'{info.header_offset}-{info.header_offset + 29}', MODEL)
        start = info.header_offset + 30 + int.from_bytes(head[26:28], 'little') + int.from_bytes(head[28:30], 'little')
        print(f'  DA{da}: {info.compress_size / 1e6:.0f} MB', flush=True)
        subprocess.run(['curl', '-sfL', '--retry', '5', '--retry-all-errors', '-r',
                        f'{start}-{start + info.compress_size - 1}', '-o', out, MODEL], check=True)


def parse_model(args):
    """{key: [ground_ft, [[roof_ft, [x, y, ...]], ...]]} for buildings inside the area's bounds (EPSG:2263 ft)."""
    work, da, bounds = args
    cache = os.path.join(work, f'DA{da}.json')
    if os.path.exists(cache):
        return json.load(open(cache))
    G, B, GEN = '{http://www.opengis.net/gml}', '{http://www.opengis.net/citygml/building/1.0}', '{http://www.opengis.net/citygml/generics/1.0}'
    x0, y0, x1, y1 = bounds
    out, root = {}, None
    for ev, el in ET.iterparse(Inflate(os.path.join(work, f'DA{da}.deflate')), events=('start', 'end')):
        if root is None:
            root = el
        if ev != 'end':
            continue
        if el.tag == '{http://www.opengis.net/citygml/1.0}cityObjectMember':
            root.clear()
        if el.tag != B + 'Building':
            continue
        attrs = {a.get('name'): a.findtext(GEN + 'value') for a in el.findall(GEN + 'stringAttribute')}
        ground, roofs = None, []
        for kind, surf in ((k, s) for k in ('GroundSurface', 'RoofSurface') for s in el.iter(B + k)):
            for pl in surf.iter(G + 'posList'):
                v = [float(t) for t in pl.text.split()]
                if kind == 'GroundSurface':
                    ground = min(v[2::3]) if ground is None else min(ground, min(v[2::3]))
                else:
                    ring = [round(c, 2) for xy in zip(v[0::3], v[1::3]) for c in xy][:-2]
                    roofs.append([max(v[2::3]), ring])
        el.clear()
        if not roofs or ground is None:
            continue
        cx, cy = roofs[0][1][0], roofs[0][1][1]
        if not (x0 < cx < x1 and y0 < cy < y1):
            continue
        doitt, bin_ = attrs.get('DOITT_ID') or '0', attrs.get('BIN') or '0'
        key = f'd{doitt}' if doitt != '0' else f'b{bin_}' if int(bin_) % 1000000 else None
        if key:
            out[key] = [ground, roofs]
    json.dump(out, open(cache, 'w'))
    print(f'  DA{da}: {len(out)} buildings', flush=True)
    return out


# ------------------------------------------------------------------- walls
KX, KY = 111320 * math.cos(math.radians(40.78)), 110540   # metres per degree; the area is small enough for one scale


def courtyards(levels):
    """The 3D model lists a roof's courtyard or light well as one more ring at the roof's own height,
    inside it. Make that a hole (height -1, right after its ring) so the courtyard stays open; a
    bulkhead standing in it is a level of its own and still fills it."""
    by_h = {}
    for i, (h, _) in enumerate(levels):
        by_h.setdefault(h, []).append(i)
    hole_of = {}
    for same in by_h.values():
        if len(same) < 2:
            continue
        polys = {i: shapely.Polygon(levels[i][1]) for i in same}
        for j in same:
            for i in same:
                if i != j and i not in hole_of and polys[i].area > polys[j].area:
                    try:
                        if polys[i].contains(polys[j]):
                            hole_of[j] = i
                            break
                    except shapely.errors.GEOSException:
                        pass
    out = []
    for i, lv in enumerate(levels):
        if i not in hole_of:
            out += [lv] + [[-1, levels[j][1]] for j, o in hole_of.items() if o == i]
    return out


def shoelace(m):
    return 0.5 * float(np.dot(m[:, 0], np.roll(m[:, 1], -1)) - np.dot(np.roll(m[:, 0], -1), m[:, 1]))


def pieces(c, length):
    """Runs of equal code along one edge's samples as [[end_sample, code], ...]; runs under 1.5 m
    go to a neighbour, so a shed or a sliver of overlap doesn't chop a facade up."""
    runs = []
    for k, v in enumerate(c):
        if runs and runs[-1][1] == v:
            runs[-1][0] = k + 1
        else:
            runs.append([k + 1, v])
    step = length / len(c)
    while len(runs) > 1:
        lens = [(e - (runs[j - 1][0] if j else 0)) * step for j, (e, _) in enumerate(runs)]
        j = min(range(len(runs)), key=lens.__getitem__)
        if lens[j] >= 1.5:
            break
        if j == len(runs) - 1 or 0 < j and lens[j - 1] >= lens[j + 1]:
            runs[j - 1][0] = runs[j][0]
        del runs[j]
        merged = [runs[0]]
        for r in runs[1:]:
            if r[1] == merged[-1][1]:
                merged[-1][0] = r[0]
            else:
                merged.append(r)
        runs = merged
    return runs


def walls(buildings, streets):
    """Which walls get windows. Look 0.5 m out from every wall edge, every ~1.5 m along it: a point
    inside another building means a party wall (lot-line walls have no windows), unless this is a
    tower of 120 m or more rising above it; inside another level of the same building that reaches
    within 4 m (a storey) of this one's top means a hidden or blank wall, as does every wall of a small
    rooftop bulkhead. Edges only partly against a neighbour are
    split where it starts or stops. Open walls whose outward normal crosses a street centreline
    within 25 m face the street. buildings: [levels, ...] in lng/lat; rings are reoriented and split
    in place. Returns, per building, one code string per level."""
    rings, rlv, ph, pb, shells = [], [], [], [], []
    for b, levels in enumerate(buildings):
        for lh, r in levels:
            m = np.asarray(r) * (KX, KY)
            if (shoelace(m) > 0) == (lh < 0):                    # outer rings counter-clockwise, holes clockwise
                r.reverse()
                m = m[::-1].copy()
            if lh >= 0:
                shells.append([])
                ph.append(lh)
                pb.append(b)
            shells[-1].append(len(rings))
            rings.append(m)
            rlv.append(len(shells) - 1)
    geoms = shapely.make_valid(np.array([shapely.Polygon(rings[s[0]], [rings[k] for k in s[1:]]) for s in shells]))
    ph, pb, rlv = np.array(ph), np.array(pb), np.array(rlv)
    rb, rh = pb[rlv], ph[rlv]

    A = np.concatenate(rings)
    D = np.concatenate([np.roll(m, -1, 0) for m in rings]) - A
    er = np.repeat(np.arange(len(rings)), [len(m) for m in rings])
    L = np.hypot(D[:, 0], D[:, 1])
    N = np.stack([D[:, 1], -D[:, 0]], 1) / np.maximum(L, 1e-9)[:, None]
    m = np.maximum(1, np.rint(L / 1.5)).astype(int)
    first = np.cumsum(m) - m
    se = np.repeat(np.arange(len(A)), m)
    t = (np.arange(len(se)) - first[se] + 0.5) / m[se]
    P = A[se] + D[se] * t[:, None] + N[se] * 0.5

    sring = er[se]
    on, hn = np.full(len(se), -1.0), np.full(len(se), -1.0)        # tallest other building, other level of this one
    tree = shapely.STRtree(geoms)
    for s in range(0, len(se), 1 << 20):
        i, g = tree.query(shapely.points(P[s:s + (1 << 20)]), predicate='intersects')
        i += s
        other = pb[g] != rb[sring[i]]
        np.maximum.at(on, i[other], ph[g[other]])
        same = ~other & (g != rlv[sring[i]])
        np.maximum.at(hn, i[same], ph[g[same]])
    # ponytail: towers over low neighbours get windows (Rockefeller Center's wings are separate footprints);
    # lot lines from MapPLUTO would tell a complex from a neighbour
    h = rh[sring]
    party = (on >= 0) & ((h < 120) | (on >= h - 4))
    code = np.where(party, 1, np.where(hn >= h - 4, 2, 0))
    # a bulkhead: under 100 m2, standing mostly on a roof of this building at most 10 m below its top.
    # Blank its walls over that roof; one flush with the facade keeps its windows, as does a slender tower
    roof = hn >= h - 10
    touching = np.bincount(sring, roof, len(rings)) / np.bincount(sring, minlength=len(rings))
    bulkhead = np.array([abs(shoelace(r)) < 100 for r in rings]) & (touching >= 0.5) & (rh > 0)
    code[bulkhead[sring] & roof] = 2
    lo, hi = np.minimum.reduceat(code, first), np.maximum.reduceat(code, first)

    # rebuild the rings with the split points, in lng/lat and metres alongside
    out, opened, e = [], [], 0
    k = 0
    for b, levels in enumerate(buildings):
        out.append([])
        for lv in levels:
            r, mr, new, newm, cs = lv[1], rings[k], [], [], []
            for j in range(len(r)):
                new.append(r[j])
                newm.append(mr[j])
                if lo[e] == hi[e]:
                    cs.append(int(lo[e]))
                else:
                    runs = pieces(code[first[e]:first[e] + m[e]], L[e])
                    j1 = (j + 1) % len(r)
                    for end, c in runs[:-1]:
                        f = end / m[e]
                        new.append((r[j][0] + (r[j1][0] - r[j][0]) * f, r[j][1] + (r[j1][1] - r[j][1]) * f))
                        newm.append(mr[j] + (mr[j1] - mr[j]) * f)
                        cs.append(int(c))
                    cs.append(int(runs[-1][1]))
                e += 1
            lv[1] = new
            newm.append(newm[0])
            opened += [(b, len(out[b]), j, newm[j], newm[j + 1]) for j, c in enumerate(cs) if c == 0]
            out[b].append(cs)
            k += 1

    a, z = np.array([o[3] for o in opened]), np.array([o[4] for o in opened])
    mid, d = (a + z) / 2, z - a
    nrm = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.hypot(d[:, 0], d[:, 1]), 1e-9)[:, None]
    rays = shapely.linestrings(np.stack([mid + nrm * 0.5, mid + nrm * 25], 1))
    lines = [shapely.LineString(np.asarray(l) * (KX, KY)) for g in streets for l in g['coordinates']]
    hit = np.unique(shapely.STRtree(lines).query(rays, predicate='intersects')[0])
    for h in hit:
        b, lvi, j = opened[h][:3]
        out[b][lvi][j] = 3
    return [[''.join(map(str, cs)) for cs in bl] for bl in out]


# ------------------------------------------------------------------- build
def main():
    work = sys.argv[1]
    os.makedirs(work, exist_ok=True)
    poly = 'POLYGON((' + ','.join(f'{x} {y}' for x, y in AREA + AREA[:1]) + '))'
    lngs, lats = zip(*AREA)
    w, s, e, n = min(lngs), min(lats), max(lngs), max(lats)

    print('NYC Open Data')
    footprints = soda(work, '5zhs-2jue', 'the_geom,height_roof,construction_year,bin,doitt_id,mappluto_bbl',
                      f"intersects(the_geom,'{poly}') AND height_roof > 0")
    lpc_rows = soda(work, 'gpmc-yuvp', 'bin,bbl,mat_prim', f"intersects(the_geom,'{poly}')")
    pluto_rows = soda(work, '64uk-42ks', 'bbl,numfloors,bldgclass,yearbuilt',
                      f'latitude between {s} and {n} and longitude between {w} and {e}')
    tree_rows = soda(work, 'hn5i-inap', 'location,dbh,genusspecies', f"intersects(location,'{poly}') AND tpstructure='Full'")
    monuments = soda(work, '6rrm-vxj9', 'name,descrip,dimen,materials,categories,shape', f"intersects(shape,'{poly}') AND extant='Y'")
    # streets, step streets and alleys; not highways, ramps, paths or tunnels
    streets = [r['the_geom'] for r in soda(work, 'inkn-q76z', 'the_geom', f"intersects(the_geom,'{poly}') AND rw_type in (1,7,10)")
               if r.get('the_geom')]
    osm_statues = overpass(work)

    lpc_bin, lpc_lot = {}, {}
    for r in lpc_rows:
        m = material(r.get('mat_prim'))
        if m:
            lpc_bin.setdefault(str(r.get('bin', '')).split('.')[0], m)
            lpc_lot.setdefault(lot(r.get('bbl')), m)
    pluto = {lot(r['bbl']): r for r in pluto_rows}

    print('DoITT 3D building model')
    to_ft = Transformer.from_crs(4326, 2263, always_xy=True)
    to_ll = Transformer.from_crs(2263, 4326, always_xy=True)
    fx, fy = to_ft.transform(lngs, lats)
    download_model(work)
    model = {}
    with ProcessPoolExecutor() as pool:
        for part in pool.map(parse_model, [(work, da, (min(fx), min(fy), max(fx), max(fy))) for da in DELIVERY_AREAS]):
            model.update(part)
    print(f'  {len(model)} buildings in the model')

    tiles = {}

    def tile_of(lng, lat):
        mx, my = mercator(lng, lat)
        return int(mx * 2 ** Z), int(my * 2 ** Z)

    def quantise(tx, ty, ring_ll):
        out = []
        for lng, lat in ring_ll:
            mx, my = mercator(lng, lat)
            out += [round((mx * 2 ** Z - tx) * Q), round((my * 2 ** Z - ty) * Q)]
        return out

    def metres(ring_ll):
        lat0 = math.radians(ring_ll[0][1])
        return [((lng - ring_ll[0][0]) * 111320 * math.cos(lat0), (lat - ring_ll[0][1]) * 110540) for lng, lat in ring_ll]

    def clean(ring_ll):
        """Drop points that bend the outline by less than 0.2 m."""
        m = metres(ring_ll)
        keep = set(simplify(m, 0.2))
        return [p for p, q in zip(ring_ll, m) if q in keep]

    used_model = tiered = 0
    blds = []
    for f in footprints:
        g = f.get('the_geom')
        h = float(f.get('height_roof') or 0) * 0.3048
        if not g or h <= 0:
            continue
        polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        year = int(f.get('construction_year') or 0)
        k = lot(f.get('mappluto_bbl'))
        pl = pluto.get(k, {})
        year = year or int(float(pl.get('yearbuilt') or 0))
        bin_ = str(f.get('bin', '')).split('.')[0]
        doitt = str(f.get('doitt_id', '0')).split('.')[0]
        mod = model.get(f'd{doitt}') or (model.get(f'b{bin_}') if bin_.isdigit() and int(bin_) % 1000000 else None)

        levels = None
        if mod and year < 2014:
            ground, roofs = mod
            top = max(r[0] for r in roofs)
            if abs((top - ground) * 0.3048 - h) <= max(6, 0.25 * h):     # same building as today's
                levels = []
                for roof_ft, ring in roofs:
                    lng, lat = to_ll.transform(ring[0::2], ring[1::2])
                    levels.append([round((roof_ft - ground) * 0.3048, 1), list(zip(lng, lat))])
                used_model += 1
                tiered += len({lv[0] for lv in levels}) > 1
        if levels is None:                                                 # a prism, courtyards as holes
            levels = [[round(h, 1) if i == 0 else -1, [tuple(p) for p in ring[:-1]]]
                      for poly in polys for i, ring in enumerate(poly)]

        levels = [[lh, clean(r)] for lh, r in levels if len(r) >= 3]
        levels = [lv for lv in levels if len(lv[1]) >= 3]
        while levels and levels[0][0] < 0:                                # a hole whose ring was dropped
            levels.pop(0)
        if not levels:
            continue
        if len(levels) > 1 and min(lv[0] for lv in levels) >= 0:
            levels = courtyards(levels)
        mat = lpc_bin.get(bin_) or lpc_lot.get(k, '')
        blds.append([[mat, round(float(pl.get('numfloors') or 0)), pl.get('bldgclass') or '', year],
                     levels, int(bin_) if bin_.isdigit() else 0])

    print('Party walls and street fronts')
    for (rec, levels, bin_), codes in zip(blds, walls([b[1] for b in blds], streets)):
        tx, ty = tile_of(*levels[0][1][0])
        tiles.setdefault((tx, ty), {'b': [], 't': []})['b'].append(
            rec + [[[lh, quantise(tx, ty, r)] + ([c] if c.strip('0') else []) for (lh, r), c in zip(levels, codes)], bin_])

    for r in tree_rows:
        lng, lat = r['location']['coordinates']
        d, sp = float(r.get('dbh') or 0) or 6, r.get('genusspecies') or ''
        conifer, narrow = bool(CONIFER.match(sp)), bool(CONIFER.match(sp) or NARROW.match(sp))
        tx, ty = tile_of(lng, lat)
        x, y = quantise(tx, ty, [(lng, lat)])
        tiles.setdefault((tx, ty), {'b': [], 't': []})['t'].append(
            [x, y, int(conifer), round(min(28, 1.3 + 0.55 * d), 1),
             round(min(10, 1.2 + 0.16 * d) * (0.65 if narrow else 1), 1), GREEN.get(sp.split(' ')[0], 0)])

    # The LiDAR tree finder also caught monuments tall enough to look like a canopy peak (the
    # Angel of the Waters); a scanned "tree" standing on a statue is that statue.
    statue_spots = [(r['shape']['coordinates'], 16 if kind == 'bethesda' else 2.5)
                    for r in monuments if r.get('shape')
                    for kind in [statue_kind(r.get('name'), r.get('descrip'), r.get('categories'))] if kind]
    dropped = 0
    for lng, lat, h, r in json.load(open(os.path.join(ROOT, 'park-trees.json')))['trees']:
        if any(math.hypot((lng - a) * 84300, (lat - b) * 111000) < rad for (a, b), rad in statue_spots):
            dropped += 1
            continue
        tx, ty = tile_of(lng, lat)
        x, y = quantise(tx, ty, [(lng, lat)])
        tiles.setdefault((tx, ty), {'b': [], 't': []})['t'].append([x, y, 0, h, r, 0])

    placed = []
    for r in monuments:
        kind = statue_kind(r.get('name'), r.get('descrip'), r.get('categories'))
        if not kind or not r.get('shape'):
            continue
        lng, lat = r['shape']['coordinates']
        placed.append((lng, lat))
        tx, ty = tile_of(lng, lat)
        tiles.setdefault((tx, ty), {'b': [], 't': []}).setdefault('s', []).append(
            quantise(tx, ty, [(lng, lat)]) + statue_record(kind, statue_dims(r.get('dimen')), r.get('materials')))
    osm_added = 0
    for e in osm_statues:
        lat, lng = (e['lat'], e['lon']) if 'lat' in e else (e['center']['lat'], e['center']['lon'])
        if any(abs(lng - a) < 0.0003 and abs(lat - b) < 0.0002 for a, b in placed):   # ~25 m: NYC Parks has it
            continue
        tg = e.get('tags', {})
        kind = {'statue': 'figure', 'bust': 'bust', 'obelisk': 'obelisk'}.get(tg.get('memorial') or tg.get('artwork_type') or tg.get('man_made'))
        if not kind:
            continue
        try:                                                         # OSM heights are metres
            h = float(tg.get('height', '').split()[0])
        except (ValueError, IndexError):
            h = None
        dims = {'total_H': h} if h else {}
        tx, ty = tile_of(lng, lat)
        tiles.setdefault((tx, ty), {'b': [], 't': []}).setdefault('s', []).append(
            quantise(tx, ty, [(lng, lat)]) + statue_record(kind, dims, tg.get('material', '')))
        osm_added += 1
    print(f'  {len(placed)} NYC Parks statues, {osm_added} more from OpenStreetMap; '
          f'{dropped} scanned "trees" that were really monuments dropped')

    out = os.path.join(ROOT, 'tiles')
    index = []
    for (tx, ty), t in sorted(tiles.items()):
        os.makedirs(os.path.join(out, str(Z), str(tx)), exist_ok=True)
        json.dump(t, open(os.path.join(out, str(Z), str(tx), f'{ty}.json'), 'w'), separators=(',', ':'))
        index.append([tx, ty, len(t['b']), len(t['t'])])
    json.dump({'z': Z, 'q': Q, 'area': AREA, 'tiles': index}, open(os.path.join(out, 'index.json'), 'w'))
    size = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(out) for f in fs)
    print(f'{len(index)} tiles, {sum(i[2] for i in index)} buildings ({used_model} from the 3D model, {tiered} with '
          f'setbacks), {sum(i[3] for i in index)} trees, {size / 1e6:.1f} MB -> {out}')


if __name__ == '__main__':
    main()
