/* Louis Vuitton, 1 East 57th St at Fifth Avenue: LVMH's flagship while it's being rebuilt, dressed as six stacked trunks
   in grey Trianon monogram canvas (November 2024), 240 ft (73 m) tall. Black leather edges, chrome corners, locks, latches,
   handles and rivets, tan straps round the two big trunks, and strips of light round every panel.
   Sources: OpenStreetMap and NYC Building Footprints (BIN 1036049) for the plan, Dezeen (height, details) and
   photographs, from which the trunks' heights and steps back are measured by eye. Coordinates: metres on the Manhattan
   grid from the south-west corner, u along 57th St (east), v up Fifth (north). */
import * as THREE from 'three';
import { mesh, facadeMaterial } from './central-park-tower.js';

const ROT = -29 * Math.PI / 180, L = 30.1, D = 18.5;

// aF here: metres from the middle of the face (across, up), its width, and part + its height / 100
const GLSL = /* glsl */`
float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a, q = p - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }
float monogram(vec2 p, float w){                                // LV, star, ringed flower, flower, on a diamond lattice
  vec2 i = floor(p), q = (fract(p) - 0.5) * 1.05;
  if(mod(i.x + i.y, 2.0) > 0.5) return 0.0;
  float k = mod(floor(i.x / 2.0), 2.0) + 2.0 * mod(i.y, 2.0), r = length(q), petal = abs(cos(2.0 * atan(q.y, q.x))), d;
  if(k < 0.5) d = min(min(seg(q, vec2(-0.16, 0.38), vec2(-0.30, -0.18)), seg(q, vec2(-0.30, -0.18), vec2(0.06, -0.18))),
                      min(seg(q, vec2(-0.10, 0.18), vec2(0.06, -0.38)), seg(q, vec2(0.06, -0.38), vec2(0.36, 0.18)))) - 0.05;
  else if(k < 1.5) d = 0.5 * (sqrt(abs(q.x)) + sqrt(abs(q.y)) - 0.70);
  else if(k < 2.5) d = min(abs(r - 0.42) - 0.045, r - 0.32 * petal);
  else d = r - 0.46 * sqrt(petal);
  return 1.0 - smoothstep(-w, w, d);
}
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0); o.rough = 0.6;
  float k = floor(f.w), H = fract(f.w) * 100.0, w = max(fwidth(f.x), fwidth(f.y));
  vec2 p = f.xy, e2 = 0.5 * vec2(f.z, H) - abs(p);              // e2: metres in from the sides, and from top and bottom
  const vec3 LEATHER = vec3(0.022, 0.021, 0.022);
  vec3 chrome = mirror(n, v, 0.7, vec2(0.25 * sin(p.x * 5.0), 0.2 * sin(p.y * 4.0))) * 1.1 + 0.12, lit = vec3(0.0);   // painted, not emitted, or it would count as a window
  if(k < 1.5){                                                  // canvas, big trunks (0) and small (1)
    float E = k < 0.5 ? 0.85 : 0.6, e = min(e2.x, e2.y), wm = w / 1.75, far = smoothstep(0.10, 0.30, wm);
    float m = mix(monogram(p / 1.75 + 0.5, max(wm * 0.7, 0.01)), 0.16, far);
    vec3 cloth = mix(vec3(0.33, 0.32, 0.31), vec3(0.60, 0.59, 0.58), m);
    float along = e2.x < e2.y ? p.y : p.x, stud = 1.0 - smoothstep(0.13 - w, 0.13 + w, length(vec2(mod(along, 1.5) - 0.75, e - 0.5 * E)));
    float strip = band(e, E, E + 0.2, w), inside = smoothstep(E, E + 0.1, e);
    o.col = mix(mix(LEATHER, chrome, stud), cloth, inside);
    o.col = mix(o.col, vec3(0.62, 0.55, 0.43), strip);
    if(length(max(e2, 0.0)) < 1.9 * E){ o.col = chrome; strip = 0.0; inside = 0.0; }      // a chrome cap on each corner
    float wall = step(abs(n.z), 0.5);
    lit = wall * (strip * vec3(1.35, 1.0, 0.56) + inside * cloth * vec3(1.35, 1.0, 0.62) * (0.10 + 0.62 * exp(-(e - E) / 0.8)));
  } else if(k < 2.5){                                           // black leather belts, riveted
    float rivet = 1.0 - smoothstep(0.2 - w, 0.2 + w, length(vec2(mod(p.x, 1.7) - 0.85, p.y)));
    o.col = mix(LEATHER, chrome, max(rivet, step(e2.x, 1.1)));
  } else if(k < 3.5){ o.col = chrome; lit = chrome * vec3(0.45, 0.38, 0.28); }                            // locks and latches
  else if(k < 4.5) o.col = mix(vec3(0.46, 0.27, 0.12), chrome, step(e2.x, 0.9));      // tan straps
  else o.col = LEATHER;                                         // handles, and the shadowed gaps
#ifdef WASHED
  wGlow += lit * uLamps.x;
#endif
  return o;
}`;

