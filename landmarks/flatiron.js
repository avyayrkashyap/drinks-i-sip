/* Flatiron Building (Daniel Burnham, 1902), 175 Fifth Avenue.

   Plan: the three building lines of the NYC footprint (BIN 1016278): Broadway (bearing 6.1°), Fifth Avenue
   (29.3°) and 22nd Street, meeting at about 23° at the prow. The corners are rounded as the footprint and the
   DoITT 3D model show them: the prow on a 3.9 m radius (about 7.5 m across, three windows a storey; the
   often-quoted "6 ft" is narrower than either survey), the 22nd Street corners on 2.7 and 3.4 m.
   Height: 285 ft (87 m) to the top of the attic, 20 storeys, with the 1905 penthouse set back on the roof
   to 92.5 m. Tripartite facade: a rusticated limestone base (floors 1-4), a terracotta shaft with three
   shallow oriels on each long side (floors 7-14), and a capital of double-height arches (18-19) under the
   20th floor's small windows and the 1.7 m (5.5 ft) cornice. The 1902 one-storey "cowcatcher" shop, 13 ft
   tall, sits at the tip. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const DEG = Math.PI / 180;
// Building lines from the footprint, local metres around the anchor: [a point, heading]. CCW: Broadway north,
// Fifth Avenue south-west, 22nd Street east-south-east.
const LINES = [[[5.42, -28.82], 6.08], [[4.22, 28.03], 209.28], [[-18.65, -19.07], 119.31]];
const RADII = [2.7, 3.9, 3.4];           // corner i joins line i-1 to line i: 22nd/Broadway, the prow, Fifth/22nd
const PAIR = 5.6;                        // two window bays, pier to pier (18 bays in pairs on the long sides)
const WALL = 83.0;                       // top of the frieze under the cornice
const storey = n => n < 2 ? 0 : 5.8 + (n - 2) * 4.0;   // foot of storey n: a 5.8 m ground floor, then 4 m

export default {
  name: 'Flatiron Building',
  lng: -73.9896354, lat: 40.7410441,     // mean of the footprint polygon's vertices
  hide: { bins: ['1016278'] },
  build(){
    const wall = facade(PAIR, WALL, 20, paintFacade, 0.04), cornice = facade(1.2, 2.4, 40, paintCornice, 0);
    const shop = facade(1.5, 4.0, 40, paintShop, 0.06);
    const stone = new THREE.MeshStandardMaterial({ color:0xd2c9b9, roughness:0.85 });
    const soffit = new THREE.MeshStandardMaterial({ color:0xa89f90, roughness:0.9 });
    const roof = new THREE.MeshStandardMaterial({ color:0xa39d92, roughness:0.95 });
    const k = kit();
    const body = plan(0);

    k.add(walls(body.ring, 0, WALL, { bay:PAIR, vz:WALL }), wall);
    // belt courses: over the base, the 16th and the 17th floors
    for(const [z0, z1, o] of [[storey(5) - 0.5, storey(5) + 0.2, 0.35], [storey(17) - 0.3, storey(17) + 0.3, 0.3], [storey(18) - 0.3, storey(18) + 0.2, 0.3]]){
      const r = plan(o).ring;
      k.add(walls(r, z0, z1), stone); k.add(cap(r, z1, 1), stone); k.add(cap(r, z0, -1), soffit);
    }
    // the cornice, its soffit, then the attic and the roof
    const top = plan(1.7).ring;
    k.add(walls(top, WALL, WALL + 2.4, { bay:1.2, vz:2.4, v0:WALL }), cornice);
    k.add(cap(top, WALL, -1), soffit); k.add(cap(top, WALL + 2.4, 1), stone);
    k.add(walls(body.ring, WALL + 2.4, 87.0), stone); k.add(cap(body.ring, 87.0, 1), roof);
    // ponytail: penthouse is a plain block and all ornament lives in the textures; model the terracotta relief if street views need it.
    const pent = [[-15.8, -16.5], [1.6, -26.2], [6.6, 19.3], [4.9, 20.2]];   // 1905 penthouse, from the 3D model
    k.add(walls(pent, 87.0, 92.5), stone); k.add(cap(pent, 92.5, 1), roof);

    // three trapezoidal oriels on Broadway and on Fifth, floors 7-14
    for(const [a, b] of body.sides.slice(0, 2)) for(const f of [0.22, 0.5, 0.78]){
      const d = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...d), u = [d[0] / L, d[1] / L], n = [u[1], -u[0]];
      const c = [a[0] + d[0] * f, a[1] + d[1] * f], at = (s, o) => [c[0] + u[0] * s + n[0] * o, c[1] + u[1] * s + n[1] * o];
      const r = [at(-2.5, 0), at(-1.7, 0.6), at(1.7, 0.6), at(2.5, 0)];
      k.add(walls(r, storey(7), storey(15), { bay:PAIR, vz:WALL }), wall);
      k.add(cap(r, storey(15), 1), stone); k.add(cap(r, storey(7), -1), soffit);
    }

    // the cowcatcher: the footprint's one-storey shop at the tip, run back into the prow
    const cow = [[6.18, 29.23], [9.37, 35.44], [9.56, 35.58], [9.78, 35.67], [10.02, 35.69], [10.25, 35.64], [10.45, 35.54],
                 [10.63, 35.38], [10.75, 35.18], [10.81, 34.95], [9.97, 28.31], [9.7, 26.0], [5.9, 26.8]].reverse();
    k.add(walls(cow, 0, 4.0, { bay:1.5, vz:4.0 }), shop); k.add(cap(cow, 4.0, 1), soffit);

    return k.group();
  }
};

/* The outline offset `off` metres outward: the three lines, filleted. Returns the CCW ring and each line's
   straight run [from, to]. */
