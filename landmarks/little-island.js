/* Little Island (Heatherwick Studio with MNLA, 2021), Pier 55 in the Hudson off West 13th Street.

   A park of 2.4 acres held up out of the river on 132 precast concrete "tulips": pots on piles, their tops
   tiling together into one planted landscape. The landscape rises from about 15 ft above the water by
   the two walkways to 62 ft at the south-west overlook, with lesser peaks at the north-west and
   south-east overlooks.

   Sources: OpenStreetMap for the outline (a square 98 m across on Manhattan's grid, 9,560 m²), the two
   walkways and the overlooks; published figures for the tulips and the heights. The heights between the
   overlooks, the pots' shape and the trees are from photographs, so they're close rather than measured.

   Plan coordinates: metres from the middle, u along the grid to the east-south-east, v to the
   north-north-east; the group turns them to true east/north. Heights are from the island's anchor,
   which the elevation model puts about 1.5 m above the river. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, geo, rng } from './chrysler.js';

const GRID = 29 * Math.PI / 180, WATER = -1.5, CELL = 8.15, SLAB = 1;
// the outline, east/north metres from the anchor (OpenStreetMap, simplified to 1.5 m)
const OUTLINE = [[-19.3, 66.5], [7, 52.5], [10.6, 48.4], [21.5, 44.3], [26.4, 38.5], [37.3, 36.2], [41.4, 31.7], [66.2, 19],
  [57.2, 0.5], [52.2, -4.1], [48.6, -14.5], [44.1, -19], [36.8, -38.5], [27.8, -49.3], [19.6, -66.5], [-65.4, -19.5],
  [-56.4, -0.5], [-51.8, 3.6], [-48.7, 14.9], [-44.2, 18.5], [-44.2, 24], [-36, 39.8]];
const WALKS = [[[37.3, -35.7], [87.5, -63.3], [83.4, -70.6], [33.7, -43.4], [36.8, -38.5]],
               [[108.3, 27.6], [104.7, 20.8], [43.6, 54.7], [33.2, 35.7], [26.9, 39.4], [40.9, 64.7]]];
const toPlan = ([x, y]) => [x * Math.cos(GRID) - y * Math.sin(GRID), x * Math.sin(GRID) + y * Math.cos(GRID)];
const toEN = ([u, v, ...rest]) => [u * Math.cos(GRID) + v * Math.sin(GRID), -u * Math.sin(GRID) + v * Math.cos(GRID), ...rest];
const PLAN = OUTLINE.map(toPlan);

// The landscape's height: low by the walkways (the east corner), peaks at the three overlooks.
// The corners lift sharply into the overlooks, the middle stays a low lawn, like a leaf curling up at its tips.
const gauss = (u, v, cu, cv, s) => Math.exp(-((u - cu) ** 2 + (v - cv) ** 2) / (2 * s * s));
const top = (u, v) => 3 + 14.4 * gauss(u, v, -48, -49, 22) + 10 * gauss(u, v, -49, 49, 19) + 5.5 * gauss(u, v, 49, -49, 17);

const inside = ([u, v]) => {                         // even-odd test against the outline
  let c = false;
  for(let i = 0, j = PLAN.length - 1; i < PLAN.length; j = i++){
    const [ui, vi] = PLAN[i], [uj, vj] = PLAN[j];
    if((vi > v) !== (vj > v) && u < (uj - ui) * (v - vi) / (vj - vi) + ui) c = !c;
  }
  return c;
};
// the tulips: one per grid cell whose middle is on the island
const CELLS = [];
for(let i = 0; i < 12; i++) for(let j = 0; j < 12; j++){
  const c = [-44.8 + i * CELL, -44.8 + j * CELL];
  if(inside(c)) CELLS.push([i, j, ...c]);
}

export default {
  name: 'Little Island',
  lng: -74.010614, lat: 40.742006, z: 1.5,
  hide: { bins: [] },
  trees: grove(),
  build(){
    const k = kit();
    // pots and piles in plain concrete; no ink, or every pot's rim would show through the landscape above it
    const concrete = Object.assign(plain(0xd9d3c7, 0.85), { alphaTest:0.01 }), planting = facade(16, 16, 12, paintPlanting, 0.02);
    const edge = plain(0xcfc8bb, 0.85), deck = plain(0xb9b2a6, 0.85);
    k.add(pots(), concrete);
    k.add(landscape(), planting);
    k.add(rim(), edge);
    const g = k.group();
    g.rotation.z = -GRID;
    // the walkways from Hudson River Park, decks a metre thick at the park's level
    const w = kit();
    for(const r of WALKS.map(ccw)){ w.add(cap(r, 3, 1), deck); w.add(cap(r, 2, -1), deck); w.add(walls(r, 2, 3, { bay:2, vz:1 }), deck); }
    return new THREE.Group().add(g, w.group());
  }
};

const ccw = r => r.reduce((a, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return a + x * v - u * y; }, 0) > 0 ? r : [...r].reverse();

/* Each pot flares from its pile to a rounded square that fills its cell, like a tulip's cup, its rim
   following the landscape's slope just under it. Pot depth grows with the height it stands to. */
