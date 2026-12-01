/* 111 West 57th Street, Steinway Tower (SHoP Architects, 2021), on top of and behind Steinway Hall
   (Warren & Wetmore, 1925). 435 m (1,428 ft) to the pinnacle, the roof slab at 383 m, an 18 m (59 ft)
   wide slab whose south side feathers back in 1.7 m steps, each the height where a terracotta pier of
   the east and west faces stops. North and south faces are glass with bronze mullions; above the roof
   slab the crown is an open lattice. Steinway Hall is L-shaped, 16 storeys on 57th St with a setback
   colonnade and a copper pyramid, 12 storeys on 58th St.
   Sources: Wikipedia, CTBUH, NYC Building Footprints (BIN 1023728, the merged lot), OpenStreetMap
   building parts for the step heights. Coordinates: metres on the Manhattan grid from the anchor,
   u along 57th St (east), v up the avenue (north). */
import * as THREE from 'three';

const ROT = -29.1 * Math.PI / 180;
// the feathered south side: [south edge of the step (v), its height]; the north face is at v = 42.7
const STEPS = [[17.7, 200], [19.4, 248], [21.1, 283], [22.8, 308], [24.5, 328], [26.2, 343], [27.9, 358],
               [29.6, 373], [31.4, 383], [33.1, 393], [34.8, 405], [36.5, 417], [38.2, 435]];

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
const vec2 STREET = vec2(${Math.cos(-ROT).toFixed(4)}, ${(-Math.sin(-ROT)).toFixed(4)});   // the grid's u axis in world x, y
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0);
  if(f.w < -0.5){ o.col = vec3(0.14, 0.13, 0.12); o.rough = 0.85; return o; }
  vec2 p = f.xy;
  vec3 bronze = vec3(0.16, 0.10, 0.055);
  if(f.w > 1.5){                                                // Steinway Hall: limestone, then buff brick with paired windows
    vec3 wall = p.y < 13.0 ? vec3(0.50, 0.47, 0.40) : vec3(0.44, 0.38, 0.30);
    vec3 w = punch(p, vec2(2.4, 3.9), vec2(0.55, 1.15), 0.25, n, v);
    float glass = w.x * w.y, far = smoothstep(0.25, 0.6, fwidth(p.x) / 2.4);
    o.col = mix(wall, mix(wall * (w.z > 0.5 ? 0.45 : 0.7), vec3(0.03, 0.035, 0.04), w.y), w.x);
    o.col = mix(o.col, mix(wall, vec3(0.04), 0.22), far);
    o.rough = mix(0.85, 0.15, glass);
    o.emit = glass * (1.0 - far) * mirror(n, v, 0.06, vec2(0.0));
    return o;
  }
  vec2 c = vec2(p.x / 1.22, p.y / 4.56), w = fwidth(c), q = fract(c);
  float far = smoothstep(0.3, 0.7, max(w.x, w.y));
  float floorLine = band(q.y, 0.0, 0.1, w.y);
  if(f.w > 0.5 || abs(dot(n.xy, STREET)) < 0.7){               // north and south: glass between projecting bronze mullions
    float mull = max(1.0 - band(q.x, 0.06, 0.94, w.x), floorLine * 0.6) * (1.0 - far);
    float r = h21(floor(c));
    o.col = mix(vec3(0.03, 0.04, 0.05) + 0.02 * r, bronze, mull);
    o.rough = mix(0.06, 0.35, mull); o.metal = 0.3 * mull;
    o.emit = (1.0 - mull) * mirror(n, v, 0.16, vec2(r - 0.5, h21(floor(c) + 3.0) - 0.5) * 0.03);
  } else {                                                      // east and west: rounded terracotta piers, slots of glass between
    float x = fract(c.x + 0.5) - 0.5, pier = 1.0 - band(x, -0.19, 0.19, w.x);
    float round = sqrt(max(0.0, 1.0 - pow((0.5 - abs(x)) / 0.31, 2.0)));
    vec3 terra = vec3(0.64, 0.60, 0.52) * (0.78 + 0.22 * round) * (0.97 + 0.03 * sin(p.y * 1.3 + floor(c.x) * 2.1));
    vec3 slot = mix(vec3(0.03, 0.035, 0.04), bronze, floorLine);
    pier = mix(pier, 0.62, far);
    o.col = mix(slot, mix(terra, vec3(0.5, 0.46, 0.4), far), pier);
    o.rough = mix(0.2, 0.55, pier);
    o.emit = (1.0 - pier) * (1.0 - floorLine) * mirror(n, v, 0.12, vec2(0.0));
  }
  if(p.y > 383.0){                                              // the crown: an open lattice, sky through it
    vec2 k = vec2(p.x / 1.22, p.y / 3.0), wk = fwidth(k), qk = fract(k);
    float gap = band(qk.x, 0.3, 0.7, wk.x) * band(qk.y, 0.15, 0.85, wk.y) * (1.0 - far) + 0.35 * far;
    o.col = mix(o.col, vec3(0.04), gap);
    o.emit = mix(o.emit, 0.55 * sky(-v), gap);
  }
  return o;
}`;

export default {
  name: '111 West 57th Street (Steinway Tower)',
  // anchor: south-east corner of the lot on W 57th St, vertex 1 of NYC footprint BIN 1023728
  lng: -73.9775791, lat: 40.7646491,
  hide: { bins: ['1023728'] },
  build(){
    const o = {p: [], n: [], f: []}, rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    STEPS.forEach(([v0, h], i) => prism(o, rect(-18.3, v0, -0.1, i + 1 < STEPS.length ? STEPS[i + 1][0] : 42.7), 0, h, 0));
    prism(o, rect(-13.5, 0, -0.1, 17.7), 0, 30, 1);                         // the tower's glass entrance on 57th St
    prism(o, rect(-30.4, 0, -13.5, 18.2), 0, 47, 2);                        // Steinway Hall on 57th St: 12 storeys,
    prism(o, rect(-28.9, 1.5, -15.0, 16.7), 47, 58, 2);                     // the colonnaded setback,
    prism(o, rect(-26.9, 3.5, -17.0, 14.7), 58, 62, 2);                     // the 16th storey
    // ponytail: the chamfered Ionic colonnade and urn parapets are plain set-back boxes.
    prism(o, rect(-30.4, 18.2, -18.3, 42.7), 0, 45, 2);                     // the wing along the west lot line
    prism(o, rect(-30.4, 42.7, -0.1, 61.35), 0, 45, 2);                     // and on 58th St
    const group = new THREE.Group(), m = mesh(o, facadeMaterial('steinway-tower', GLSL));
    // the campanile's copper pyramid and lantern
    const copper = new THREE.MeshStandardMaterial({ color:new THREE.Color(0.16, 0.30, 0.24), roughness:0.7 });
    const pyramid = new THREE.Mesh(new THREE.ConeGeometry(7.0, 5.5, 4, 1), copper);
    pyramid.rotation.set(Math.PI / 2, Math.PI / 4, 0);
    pyramid.position.set(-21.95, 9.1, 62 + 2.75);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 2.2, 8), copper);
    lantern.rotation.x = Math.PI / 2;
    lantern.position.set(-21.95, 9.1, 68.6);
    m.add(pyramid, lantern);
    m.rotation.z = ROT;
    group.add(m);
    return group;
  }
};