function plan(off){
  const L = LINES.map(([p, h]) => { const d = [Math.sin(h * DEG), Math.cos(h * DEG)]; return { p:[p[0] + d[1] * off, p[1] - d[0] * off], d }; });
  const ring = [], ends = [];
  for(let i = 0; i < 3; i++){
    const a = L[(i + 2) % 3], b = L[i], r = RADII[i] + off, segs = i === 1 ? 14 : 6;
    const t = ((b.p[0] - a.p[0]) * b.d[1] - (b.p[1] - a.p[1]) * b.d[0]) / (a.d[0] * b.d[1] - a.d[1] * b.d[0]);
    const C = [a.p[0] + a.d[0] * t, a.p[1] + a.d[1] * t];
    const phi = Math.acos(Math.min(1, a.d[0] * b.d[0] + a.d[1] * b.d[1])), tl = r * Math.tan(phi / 2);
    const tin = [C[0] - a.d[0] * tl, C[1] - a.d[1] * tl], o = [tin[0] - a.d[1] * r, tin[1] + a.d[0] * r];
    const v = [tin[0] - o[0], tin[1] - o[1]];
    for(let s = 0; s <= segs; s++){
      const q = phi * s / segs, c = Math.cos(q), sn = Math.sin(q);
      ring.push([o[0] + v[0] * c - v[1] * sn, o[1] + v[0] * sn + v[1] * c]);
    }
    ends.push(tin, ring[ring.length - 1]);
  }
  // line i runs from the end of corner i's arc to the start of corner i+1's
  return { ring, sides:[0, 1, 2].map(i => [ends[2 * i + 1], ends[(2 * i + 2) % 6]]) };
}

/* ---------------------------------------------------------------- facades (metres, y up from the tile's foot) */
function paintFacade(R, A){
  const lime = '#d4cbb9', terra = '#cfc4ae', joint = '#bcb19c', win = '#2f3338', frame = '#ddd6c9';
  R(0, 0, PAIR, WALL, terra);
  R(0, 0, PAIR, storey(5), lime);
  for(let y = storey(2) + 0.4; y < storey(5); y += 0.62) R(0, y, PAIR, y + 0.08, joint);          // rusticated base
  for(let y = storey(5) + 0.5; y < storey(17); y += 1.0) R(0, y, PAIR, y + 0.05, '#c3b8a3');      // banded shaft
  R(0.45, 0.5, PAIR - 0.45, 5.0, win, 1, 0.1); R(2.7, 0.5, 2.9, 5.0, '#45433f');                  // shop fronts
  R(0, 5.0, PAIR, 5.8, '#c9bfac');
  const sash = (x, y, w, h) => {
    R(x - 0.08, y - 0.08, x + w + 0.08, y + h + 0.08, frame, 0, 0.6);
    R(x, y, x + w, y + h, win, 1, 0.12); R(x, y + h / 2, x + w, y + h / 2 + 0.06, frame, 0, 0.6);
  };
  for(let f = 2; f <= 17; f++) for(const x of [0.9, 3.4]) sash(x, storey(f) + 0.9, 1.3, f < 5 ? 2.6 : 2.3);
  R(0, storey(6) + 3.4, PAIR, storey(7), '#bdb29c');                                               // meander frieze
  for(let x = 0; x < PAIR; x += 0.35) R(x, storey(6) + 3.45, x + 0.17, storey(7) - 0.05, '#d8cfbd');
  R(0.8, storey(18) - 0.2, 4.8, storey(20), '#c2b7a1');                                            // double-height arcade
  A(0.95, storey(18), 4.65, storey(20) - 0.3, win, 1, 0.12);
  R(0.95, storey(19) - 0.1, 4.65, storey(19) + 0.15, frame, 0, 0.6);
  R(2.73, storey(18), 2.87, storey(20) - 2.2, frame, 0, 0.6);
  for(const x of [1.0, 3.5]) sash(x, storey(20) + 1.3, 1.1, 1.2);                                  // 20th floor
  R(0, WALL - 1.2, PAIR, WALL, '#c6bba6');
}
function paintCornice(R){
  R(0, 0, 1.2, 2.4, '#d9d1c2');
  R(0, 0, 1.2, 0.25, '#bfb5a4');
  for(let x = 0; x < 1.2; x += 0.2) R(x, 0.35, x + 0.1, 0.6, '#a99f8e');                          // dentils
  R(0.4, 0.7, 0.8, 1.6, '#b3a998');                                                               // modillion
  R(0, 2.1, 1.2, 2.2, '#bcb2a1');
}
function paintShop(R){
  R(0, 0, 1.5, 4.0, '#2b3631', 0, 0.4);                                                           // dark green metal
  R(0.08, 0.35, 1.42, 3.0, '#2a3036', 1, 0.08);
  R(0, 3.3, 1.5, 3.45, '#55605a', 0, 0.4);
}