function pots(){
  const P = [], I = [], SIDES = 32, RINGS = 7, a = CELL / 2 - 0.05, parts = [];
  for(const [, , cu, cv] of CELLS){
    const zt = top(cu, cv) - SLAB, H = Math.min(5, Math.max(1.5, 0.35 * (zt - WATER))), zb = zt - H, base = P.length / 3;
    for(let t = 0; t <= RINGS; t++){
      const f = t / RINGS, e = 2 + 8 * f;                        // circle at the pile to near-square at the rim
      for(let s = 0; s < SIDES; s++){
        const th = s / SIDES * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
        const R = a / (Math.abs(c) ** e + Math.abs(sn) ** e) ** (1 / e), r = 0.8 + (R - 0.8) * f ** 1.8;
        const u = cu + r * c, v = cv + r * sn;
        P.push(u, v, zb + (top(u, v) - SLAB - 0.02 - zb) * f);
      }
    }
    for(let t = 0; t < RINGS; t++) for(let s = 0; s < SIDES; s++){
      const p = base + t * SIDES, q = (s + 1) % SIDES;
      I.push(p + s, p + q, p + SIDES + q, p + s, p + SIDES + q, p + SIDES + s);
    }
    parts.push(new THREE.CylinderGeometry(0.55, 0.65, zb - WATER + 3, 10, 1, true).rotateX(Math.PI / 2).translate(cu, cv, (zb + WATER - 3) / 2).toNonIndexed());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  const flat = g.toNonIndexed();
  flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count * 2), 2));
  return merge([flat, ...parts]);
}
function merge(gs){
  const g = new THREE.BufferGeometry();
  for(const a of ['position', 'normal', 'uv']) g.setAttribute(a, new THREE.Float32BufferAttribute(gs.flatMap(x => [...x.attributes[a].array]), gs[0].attributes[a].itemSize));
  return g;
}
// The planted top: one surface over every cell, shared corners so it reads as one landscape.
function landscape(){
  const P = [], N = [], U = [], at = (u, v) => [u, v, top(u, v)];
  for(const [, , cu, cv] of CELLS){
    const h = CELL / 2, m = at(cu, cv), c = [at(cu - h, cv - h), at(cu + h, cv - h), at(cu + h, cv + h), at(cu - h, cv + h)];
    for(let i = 0; i < 4; i++) for(const p of [m, c[i], c[(i + 1) % 4]]){ P.push(...p); N.push(0, 0, 1); U.push(p[0] / 16, p[1] / 16); }
  }
  const g = geo(P, N, U);
  g.computeVertexNormals();
  return g;
}
// The landscape's edge: a metre-deep band of concrete round the outside, where the pots' rims show.
function rim(){
  const P = [], U = [], cells = new Set(CELLS.map(([i, j]) => i + ',' + j)), h = CELL / 2;
  for(const [i, j, cu, cv] of CELLS){
    for(const [di, dj, a, b] of [[0, -1, [-h, -h], [h, -h]], [1, 0, [h, -h], [h, h]], [0, 1, [h, h], [-h, h]], [-1, 0, [-h, h], [-h, -h]]]){
      if(cells.has((i + di) + ',' + (j + dj))) continue;
      const A = [cu + a[0], cv + a[1]], B = [cu + b[0], cv + b[1]], za = top(...A), zb = top(...B);
      for(const [p, z, uu] of [[A, za - SLAB, 0], [B, zb - SLAB, 1], [B, zb, 1], [A, za - SLAB, 0], [B, zb, 1], [A, za, 0]]){ P.push(p[0], p[1], z); U.push(uu, 0); }
    }
  }
  const g = geo(P, new Array(P.length).fill(0), U);
  g.computeVertexNormals();
  return g;
}

// Young trees on the slopes and round the edges, clear of the Amph's seats and the central lawn.
function grove(){
  const r = rng(55), out = [], greens = ['#4f6b2c', '#5a7633', '#62803a', '#6b8540', '#466229'];
  for(const [, , cu, cv] of CELLS){
    if(Math.hypot(cu + 36, cv - 21.5) < 13 || Math.hypot(cu, cv) < 11 || r() > 0.55) continue;
    const u = cu + (r() - 0.5) * 4, v = cv + (r() - 0.5) * 4;
    out.push([u, v, 5.5 + 3 * r(), 2.2 + r(), greens[(r() * greens.length) | 0], top(u, v)]);
  }
  return out.map(toEN);
}

// Lawn and planting beds: greens in patches.
function paintPlanting(R, A, P){
  const r = rng(13);
  R(0, 0, 16, 16, '#6f8c45');
  for(let i = 0; i < 70; i++){
    const x = 1 + r() * 14, y = 1 + r() * 14, s = 0.4 + r() * 1.4, n = 7;
    P(Array.from({ length:n }, (_, k) => [x + s * Math.cos(k / n * 6.283) * (0.7 + 0.3 * r()), y + s * Math.sin(k / n * 6.283) * (0.7 + 0.3 * r())]), r() < 0.5 ? '#58732f' : '#87a356');
  }
}
