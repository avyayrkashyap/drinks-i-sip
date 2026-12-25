/* One Vanderbilt (Kohn Pedersen Fox, 2020), 42nd Street from Madison to Vanderbilt Avenue, beside Grand Central.

   Four volumes that taper as they rise and lean on one another, each stopping at its own height: 315 m
   (south-west), 330 m (east), 350 m (north) and the glass crown at 397 m (1,301 ft), then the mast to 427 m
   (1,401 ft). Where the first two meet, a deep slot runs down the south-east corner. The base is cut away
   beneath them on a slope, from 15 m up at Madison to 34 m at Vanderbilt, to open the view of the terminal.
   Facades: floor-high glass between spandrels of pearl-glazed terracotta, a storey of louvres at each
   mechanical floor, and paler glass screens round the crown.
   Sources: OpenStreetMap building parts (plans, heights and slopes), NYC Building Footprints (BIN 1090825),
   Wikipedia, photographs. Coordinates: metres on the Manhattan grid from the anchor, u along 42nd St (east),
   v up the avenue (north). */
import * as THREE from 'three';
import { prism, mesh, facadeMaterial } from './central-park-tower.js';
import { mastLamps } from './one-wtc.js';

const ROT = -28.95 * Math.PI / 180;
const CUT = [22.84, 0.3025];             // the soffit's slope: z = CUT[0] + CUT[1] u

/* A tapering volume: the CCW ring lo at the ground leans to hi at height H; this is the part of it from z0 (or
   'cut': the soffit) to z1 (one height, or one per corner). aF as prism's, but measured from the middle of each wall. */