/* A facade material from a painter: colour map plus a data map (R = glass, G = roughness). The city has no
   environment map, so glass gets a sky reflection: Schlick fresnel times a sky gradient over a grey city, in
   world space (z up). R paints rectangles, A arch-topped openings, in metres from the tile's foot. */
function facade(wm, hm, ppm, paint, f0){
  const W = Math.round(wm * ppm), H = Math.round(hm * ppm);
  const [cc, dc] = [0, 0].map(() => Object.assign(document.createElement('canvas'), { width:W, height:H }));
  const c = cc.getContext('2d'), d = dc.getContext('2d');
  const data = (glass, rough) => `rgb(${Math.round(glass * 255)},${Math.round(rough * 255)},0)`;
  const R = (x0, y0, x1, y1, col, glass = 0, rough = 0.88) => {
    const X = Math.round(x0 * ppm), Y = Math.round(H - y1 * ppm), w = Math.max(1, Math.round(x1 * ppm) - X), h = Math.max(1, Math.round(H - y0 * ppm) - Y);
    c.fillStyle = col; c.fillRect(X, Y, w, h);
    d.fillStyle = data(glass, rough); d.fillRect(X, Y, w, h);
  };
  const A = (x0, y0, x1, y1, col, glass = 0, rough = 0.88) => {
    const r = (x1 - x0) / 2, cy = H - (y1 - r) * ppm;
    for(const [g, s] of [[c, col], [d, data(glass, rough)]]){
      g.fillStyle = s; g.beginPath(); g.moveTo(x0 * ppm, H - y0 * ppm); g.lineTo(x0 * ppm, cy);
      g.arc((x0 + x1) / 2 * ppm, cy, r * ppm, Math.PI, 0); g.lineTo(x1 * ppm, H - y0 * ppm); g.closePath(); g.fill();
    }
  };
  paint(R, A);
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
  return m;
}

/* ---------------------------------------------------------------- geometry */
function kit(){
  const parts = new Map();
  return {
    add(geo, mat){ if(!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(geo); },
    group(){ const g = new THREE.Group(); for(const [m, geos] of parts) g.add(new THREE.Mesh(mergeGeometries(geos), m)); return g; }
  };
}
function geo(P, N, U){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return g;
}
/* Walls of a CCW ring from z0 to z1: u = metres along the ring / bay, v = (z - v0) / vz. Gentle bends (the
   rounded corners) get smooth normals, real corners stay crisp. */
function walls(ring, z0, z1, { bay = 1, vz = 1, v0 = 0 } = {}){
  const n = ring.length, P = [], N = [], U = [];
  const e = ring.map((a, i) => { const b = ring[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); return [dy / L, -dx / L, L]; });
  const vn = (i, j) => { if(e[i][0] * e[j][0] + e[i][1] * e[j][1] < 0.8) return e[i];
                         const x = e[i][0] + e[j][0], y = e[i][1] + e[j][1], l = Math.hypot(x, y); return [x / l, y / l]; };
  let s = 0;
  for(let i = 0; i < n; i++){
    const a = ring[i], b = ring[(i + 1) % n], L = e[i][2];
    if(L < 1e-6) continue;
    const na = vn(i, (i + n - 1) % n), nb = vn(i, (i + 1) % n), u0 = s / bay, u1 = (s + L) / bay;
    s += L;
    for(const [p, z, m, u] of [[a, z0, na, u0], [b, z0, nb, u1], [b, z1, nb, u1], [a, z0, na, u0], [b, z1, nb, u1], [a, z1, na, u0]]){
      P.push(p[0], p[1], z); N.push(m[0], m[1], 0); U.push(u, (z - v0) / vz);
    }
  }
  return geo(P, N, U);
}
function cap(ring, z, dir){
  const P = [], N = [], U = [];
  for(const t of THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(p[0], p[1])), [])){
    let [a, b, c] = t.map(i => ring[i]);
    if(((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * dir < 0) [b, c] = [c, b];
    for(const p of [a, b, c]){ P.push(p[0], p[1], z); N.push(0, 0, dir); U.push(p[0] / 8, p[1] / 8); }
  }
  return geo(P, N, U);
}
