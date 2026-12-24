/* Chrysler Building (William Van Alen, 1930), 405 Lexington Avenue.

   Sources: NYC Building Footprints (BIN 1036156) for the lot; the OpenStreetMap building parts of the
   tower (way 42500770 and its parts) for the setback outlines, the shaft, the Maltese-cross top and the
   seven crown tiers, shifted 2.3 m north onto the city's lot; Wikipedia/LPC for the published figures:
   roof 925 ft (282 m), top floor 899 ft (274 m), spire tip 1,046 ft (319 m), 77 floors, the needle
   185 ft long and 8 ft square at its base, setbacks at floors 16, 18, 23, 28 and 31, the lowest
   sixteen floors on the lot lines with a recess above the fourth floor, the 31st-floor radiator-cap
   gargoyles and hubcap frieze, the 61st-floor eagles, and the crown: a cruciform groin vault of seven
   concentric Nirosta-steel arches with triangular windows. OSM's heights come out low against those
   floors, so its levels are stretched to put the 31st floor at 108 m and the 61st at 215 m
   (3.55 m storeys over a 4.9 m ground floor).
   Facades: black granite ground floor, white Georgia marble to the 4th floor, white brick above;
   aluminium spandrels on floors 16-24, grey and black zigzag bands at 24-27; on the shaft, columns of
   windows with grey-and-white striped spandrels and horizontal black brick bands on the corners.

   Plan coordinates are metres on the Manhattan grid around the tower axis: a along 42nd Street (east-
   south-east), b up Lexington Avenue (north-north-east); the group turns them to true east/north.

   This file also exports the small facade/geometry kit the other tower modules share (textured walls,
   caps, plan helpers), the way st-patricks.js shares its gothic kit. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GRID = 29.0 * Math.PI / 180;       // Lexington Avenue's bearing from the footprint
const FLOOR = 3.55, GROUND = 4.9;
const at = n => GROUND + (n - 2) * FLOOR;    // foot of storey n
const Z31 = at(31), Z61 = at(61);            // 108 m, 215 m
const SHAFT = [14.3, 17.55];                 // shaft half-widths across a and b (OSM)

export default {
  name: 'Chrysler Building',
  lng: -73.9753285, lat: 40.7516217,         // the tower axis, under the needle
  hide: { bins: ['1036156'] },
  build(){
    const k = kit();
    const roof = plain(0x75716b, 0.95), granite = plain(0x232325, 0.4);
    const base = facade(2.0, Z31, 12, paintBase, 0.05);
    const sideA = facade(2 * SHAFT[0] - 2.6, 4 * FLOOR, 14, R => paintShaft(R, 2 * SHAFT[0] - 2.6), 0.05);
    const sideB = facade(2 * SHAFT[1] - 2.6, 4 * FLOOR, 14, R => paintShaft(R, 2 * SHAFT[1] - 2.6), 0.05);
    const corner = facade(2.0, 4 * FLOOR, 14, paintCorner, 0.05);
    const crownWall = facade(2.0, 4 * FLOOR, 16, paintCrownWall, 0.2);
    const arch = facade(2, 2, 160, paintArch, 0.3);
    const steel = facade(1, 1, 4, R => R(0, 0, 1, 1, '#c9cdd1', 0.55, 0.3), 0.3);
    const blk = (ring, z0, z1, mat, o) => { k.add(walls(ring, z0, z1, o), mat); k.add(cap(ring, z1, 1), roof); };
    const B = { bay:2.0, vz:Z31 };

    // The lot (NYC footprint, around the tower axis). Floors 1-4 fill it; the 16-storey base keeps to the
    // lot lines but for the light court above the fourth floor on the east side.
    const lot = [[-32.19, -30.91], [18.34, -31.04], [20.77, -13.23], [22.92, -3.17], [29.54, 21.46], [29.5, 29.71], [-32.22, 29.88]];
    blk(lot, 0, at(5), base, B);
    const court = clip(clip(lot, 0, 1, -13.35, -1), 0, 1, 12.2, 1);           // the strip between b = -13.35 and 12.2
    const south = clip(lot, 0, 1, -13.35, 1), north = clip(lot, 0, 1, 12.2, -1);
    for(const r of [south, north]) blk(r, at(5), at(17), base, B);
    blk(clip(court, 1, 0, 14.3, 1), at(5), at(17), base, B);                  // Lexington side of the court, up with the base
    // floors 17-18, 19-23, 24-28: the wings step back from Lexington and the side streets
    blk([[-26.4, -25.95], [21.1, -25.95], [22.6, -13.35], [-26.4, -13.35]], at(17), at(19), base, B);
    blk([[-26.6, 12.15], [25.8, 12.15], [25.8, 25.15], [-26.6, 25.15]], at(17), at(19), base, B);
    blk([[-23.6, -23.35], [22.5, -23.35], [22.5, -13.35], [-23.6, -13.35]], at(19), at(24), base, B);
    blk([[-23.7, 12.15], [23.05, 12.15], [23.05, 22.3], [-23.7, 22.3]], at(19), at(24), base, B);
    blk(rect(-SHAFT[0], -20.2, SHAFT[0], 19.25), at(17), Z31, base, B);       // 29th-30th: the podium under the shaft
    for(const [sa, sb] of [[1, 1], [-1, 1], [-1, -1], [1, -1]])               // radiator-cap gargoyles at the podium corners
      k.add(box(sa * (SHAFT[0] + 0.4), sb > 0 ? 19.65 : -20.6, Z31, 1.0, 3.4, 1.6, Math.atan2(sb, sa) - Math.PI / 2), steel);

    // The shaft, floors 31-60, with re-entrant corners that carry the black brick bands.
    const [A, Bh] = SHAFT, N = 1.3;
    const shaft = [[-A + N, -Bh], [A - N, -Bh], [A - N, -Bh + N], [A, -Bh + N], [A, Bh - N], [A - N, Bh - N], [A - N, Bh],
                   [-A + N, Bh], [-A + N, Bh - N], [-A, Bh - N], [-A, -Bh + N], [-A + N, -Bh + N]];
    shaft.forEach((p, i) => {
      const q = shaft[(i + 1) % shaft.length], face = i % 3 === 0;
      k.add(walls([p, q], Z31, at(57), face ? { fit:true, vz:4 * FLOOR, open:true } : { bay:2.0, vz:4 * FLOOR, open:true }),
            face ? (i % 6 === 0 ? sideA : sideB) : corner);
    });
    k.add(cap(shaft, at(57), 1), roof);
    // floors 57-61: the Maltese cross, corners cut back on a diagonal
    const cross = [];
    for(const [sa, sb] of [[1, -1], [1, 1], [-1, 1], [-1, -1]]){
      const pts = [[14.3, 9.5], [12.7, 9.5], [9.5, 12.7], [9.4, 17.55]].map(([x, y]) => [sa * x, sb * y]);
      cross.push(...(sa * sb > 0 ? pts : pts.reverse()));
    }
    k.add(walls(cross, at(57), Z61, { bay:2.0, vz:4 * FLOOR }), corner);
    k.add(cap(cross, Z61, 1), steel);
    // the eagles: two at each cut corner, looking out on the diagonals
    for(const [sa, sb] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) for(const [x, y] of [[13.4, 10.2], [10.2, 13.4]])
      k.add(box(sa * (x + 1.1), sb * (y + 1.1), Z61 - 1.8, 1.1, 3.6, 1.8, Math.atan2(sb, sa) - Math.PI / 2), steel);

    // The crown: floors 61-66 rise as a square with the cross arms carried out to the shaft faces under
    // arches, then seven nested groin-vaulted tiers, each a square whose four faces end in a semicircular arch.
    vault(k, [-14.3, 14.3], 6.8, 235.2, Z61, 'a', arch, steel, crownWall, true);
    vault(k, [-14.85, 14.85], 6.5, 235.5, Z61, 'b', arch, steel, crownWall, true);
    const tiers = [[11.1, 247.6], [9.8, 254.1], [8.25, 260.6], [6.75, 267.1], [4.8, 272.7], [3.95, 277.3], [2.85, 282]];
    tiers.forEach(([hw, top], i) => {
      const zs = top - hw, z0 = i ? tiers[i - 1][1] - tiers[i - 1][0] - 1 : Z61;
      for(const ax of ['a', 'b']) vault(k, [-hw, hw], hw, zs, z0, ax, arch, steel, i ? null : crownWall);
    });
    // the needle: 185 ft, 8 ft square at its foot, ribbed steel
    k.add(frustum(1.75, 1.2, 262.6, 284, 8), steel);
    k.add(frustum(1.2, 0.5, 284, 300, 8), steel);
    k.add(frustum(0.5, 0.04, 300, 319, 8), steel);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

/* A groin-vault tier: a barrel along a (or b) over `span`, half-width hw across, springing at zs. Its two
   arched end walls run down to z0 in the arch texture (U across the face, V = 0.5 at the springing, 1 at
   the apex). With `low`, the end walls stop at the springing and the walls below take that material
   (and with `sides`, the barrel's long sides too, for the cross arms). */
