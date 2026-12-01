/* 432 Park Avenue (Rafael Viñoly, 2015). 425.5 m to the roof, a 28.4 m (93 ft) square of white
   concrete with six 3 m (10 ft) square windows per side per 4.72 m (15'6") storey, and five
   two-storey open windbreaks every 12 floors down from the top. Sources: Wikipedia, CTBUH,
   NYC Building Footprints (BINs 1088817, 1035787), OpenStreetMap building parts for the tower,
   the 30 m glass podium and the six-storey retail building at Park and 56th.
   Coordinates are metres on the Manhattan grid from the anchor: u along the street (east-south-east),
   v along the avenue (north-north-east); ROT turns them to true east/north. */
import * as THREE from 'three';

const ROT = -28.9 * Math.PI / 180;          // the grid here, measured off the lot lines
const H = 425.5, CELL = 4.725, ROWS = 90;   // 90 grid rows of 15'6"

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

/* ---- 432 Park ---- */
const GLSL = /* glsl */`
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0);
  vec3 white = vec3(0.56, 0.565, 0.56);                       // white-cement concrete
  if(f.w < -0.5){ o.col = white * 0.62; o.rough = 0.9; return o; }
  vec2 p = f.xy;
  if(f.w > 0.5){                                              // podium and retail: tinted glass, slim mullions
    float fl = f.w > 1.5 ? 6.5 : 7.5;
    vec2 c = vec2(p.x / 1.55, p.y / fl), w = fwidth(c), q = fract(c);
    float pane = band(q.x, 0.04, 0.96, w.x) * band(q.y, 0.1, 1.0, w.y);
    pane = mix(pane, 0.84, smoothstep(0.3, 0.7, max(w.x, w.y)));
    float r = h21(floor(c));
    vec3 glass = vec3(0.03, 0.035, 0.04) + 0.03 * r;
    o.col = mix(vec3(0.09, 0.09, 0.09), glass, pane);
    o.rough = mix(0.5, 0.08, pane);
    o.emit = pane * mirror(n, v, 0.12, vec2(r - 0.5, h21(floor(c) + 7.0) - 0.5) * 0.02);
    if(p.y < 0.6){ o.col = white * 0.5; o.emit *= 0.0; }      // limestone kerb
    return o;
  }
  // tower: a square lattice, six cells per side, ${ROWS} rows up to the roof
  vec2 C = vec2(f.z / 6.0, ${CELL.toFixed(3)});
  p.y -= ${(H - ROWS * CELL).toFixed(3)};
  vec3 w = punch(p, C, vec2(1.525, 1.525), 0.45, n, v);
  vec2 cell = floor(p / C);
  float fromTop = ${ROWS - 1}.0 - cell.y;
  bool windbreak = fromTop < 70.0 && mod(fromTop, 14.0) > 11.5;   // two open storeys every twelve floors
  float r = h21(cell + floor(f.z));
  vec3 pane = mix(vec3(0.02, 0.045, 0.05), vec3(0.07, 0.07, 0.068), step(0.93, r));    // a few blinds down
  vec3 reveal = white * (w.z > 0.5 ? 0.38 : 0.7);
  // a windbreak is open right through: the eye sees sky past the floor unless the 9 m core is in the way
  vec3 V = wallDir(n, v);
  vec2 e = vec2(0.5 * f.z - f.x, 0.5 * f.z), d = normalize(vec2(-V.x, V.z));
  vec3 through = abs(e.x * d.y - e.y * d.x) < 4.6 ? vec3(0.03) : 0.6 * sky(-v);
  vec3 inside = windbreak ? through : pane;
  float glass = w.x * w.y;
  o.col = mix(white, mix(reveal, inside, w.y), w.x);
  o.rough = mix(0.85, windbreak ? 0.9 : 0.06, glass);
  if(!windbreak) o.emit = glass * mirror(n, v, 0.2, vec2(r - 0.5, h21(cell + 3.1) - 0.5) * 0.04) * vec3(0.78, 1.0, 0.97);
  // far off, the lattice melts into its average instead of shimmering
  float far = smoothstep(0.25, 0.6, max(fwidth(p.x) / C.x, fwidth(p.y) / C.y));
  vec3 avg = mix(white, vec3(0.03, 0.045, 0.05), 0.42);
  o.col = mix(o.col, avg, far); o.rough = mix(o.rough, 0.5, far);
  o.emit = mix(o.emit, 0.42 * mirror(n, v, 0.2, vec2(0.0)) * vec3(0.78, 1.0, 0.97), far);
  if(f.y > ${(H - 0.6).toFixed(1)}) o.col = white;              // coping
  return o;
}`;

export default {
  name: '432 Park Avenue',
  // anchor: north-west corner of the lot on E 57th St, a vertex of NYC footprint BIN 1035787
  lng: -73.9719273, lat: 40.7619578,
  hide: { bins: ['1088817', '1035787'] },
  build(){
    const o = {p: [], n: [], f: []}, rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    prism(o, rect(9.9, -44.0, 38.3, -15.6), 0, H, 0);                                        // the tower
    prism(o, [[0.3, -46.0], [9.9, -46.0], [9.9, -15.6], [38.3, -15.6], [37.8, 0], [0, 0]], 0, 30, 1);   // 57th St wing and west podium
    prism(o, rect(63.6, -61.3, 84.1, -40.2), 0, 39, 2);                                      // retail at Park Av and 56th
    // ponytail: the 56th St plaza and drop-off, also inside footprint 1088817, are left as open ground; birches could go there.
    const group = new THREE.Group(), m = mesh(o, facadeMaterial('432-park', GLSL));
    m.rotation.z = ROT;
    group.add(m);
    return group;
  }
};
