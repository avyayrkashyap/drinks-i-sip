/* 220 Central Park South (Robert A.M. Stern, 2019). Two limestone buildings on one lot: the 70-storey
   tower on W 58th St, 290 m (952 ft), a 39 x 16 m (128 x 53 ft) slab whose crown steps in at the
   corners, and the 18-storey Villa on Central Park South, 84 m (274 ft), setting back above its sixth
   floor and again in tiers toward the park. Between them, an open motor court entered from 58th St.
   Facades of Alabama Silver Shadow limestone, windows grouped in deep bays.
   Sources: Wikipedia, CTBUH, NYC Building Footprints (BIN 1090184), OpenStreetMap building parts for
   the setbacks. Coordinates: metres on the Manhattan grid from the anchor, u along 58th St (east),
   v up the avenue (north). */
import * as THREE from 'three';

const ROT = -28.7 * Math.PI / 180;

/* ---- kit (each landmark file carries its own copy so it stands alone) ---- */
// Extrude a CCW ring (grid metres) from z0 to z1. aF = (metres along this wall, height, wall length, part);
// caps get aF = (u, v, 0, -1 top / -2 bottom) and the shader paints them as roofs.
function prism(o, ring, z0, z1, part, caps = 1){
  let a = 0;
  ring.forEach(([x, y], i) => { const [x2, y2] = ring[(i + 1) % ring.length]; a += x * y2 - x2 * y; });
  if(a < 0) ring = ring.slice().reverse();
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length], L = Math.hypot(bx - ax, by - ay);
    if(L < 1e-3) return;
    const nx = (by - ay) / L, ny = -(bx - ax) / L, q = [[ax, ay, z0, 0], [bx, by, z0, L], [bx, by, z1, L], [ax, ay, z1, 0]];
    for(const k of [0, 1, 2, 0, 2, 3]){ const [x, y, z, s] = q[k]; o.p.push(x, y, z); o.n.push(nx, ny, 0); o.f.push(s, z, L, part); }
  });
  for(const [z, up] of [[z1, 1], [z0, -1]]){
    if(!(caps & (up > 0 ? 1 : 2))) continue;
    for(const t of THREE.ShapeUtils.triangulateShape(ring.map(([x, y]) => new THREE.Vector2(x, y)), [])){
      const [A, B, C] = t.map(k => ring[k]), ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0;
      for(const [x, y] of (ccw === up > 0 ? [A, B, C] : [A, C, B])){ o.p.push(x, y, z); o.n.push(0, 0, up); o.f.push(x, y, 0, up > 0 ? -1 : -2); }
    }
  }
}
function mesh(o, mat){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(o.f, 4));
  return new THREE.Mesh(g, mat);
}
// MeshStandardMaterial whose colour, roughness, metalness and sky reflection come from facade(aF, world normal, world eye dir).
// There is no environment map, so glass mirrors a painted sky as emissive light.
function facadeMaterial(key, glsl){
  const m = new THREE.MeshStandardMaterial();
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aF; varying vec4 vF;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aF;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vF;\n' + KIT + glsl)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 nW = inverseTransformDirection(normal, viewMatrix), vW = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
        Fa fa = facade(vF, nW, vW);
        diffuseColor.rgb = fa.col; roughnessFactor = fa.rough; metalnessFactor = fa.metal;
        totalEmissiveRadiance += fa.emit;`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
const KIT = /* glsl */`
struct Fa { vec3 col; float rough; float metal; vec3 emit; };
const vec3 SUN = vec3(-0.464, -0.663, 0.588);                 // azimuth 215, elevation 36, as in city.js
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float band(float f, float a, float b, float w){ return smoothstep(a - w, a + w, f) - smoothstep(b - w, b + w, f); }
vec3 sky(vec3 r){ return r.z < 0.0 ? mix(vec3(0.40, 0.44, 0.48), vec3(0.07, 0.075, 0.08), sqrt(min(-2.5 * r.z, 1.0)))
                                    : mix(vec3(0.62, 0.68, 0.74), vec3(0.22, 0.38, 0.62), sqrt(r.z)); }
vec3 wallT(vec3 n){ return normalize(vec3(-n.y, n.x, 0.0) + 1e-5); }
vec3 wallDir(vec3 n, vec3 d){ return vec3(dot(d, wallT(n)), d.z, dot(d, n)); }   // (along, up, out)
// Glass mirrors the sky by Schlick's Fresnel; tilt rocks each pane a little so the reflection breaks up.
vec3 mirror(vec3 n, vec3 v, float f0, vec2 tilt){
  vec3 m = normalize(n + wallT(n) * tilt.x + vec3(0.0, 0.0, tilt.y));
  return sky(reflect(-v, m)) * (f0 + (1.0 - f0) * pow(1.0 - clamp(dot(m, v), 0.0, 1.0), 5.0));
}
// A window of half-size A centred in each C-sized cell, its glass d metres behind the wall face.
// x: inside the opening, y: the eye reaches the glass there (otherwise it sees the reveal), z: 1 on the soffit
vec3 punch(vec2 p, vec2 C, vec2 A, float d, vec3 n, vec3 v){
  vec2 q = mod(p, C) - 0.5 * C, w = fwidth(p);
  float open = band(q.x, -A.x, A.x, w.x) * band(q.y, -A.y, A.y, w.y);
  vec3 V = wallDir(n, v);
  vec2 g = q - d * V.xy / max(V.z, 0.1);
  vec2 over = abs(g) - A;
  return vec3(open, step(max(over.x, over.y), 0.0), step(over.x, over.y) * step(0.0, g.y));
}`;

const GLSL = /* glsl */`
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0);
  vec3 stone = vec3(0.60, 0.60, 0.575);
  if(f.w < -0.5){ o.col = stone * 0.55; o.rough = 0.9; return o; }
  vec2 p = f.xy;
  // the tower groups its windows in wide bays between piers; the Villa has single windows
  vec2 C = f.w > 0.5 ? vec2(2.3, 4.6) : vec2(5.0, 4.1), A = f.w > 0.5 ? vec2(0.6, 1.35) : vec2(1.7, 1.35);
  p.x -= 0.5 * mod(f.z, C.x);                                   // centre the bays on each wall
  vec3 w = punch(p, C, A, 0.35, n, v);
  float marble = 0.94 + 0.06 * sin(p.x * 0.9 + 2.0 * sin(p.y * 0.33 + p.x * 0.2));   // the stone's soft veining
  vec3 wall = (p.y < 1.4 ? vec3(0.24, 0.25, 0.26) : stone) * marble;                  // silver granite at the foot
  float r = h21(floor(p / C) + f.w), glass = w.x * w.y;
  vec3 pane = vec3(0.03, 0.045, 0.06) + 0.03 * r;
  float mw = f.w > 0.5 ? 0.6 : 0.87, mull = 1.0 - band(fract(p.x / mw), 0.08, 0.92, fwidth(p.x / mw));   // slim mullions
  o.col = mix(wall, mix(wall * (w.z > 0.5 ? 0.42 : 0.7), mix(pane, vec3(0.1), mull * 0.7), w.y), w.x);
  o.rough = mix(0.8, 0.1, glass);
  o.emit = glass * (1.0 - mull) * mirror(n, v, 0.12, vec2(r - 0.5, 0.0) * 0.04);
  float far = smoothstep(0.25, 0.6, max(fwidth(p.x) / C.x, fwidth(p.y) / C.y));
  float fill = 4.0 * A.x * A.y / (C.x * C.y);
  o.col = mix(o.col, mix(stone, vec3(0.05, 0.06, 0.07), fill), far);
  o.emit = mix(o.emit, fill * mirror(n, v, 0.12, vec2(0.0)), far);
  o.rough = mix(o.rough, 0.6, far);
  return o;
}`;

export default {
  name: '220 Central Park South',
  // anchor: south-west corner of the lot on W 58th St, vertex 0 of NYC footprint BIN 1090184
  lng: -73.9810632, lat: 40.7669404,
  hide: { bins: ['1090184'] },
  build(){
    const o = {p: [], n: [], f: []}, rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    // the tower on 58th St
    prism(o, rect(0, 0, 38.6, 3.7), 0, 13.5, 0);                            // base along the street
    prism(o, rect(0, 3.7, 38.6, 21.2), 0, 259, 0);                           // the slab
    prism(o, rect(38.6, 3.6, 43.1, 17.1), 0, 165, 0);                        // its east wing
    prism(o, rect(0.1, 7.9, 4.7, 15.4), 259, 274, 0);                        // the crown steps in at the corners
    prism(o, rect(33.9, 7.8, 38.6, 15.3), 259, 274, 0);
    for(const [u0, v0, u1, v1] of [[4.7, 3.7, 9.5, 8.0], [4.7, 15.3, 9.5, 20.2], [29.4, 3.7, 33.9, 7.8], [29.4, 15.3, 33.9, 20.2]])
      prism(o, rect(u0, v0, u1, v1), 259, 285, 0);
    prism(o, [[9.5, 3.7], [29.4, 3.7], [29.4, 7.8], [33.9, 7.8], [33.9, 15.3], [29.4, 15.3], [29.4, 21.2],
              [9.5, 21.2], [9.5, 15.3], [4.7, 15.3], [4.7, 8.0], [9.5, 8.0]], 259, 290, 0);
    prism(o, [[0, 21.2], [42.9, 21.2], [42.9, 37.3], [37.8, 37.3], [37.8, 30.2], [0, 30.2]], 0, 4.5, 0);   // lobby and porte-cochere by the court
    // ponytail: the crown's carved top and the Villa's balconies are left to the stepped massing and the window shader.
    // the Villa on Central Park South, terracing toward the park
    prism(o, rect(37.8, 37.3, 60.4, 45.5), 0, 45, 1);
    prism(o, rect(37.8, 45.5, 60.4, 48.2), 0, 80, 1);
    prism(o, rect(46.0, 44.4, 56.7, 48.0), 0, 84, 1);
    prism(o, rect(37.8, 48.2, 60.4, 51.6), 0, 75, 1);
    prism(o, rect(37.8, 51.6, 60.4, 53.7), 0, 66, 1);
    prism(o, rect(37.8, 53.7, 60.4, 56.0), 0, 52, 1);
    prism(o, rect(37.8, 56.0, 60.4, 60.2), 0, 27, 1);
    const group = new THREE.Group(), m = mesh(o, facadeMaterial('220-cps', GLSL));
    m.rotation.z = ROT;
    group.add(m);
    return group;
  }
};
