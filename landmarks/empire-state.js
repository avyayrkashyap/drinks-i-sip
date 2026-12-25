/* Empire State Building (Shreve, Lamb & Harmon, 1931), 350 Fifth Avenue.

   Massing is the DoITT 2014 3D building model's roof levels, squared up around the tower axis and
   registered to the NYC footprint (BIN 1015862): the 5-storey base fills the lot to 25.5 m, then setbacks
   at the 6th, 21st, 25th, 30th, 72nd, 81st and 85th floors, the 86th-floor observatory, the stepped
   mooring-mast base, the mast with its four corner buttresses, the 102nd floor at the 381 m roof
   (1,250 ft) and the antenna to 443.2 m (1,454 ft). The shaft keeps the deep central slot on the
   33rd and 34th Street faces.
   Facades: Indiana limestone piers, windows in pairs between nickel-chrome mullion strips over
   aluminium spandrels; black granite storefronts; a recessed main entrance mid-block on Fifth.
   Plan coordinates are "grid" metres: u along the cross streets toward Fifth Avenue, v up the avenue
   toward 34th Street, origin on the tower axis; the group turns them to true east/north. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mastLamps } from './one-wtc.js';

const GRID = 28.94 * Math.PI / 180;      // the lot's street frontages run 28.94° off east (footprint)
const FLOOR = 3.73;                      // 1,250 ft over 102 storeys
const BAY = 4.6;                         // one pair of windows, pier to pier

export default {
  name: 'Empire State Building',
  lng: -73.9856578, lat: 40.7484428,     // the tower axis (mast centre)
  hide: { bins: ['1015862'] },
  build(){
    const tower = facade(BAY * 4, FLOOR * 4, 32, paintTower, 0.04), base = facade(BAY * 2, 25.5, 24, paintBase, 0.04);
    const mast = facade(1.2, FLOOR, 32, paintMast, 0.08);
    tower.map.repeat.set(1 / 4, 1 / 4); tower.roughnessMap.repeat.copy(tower.map.repeat);
    base.map.repeat.set(1 / 2, 1); base.roughnessMap.repeat.copy(base.map.repeat);
    const roof = new THREE.MeshStandardMaterial({ color:0x6c6862, roughness:0.95 });
    const steel = new THREE.MeshStandardMaterial({ color:0xa9aeb3, roughness:0.45 });
    const alu = new THREE.MeshStandardMaterial({ color:0xc4c8cc, roughness:0.4 });
    const stone = new THREE.MeshStandardMaterial({ color:0xcdc4b3, roughness:0.85 });
    for(const m of [mast, alu, steel]) m.userData.beam = { value:new THREE.Vector3(1.9, 1.75, 1.35) };   // the mast and antenna, floodlit white after dark
    const crown = Object.assign(tower.clone(), { onBeforeCompile:tower.onBeforeCompile });   // the 72nd floor up, floodlit from the setbacks
    crown.userData.beam = { value:new THREE.Vector3(1.45, 1.3, 0.95) };
    const k = kit();
    const T = { bay:BAY, vz:FLOOR, snap:true };
    const block = (ring, z0, z1, mat = tower, o = T, bottom = false) => {
      k.add(walls(ring, z0, z1, o), mat); k.add(cap(ring, z1, 1), roof);
      if(bottom) k.add(cap(ring, z0, -1), roof);
    };

    // Base: the lot from the footprint. Mid-block on Fifth Avenue, the main entrance: a three-storey
    // stainless-and-glass portal between two limestone piers.
    const B = { bay:BAY, vz:25.5, snap:true };
    const [w, e, s, n] = [-63.96, 64.46, -29.22, 29.06];
    block([[w, s], [e, s], [e, n], [w, n]], 0, 25.5, base, B);
    for(const y of [-6.2, 4.6]) block([[e - 0.1, y], [e + 0.3, y], [e + 0.3, y + 1.6], [e - 0.1, y + 1.6]], 0, 17, stone, { bay:1.6, vz:17 });
    k.add(walls([[e + 0.05, -4.6], [e + 0.05, 4.6]], 0, 15, { bay:9.2, vz:15, snap:true }), facade(9.2, 15, 16, paintPortal, 0.06));
    block([[w, -26.06], [w, -1.58], [-65.45, -1.58], [-65.45, -3.83], [-84.52, -3.83], [-84.52, -26.06]], 0, 16.1, base, B);   // west annex

    block(cross(46.95, 20.45, 24.95, 14.1, 35.75), 25.5, 80.8);        // 6th-21st floors
    block(cross(35.75, 20.45, 24.95, 14.1, 35.75), 80.8, 95.5);        // 21st-25th
    block(shaft(28.2, 20.55, 8.5, 14.5, 34.9), 95.5, 114.9);           // 25th-30th
    block(shaft(28.2, 20.55, 8.5, 14.5), 114.9, 266.5);                // the shaft, 30th-72nd
    block(shaft(26.2, 18.35, 10.4, 14.05), 266.5, 299.2, crown);       // 72nd-81st
    block(chamfer(22.45, 14.5, 1.8), 299.2, 315.4, crown);             // 81st-85th
    block(chamfer(21.1, 13.25, 1.4), 315.4, 322.7, crown);             // 86th-floor observatory
    block(chamfer(16.65, 10.2, 1.9), 322.7, 327.7, crown);             // mooring-mast base, stepping in
    block(chamfer(13.5, 9.6, 1.5), 327.7, 331.2, crown);
    block(chamfer(10.4, 8.8, 0.8), 331.2, 333.4, crown);
    block(chamfer(9.2, 7.6, 0.6), 333.4, 336.2, crown);

    // The mast: a fluted aluminium-and-glass drum braced by four buttresses that step in as they rise.
    const M = { bay:1.2, vz:FLOOR };
    block(circle(5.3, 24), 336.2, 377.2, mast, M);
    for(const [z0, z1, r] of [[336.2, 342.6, 9.8], [342.6, 348.5, 8.6], [348.5, 355.9, 7.4], [355.9, 370.1, 6.4]])
      for(let q = 0; q < 4; q++) block(turn([[4.6, -0.7], [r, -0.7], [r, 0.7], [4.6, 0.7]], Math.PI / 4 + q * Math.PI / 2), z0, z1, alu, M);
    block(circle(4.6, 24), 377.2, 380.4, mast, M);                    // 102nd floor
    block(circle(5.0, 24), 380.4, 381.0, steel, M);                   // roof, 381 m
    // ponytail: the antenna is solid tapered prisms, not a lattice; add struts if close-ups need them.
    k.add(frustum(1.9, 1.5, 381, 419, 6), steel);                      // antenna to 443.2 m
    k.add(frustum(0.75, 0.55, 419, 434.7, 6), steel);
    k.add(frustum(0.33, 0.05, 434.7, 443.2, 6), steel);

    const g = k.group();
    g.add(mastLamps(382.5, 442.5));
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

/* ---------------------------------------------------------------- plans (CCW rings) */
// A U×V rectangle with W-deep projections on both long sides between |u| = a0 and a1.
function cross(U, V, W, a0, a1){
  return dedupe([[-U, -V], [-a1, -V], [-a1, -W], [-a0, -W], [-a0, -V], [a0, -V], [a0, -W], [a1, -W], [a1, -V], [U, -V],
                 [U, V], [a1, V], [a1, W], [a0, W], [a0, V], [-a0, V], [-a0, W], [-a1, W], [-a1, V], [-U, V]]);
}
// The shaft: U×V with the central slot (|u| < nu, recessed to |v| = nv) on the 33rd and 34th St faces,
// and optional end wings out to |u| = wu, nv deep.
function shaft(U, V, nu, nv, wu = U){
  return dedupe([[-wu, -nv], [-U, -nv], [-U, -V], [-nu, -V], [-nu, -nv], [nu, -nv], [nu, -V], [U, -V], [U, -nv], [wu, -nv],
                 [wu, nv], [U, nv], [U, V], [nu, V], [nu, nv], [-nu, nv], [-nu, V], [-U, V], [-U, nv], [-wu, nv]]);
}
function chamfer(U, V, c){
  return [[-U + c, -V], [U - c, -V], [U, -V + c], [U, V - c], [U - c, V], [-U + c, V], [-U, V - c], [-U, -V + c]];
}
function circle(r, n){ return Array.from({ length:n }, (_, i) => [r * Math.cos(i / n * 2 * Math.PI), r * Math.sin(i / n * 2 * Math.PI)]); }
function turn(ring, a){ const c = Math.cos(a), s = Math.sin(a); return ring.map(([x, y]) => [x * c - y * s, x * s + y * c]); }
function dedupe(ring){ return ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; }); }

