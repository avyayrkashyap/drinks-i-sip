/* Turns one map tile (tiles/15/x/y.json, written by scripts/tiles.py) into typed arrays the
   page can hand straight to the GPU, off the main thread so panning never stalls.
   Scene units are metres from the page's origin: x east, y north, z altitude above sea level. */
import { ShapeUtils, Vector2 } from 'https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js';

const MATERIAL = { brick:0, brownstone:1, limestone:2, pale_brick:3, glass:4, stucco:5, granite:6, concrete:7, terracotta:8 };
const M = MATERIAL;
const PARK_GREENS = ['#4f6b2c', '#5a7633', '#466229', '#62803a', '#3f5b2a', '#6b8540'];

let O;   // { ox, oy, s }: the page's origin in mercator units, and mercator units per metre
let HIDE = new Set();   // BINs that hand-built landmarks (landmarks/) draw instead

onmessage = async ({ data }) => {
  if(data.origin){ O = data.origin; return; }
  if(data.hide){ HIDE = new Set(data.hide.map(Number)); return; }
  const { id, x, y, z, q } = data;
  try{
    const [tile, elevation] = await Promise.all([
      fetch(`tiles/${z}/${x}/${y}.json`).then(r => { if(!r.ok) throw new Error('tile ' + r.status); return r.json(); }),
      loadElevation(x, y, z)]);
    const N = 2 ** z;
    // tile-local integer -> mercator -> scene metres
    const merc = (u, v) => [(x + u / q) / N, (y + v / q) / N];
    const metres = (mx, my) => [(mx - O.ox) / O.s, (O.oy - my) / O.s];
    const b = buildings(tile.b, merc, metres, elevation);
    const t = trees(tile.t, merc, metres, elevation);
    const st = statues(tile.s || [], merc, metres, elevation);
    const g = ground(x, y, N, metres, elevation);
    const transfer = [b, ...Object.values(t), ...Object.values(st), g].flatMap(o => Object.values(o).map(a => a.buffer));
    postMessage({ id, buildings:b, trees:t, statues:st, ground:g, counts:[tile.b.length, tile.t.length, (tile.s || []).length] }, transfer);
  }catch(err){
    postMessage({ id, error:err.message });
  }
};

/* Terrarium elevation for this z15 tile (~3.6 m a pixel), as a bilinear sampler in mercator units.
   Points just past the tile's edge clamp to it. */