function vault(k, span, hw, zs, z0, axis, archMat, roofMat, low = null, sides = false){
  const n = 14, P = [], Nn = [], U = [];
  const tf = axis === 'a' ? (a, b) => [a, b] : (a, b) => [-b, a];
  const put = (arr, nrm, uv, a, b, z, na, nb, nz, u, v) => { arr.push(...tf(a, b), z); nrm.push(...tf(na, nb), nz); uv.push(u, v); };
  for(let i = 0; i < n; i++){                                  // the barrel: (a, hw cos t, zs + hw sin t)
    const t0 = i / n * Math.PI, t1 = (i + 1) / n * Math.PI;
    for(const [a, t] of [[span[0], t0], [span[1], t1], [span[1], t0], [span[0], t0], [span[0], t1], [span[1], t1]])
      put(P, Nn, U, a, hw * Math.cos(t), zs + hw * Math.sin(t), 0, Math.cos(t), Math.sin(t), a / 4, t * hw / 4);
  }
  k.add(geo(P, Nn, U), roofMat);
  const zl = low ? zs : z0, W = [], WN = [], WU = [];
  for(const s of [1, -1]){
    const a = span[s > 0 ? 1 : 0], pw = ([b, z]) => put(W, WN, WU, a, b, z, s, 0, 0, 0.5 + s * b / (2 * hw), (z - zs + hw) / (2 * hw));
    const tris = [];
    for(let i = 0; i < n; i++){
      const t0 = i / n * Math.PI, t1 = (i + 1) / n * Math.PI;
      tris.push([[0, zl], [hw * Math.cos(t0), zs + hw * Math.sin(t0)], [hw * Math.cos(t1), zs + hw * Math.sin(t1)]]);
    }
    if(!low) tris.push([[hw, zl], [hw, zs], [0, zl]], [[-hw, zl], [0, zl], [-hw, zs]]);
    for(const t of tris) (s > 0 ? t : [t[0], t[2], t[1]]).forEach(pw);
  }
  k.add(geo(W, WN, WU), archMat);
  if(low){
    const r = [[span[0], -hw], [span[1], -hw], [span[1], hw], [span[0], hw]].map(([a, b]) => tf(a, b));
    for(const [i, j] of sides ? [[0, 1], [1, 2], [2, 3], [3, 0]] : [[1, 2], [3, 0]])
      k.add(walls([r[i], r[j]], z0, zs, { bay:2.0, vz:4 * FLOOR, open:true }), low);
  }
}

