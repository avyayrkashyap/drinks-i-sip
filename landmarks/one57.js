/* One57, 157 W 57th St (Christian de Portzamparc, 2014). 306 m (1,004 ft) to the roof. The tower is
   sheer on 58th St and cascades toward 57th St in curved setbacks, "waterfalls" of glass that bend
   over into the roofs, under a curved crown 18 m wide. The glass is in vertical stripes of dark and
   light blue, pewter and silver, breaking into a mosaic on the low hotel wings.
   Sources: Wikipedia, CTBUH, NYC Building Footprints (BIN 1088565) for the lot, OpenStreetMap
   building parts for the step heights (fitted to the footprint, which is 2.5 m narrower than OSM).
   Coordinates: metres on the Manhattan grid from the anchor, u along 57th St (east), v up the avenue (north). */
import * as THREE from 'three';

const ROT = -29.1 * Math.PI / 180;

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

// One triangle, wound to face along its normals.
function tri(o, p, n, f){
  const [a, b, c] = p, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const m = [0, 1, 2].map(k => n[0][k] + n[1][k] + n[2][k]);
  const flip = (u[1] * w[2] - u[2] * w[1]) * m[0] + (u[2] * w[0] - u[0] * w[2]) * m[1] + (u[0] * w[1] - u[1] * w[0]) * m[2] < 0;
  for(const k of flip ? [0, 2, 1] : [0, 1, 2]){ o.p.push(...p[k]); o.n.push(...n[k]); o.f.push(...f[k]); }
}
// A block whose top bends down to one wall ('s', 'n', 'e' or 'w') in a quarter ellipse Ra across and Rz down.
function vault(o, [u0, v0, u1, v1], zt, Ra, Rz, side, part = 0){
  const ns = side === 's' || side === 'n', W = ns ? u1 - u0 : v1 - v0, D = ns ? v1 - v0 : u1 - u0;
  const at = { s:(a, b) => [u0 + b, v0 + a], n:(a, b) => [u1 - b, v1 - a], e:(a, b) => [u1 - a, v0 + b], w:(a, b) => [u0 + a, v1 - b] }[side];
  const o0 = at(0, 0), A = at(1, 0).map((x, k) => x - o0[k]), B = at(0, 1).map((x, k) => x - o0[k]);
  // profile (a across, z, normal across, normal up): up the curved wall, over the ellipse, along the roof, down the far wall
  const prof = [[0, 0, -1, 0]];
  for(let i = 0; i <= 12; i++){
    const t = i / 24 * Math.PI, na = -Math.cos(t) / Ra, nz = Math.sin(t) / Rz, l = Math.hypot(na, nz);
    prof.push([Ra * (1 - Math.cos(t)), zt - Rz + Rz * Math.sin(t), na / l, nz / l]);
  }
  prof.push([D, zt, 0, 1], [D, zt, 1, 0], [D, 0, 1, 0]);
  const P = (a, b, z) => [...at(a, b), z], N = (na, nz) => [A[0] * na, A[1] * na, nz];
  for(let i = 0; i + 1 < prof.length; i++){
    const [a0, z0, na0, nz0] = prof[i], [a1, z1, na1, nz1] = prof[i + 1];
    if(a0 === a1 && z0 === z1) continue;
    const roof = i === 13, n0 = N(na0, nz0), n1 = N(na1, nz1);
    const F = (a, b, z) => roof ? [...at(a, b), 0, -1] : [b, z, W, part];
    const q = [P(a0, 0, z0), P(a0, W, z0), P(a1, W, z1), P(a1, 0, z1)], nq = [n0, n0, n1, n1], fq = [F(a0, 0, z0), F(a0, W, z0), F(a1, W, z1), F(a1, 0, z1)];
    tri(o, [q[0], q[1], q[2]], [nq[0], nq[1], nq[2]], [fq[0], fq[1], fq[2]]);
    tri(o, [q[0], q[2], q[3]], [nq[0], nq[2], nq[3]], [fq[0], fq[2], fq[3]]);
  }
  const ring = [[0, 0], ...prof.slice(1, 14).map(([a, z]) => [a, z]), [D, zt], [D, 0]];   // end walls: convex, so a fan
  for(const [b, sgn] of [[0, -1], [W, 1]]){
    const nb = [B[0] * sgn, B[1] * sgn, 0];
    for(let i = 1; i + 1 < ring.length; i++){
      const vs = [ring[0], ring[i], ring[i + 1]];
      tri(o, vs.map(([a, z]) => P(a, b, z)), [nb, nb, nb], vs.map(([a, z]) => [a, z, D, part]));
    }
  }
}

