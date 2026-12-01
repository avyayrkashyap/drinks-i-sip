/* 53 West 53 (Jean Nouvel, 2019), beside MoMA. 320 m (1,049 ft 8 in) to the tip of its tallest spire.
   A slab long north-south whose east and west walls stand straight while the north and south walls lean
   in as they rise, folding into facets and closing in pointed spires. The structure is an exposed
   concrete diagrid over blue glass. MoMA galleries fill the lower floors across the whole lot.
   Sources: Wikipedia, CTBUH, NYC Building Footprints (BIN 1090777) for the lot. No published massing
   data was found, so the sections below are fitted by eye to photographs.
   Coordinates: metres on the Manhattan grid from the anchor, u along 54th St (east), v up the avenue
   (north); 54th St is v = 0, 53rd St v = -61.2. */
import * as THREE from 'three';

const ROT = -29.0 * Math.PI / 180;
const UW = 0, UE = 20.7, UM = 10.35;                // the straight west and east walls
// ponytail: massing fitted by eye; replace with surveyed sections if they turn up.
// [z, south wall v, its fold at the middle, north wall v, its fold]
const SECTIONS = [[0, -60.5, 0, -0.5, 0], [60, -58, 1, -1.5, -0.5], [140, -53, 2.5, -4, 1.5], [210, -46, 0, -8, 3], [268, -37, 3, -13, 0]];
const PEAK = [UM, -19, 320], PEAK2 = [UM, -33, 297];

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

// One triangle, wound to face away from the tower's axis (the shape is nearly convex).
function facet(o, p, f){
  const [a, b, c] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const l = Math.hypot(...n), m = p.reduce((s, q) => s.map((x, k) => x + q[k] / 3), [0, 0, 0]);
  const out = [m[0] - UM, m[1] + 30, m[2] - Math.min(m[2], 250)];
  const flip = n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0;
  n = n.map(x => (flip ? -x : x) / l);
  for(const k of flip ? [0, 2, 1] : [0, 1, 2]){ o.p.push(...p[k]); o.n.push(...n); o.f.push(...f[k]); }
}

const GLSL = /* glsl */`
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0);
  vec3 concrete = vec3(0.42, 0.42, 0.43);
  if(f.w < -0.5){ o.col = vec3(0.13); o.rough = 0.85; return o; }
  vec2 p = f.xy;
  vec2 c = vec2(p.x / 1.5, p.y / 3.8), w = fwidth(c), q = fract(c), id = floor(c);
  float far = smoothstep(0.3, 0.7, max(w.x, w.y));
  float r = h21(id + f.w);
  if(f.w > 0.5){                                                // MoMA's floors: stone bands and gallery glass
    float band1 = step(fract(p.y / 6.2), 0.3);
    o.col = mix(vec3(0.03, 0.04, 0.05), concrete * 1.1, band1);
    o.rough = mix(0.1, 0.8, band1);
    o.emit = (1.0 - band1) * mirror(n, v, 0.15, vec2(0.0));
    return o;
  }
  float mull = (1.0 - band(q.x, 0.04, 0.96, w.x) * band(q.y, 0.05, 1.0, w.y)) * (1.0 - far);
  // the diagrid: two families of diagonals and a tie every dozen floors, members ~1.3 m deep
  float aa = 2.0 * fwidth(p.x) + 2.0 * fwidth(p.y);
  float d1 = abs(fract((p.x + 0.55 * p.y) / 34.0) - 0.5) * 34.0 / 1.14;
  float d2 = abs(fract((p.x - 0.55 * p.y) / 34.0) - 0.5) * 34.0 / 1.14;
  float d3 = abs(fract(p.y / 45.6) - 0.5) * 45.6;
  float member = 1.0 - smoothstep(0.8 - aa, 0.8 + aa, 17.0 / 1.14 - max(max(d1, d2), 0.0));
  member = max(member, 1.0 - smoothstep(0.5 - aa, 0.5 + aa, 22.8 - d3));
  member = mix(member, 0.14, smoothstep(0.5, 1.5, aa));
  vec3 glass = vec3(0.03, 0.05, 0.085) + 0.02 * r;
  o.col = mix(mix(glass, vec3(0.2, 0.21, 0.22), mull), concrete, member);
  o.rough = mix(mix(0.07, 0.4, mull), 0.85, member);
  o.emit = (1.0 - member) * (1.0 - mull) * mirror(n, v, 0.26, vec2(r - 0.5, h21(id + 4.0) - 0.5) * 0.03 * (1.0 - far));
  return o;
}`;

export default {
  name: '53 West 53',
  // anchor: north-west corner of the lot on W 54th St, vertex 0 of NYC footprint BIN 1090777
  lng: -73.9781194, lat: 40.7621073,
  hide: { bins: ['1090777'] },
  build(){
    const o = {p: [], n: [], f: []};
    prism(o, [[0, 0], [32.9, 0], [32.9, -18.4], [25.2, -18.4], [25.2, -23.3], [32.9, -23.3], [32.9, -30.6], [20.6, -30.6],
              [20.7, -61.2], [-5.9, -61.2], [-6.0, -30.6], [0.1, -30.6]], 0, 25, 1);                     // MoMA's floors
    // sections: SW, S fold, SE, NE, N fold, NW; walls run between neighbours
    const ring = ([z, vs, ds, vn, dn]) => [[UW, vs, z], [UM, vs + ds, z], [UE, vs, z], [UE, vn, z], [UM, vn + dn, z], [UW, vn, z]];
    const F = (q, i) => i === 2 || i === 5 ? [q[1], q[2], 1, 0] : [q[0], q[2], 1, 0];   // east and west walls run along v
    for(let k = 0; k + 1 < SECTIONS.length; k++){
      const A = ring(SECTIONS[k]), B = ring(SECTIONS[k + 1]);
      for(let i = 0; i < 6; i++){
        const j = (i + 1) % 6, q = [A[i], A[j], B[j], B[i]];
        facet(o, [q[0], q[1], q[2]], [q[0], q[1], q[2]].map(x => F(x, i)));
        facet(o, [q[0], q[2], q[3]], [q[0], q[2], q[3]].map(x => F(x, i)));
      }
    }
    // the top folds into two spires
    const [SW, SM, SE, NE, NM, NW] = ring(SECTIONS[SECTIONS.length - 1]);
    for(const [t, i] of [[[NE, NM, PEAK], 3], [[NM, NW, PEAK], 4], [[SW, SM, PEAK2], 0], [[SM, SE, PEAK2], 1],
                         [[NW, PEAK, PEAK2], 5], [[NW, PEAK2, SW], 5], [[SE, PEAK2, PEAK], 2], [[SE, PEAK, NE], 2]])
      facet(o, t, t.map(x => F(x, i)));
    const group = new THREE.Group(), m = mesh(o, facadeMaterial('53w53', GLSL));
    m.rotation.z = ROT;
    group.add(m);
    return group;
  }
};
