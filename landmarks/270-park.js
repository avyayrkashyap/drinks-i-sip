/* 270 Park Avenue, JPMorgan Chase's headquarters (Foster + Partners, 2025), Park to Madison, 47th to 48th Street.

   Nine slabs like books on a shelf, each a 40 ft (12.15 m) bay wide, highest in the middle at 423 m (1,388 ft) and
   stepping down in pairs toward Park and Madison: 382, 330, 250 and 130 m; each pair a little narrower than the
   last, so the long sides bow. Every step shows one tall diamond brace, framed, to Park and Madison. The whole
   stands 24 m (80 ft) up on fans of columns, three a side, over a glass lobby.
   Facades: bronze piers between the slabs, glass in fine fins, louvred slots on the five outrigger floors. After dark the
   frames and diamonds are lit gold, and the top two steps glow all over (Leo Villareal's Celestial Passage).
   Sources: OpenStreetMap building parts (plan and heights), NYC Building Footprints (BIN 1091010), Structure
   magazine (bays, fans, braces), Wikipedia, photographs. Coordinates: metres on the Manhattan grid from the
   tower's axis, u along 47th St (east, toward Park), v up the avenue (north). */
import * as THREE from 'three';
import { prism, mesh, facadeMaterial } from './central-park-tower.js';

const ROT = -28.95 * Math.PI / 180;
const BAY = 12.15, FOOT = 24, LIT = 330;
const TOP = [423, 382, 330, 250, 130], HALF = [28.5, 27.5, 25.7, 23.9, 22.1];   // each slab's height and half its depth, from the middle out

const GLSL = /* glsl */`
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0); o.rough = 0.5;
  const vec3 BRONZE = vec3(0.44, 0.29, 0.175);
  if(f.w > 4.5){ o.col = vec3(0.05, 0.043, 0.036); return o; }   // frames and diamonds
  if(f.w > 3.5){ o.col = BRONZE * 0.8; o.rough = 0.35; o.metal = 0.3; return o; }                 // columns
  if(f.w > 2.5){                                                // under the tower: dark pierced panels
    o.col = BRONZE * 0.5; return o; }
  if(f.w < -0.5){ o.col = vec3(0.20, 0.19, 0.18); o.rough = 0.9; return o; }
  vec2 p = f.xy;
  if(f.w > 1.5){                                                // the lobby: glass over fluted travertine
    float fin = 1.0 - band(fract(p.x / 3.04), 0.07, 1.0, fwidth(p.x / 3.04));
    o.col = mix(vec3(0.36, 0.32, 0.26), BRONZE, fin); o.emit = (1.0 - fin) * mirror(n, v, 0.12, vec2(0.0)); o.rough = 0.2;
    return o;
  }
  bool lights = f.w > 0.5, end = abs(f.z - ${BAY.toFixed(2)}) > 0.5;  // the top two steps; a face to Park or Madison
  vec2 c = vec2(p.x / 1.52, (p.y - 24.0) / 5.6), w = fwidth(c), q = fract(c), id = floor(c);
  float far = smoothstep(0.35, 0.8, max(w.x * 0.5, w.y)), r = h21(id);
  float fin = (1.0 - band(q.x, 0.11, 0.89, w.x)) * (1.0 - smoothstep(0.3, 0.9, w.x)) + 0.22 * smoothstep(0.3, 0.9, w.x);
  float rail = (1.0 - band(q.y, 0.12, 1.0, w.y)) * (1.0 - far) + 0.12 * far;
  float pier = end ? 0.0 : 1.0 - band(p.x, 1.25, f.z - 1.25, fwidth(p.x));   // bronze piers where the slabs meet
  float mech = 0.0;
  for(int i = 0; i < 6; i++){ float z = 63.2 + 61.6 * float(i); mech += band(p.y, z, z + 5.6, 0.01); }
  vec3 glass = (end ? vec3(0.20, 0.24, 0.27) : vec3(0.13, 0.15, 0.165)) + 0.025 * r;
  float slot = min(mech, 1.0) * (end ? 0.0 : 1.0);
  if(slot > 0.5) glass = mix(BRONZE, vec3(0.03), band(fract(p.x / 1.52), 0.25, 0.8, w.x));
  if(lights) glass = vec3(0.36, 0.35, 0.33);                    // rods of light behind the fins
  float metal = max(max(pier, fin), rail * (slot > 0.5 ? 0.0 : 1.0));
  o.col = mix(glass, BRONZE, metal);
  o.rough = mix(0.08, 0.4, metal); o.metal = 0.3 * metal;
  o.emit = lights || slot > 0.5 ? vec3(0.0) : (1.0 - metal) * mirror(n, v, 0.32, vec2(r - 0.5, h21(id + 2.0) - 0.5) * 0.03 * (1.0 - far));
  return o;
}`;