/* ---------------------------------------------------------------- facades (metres, y up from the tile's foot) */
function paintBase(R){
  const brick = '#dcd8cf', marble = '#e2ded6', win = '#2b3036', alu = '#8d9093';
  R(0, 0, 2, Z31, brick);
  R(0, 0, 2, GROUND, '#1f1f21', 0, 0.35);                                     // black granite
  R(0.15, 0.4, 1.85, GROUND - 0.5, win, 1, 0.1);
  R(0, GROUND, 2, at(5), marble);
  for(let f = 2; f < 31; f++){
    const z = at(f);
    if(f >= 16 && f < 24){ R(0.45, z, 1.55, z + FLOOR, alu, 0.3, 0.4); R(0.45, z + 1.05, 1.55, z + FLOOR - 0.15, win, 1, 0.1); continue; }
    R(0.5, z + 1.0, 1.5, z + FLOOR - 0.35, win, 1, 0.1);
    if(f < 16 && f % 2 === 0) R(0, z + 0.2, 2, z + 0.45, marble);           // basket-weave marble bands
  }
  for(let z = at(24); z < at(28); z += 0.9) R(0, z, 2, z + 0.3, z % 1.8 < 0.9 ? '#6d6e70' : '#2d2d2f');
  for(let f = 24; f < 28; f++) R(0.5, at(f) + 1.0, 1.5, at(f) + FLOOR - 0.35, win, 1, 0.1);
  R(0, at(30) + 0.8, 2, Z31, '#9a9a99');                                      // 31st-floor frieze: hubcaps and fenders
  R(0.55, at(30) + 1.2, 1.45, at(30) + 2.6, '#d9dcdf', 0.5, 0.3);
  R(0.85, at(30) + 1.6, 1.15, at(30) + 2.2, '#55585b');
}
function paintShaft(R, W){
  const brick = '#dedbd3', grey = '#a3a29e', win = '#2a2f35', rand = rng(Math.round(W * 10));
  R(0, 0, W, 4 * FLOOR, brick);
  const cols = Math.round((W - 2) / 1.9), pitch = (W - 2) / cols;
  for(let f = 0; f < 4; f++) for(let i = 0; i < cols; i++){
    const x = 1 + i * pitch, z = f * FLOOR;
    for(let s = 0; s < 4; s++) R(x + 0.35 + s * 0.3, z, x + 0.5 + s * 0.3, z + 1.0, grey);   // striped spandrel
    const blind = rand() < 0.2;
    R(x + 0.45, z + 1.0, x + pitch - 0.45, z + FLOOR - 0.3, blind ? '#5d5b57' : win, blind ? 0.3 : 1, blind ? 0.6 : 0.1);
  }
  for(let f = 0; f < 4; f++) for(const x of [0, W - 1]){                       // corner bands of black brick
    R(x, f * FLOOR + 0.2, x + 1, f * FLOOR + 0.75, '#2a2a2b');
    R(x, f * FLOOR + 2.0, x + 1, f * FLOOR + 2.5, '#2a2a2b');
  }
}
function paintCorner(R){
  R(0, 0, 2, 4 * FLOOR, '#dedbd3');
  for(let f = 0; f < 4; f++){
    R(0, f * FLOOR + 0.2, 2, f * FLOOR + 0.75, '#2a2a2b');
    R(0, f * FLOOR + 2.0, 2, f * FLOOR + 2.5, '#2a2a2b');
    R(0.55, f * FLOOR + 0.95, 1.45, f * FLOOR + 1.85, '#2a2f35', 1, 0.1);
  }
}
function paintCrownWall(R){
  R(0, 0, 2, 4 * FLOOR, '#d8d6d0');
  for(let f = 0; f < 4; f++){
    R(0.4, f * FLOOR + 0.9, 1.6, f * FLOOR + FLOOR - 0.3, '#2a2f35', 1, 0.1);
    R(0, f * FLOOR, 2, f * FLOOR + 0.25, '#b9bcbf', 0.4, 0.35);
  }
}
// One arch face, 2 x 2 units: the springing at y = 1, the apex at y = 2. Steel ribs between triangular
// windows that radiate from the arch's centre.
function paintArch(R, A, P){
  R(0, 0, 2, 2, '#c6cacf', 0.55, 0.3);
  const n = 9;
  for(let i = 0; i < n; i++){
    const t = (i + 0.5) / n * Math.PI, dt = Math.PI / n * 0.36, pol = (r, a) => [1 + r * Math.cos(a), 1 + r * Math.sin(a)];
    P([pol(0.6, t - dt), pol(0.6, t + dt), pol(0.92, t)], '#23292f', 0.9, 0.1);
    P([pol(0.32, t - dt * 0.8), pol(0.32, t + dt * 0.8), pol(0.55, t)], '#2a3036', 0.9, 0.1);
  }
  R(0, 0, 2, 1, '#c6cacf', 0.55, 0.3);
  for(let x = 0.12; x < 2; x += 0.25) P([[x, 0.15], [x + 0.16, 0.15], [x + 0.08, 0.85]], '#23292f', 0.9, 0.1);
}