async function loadElevation(x, y, z){
  const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`);
  if(!r.ok) return () => 0;
  const img = await createImageBitmap(await r.blob());
  const ctx = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently:true });
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(0, 0, 256, 256).data, m = new Float32Array(256 * 256);
  for(let i = 0; i < m.length; i++) m[i] = px[4*i] * 256 + px[4*i+1] + px[4*i+2] / 256 - 32768;
  const N = 2 ** z;
  return (mx, my) => {
    const fx = Math.min(Math.max((mx * N - x) * 256 - 0.5, 0), 254.999);
    const fy = Math.min(Math.max((my * N - y) * 256 - 0.5, 0), 254.999);
    const i0 = fx | 0, j0 = fy | 0, u = fx - i0, v = fy - j0, i = j0 * 256 + i0;
    return (m[i] * (1-u) + m[i+1] * u) * (1-v) + (m[i+256] * (1-u) + m[i+257] * u) * v;
  };
}

/* ---------------------------------------------------------------- BUILDINGS */
/* What the walls are made of. The Landmarks Preservation Commission recorded it for about half
   the buildings; for the rest, guess from PLUTO's building class, the year and the height.
   ponytail: the guess is a rule of thumb for Manhattan; facade colours from imagery would beat it. */
function facade(material, cls, year, h, seed){
  if(material) return M[material];
  const c = cls[0] || '';
  if(year >= 1995 && h >= 45 || c && 'OH'.includes(c) && year >= 1958 && h >= 30) return M.glass;   // recent towers, post-war offices
  if(year >= 1945) return h >= 30 && seed < 0.35 ? M.concrete : M.pale_brick;                          // white- and tan-brick slabs
  if(c && 'ABS'.includes(c) && h < 22) return seed < 0.5 ? M.brownstone : M.brick;                     // row houses
  return h >= 30 && seed < 0.4 ? M.limestone : M.brick;
}

// Storey height from PLUTO's floor count, with a taller ground floor; a typical height when it's missing.
const storey = (h, floors, type) => floors > 1 ? Math.min(Math.max(h / (floors + 0.3), 2.7), 6) : type === M.glass ? 3.9 : 3.3;

/* How a facade is laid out. FACADE_GLSL in city.js draws each style with the same numbers. */
const S = { row:1, tenement:2, prewar:3, loft:4, postwar:5, office:6, glass:7 };
const BAY  = [0, 2.3, 1.85, 3.3, 2.6, 2.9, 1.8, 1.5];                    // typical bay, metres
const PIER = [0, 0.5, 0.45, 1.0, 0.7, 0.8, 0.6, 0];                      // solid pier at each corner
const CORNICE = [null, [0.45, 0.6], [0.75, 0.9], [0.9, 1.2], [0.6, 0.9]];  // projection and depth, metres
const STORES = /^(K|S|O|L|H|C7|D6|D7|R5|R7|R8|RB|RC|RR)/;               // PLUTO classes with shops or a lobby on the street

// Row houses are low and narrow (front: the widest street frontage), tenements are walk-ups; the rest go by age and use.
function style(type, cls, floors, year, h, front){
  const c = cls[0] || '-';
  if(type === M.glass) return S.glass;
  if(year >= 1940 || !year && type === M.concrete) return 'KOLEF'.includes(c) ? S.office : S.postwar;
  if(h < 21 && ('AB'.includes(c) || c === 'C' && floors <= 4 && front < 9.5)) return S.row;
  if('CS'.includes(c) && h < 28) return S.tenement;
  return 'KOLEFGTUW'.includes(c) ? S.loft : S.prewar;
}

/* A ring's facades: runs of edges with one wall code (see tiles.py) that turn by less than 30° at
   each joint, so a curved front lays out as one. Edges get a: metres from their run's start. */
function facades(r, codes){
  const edges = [];
  for(let i = 0; i < r.length; i++){
    const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length], len = Math.hypot(x1 - x0, y1 - y0);
    if(len >= 0.01) edges.push({ i, dx:x1 - x0, dy:y1 - y0, len, code:+codes[i] || 0 });
  }
  const corner = (a, b) => a.code !== b.code || a.dx * b.dx + a.dy * b.dy < 0.866 * a.len * b.len;
  const s = Math.max(0, edges.findIndex((e, k) => corner(edges.at(k - 1), e)));
  const runs = [];
  for(let k = 0; k < edges.length; k++){
    const e = edges[(s + k) % edges.length];
    if(!k || corner(edges[(s + k - 1) % edges.length], e)) runs.push({ code:e.code, len:0, edges:[] });
    const run = runs.at(-1);
    e.a = run.len; run.len += e.len; run.edges.push(e);
  }
  return { edges, runs };
}

const ringArea = r => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0]*q[1] - q[0]*p[1]; }, 0);

function grow(arr, n){ if(arr.length >= n) return arr; const out = new arr.constructor(Math.max(n, arr.length * 2)); out.set(arr); return out; }

/* Walls, roofs, cornices and stoops. Per vertex: aFacade = (position along the facade in bays from
   the first bay's edge, or metres on blank walls, cornices and stoops; metres above grade; level
   height), aInfo = (material, seed, storey height in decimetres, part: 0 wall, 1 roof, 2 cornice,
   3 stoop), aBay = (bays, bay width in decimetres, style, wall code | 4 shops | 8 cornice).
   Also each building's BIN, and where its triangles start in idx. */
function buildings(list, merc, metres, elevation){
  let pos = new Float32Array(1 << 16), nor = new Int8Array(1 << 16), fac = new Float32Array(1 << 16),
      info = new Uint8Array(1 << 16), bay = new Uint8Array(1 << 16), idx = new Uint32Array(1 << 16), nv = 0, ni = 0;
  const vert = (x, y, z, nx, ny, nz, u, v, H, a, w) => {
    pos = grow(pos, nv * 3 + 3); nor = grow(nor, nv * 3 + 3); fac = grow(fac, nv * 3 + 3);
    info = grow(info, nv * 4 + 4); bay = grow(bay, nv * 4 + 4);
    pos.set([x, y, z], nv * 3); nor.set([nx * 127, ny * 127, nz * 127], nv * 3); fac.set([u, v, H], nv * 3);
    info.set(a, nv * 4); bay.set(w, nv * 4);
    return nv++;
  };
  const tri = (a, b, c) => { idx = grow(idx, ni + 3); idx[ni++] = a; idx[ni++] = b; idx[ni++] = c; };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  const bins = new Uint32Array(list.length), start = new Uint32Array(list.length + 1);

  list.forEach(([material, floors, cls, year, levels, bin], li) => {
    start[li] = ni;
    bins[li] = bin || 0;
    if(HIDE.has(+bin)) return;                                  // a landmark stands here instead
    // levels: [height, ring, wall codes], each ring followed by its holes (height -1)
    const rings = levels.map(([h, r, codes = '']) => {
      const pts = [];
      for(let i = 0; i < r.length; i += 2) pts.push(merc(r[i], r[i + 1]));
      return [h, pts, codes];
    });
    let ground = Infinity;
    for(const [, pts] of rings) for(const [mx, my] of pts) ground = Math.min(ground, elevation(mx, my));
    const [sx, sy] = rings[0][1][0], seed = Math.abs(Math.sin(sx * 9.7e6 + sy * 3.1e6) * 43758.5453) % 1;
    const top = Math.max(...rings.map(r => r[0]));
    const type = facade(material, cls, year, top, seed);
    const base = ground - 4;                                     // walls run below grade to meet any slope

    // each outer ring with the holes that follow it, in scene metres: outer counter-clockwise, holes clockwise
    const polys = [];
    for(const [h, pts, codes] of rings) (h >= 0 ? polys.push([h, [[pts, codes]]]) : polys.at(-1)?.[1].push([pts, codes]));
    const parts = polys.map(([h, prings]) => {
      const local = prings.map(([pts, codes]) => [pts.map(([mx, my]) => metres(mx, my)), codes]).filter(([r]) => r.length >= 3);
      local.forEach((l, k) => {
        const [r, codes] = l, n = r.length;
        if((ringArea(r) > 0) === (k === 0)) return;
        r.reverse();                                             // edge j of the reversed ring was edge n-2-j
        l[1] = Array.from({ length:n }, (_, j) => codes[(2 * n - 2 - j) % n] || '0').join('');
      });
      return [h, local.map(([r, codes]) => [r, facades(r, codes)])];
    }).filter(([, local]) => local.length);

    let front = 0, back = 0;
    for(const [, local] of parts) for(const [, { runs }] of local) for(const run of runs)
      if(run.code === 3) front = Math.max(front, run.len); else if(!run.code) back = Math.max(back, run.len);
    const st = style(type, cls, floors, year, top, front || back), sd = seed * 255 | 0;
    const fh = Math.round(storey(top, floors, type) * 10), shops = STORES.test(cls);
    const wall = [type, sd, fh, 0], roof = [type, sd, 0, 1], trim = [type, sd, fh, 2], step = [type, sd, fh, 3];

    // A stoop up to the parlour floor: 1.5 m up, 3.6 m out to the sidewalk, us metres along the run.
    const stoop = (r, run, us, wd, h) => {
      const e = run.edges.find(x => us < x.a + x.len) || run.edges.at(-1), t = us - e.a;
      const ux = e.dx / e.len, uy = e.dy / e.len, nx = uy, ny = -ux, out = 3.6, w = [0, 10, st, 3];
      const [x0, y0] = r[e.i], cx = x0 + ux * t, cy = y0 + uy * t, z1 = ground + 1.5, z0 = ground + 0.15, zb = ground - 1;
      const A = [cx - ux * wd / 2, cy - uy * wd / 2], B = [cx + ux * wd / 2, cy + uy * wd / 2];
      const D = [A[0] + nx * out, A[1] + ny * out], C = [B[0] + nx * out, B[1] + ny * out];
      const k = Math.hypot(1.35, out), sx = nx * 1.35 / k, sy = ny * 1.35 / k, sz = out / k;
      quad(vert(...A, z1, sx, sy, sz, 0, 1.5, h, step, w), vert(...D, z0, sx, sy, sz, out, 0.15, h, step, w),
           vert(...C, z0, sx, sy, sz, out, 0.15, h, step, w), vert(...B, z1, sx, sy, sz, 0, 1.5, h, step, w));
      quad(vert(...A, zb, -ux, -uy, 0, 0, -1, h, step, w), vert(...D, zb, -ux, -uy, 0, out, -1, h, step, w),
           vert(...D, z0, -ux, -uy, 0, out, 0.15, h, step, w), vert(...A, z1, -ux, -uy, 0, 0, 1.5, h, step, w));
      quad(vert(...C, zb, ux, uy, 0, out, -1, h, step, w), vert(...B, zb, ux, uy, 0, 0, -1, h, step, w),
           vert(...B, z1, ux, uy, 0, 0, 1.5, h, step, w), vert(...C, z0, ux, uy, 0, out, 0.15, h, step, w));
    };

    // A cornice along the top of each street wall that has one: fascia, top and soffit, mitred where two meet.
    // ponytail: street walls only and open at the ends (~+16% vertices); returns round the sides need lot lines
    const cornices = (r, edges, topZ, [d, hc]) => {
      const H = topZ - ground, z0 = topZ - hc, w = [0, 10, st, 8 | 3];
      edges.forEach((e, k) => {
        if(!e.cornice) return;
        const join = o => { const c = 1 + o.nx * e.nx + o.ny * e.ny; return o.cornice && c > 0.7 ? [(o.nx + e.nx) / c, (o.ny + e.ny) / c] : [e.nx, e.ny]; };
        const [x0, y0] = r[e.i], [x1, y1] = r[(e.i + 1) % r.length];
        const [ax, ay] = join(edges.at(k - 1)), [bx, by] = join(edges[(k + 1) % edges.length]);
        const p0 = [x0 + ax * d, y0 + ay * d], p1 = [x1 + bx * d, y1 + by * d], u0 = e.a, u1 = e.a + e.len;
        quad(vert(...p0, z0, e.nx, e.ny, 0, u0, H - hc, H, trim, w), vert(...p1, z0, e.nx, e.ny, 0, u1, H - hc, H, trim, w),
             vert(...p1, topZ, e.nx, e.ny, 0, u1, H, H, trim, w), vert(...p0, topZ, e.nx, e.ny, 0, u0, H, H, trim, w));
        quad(vert(x0, y0, topZ, 0, 0, 1, u0, H, H, trim, w), vert(...p0, topZ, 0, 0, 1, u0, H, H, trim, w),
             vert(...p1, topZ, 0, 0, 1, u1, H, H, trim, w), vert(x1, y1, topZ, 0, 0, 1, u1, H, H, trim, w));
        quad(vert(x0, y0, z0, 0, 0, -1, u0, H - hc, H, trim, w), vert(x1, y1, z0, 0, 0, -1, u1, H - hc, H, trim, w),
             vert(...p1, z0, 0, 0, -1, u1, H - hc, H, trim, w), vert(...p0, z0, 0, 0, -1, u0, H - hc, H, trim, w));
      });
    };

    for(const [h, local] of parts){
      const topZ = ground + h, cor = h >= 7 && CORNICE[st];
      for(const [r, { edges, runs }] of local){
        for(const run of runs){
          // bays: n = round(usable length / typical bay), stretched to fit between the corner piers
          let n = 0, b = 1, p = 0;
          if(run.code === 0 || run.code === 3){
            n = st === S.row && run.len >= 4.2 && run.len <= 9.5 ? 3 : Math.min(255, Math.round((run.len - 2 * PIER[st]) / BAY[st]));
            if(n >= 1){ p = PIER[st]; b = (run.len - 2 * p) / n; } else n = 0;
          }
          const cornice = !!cor && run.code === 3 && run.len >= 3;
          const w = [n, Math.min(255, Math.round(b * 10)), st, run.code | (shops && run.code === 3 ? 4 : 0) | (cornice ? 8 : 0)];
          for(const e of run.edges){
            const [x0, y0] = r[e.i], [x1, y1] = r[(e.i + 1) % r.length], u0 = (e.a - p) / b, u1 = (e.a + e.len - p) / b;
            e.nx = e.dy / e.len; e.ny = -e.dx / e.len; e.cornice = cornice;
            quad(vert(x0, y0, base, e.nx, e.ny, 0, u0, base - ground, h, wall, w), vert(x1, y1, base, e.nx, e.ny, 0, u1, base - ground, h, wall, w),
                 vert(x1, y1, topZ, e.nx, e.ny, 0, u1, h, h, wall, w), vert(x0, y0, topZ, e.nx, e.ny, 0, u0, h, h, wall, w));
          }
          // the stoop climbs to the door in the first or last bay; FACADE_GLSL picks the same one
          if(st === S.row && run.code === 3 && n >= 2) stoop(r, run, p + ((sd < 128 ? 0 : n - 1) + 0.5) * b, Math.min(1.7, b), h);
        }
        if(cor) cornices(r, edges, topZ, cor);
      }

      const flat = local.flatMap(([r]) => r), k = nv, w = [0, 10, st, 0];
      for(const [px, py] of flat) vert(px, py, topZ, 0, 0, 1, px, py, h, roof, w);
      const faces = ShapeUtils.triangulateShape(local[0][0].map(([px, py]) => new Vector2(px, py)),
                                               local.slice(1).map(([r]) => r.map(([px, py]) => new Vector2(px, py))));
      for(const [i, j, l] of faces){
        const [ax, ay] = flat[i], [bx, by] = flat[j], [cx, cy] = flat[l];
        const up = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0;
        tri(k + i, up ? k + j : k + l, up ? k + l : k + j);
      }
    }
  });
  start[list.length] = ni;
  return { pos:pos.slice(0, nv * 3), nor:nor.slice(0, nv * 3), fac:fac.slice(0, nv * 3), info:info.slice(0, nv * 4),
           bay:bay.slice(0, nv * 4), idx:idx.slice(0, ni), bin:bins, start };
}

/* -------------------------------------------------------------------- TREES */
const linear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

// Per kind: one instance matrix (scaled to crown radius r and height h, turned at random) and tint each.
function trees(list, merc, metres, elevation){
  const out = {};
  for(const kind of [0, 1]){
    const mine = list.filter(t => t[2] === kind);
    if(!mine.length) continue;
    const mat = new Float32Array(mine.length * 16), col = new Float32Array(mine.length * 3);
    mine.forEach(([u, v, , h, r, colour], i) => {
      const [mx, my] = merc(u, v), [px, py] = metres(mx, my);
      const k = Math.abs(Math.sin(u * 12.9898 + v * 78.233) * 43758.5453) % 1;
      const a = k * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r;
      mat.set([c, s, 0, 0, -s, c, 0, 0, 0, 0, h, 0, px, py, elevation(mx, my) - 0.3, 1], i * 16);
      const hex = colour || PARK_GREENS[(k * 97 | 0) % PARK_GREENS.length], bright = 1.8 + 0.3 * ((k * 7) % 1);
      // the leaf texture and crown shading darken it again, hence the boost
      for(let j = 0; j < 3; j++) col[i * 3 + j] = linear(parseInt(hex.slice(1 + 2 * j, 3 + 2 * j), 16) / 255) * bright;
    });
    out[kind ? 'conifer' : 'broadleaf'] = { mat, col };
  }
  return out;
}

/* ------------------------------------------------------------------ STATUES */
// Same order as STATUE_KINDS and STATUE_MATERIALS in scripts/tiles.py.
const STATUE_KINDS = ['figure', 'seated', 'bust', 'equestrian', 'animal', 'obelisk', 'flagstaff', 'bethesda'];
const STONE_COLOURS = [   // linear RGB
  [0.10, 0.075, 0.05],    // bronze, waxed dark the way NYC Parks keeps it
  [0.80, 0.56, 0.22],     // gilded
  [0.74, 0.73, 0.69],     // marble
  [0.36, 0.31, 0.29],     // granite
  [0.58, 0.53, 0.43],     // limestone
  [0.20, 0.23, 0.26],     // bluestone
  [0.17, 0.09, 0.06]];    // brownstone

/* Per group: one matrix and colour per statue. Figures are unit-height models scaled to their
   recorded height and stood on their pedestal; pedestals are unit boxes scaled to their recorded
   size and sunk a metre to meet sloping ground. Groups are '<kind>:metal' / '<kind>:stone' and 'pedestal'. */
function statues(list, merc, metres, elevation){
  const groups = {};
  const add = (key, m, c) => { (groups[key] ||= { mat:[], col:[] }).mat.push(...m); groups[key].col.push(...c); };
  for(const [u, v, kind, fh, ph, pw, pd, fm, pm] of list){
    const [mx, my] = merc(u, v), [px, py] = metres(mx, my), z = elevation(mx, my);
    const name = STATUE_KINDS[kind];
    const a = name === 'bethesda' ? Math.PI : (Math.abs(Math.sin(u * 3.7 + v * 1.3) * 43758.5453) % 1) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    if(ph > 0) add('pedestal', [c * pd, s * pd, 0, 0, -s * pw, c * pw, 0, 0, 0, 0, ph + 1, 0, px, py, z - 1, 1], STONE_COLOURS[pm]);
    const k = name === 'bethesda' ? 1 : fh;
    add(`${name}:${fm <= 1 ? 'metal' : 'stone'}`, [c * k, s * k, 0, 0, -s * k, c * k, 0, 0, 0, 0, k, 0, px, py, z + ph, 1], STONE_COLOURS[fm]);
  }
  const out = {};
  for(const [key, g] of Object.entries(groups)) out[key] = { mat:new Float32Array(g.mat), col:new Float32Array(g.col) };
  return out;
}

/* ------------------------------------------------------------ GROUND SHADOWS */
// A 10 m grid over the tile's terrain, lifted a little, that only shows the shadows falling on it.
function ground(x, y, N, metres, elevation){
  const n = 93, pos = new Float32Array((n + 1) * (n + 1) * 3), idx = new Uint16Array(n * n * 6);
  for(let j = 0; j <= n; j++) for(let i = 0; i <= n; i++){
    const mx = (x + i / n) / N, my = (y + j / n) / N, [px, py] = metres(mx, my);
    pos.set([px, py, elevation(mx, my) + 1.5], (j * (n + 1) + i) * 3);
  }
  let k = 0;
  for(let j = 0; j < n; j++) for(let i = 0; i < n; i++){
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    idx.set([a, c, b, b, c, d], k); k += 6;   // y runs south in mercator, so this winds counter-clockwise from above
  }
  return { pos, idx };
}