const GLSL = /* glsl */`
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0);
  if(f.w < -0.5){ o.col = vec3(0.10, 0.105, 0.11); o.rough = 0.8; return o; }
  vec2 c = vec2(f.x / 1.52, f.y / 3.66), w = fwidth(c), q = fract(c), id = floor(c);
  float far = smoothstep(0.3, 0.7, max(w.x, w.y)), farther = smoothstep(0.6, 1.4, w.x);   // panes blur first, then stripes
  // stripes two panes wide up the tower; below ~100 m every pane picks its own tint
  float pane = h21(id), k = mix(h21(vec2(floor(id.x * 0.5), 7.0)), pane, smoothstep(130.0, 70.0, f.y) * (1.0 - far));
  vec4 g = k < 0.4 ? vec4(0.025, 0.05, 0.11, 0.30)      // dark blue
         : k < 0.65 ? vec4(0.05, 0.10, 0.17, 0.34)       // light blue
         : k < 0.85 ? vec4(0.06, 0.075, 0.09, 0.40)      // pewter
         : vec4(0.15, 0.17, 0.19, 0.55);                 // silver
  g = mix(g, vec4(0.06, 0.09, 0.13, 0.38), farther);
  float mull = (1.0 - band(q.x, 0.03, 0.97, w.x) * band(q.y, 0.04, 0.98, w.y)) * (1.0 - far);
  o.col = mix(g.rgb, vec3(0.08), mull);
  o.rough = mix(0.06, 0.4, mull);
  o.emit = (1.0 - mull) * mirror(n, v, g.a, vec2(pane - 0.5, h21(id + 5.0) - 0.5) * 0.03 * (1.0 - far));
  return o;
}`;

export default {
  name: 'One57',
  // anchor: south-west corner of the lot on W 57th St, vertex 0 of NYC footprint BIN 1088565
  lng: -73.9793358, lat: 40.7653935,
  hide: { bins: ['1088565'] },
  build(){
    const o = {p: [], n: [], f: []}, rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    // ponytail: OSM's skillion tilts at the crown are folded into one quarter ellipse per step.
    vault(o, [0, 10.4, 19.6, 45.6], 306, 35.2, 22, 's');      // the tower: sheer to the north, its crown curving down to the south
    vault(o, [19.6, 10.4, 27.8, 22.1], 298.6, 11.7, 15, 's');
    vault(o, [14.3, 7.1, 27.8, 10.4], 226.8, 3.3, 5, 's');     // the first cascade
    vault(o, [27.8, 7.1, 40.1, 21.4], 230, 6, 8, 'e');
    vault(o, [40.1, 3.4, 48.5, 21.4], 122, 6, 8, 'e');         // the second
    vault(o, [24.9, 3.4, 40.1, 7.1], 119.8, 3.7, 8, 's');
    vault(o, [0, 3.4, 14.3, 10.4], 95, 6, 6, 's');             // and the third
    vault(o, [14.3, 3.4, 24.9, 7.1], 95, 3.7, 6, 's');
    vault(o, [0, -0.1, 12, 3.4], 45, 3.5, 4, 's');             // the Park Hyatt front on 57th St
    vault(o, [12, -0.1, 48.5, 3.4], 35, 3.5, 4, 's');
    prism(o, rect(-5.4, 36.9, 17.8, 61.1), 0, 30, 0);          // the 58th St wing
    prism(o, rect(19.6, 22.1, 28.5, 30.5), 0, 30, 0);
    const group = new THREE.Group(), m = mesh(o, facadeMaterial('one57', GLSL));
    m.rotation.z = ROT;
    group.add(m);
    return group;
  }
};
