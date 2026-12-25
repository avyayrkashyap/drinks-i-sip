/* Central Park Tower, 217 W 57th St (Adrian Smith + Gordon Gill, 2020). 472.4 m (1,550 ft) to the roof,
   98 storeys. A glass shaft with notched corners, shoulders at 127 m (south) and 163 m (west), and a
   cantilever that reaches 8.5 m (28 ft) east over the Art Students League from 88 m up, its own
   corner notched to 342 m. Glass in satin stainless-steel fins and spandrels, dark louvred mechanical
   floors, a light glass crown screening the roof. The base is Nordstrom's store, wrapped in fluted
   glass laid in a serpentine wave, beside the kept brick and limestone face of 1780 Broadway.
   Sources: Wikipedia, CTBUH, NYC Building Footprints (BIN 1090180), OpenStreetMap building parts for
   the setbacks and cantilever. Coordinates: metres on the Manhattan grid from the anchor, u along
   57th St (east), v up the avenue (north). */
import * as THREE from 'three';

const ROT = -28.9 * Math.PI / 180;
const H = 472.4;

/* ---- kit (one-vanderbilt.js and 270-park.js borrow it) ---- */
// Extrude a CCW ring (grid metres) from z0 to z1. aF = (metres along this wall, height, wall length, part);
// caps get aF = (u, v, 0, -1 top / -2 bottom) and the shader paints them as roofs.
export function prism(o, ring, z0, z1, part, caps = 1){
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
export function mesh(o, mat){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(o.f, 4));
  return new THREE.Mesh(g, mat);
}
// MeshStandardMaterial whose colour, roughness, metalness and sky reflection come from facade(aF, world normal, world eye dir).
// There is no environment map, so glass mirrors a painted sky as emissive light.
export function facadeMaterial(key, glsl){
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
  if(f.w < -1.5){ o.col = vec3(0.13, 0.135, 0.14); o.rough = 0.5; o.metal = 0.4; return o; }   // cantilever soffit
  if(f.w < -0.5){ o.col = vec3(0.13); o.rough = 0.85; return o; }
  vec2 p = f.xy;
  if(f.w > 1.5 && f.w < 2.5){                                   // 1780 Broadway: brick over limestone
    vec3 wall = p.y < 9.0 ? vec3(0.42, 0.39, 0.33) : vec3(0.30, 0.17, 0.11);
    vec3 w = punch(p, vec2(2.2, 3.6), vec2(0.6, 1.1), 0.25, n, v);
    float far = smoothstep(0.25, 0.6, fwidth(p.x) / 2.2);
    o.col = mix(mix(wall, mix(wall * (w.z > 0.5 ? 0.45 : 0.7), vec3(0.03, 0.035, 0.04), w.y), w.x), mix(wall, vec3(0.04), 0.25), far);
    o.rough = 0.85;
    return o;
  }
  if(f.w > 0.5 && f.w < 1.5){                                   // Nordstrom: fluted glass in a serpentine wave
    float wave = sin(p.x * 2.4 + 2.0 * sin(p.y * 0.18 + p.x * 0.07)), fw = fwidth(p.x * 2.4);
    wave *= 1.0 - smoothstep(1.0, 3.0, fw);
    float slab = 1.0 - band(fract(p.y / 6.3), 0.06, 1.0, fwidth(p.y / 6.3));
    o.col = mix(vec3(0.24, 0.27, 0.29) * (0.88 + 0.12 * wave), vec3(0.32, 0.32, 0.31), slab);
    o.rough = mix(0.2, 0.6, slab);
    o.emit = (1.0 - slab) * mirror(n, v, 0.1, vec2(0.25 * wave, 0.0));
    return o;
  }
  // the tower: 1.52 m panels between satin steel fins, 4.27 m storeys with steel spandrels
  vec2 c = vec2(p.x / 1.52, p.y / 4.27), w = fwidth(c), q = fract(c), id = floor(c);
  float far = smoothstep(0.3, 0.7, max(w.x, w.y));
  bool mech = (p.y > 104.0 && p.y < 113.0) || (p.y > 196.0 && p.y < 205.0) || (p.y > 302.0 && p.y < 311.0);
  bool crown = p.y > 432.0;
  bool zinc = f.w > 2.5 && dot(n.xy, STREET) > 0.7;             // the cantilever's east face is zinc, to spare the League glare
  float fin = 1.0 - band(q.x, 0.065, 0.935, w.x), spandrel = 1.0 - band(q.y, zinc ? 0.35 : 0.06, 1.0, w.y);
  float steel = max(fin, spandrel) * (1.0 - far) + far * (zinc ? 0.4 : 0.16);
  float r = h21(id);
  vec4 g = crown ? vec4(0.12, 0.13, 0.14, 0.45) : vec4(0.04, 0.065, 0.10, 0.34) + vec4(0.02 * r);
  vec3 metal = zinc ? vec3(0.22, 0.23, 0.24) : vec3(0.42, 0.43, 0.44);
  if(mech){                                                     // louvred mechanical floors read as dark bands
    float louvre = band(fract(p.y / 0.45), 0.0, 0.45, fwidth(p.y / 0.45));
    g = vec4(vec3(0.03 + 0.03 * louvre), 0.04); steel *= 0.5;
  }
  o.col = mix(g.rgb, metal, steel);
  o.rough = mix(0.07, 0.35, steel); o.metal = 0.5 * steel;
  o.emit = (1.0 - steel) * mirror(n, v, g.a, vec2(r - 0.5, h21(id + 2.0) - 0.5) * 0.03 * (1.0 - far))
         + steel * 0.3 * mirror(n, v, 0.3, vec2(0.0));        // steel catches the sky too
  return o;
}`;

export default {
  name: 'Central Park Tower',
  // anchor: south-east corner of the lot on W 57th St, against the Art Students League; vertex 0 of NYC footprint BIN 1090180
  lng: -73.9808917, lat: 40.7660541,
  hide: { bins: ['1090180'] },
  build(){
    const o = {p: [], n: [], f: []}, rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    prism(o, [[-59.5, 14.9], [-45.6, 14.9], [-45.6, 0], [0, 0], [0, 56.1], [-59.5, 56.1]], 0, 44, 1);   // Nordstrom
    prism(o, rect(-59.5, 56.1, 0, 61.5), 0, 23, 1);                                                    // low on 58th St
    prism(o, rect(-75.3, 14.7, -59.5, 30.2), 0, 56.6, 2);                                              // 1780 Broadway's face
    prism(o, [[-19.3, 23.7], [0, 23.7], [0, 53.5], [-17.7, 53.5], [-17.7, 48.5], [-22.5, 48.5], [-22.5, 28.5], [-19.3, 28.5]], 0, H, 0);
    prism(o, rect(-22.5, 23.7, -19.3, 28.5), 0, 237, 0);                                               // notches filled part way up
    prism(o, rect(-22.5, 48.5, -17.7, 53.5), 0, 237, 0);
    prism(o, rect(-19.4, 48.5, -17.7, 53.5), 237, 332, 0);
    prism(o, rect(-22.4, 15.4, 0, 23.7), 44, 127, 0);                                                  // south shoulder
    prism(o, rect(-41.5, 41.2, -22.5, 53.3), 44, 163, 0);                                              // west shoulder
    prism(o, [[0, 23.7], [3.6, 23.7], [3.6, 30.7], [8.5, 30.7], [8.5, 48.4], [0, 48.4]], 89, 433, 3, 3);   // the cantilever
    prism(o, rect(3.6, 23.7, 8.5, 30.7), 89, 342, 3, 3);
    // ponytail: OSM's 2 m slivers north of the cantilever are dropped (the footprint ends it at v = 48.4), and the wrapping
    // bands and lit crown slats are left to the shader's plain fins; model them if the tower is seen close up.
    const group = new THREE.Group(), m = mesh(o, facadeMaterial('central-park-tower', GLSL));
    m.rotation.z = ROT;
    group.add(m);
    return group;
  }
};