/* ================================================================ shared kit
   facade(): a material from a painter. The painter gets R(x0, y0, x1, y1, colour, glass, roughness) for
   rectangles, A(...) for round-headed openings and P(points, colour, glass, roughness) for polygons, in
   metres from the tile's foot. The data map holds R = glass, G = roughness; the city has no environment
   map, so glass mirrors a painted sky (Schlick fresnel over a sky gradient, world z up). */
export function facade(wm, hm, ppm, paint, f0 = 0.04){
  const W = Math.max(1, Math.round(wm * ppm)), H = Math.max(1, Math.round(hm * ppm));
  const [cc, dc] = [0, 0].map(() => Object.assign(document.createElement('canvas'), { width:W, height:H }));
  const c = cc.getContext('2d'), d = dc.getContext('2d');
  const data = (glass, rough) => `rgb(${Math.round(glass * 255)},${Math.round(rough * 255)},0)`;
  const R = (x0, y0, x1, y1, col, glass = 0, rough = 0.88) => {
    const X = Math.round(x0 * ppm), Y = Math.round(H - y1 * ppm), w = Math.max(1, Math.round(x1 * ppm) - X), h = Math.max(1, Math.round(H - y0 * ppm) - Y);
    c.fillStyle = col; c.fillRect(X, Y, w, h);
    d.fillStyle = data(glass, rough); d.fillRect(X, Y, w, h);
  };
  const P = (pts, col, glass = 0, rough = 0.88) => {
    for(const [g, s] of [[c, col], [d, data(glass, rough)]]){
      g.fillStyle = s; g.beginPath();
      pts.forEach(([x, y], i) => i ? g.lineTo(x * ppm, H - y * ppm) : g.moveTo(x * ppm, H - y * ppm));
      g.closePath(); g.fill();
    }
  };
  const A = (x0, y0, x1, y1, col, glass, rough) => {
    const r = (x1 - x0) / 2, pts = [[x0, y0], [x1, y0]];
    for(let i = 0; i <= 10; i++){ const t = i / 10 * Math.PI; pts.push([(x0 + x1) / 2 + r * Math.cos(t), y1 - r + r * Math.sin(t)]); }
    P(pts, col, glass, rough);
  };
  paint(R, A, P);
  const t = (canvas, srgb) => {
    const x = new THREE.CanvasTexture(canvas);
    x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8;
    if(srgb) x.colorSpace = THREE.SRGBColorSpace;
    return x;
  };
  const m = new THREE.MeshStandardMaterial({ map:t(cc, true), roughnessMap:t(dc, false), roughness:1, metalness:0 });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 v = normalize(vViewPosition), r = inverseTransformDirection(reflect(-v, normal), viewMatrix);
        vec3 sky = mix(vec3(0.15, 0.16, 0.17), mix(vec3(0.62, 0.68, 0.74), vec3(0.22, 0.38, 0.62), sqrt(max(r.z, 0.0))), smoothstep(-0.2, 0.15, r.z));
        float f = ${f0.toFixed(3)} + ${(1 - f0).toFixed(3)} * pow(1.0 - clamp(dot(normal, v), 0.0, 1.0), 5.0);
        totalEmissiveRadiance += texture2D(roughnessMap, vRoughnessMapUv).r * sky * f; }`);
  };
  m.customProgramCacheKey = () => 'lm-facade-' + f0.toFixed(3);
  return m;
}
export const plain = (hex, roughness = 0.85, metalness = 0) => new THREE.MeshStandardMaterial({ color:hex, roughness, metalness });
export function rng(seed){ seed = seed % 2147483646 + 1; return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// Collects geometry per material and merges it into one mesh (or for a points material, one set of points) per material.
export function kit(){
  const parts = new Map();
  return {
    add(g, mat){ if(!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(g.index ? g.toNonIndexed() : g); },
    group(){ const g = new THREE.Group(); for(const [m, geos] of parts) g.add(new (m.isPointsMaterial ? THREE.Points : THREE.Mesh)(mergeGeometries(geos.map(clean)), m)); return g; }
  };
}
const clean = g => { for(const k of Object.keys(g.attributes)) if(!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
                     if(!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
                     return g; };
export function geo(P, N, U){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}
/* Walls of a CCW ring (or an open polyline with open:true) from z0 to z1. u = metres along the ring / bay
   (snap: whole bays per straight wall; fit: 0..1 across each wall), v = (z - v0) / vz. Gentle bends get
   smooth normals, corners stay crisp. */
export function walls(ring, z0, z1, { bay = 1, vz = 1, v0 = 0, snap = false, fit = false, open = false } = {}){
  const n = ring.length, m = open ? n - 1 : n, P = [], N = [], U = [];
  const e = ring.map((a, i) => { const b = ring[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1e-9; return [dy / L, -dx / L, L]; });
  const vn = (i, j) => { if((open && (j < 0 || j >= m)) || e[i][0] * e[j][0] + e[i][1] * e[j][1] < 0.8) return e[i];
                         const x = e[i][0] + e[j][0], y = e[i][1] + e[j][1], l = Math.hypot(x, y); return [x / l, y / l]; };
  let s = 0;
  for(let i = 0; i < m; i++){
    const a = ring[i], b = ring[(i + 1) % n], L = e[i][2];
    if(L < 1e-6) continue;
    const na = vn(i, open ? i - 1 : (i + n - 1) % n), nb = vn(i, open ? i + 1 : (i + 1) % n);
    const u0 = fit || snap ? 0 : s / bay, u1 = fit ? 1 : snap ? Math.max(1, Math.round(L / bay)) : (s + L) / bay;
    s += L;
    for(const [p, z, q, u] of [[a, z0, na, u0], [b, z0, nb, u1], [b, z1, nb, u1], [a, z0, na, u0], [b, z1, nb, u1], [a, z1, na, u0]]){
      P.push(p[0], p[1], z); N.push(q[0], q[1], 0); U.push(u, (z - v0) / vz);
    }
  }
  return geo(P, N, U);
}
export function cap(ring, z, dir){
  const P = [], N = [], U = [];
  for(const t of THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(p[0], p[1])), [])){
    let [a, b, c] = t.map(i => ring[i]);
    if(((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * dir < 0) [b, c] = [c, b];
    for(const p of [a, b, c]){ P.push(p[0], p[1], z); N.push(0, 0, dir); U.push(p[0] / 8, p[1] / 8); }
  }
  return geo(P, N, U);
}
export function frustum(r0, r1, z0, z1, n, x = 0, y = 0){
  return new THREE.CylinderGeometry(r1, r0, z1 - z0, n).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2).toNonIndexed();
}
// A box w (along heading a) by d by h, centred on (x, y) with its foot at z.
export function box(x, y, z, w, d, h, a = 0){
  return new THREE.BoxGeometry(w, d, h).toNonIndexed().rotateZ(a).translate(x, y, z + h / 2);
}
export const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const circle = (r, n, x = 0, y = 0, a0 = 0) => Array.from({ length:n }, (_, i) => [x + r * Math.cos(a0 + i / n * 2 * Math.PI), y + r * Math.sin(a0 + i / n * 2 * Math.PI)]);
export const turn = (ring, a) => { const c = Math.cos(a), s = Math.sin(a); return ring.map(([x, y]) => [x * c - y * s, x * s + y * c]); };
export const move = (ring, dx, dy) => ring.map(([x, y]) => [x + dx, y + dy]);
// Keep the part of a ring where a*x + b*y <= c (Sutherland-Hodgman against one line); sign -1 keeps >= c.
export function clip(ring, a, b, c, sign = 1){
  const f = p => sign * (a * p[0] + b * p[1] - c), out = [];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], fp = f(p), fq = f(q);
    if(fp <= 0) out.push(p);
    if(fp * fq < 0){ const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}
// A CCW ring moved d metres inward (mitred corners; fine for rings whose edges are longer than ~2d).
export function inset(ring, d){
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n];
    const e1 = norm([p[0] - a[0], p[1] - a[1]]), e2 = norm([b[0] - p[0], b[1] - p[1]]);
    const n1 = [-e1[1], e1[0]], n2 = [-e2[1], e2[0]], m = norm([n1[0] + n2[0], n1[1] + n2[1]]), k = d / Math.max(0.2, m[0] * n1[0] + m[1] * n1[1]);
    return [p[0] + m[0] * k, p[1] + m[1] * k];
  });
}
const norm = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
// A sloped band (mansard, hip, pyramid frustum) from ring `lo` at z0 to the matching ring `hi` at z1.
export function slope(lo, hi, z0, z1, { bay = 1, vz = 1 } = {}){
  const n = lo.length, P = [], N = [], U = [];
  let s = 0;
  for(let i = 0; i < n; i++){
    const j = (i + 1) % n, a = [...lo[i], z0], b = [...lo[j], z0], c = [...hi[j], z1], d = [...hi[i], z1];
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - a[0], vy = d[1] - a[1], vz2 = z1 - z0;
    let nx = uy * vz2, ny = -ux * vz2, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const L = Math.hypot(ux, uy), h = Math.hypot(vx, vy, vz2);
    for(const [p, u, v] of [[a, s, 0], [b, s + L, 0], [c, s + L, h], [a, s, 0], [c, s + L, h], [d, s, h]]){ P.push(...p); N.push(nx, ny, nz); U.push(u / bay, v / vz); }
    s += L;
  }
  return geo(P, N, U);
}
// A regular-ish octagon: a square of half-width h with corners cut c back along each face.
export const octagon = (h, c, x = 0, y = 0, hy = h) => [[h - c, -hy], [h, -hy + c], [h, hy - c], [h - c, hy], [-h + c, hy], [-h, hy - c], [-h, -hy + c], [-h + c, -hy]].map(([a, b]) => [a + x, b + y]);
