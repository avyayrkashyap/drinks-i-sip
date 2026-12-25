/* One World Trade Center (SOM, David Childs, 2014), 285 Fulton Street.

   A 200 ft (61 m) square podium, 185 ft (56.4 m) tall, clad in glass fins over a tall glass lobby. Above it
   the corners are chamfered back into eight tall isosceles triangles (a square antiprism): the 200 ft square
   at the podium becomes, at the 1,368 ft (417 m) roof, a 150 ft (45.7 m) square turned 45°, passing a
   regular octagon a little above mid-height. The glass parapet is the top 10.16 m (33 ft 4 in) of the facets,
   open above the roof slab. Mechanical floors show as dark louvres high on the four inverted triangles.
   The 408 ft (124.3 m) spire rises from the circular support ring to 1,776 ft (541.3 m), guyed by cables,
   with a large platform ring where the cables meet, smaller rings above, and the beacon at the tip.
   Plan coordinates are "grid" metres (the footprint's sides), origin on the tower axis; the group turns
   them to true east/north. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GRID = 29.3 * Math.PI / 180;       // the footprint's sides run 29.3° off east/north
const Z0 = 56.4, ROOF = 407.0, TOP = 417.0, TIP = 541.3;
const A = 30.48;                         // half of the 200 ft base square
const D = 45.72 / Math.SQRT2;            // half-diagonal of the 150 ft top square
const MULLION = 1.52, FLOOR = 4.11;      // 5 ft module, 13.5 ft storeys

export default {
  name: 'One World Trade Center',
  lng: -74.0131731, lat: 40.7130094,     // centre of the footprint square (the spire axis)
  hide: { bins: ['1088469'] },
  build(){
    const glass = facade(MULLION * 4, FLOOR * 2, 24, paintGlass, 0.25);
    const louvre = facade(MULLION * 4, FLOOR * 2, 24, paintLouvre, 0.12);
    const podium = facade(4, Z0, 16, paintPodium, 0.15);
    for(const m of [glass, louvre]){ m.map.repeat.set(1 / 4, 1 / 2); m.roughnessMap.repeat.copy(m.map.repeat); }
    glass.side = louvre.side = THREE.DoubleSide;                         // the parapet is a single skin
    const roof = new THREE.MeshStandardMaterial({ color:0x5d5f62, roughness:0.9 });
    const trim = new THREE.MeshStandardMaterial({ color:0xdfe3e6, roughness:0.3 });
    const dark = new THREE.MeshStandardMaterial({ color:0x6a7076, roughness:0.5, side:THREE.DoubleSide });
    const spire = dark.clone(), beacon = trim.clone();                    // floodlit a cool white after dark
    spire.userData.beam = { value:new THREE.Vector3(3.2, 3.6, 3.4) }; beacon.userData.beam = { value:new THREE.Vector3(1.5, 1.7, 1.6) };
    const k = kit();

    // Podium on the footprint (BIN 1088469), CCW.
    const lot = [[31.29, -31.08], [30.79, 30.94], [-30.91, 31.20], [-31.17, -31.06]];
    k.add(walls(lot, 0, Z0, { bay:4, vz:Z0, snap:true }), podium);
    k.add(cap(lot, Z0, 1), roof);

    // The antiprism. Lateral edge k (angular order) runs from a base corner up to a top vertex.
    const rot = (p, a) => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
    const edges = [];
    for(let q = 0; q < 4; q++){
      const a = q * Math.PI / 2, B = rot([A, A], a);
      edges.push([B, rot([D, 0], a)], [B, rot([0, D], a)]);
    }
    const at = (k, z) => { const [b, t] = edges[k % 8], f = (z - Z0) / (TOP - Z0); return [b[0] + (t[0] - b[0]) * f, b[1] + (t[1] - b[1]) * f, z]; };
    const normals = [];
    for(let f = 0; f < 8; f++){                                             // face f lies between edges f and f+1
      const a = at(f, Z0), b = at(f + 1, Z0), c = at(f + 1, TOP), d = at(f, TOP);
      normals.push(new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).cross(new THREE.Vector3(d[0] - b[0], d[1] - b[1], d[2] - b[2])).normalize());
    }
    const bands = [[Z0, 339, glass, glass], [339, 373, louvre, glass], [373, TOP, glass, glass]];  // [z0, z1, inverted, upright]
    for(const [z0, z1, inv, up] of bands) for(let f = 0; f < 8; f++){
      const n = normals[f], h = new THREE.Vector2(-n.y, n.x).normalize(), P = [], N = [], U = [];
      const a = at(f, z0), b = at(f + 1, z0), c = at(f + 1, z1), d = at(f, z1);
      for(const p of [a, b, c, a, c, d]){ P.push(...p); N.push(n.x, n.y, n.z); U.push((p[0] * h.x + p[1] * h.y) / MULLION, p[2] / FLOOR); }
      k.add(geo(P, N, U), f % 2 ? up : inv);                                // even faces stand on a corner: inverted
    }
    const slab = Array.from({ length:8 }, (_, f) => at(f, ROOF));
    k.add(cap(slab, ROOF, 1), roof);

    // Stainless steel along the eight triangle edges.
    for(let e = 0; e < 8; e++){
      const p0 = new THREE.Vector3(...at(e, Z0)), p1 = new THREE.Vector3(...at(e, TOP));
      const n = normals[e].clone().add(normals[(e + 7) % 8]).normalize(), w = p1.clone().sub(p0).cross(n).normalize().multiplyScalar(0.35);
      const o = n.clone().multiplyScalar(0.06), q = [p0.clone().sub(w).add(o), p0.clone().add(w).add(o), p1.clone().add(w).add(o), p1.clone().sub(w).add(o)];
      const P = [], N = [], U = [];
      for(const i of [0, 2, 1, 0, 3, 2]){ P.push(q[i].x, q[i].y, q[i].z); N.push(n.x, n.y, n.z); U.push(0, 0); }
      k.add(geo(P, N, U), trim);
    }

    // Spire support ring: two open lattice bands on posts, inside the parapet.
    for(const [z0, z1] of [[414.5, 418.0], [421.0, 424.5]])
      k.add(new THREE.CylinderGeometry(21.5, 21.5, z1 - z0, 64, 1, true).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2).toNonIndexed(), dark);
    for(let i = 0; i < 16; i++){ const a = i / 16 * 2 * Math.PI; k.add(rod([21.5 * Math.cos(a), 21.5 * Math.sin(a), ROOF], [21.5 * Math.cos(a), 21.5 * Math.sin(a), 424.5], 0.35, 4), dark); }

    // The spire, measured off photographs against the 124.3 m total.
    // ponytail: solid octagonal mast and drums standing in for the lattice and its antenna platforms.
    k.add(frustum(2.0, 2.0, ROOF, 452, 8), spire);
    k.add(frustum(4.2, 4.2, 452, 458, 8), spire);                         // platform ring where the cables meet
    k.add(frustum(1.1, 1.1, 458, 530, 8), spire);
    for(const z of [469, 481.7, 494.6, 507, 519.7]) k.add(frustum(2.3, 2.3, z - 0.75, z + 0.75, 8), spire);
    k.add(frustum(1.3, 1.3, 530, 535, 8), beacon);                         // beacon housing
    k.add(frustum(1.3, 0.05, 535, TIP, 8), beacon);
    for(let i = 0; i < 8; i++){ const a = (i + 0.5) / 8 * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a);
      k.add(rod([21.5 * c, 21.5 * s, 424.5], [3 * c, 3 * s, 453], 0.12, 4), dark); }

    const g = k.group();
    g.add(mastLamps(459, 541.5));
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

// A glowing line of lamps up a mast from z0 to z1 at (x, y), lit after dark: spireLamps in city.js.
export function mastLamps(z0, z1, x = 0, y = 0){
  const n = Math.round((z1 - z0) / 1.5) + 1, P = Array.from({ length:n }, (_, i) => new THREE.Vector3(x, y, z0 + i * 1.5));
  return Object.assign(new THREE.Points(new THREE.BufferGeometry().setFromPoints(P)), { userData:{ halo:true } });
}

/* ---------------------------------------------------------------- facades (metres, y up from the tile's foot) */
function paintGlass(R){
  R(0, 0, MULLION * 4, FLOOR * 2, '#3e4b58', 1, 0.08);
  for(let f = 0; f < 2; f++) R(0, f * FLOOR, MULLION * 4, f * FLOOR + 0.55, '#36424e', 0.9, 0.1);   // spandrel glass
  for(let b = 0; b < 4; b++) R(b * MULLION, 0, b * MULLION + 0.07, FLOOR * 2, '#a7b0b8', 0, 0.3);
}
function paintLouvre(R){
  paintGlass(R);
  for(let b = 0; b < 4; b++) R(b * MULLION + 0.35, 0, b * MULLION + 1.15, FLOOR * 2, '#22272c', 0.15, 0.5);
}
function paintPodium(R){
  R(0, 0, 4, Z0, '#8a9396', 0.5, 0.25);
  R(0, 0, 4, 15, '#2b343b', 1, 0.06);                                    // lobby glass
  for(let x = 0; x < 4; x += 1.33) R(x, 0, x + 0.08, 15, '#8b949a', 0, 0.3);
  R(0, 4.8, 4, 4.95, '#8b949a', 0, 0.3);
  for(let y = 15; y < Z0 - 2; y += 4.13){                               // rows of 13 ft glass fins
    for(let x = 0; x < 4; x += 0.4){ R(x, y, x + 0.2, y + 3.93, '#a4aeb0', 0.6, 0.15); R(x + 0.2, y, x + 0.4, y + 3.93, '#6f7a7e', 0.6, 0.15); }
    R(0, y + 3.93, 4, y + 4.13, '#c2c7ca', 0, 0.3);                     // stainless strip
  }
  R(0, Z0 - 1.6, 4, Z0, '#a3abb0', 0, 0.35);
}