export default {
  name: '270 Park Avenue',
  lng: -73.975968, lat: 40.7559763,     // the tower's axis
  hide: { bins: ['1091010'] },
  build(){
    const new_ = () => ({ p:[], n:[], f:[] }), body = new_(), lights = new_(), base = new_(), frame = new_();
    const V = (...a) => new THREE.Vector3(...a), rect = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
    const quad = (o, P, part) => {
      const n = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])).normalize();
      for(const i of [0, 1, 2, 0, 2, 3]){ o.p.push(...P[i]); o.n.push(...n); o.f.push(P[i].x, P[i].z, 0, part); }
    };
    // A square bar from a to b, w wide, standing d proud of the plane that faces `out`.
    const bar = (a, b, w, d, out, o = base, part = 4) => {
      const s = b.clone().sub(a).normalize().cross(out).normalize().multiplyScalar(w / 2), up = out.clone().multiplyScalar(d);
      const ring = p => [p.clone().sub(s), p.clone().add(s), p.clone().add(s).add(up), p.clone().sub(s).add(up)], A = ring(a), B = ring(b);
      for(let i = 0; i < 4; i++) quad(o, [A[i], B[i], B[(i + 1) % 4], A[(i + 1) % 4]], part);
      quad(o, [A[0], A[1], A[2], A[3]], part); quad(o, [B[3], B[2], B[1], B[0]], part);
    };

    for(let k = -4; k <= 4; k++){
      const i = Math.abs(k), ring = rect((k - 0.5) * BAY, -HALF[i], (k + 0.5) * BAY, HALF[i]);
      prism(body, ring, FOOT, Math.min(TOP[i], LIT), 0);
      if(TOP[i] > LIT) prism(lights, ring, LIT, TOP[i], 1);
    }
    // each step's frame and diamond, to Park and to Madison
    for(const s of [-1, 1]) for(let i = 0; i < 5; i++){
      const x = s * (i + 0.5) * BAY, h = HALF[i] - 0.7, z0 = (TOP[i + 1] ?? FOOT) + 0.7, z1 = TOP[i] - 0.7, zm = (z0 + z1) / 2, out = V(s, 0, 0);
      for(const y of [-h, h]){
        bar(V(x, y, z0 - 0.7), V(x, y, z1 + 0.7), 1.8, 0.6, out, frame, 5);
        bar(V(x, y, zm), V(x, 0, z1), 1.8, 0.55, out, frame, 5);
        bar(V(x, y, zm), V(x, 0, z0), 1.8, 0.55, out, frame, 5);
      }
      for(const z of [z0, z1]) bar(V(x, -h, z), V(x, h, z), 1.8, 0.6, out, frame, 5);
    }

    // The base: the fans, the braces at each end, the soffit sloping in between them, and the lobby.
    const edge = u => HALF[Math.min(4, Math.max(0, Math.ceil(Math.abs(u) / BAY - 0.51)))];
    for(const s of [-1, 1]){
      const out = V(0, s, 0);
      for(const f of [-3, 0, 3]) for(const j of [-1.5, -0.5, 0.5, 1.5]) bar(V(f * BAY + j * 1.1, s * 19, -3), V((f + j) * BAY, s * (edge((f + j) * BAY) - 1), FOOT + 0.5), 1.5, 1.2, out);
      for(const e of [-1, 1]) bar(V(e * 3.4 * BAY, s * 18, -3), V(e * 4.5 * BAY, 0, FOOT + 0.5), 1.8, 1.2, V(e, 0, 0));
    }
    const a = 4.5 * BAY, b = 44, lo = 12, hi = FOOT;
    for(const s of [-1, 1]){
      const P = [V(-s * a, -s * HALF[4], hi), V(-s * b, -s * 15, lo), V(s * b, -s * 15, lo), V(s * a, -s * HALF[4], hi)];
      quad(body, [P[0], P[1], P[2], P[3]], 3);                                                    // the long sides
      quad(body, [V(s * a, -s * HALF[4], hi), V(s * b, -s * 15, lo), V(s * b, s * 15, lo), V(s * a, s * HALF[4], hi)], 3);   // the ends
    }
    prism(body, rect(-a, -HALF[0], a, HALF[0]).map(([x, y]) => [x * 0.995, y * 0.77]), hi - 0.1, hi, 3, 2);
    prism(body, rect(-b, -15, b, 15), -3, lo, 2);
    for(const s of [-1, 1]) prism(base, rect(s > 0 ? b : -b - 9, -9, s > 0 ? b + 9 : -b, 9), 5, 5.5, 4, 3);   // the entrance canopies

    const lit = facadeMaterial('270-park', GLSL), gold = facadeMaterial('270-park', GLSL);
    lit.userData.beam = { value:new THREE.Vector3(0.95, 0.75, 0.5) };
    gold.userData.beam = { value:new THREE.Vector3(30, 23, 13) };
    const g = new THREE.Group();
    g.add(mesh(body, facadeMaterial('270-park', GLSL)), mesh(base, facadeMaterial('270-park', GLSL)), mesh(lights, lit));
    g.add(Object.assign(mesh(frame, gold), { userData:{ noInk:true } }));      // ink would hide its glow
    g.rotation.z = ROT;
    return new THREE.Group().add(g);
  }
};