export default {
  name: 'Louis Vuitton',
  lng: -73.9735134, lat: 40.763029,
  hide: { bins: ['1036049'] },
  build(){
    const body = { p:[], n:[], f:[] }, fine = { p:[], n:[], f:[] };     // ink would drown the metalwork
    const box = ([a, b, c], [A, B, C], part, o = body) => {
      const U = A - a, V = B - b, Z = C - c;
      const face = (P, n, w, h) => { for(const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]){ o.p.push(...P(s, t)); o.n.push(...n); o.f.push((s - 0.5) * w, (t - 0.5) * h, w, part + h / 100); } };
      face((s, t) => [a + s * U, b, c + t * Z], [0, -1, 0], U, Z);
      face((s, t) => [A, b + s * V, c + t * Z], [1, 0, 0], V, Z);
      face((s, t) => [A - s * U, B, c + t * Z], [0, 1, 0], U, Z);
      face((s, t) => [a, B - s * V, c + t * Z], [-1, 0, 0], V, Z);
      face((s, t) => [a + s * U, b + t * V, C], [0, 0, 1], U, V);
      face((s, t) => [a + s * U, B - t * V, c], [0, 0, -1], U, V);
    };
    const around = ([a, b, A, B], out, z0, z1, part) => box([a - out, b - out, z0], [A + out, B + out, z1], part);
    // Something fixed to the 57th St side ('s') or the Fifth Ave side ('w') of a trunk, a share t of the way along it.
    const fix = ([a, b, A, B], side, t, z, w, h, d, part = 3) => side === 's'
      ? box([a + t * (A - a) - w / 2, b - d, z - h / 2], [a + t * (A - a) + w / 2, b + 0.05, z + h / 2], part, fine)
      : box([a - d, B - t * (B - b) - w / 2, z - h / 2], [a + 0.05, B - t * (B - b) + w / 2, z + h / 2], part, fine);
    const latch = (r, side, t, z, k = 1) => { fix(r, side, t, z, 1.1 * k, 2.6 * k, 0.45); fix(r, side, t, z + 0.5 * k, 1.7 * k, 0.8 * k, 0.65); };
    const handle = (r, side, t, z, R) => {                       // a leather loop hanging between two chrome lugs
      const g = new THREE.TorusGeometry(R, R * 0.17, 8, 14, Math.PI).rotateZ(Math.PI).rotateX(Math.PI / 2);
      if(side === 'w') g.rotateZ(-Math.PI / 2);
      const [a, b, A, B] = r, at = side === 's' ? [a + t * (A - a), b - 0.45, z] : [a - 0.45, B - t * (B - b), z];
      const q = g.translate(...at).toNonIndexed(), P = q.attributes.position.array, N = q.attributes.normal.array;
      for(let i = 0; i < P.length; i += 3){ fine.p.push(P[i], P[i + 1], P[i + 2]); fine.n.push(N[i], N[i + 1], N[i + 2]); fine.f.push(0, 0, 1, 5.01); }
      const span = side === 's' ? A - a : B - b;
      for(const s of [-1, 1]) fix(r, side, t + s * R / span, z + 0.1 * R, 0.55 * R, 0.55 * R, 0.6);
    };

    const big = [0, 0, L, D];
    around(big, -0.3, -3, 1.2, 5);
    // two big trunks: body, strap, belt where the lid meets it, lid
    for(const [z0, strap, belt, z1] of [[0.9, 8.4, 15.6, 20.6], [21.4, 29.6, 38.6, 43.2]]){
      around(big, 0, z0, belt, 0); around(big, 0, belt, z1, 0);
      around(big, 0.12, strap, strap + 0.95, 4); around(big, 0.28, belt - 0.7, belt + 0.7, 2);
      around(big, -0.5, z1 - 0.1, z1 + 1, 5);
    }
    // four smaller ones, stepping back from both streets, more from Fifth
    const small = [[[0.7, 0.7, 29.3, 17.5], 43.6, 51.2], [[4.6, 1.4, 26.4, 15.8], 51.5, 57.3], [[5.6, 2, 25, 14.2], 57.6, 67.1], [[8, 3.2, 21.4, 11], 67.4, 73]];
    for(const [r, z0, z1] of small){ around(r, 0, z0, z1, 1); around(r, -0.4, z0 - 0.5, z0 + 0.1, 5); }

    for(const t of [0.2, 0.5, 0.8]){ latch(big, 's', t, 15.3, t === 0.5 ? 1.35 : 1); latch(big, 'w', t, 38.3, t === 0.5 ? 1.35 : 1); }
    handle(big, 'w', 0.42, 14.2, 2.2);
    for(const [k, z, R] of [[0, 48, 1.5], [1, 54.9, 1.15], [2, 63.4, 1.5]]){
      handle(small[k][0], 's', 0.5, z, R);
      for(const t of [0.17, 0.83]) latch(small[k][0], 's', t, z, 0.55);
    }
    latch(small[3][0], 's', 0.5, 70.3, 0.7);
    fix(big, 's', 0.93, 35.8, 1.7, 2.1, 0.2, 5); fix(big, 'w', 0.8, 12.6, 2.2, 1.5, 0.2, 5);   // luggage labels

    const g = new THREE.Group().add(mesh(body, facadeMaterial('louis-vuitton', GLSL)), Object.assign(mesh(fine, facadeMaterial('louis-vuitton', GLSL)), { userData:{ noInk:true } }));
    g.position.set(-L / 2, -D / 2, 0);
    const turn = new THREE.Group().add(g);
    turn.rotation.z = ROT;
    return new THREE.Group().add(turn);
  }
};