/* ---------------------------------------------------------------- facades
   One tile = 4 window pairs × 4 storeys, so blinds vary. R(x0, y0, x1, y1, colour, glass, roughness) in metres,
   y up from the tile's foot. */
function rng(seed){ return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

function windowPairs(R, x0, y0, y1, rand){
  R(x0 + 0.75, y0, x0 + 0.85, y1, '#e3e6e9', 0, 0.3);               // nickel-chrome mullion strips
  R(x0 + 3.75, y0, x0 + 3.85, y1, '#e3e6e9', 0, 0.3);
  R(x0 + 2.15, y0, x0 + 2.45, y1, '#b8af9e');                        // slim pier between the pair
  for(const wx of [x0 + 0.85, x0 + 2.45]){
    R(wx, y0, wx + 1.3, y0 + 1.05, '#7a756c', 0, 0.45);               // aluminium spandrel
    R(wx + 0.3, y0 + 0.1, wx + 0.36, y0 + 0.95, '#8a857c', 0, 0.45);
    R(wx + 0.94, y0 + 0.1, wx + 1.0, y0 + 0.95, '#8a857c', 0, 0.45);
    const blind = rand() < 0.18;
    R(wx + 0.06, y0 + 1.05, wx + 1.24, y1 - 0.12, blind ? '#5e5b55' : '#363b42', blind ? 0.4 : 1, blind ? 0.6 : 0.12);
    R(wx + 0.06, y0 + 2.3, wx + 1.24, y0 + 2.36, '#4d4a45', 0, 0.4); // meeting rail
    R(wx, y1 - 0.12, wx + 1.3, y1, '#7a756c', 0, 0.45);
  }
}
function paintTower(R){
  const rand = rng(7);
  R(0, 0, BAY * 4, FLOOR * 4, '#cbc2b1');
  for(let y = 0.62; y < FLOOR * 4; y += 0.62) R(0, y, BAY * 4, y + 0.02, '#c1b8a7');   // stone courses
  for(let f = 0; f < 4; f++) for(let b = 0; b < 4; b++) windowPairs(R, b * BAY, f * FLOOR, (f + 1) * FLOOR, rand);
}
function paintBase(R){
  const rand = rng(3);
  R(0, 0, BAY * 2, 25.5, '#c7beae');
  for(let b = 0; b < 2; b++){
    const x = b * BAY;
    R(x, 0, x + BAY, 6.6, '#28282b', 0, 0.35);                         // black granite
    R(x + 0.8, 0.6, x + 3.8, 5.2, '#23282d', 1, 0.1);                 // shop windows
    R(x + 0.8, 5.4, x + 3.8, 6.3, '#262b30', 1, 0.1);                 // transom
    R(x + 2.27, 0.6, x + 2.33, 6.3, '#3a3a3d', 0, 0.3);
    for(let f = 0; f < 4; f++) windowPairs(R, x, 7.4 + f * 4.2, 7.4 + (f + 1) * 4.2, rand);
  }
  R(0, 6.6, BAY * 2, 7.4, '#d4cbba');
  R(0, 24.2, BAY * 2, 25.5, '#cdc4b3');
  R(0, 25.3, BAY * 2, 25.5, '#9d968a');
}
function paintPortal(R){
  R(0, 0, 9.2, 15, '#b7bcc0', 0, 0.35);                                // stainless frame
  for(let x = 0.3; x < 9; x += 1.5) for(let y = 5.2; y < 14.5; y += 1.6) R(x, y, x + 1.3, y + 1.4, '#2b3238', 1, 0.08);   // transom
  for(const x of [0.6, 3.6, 6.6]) R(x, 0, x + 2.0, 4.4, '#1f2327', 1, 0.08);                                             // three sets of doors
  R(0, 4.6, 9.2, 4.9, '#d9b25a', 0, 0.3);                               // gilt band
}
function paintMast(R){
  R(0, 0, 1.2, FLOOR, '#cfd3d7', 0, 0.35);                            // aluminium rib
  R(0.75, 0, 1.2, FLOOR, '#46505a', 1, 0.1);                          // glass between the ribs
  R(0.75, 0, 1.2, 0.15, '#9ca1a6', 0, 0.35);
  R(0.7, 0, 0.75, FLOOR, '#a3a8ad', 0, 0.35);
}

/* A facade material from a painter: colour map plus a data map (R = glass, G = roughness). The city has no
   environment map, so glass gets a sky reflection: Schlick fresnel times a sky gradient over a grey city, in world space (z up). */
function facade(wm, hm, ppm, paint, f0){
  const W = Math.round(wm * ppm), H = Math.round(hm * ppm);
  const [cc, dc] = [0, 0].map(() => Object.assign(document.createElement('canvas'), { width:W, height:H }));
  const c = cc.getContext('2d'), d = dc.getContext('2d');
  paint((x0, y0, x1, y1, col, glass = 0, rough = 0.88) => {
    const X = Math.round(x0 * ppm), Y = Math.round(H - y1 * ppm), w = Math.round(x1 * ppm) - X, h = Math.round(H - y0 * ppm) - Y;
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
/* Walls of a CCW ring from z0 to z1. u counts bays along the wall (snap: whole bays per straight wall, so a pier
   lands on every corner), v = z / vz. Gentle bends (curves) get smooth normals, corners stay crisp. */
function walls(ring, z0, z1, { bay = 1, vz = 1, snap = false } = {}){
  const n = ring.length, P = [], N = [], U = [];
  const e = ring.map((a, i) => { const b = ring[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); return [dy / L, -dx / L, L]; });
  const vn = (i, j) => { if(e[i][0] * e[j][0] + e[i][1] * e[j][1] < 0.8) return e[i];
                         const x = e[i][0] + e[j][0], y = e[i][1] + e[j][1], l = Math.hypot(x, y); return [x / l, y / l]; };
  let s = 0;
  for(let i = 0; i < n; i++){
    const a = ring[i], b = ring[(i + 1) % n], L = e[i][2], na = vn(i, (i + n - 1) % n), nb = vn(i, (i + 1) % n);
    const u0 = snap ? 0 : s / bay, u1 = snap ? (L > 0.6 * bay ? Math.round(L / bay) : L / bay) : (s + L) / bay;
    s += L;
    for(const [p, z, m, u] of [[a, z0, na, u0], [b, z0, nb, u1], [b, z1, nb, u1], [a, z0, na, u0], [b, z1, nb, u1], [a, z1, na, u0]]){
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