/* A facade material from a painter: colour map plus a data map (R = glass, G = roughness). The city has no
   environment map, so glass gets a sky reflection: Schlick fresnel times a sky gradient over a grey city, in world space (z up). */
function facade(wm, hm, ppm, paint, f0){
  const W = Math.round(wm * ppm), H = Math.round(hm * ppm);
  const [cc, dc] = [0, 0].map(() => Object.assign(document.createElement('canvas'), { width:W, height:H }));
  const c = cc.getContext('2d'), d = dc.getContext('2d');
  paint((x0, y0, x1, y1, col, glass = 0, rough = 0.88) => {
    const X = Math.round(x0 * ppm), Y = Math.round(H - y1 * ppm), w = Math.max(1, Math.round(x1 * ppm) - X), h = Math.max(1, Math.round(H - y0 * ppm) - Y);
    c.fillStyle = col; c.fillRect(X, Y, w, h);
    d.fillStyle = `rgb(${Math.round(glass * 255)},${Math.round(rough * 255)},0)`; d.fillRect(X, Y, w, h);
  });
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
// Walls of a CCW ring from z0 to z1; u counts bays along each wall (snap: whole bays per wall), v = z / vz.
function walls(ring, z0, z1, { bay = 1, vz = 1, snap = false } = {}){
  const n = ring.length, P = [], N = [], U = [];
  let s = 0;
  for(let i = 0; i < n; i++){
    const a = ring[i], b = ring[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), m = [dy / L, -dx / L];
    const u0 = snap ? 0 : s / bay, u1 = snap ? Math.max(1, Math.round(L / bay)) : (s + L) / bay;
    s += L;
    for(const [p, z, u] of [[a, z0, u0], [b, z0, u1], [b, z1, u1], [a, z0, u0], [b, z1, u1], [a, z1, u0]]){
      P.push(p[0], p[1], z); N.push(m[0], m[1], 0); U.push(u, z / vz);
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
function frustum(r0, r1, z0, z1, n){
  return new THREE.CylinderGeometry(r1, r0, z1 - z0, n).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2).toNonIndexed();
}
function rod(p0, p1, r, n){
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1), d = b.clone().sub(a);
  return new THREE.CylinderGeometry(r, r, d.length(), n)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()))
    .translate(...a.add(b).multiplyScalar(0.5).toArray()).toNonIndexed();
}