export function taper(o, lo, hi, H, z0, z1, part, roof = -1){
  const at = (i, z) => [0, 1].map(c => lo[i][c] + (hi[i][c] - lo[i][c]) * z / H).concat(z), n = lo.length;
  const base = lo.map((p, i) => at(i, z0 === 'cut' ? (CUT[0] + CUT[1] * p[0]) / (1 - CUT[1] * (hi[i][0] - p[0]) / H) : z0));
  const top = lo.map((_, i) => at(i, z1[i] ?? z1));
  const face = (P, f) => {
    const N = new THREE.Vector3(...P[1]).sub(new THREE.Vector3(...P[0])).cross(new THREE.Vector3(...P[2]).sub(new THREE.Vector3(...P[0]))).normalize();
    for(let k = 1; k + 1 < P.length; k++) for(const p of [P[0], P[k], P[k + 1]]){ o.p.push(...p); o.n.push(N.x, N.y, N.z); o.f.push(...f(p)); }
  };
  for(let i = 0; i < n; i++){
    const a = base[i], b = base[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    face([a, b, top[(i + 1) % n], top[i]], p => [(p[0] - (a[0] + b[0]) / 2) * d[0] + (p[1] - (a[1] + b[1]) / 2) * d[1], p[2], L, part]);
  }
  face(top, p => [p[0], p[1], 0, roof]);
  face(base.slice().reverse(), p => [p[0], p[1], 0, -2]);
}

const GLSL = /* glsl */`
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0); o.rough = 0.6;
  if(f.w < -1.5){                                               // the soffit: ribs of terracotta
    o.col = mix(vec3(0.42, 0.38, 0.32), vec3(0.20, 0.18, 0.16), band(fract(f.y / 1.5), 0.0, 0.3, fwidth(f.y / 1.5))); return o; }
  if(f.w < -0.5){ o.col = vec3(0.30, 0.31, 0.32); o.rough = 0.9; return o; }
  if(f.w > 3.5){ o.col = vec3(0.62, 0.64, 0.66); o.rough = 0.35; o.metal = 0.3; return o; }        // the mast
  vec2 p = f.xy;
  if(f.w > 2.5){                                                // the lobby: tall glass in bronze frames
    float fin = 1.0 - band(fract(p.x / 3.0), 0.09, 1.0, fwidth(p.x / 3.0));
    fin = max(fin, 1.0 - band(fract(p.y / 7.5), 0.1, 1.0, fwidth(p.y / 7.5)));
    o.col = mix(vec3(0.16, 0.15, 0.13), vec3(0.24, 0.17, 0.10), fin);
    o.emit = (1.0 - fin) * mirror(n, v, 0.15, vec2(0.0)); o.rough = 0.2;
    return o;
  }
  bool crown = f.w > 0.5 && f.w < 1.5;
  vec2 cell = crown ? vec2(1.5, 2.6) : vec2(1.52, 5.2);
  vec2 c = p / cell, w = fwidth(c), q = fract(c), id = floor(c);
  float far = smoothstep(0.35, 0.8, max(w.x * 0.6, w.y)), r = h21(id);
  float fin = (1.0 - band(q.x, 0.05, 0.95, w.x)) * (1.0 - smoothstep(0.3, 0.8, w.x));
  if(crown){                                                    // screens of pale glass, with the steel's diagonals behind
    float tri = abs(fract((p.y - 312.0) / 34.0) - 0.5) * 2.0, brace = 1.0 - smoothstep(0.35, 0.55, abs(abs(p.x) - 7.0 * tri));
    float rail = 1.0 - band(q.y, 0.13, 1.0, w.y), steel = max(max(rail * (1.0 - far) + 0.13 * far, fin), 0.6 * brace);
    o.col = mix(vec3(0.47, 0.56, 0.62), vec3(0.80, 0.81, 0.80), steel);
    o.rough = 0.25; return o;                                   // no reflection: it would be lit as offices are, window by window
  }
  // the tower: terracotta below each window, swelling a little like a shell; louvred slots on the mechanical floors
  float sp = 1.0 - band(q.y, 0.34, 1.0, w.y);
  float terra = mix(sp, 0.36, far);
  bool mech = band(p.y, 57.2, 62.4, 0.01) + band(p.y, 166.4, 171.6, 0.01) + band(p.y, 280.8, 286.0, 0.01) > 0.5;
  bool summit = p.y > 296.4;                                    // the tall dark floors under the crown
  vec3 pearl = vec3(0.76, 0.72, 0.66) * (0.86 + 0.14 * sin(clamp(q.y / 0.34, 0.0, 1.0) * 3.1416));
  vec3 glass = (summit ? vec3(0.05, 0.065, 0.08) : vec3(0.15, 0.215, 0.28)) + 0.025 * r;
  if(mech){ float slot = band(fract(p.x / 3.04), 0.15, 0.6, fwidth(p.x / 3.04)); glass = mix(pearl * 0.9, vec3(0.03), slot * step(0.34, q.y)); }
  o.col = mix(mix(glass, vec3(0.30, 0.32, 0.33), fin), pearl, terra);
  o.rough = mix(0.08, 0.5, terra);
  o.emit = mech ? vec3(0.0) : (1.0 - terra) * (1.0 - fin) * mirror(n, v, summit ? 0.12 : 0.34, vec2(r - 0.5, h21(id + 2.0) - 0.5) * 0.03 * (1.0 - far));
  return o;
}`;

export default {
  name: 'One Vanderbilt',
  lng: -73.97868, lat: 40.75286,
  hide: { bins: ['1090825'] },
  build(){
    const new_ = () => ({ p:[], n:[], f:[] }), body = new_(), top = new_(), rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    // each volume as it would stand at the ground, and at the height it stops
    const SW = [rect(-25.9, -14.0, 33.1, 36.1), rect(-13.5, -1.3, 16.7, 32.3), 315];
    const E = [rect(-14.0, -4.3, 36.9, 41.6), rect(6.1, 1.5, 26.5, 34.2), 330];
    const N = [rect(-14.9, -10.4, 27.9, 44.1), rect(-7.8, 8.6, 10.0, 37.7), 350];
    const C = [rect(-7.3, 1.7, 23.9, 36.9), rect(1.9, 14.8, 16.4, 29.3), 397];
    taper(body, ...SW, 'cut', 315, 0);
    taper(body, ...E, 'cut', 312, 0);
    taper(body, ...N, 'cut', 312, 0);
    taper(top, ...E, 312, [328, 330, 333, 331], 1);            // the screens' tops rise to the north-east
    taper(top, ...N, 312, [346, 348, 353, 351], 1);
    taper(top, ...C, 320, [393, 396, 401, 398], 1);
    // The base: the podium goes to the street along 43rd and Madison; the lobby stands back under the soffit.
    prism(body, [[-28.1, -7.9], [-23.2, -7.9], [-23.2, 36.1], [-13.3, 36.2], [-13.4, 42.2], [20.6, 42.8], [20.6, 46.8], [-28.3, 46.4]], 0, 75, 2);
    prism(body, [[20.6, 42.6], [36.6, 41.6], [36.5, 47], [20.6, 46.8]], 0, 12, 3);
    const L = rect(-24.5, -10.2, 30.5, 43);
    taper(body, L, L, 1, -3, L.map(p => CUT[0] + CUT[1] * p[0] + 1), 3);
    const mast = r => Array.from({ length:8 }, (_, i) => [11.6 + r * Math.cos(i * Math.PI / 4), 25.2 + r * Math.sin(i * Math.PI / 4)]);
    prism(top, mast(1.1), 390, 412, 4); prism(top, mast(0.7), 412, 421, 4); prism(top, mast(0.3), 421, 427, 4);

    const g = new THREE.Group(), glow = facadeMaterial('one-vanderbilt', GLSL);
    glow.userData.beam = { value:new THREE.Vector3(0.8, 0.76, 0.64) };     // the crown is lit white after dark
    g.add(mesh(body, facadeMaterial('one-vanderbilt', GLSL)), mesh(top, glow), mastLamps(399, 427, 11.6, 25.2));
    g.rotation.z = ROT;
    return new THREE.Group().add(g);
  }
};
