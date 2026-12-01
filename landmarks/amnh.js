/* American Museum of Natural History, Manhattan Square: Central Park West to Columbus Avenue,
   77th to 81st Street.

   Sources: NYC Building Footprints (BIN 1083846: the historic museum and the Rose Center; BIN 1090575:
   the Gilder Center, the Arthur Ross Terrace and the 2022 link wings), the DoITT 2014 3D model's roof
   levels for the inner library/pyramid-roofed block, Wikipedia/LPC: Cady's Romanesque 77th Street front,
   700 ft (213 m; footprint 215 m) in pink brownstone and granite with round corner towers to 150 ft
   (footprint max 147 ft / 44.8 m); John Russell Pope's Theodore Roosevelt Memorial on CPW (1936), Milford
   pink granite, a 60 ft (18 m) arch between four colossal Ionic columns carrying statues of Audubon,
   Boone, Lewis and Clark (the equestrian statue was removed in 2022); Polshek's Rose Center (2000), a
   six-story glass cube (footprint 37 x 38 m) around the 87 ft (26.5 m) Hayden Sphere; Studio Gang's
   Gilder Center (2023), six stories of flowing Milford pink granite on Columbus Avenue.

   Anchor: the area centroid of the two footprints.
   Modelled in grid metres (u east-south-east toward Central Park West, v north-north-east toward 81st
   Street), then turned 29° to true north. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROT = -29 * Math.PI / 180;            // the Manhattan grid's avenues run 29° east of true north

/* ------------------------------------------------------------------ kit (amnh.js and met-museum.js carry the same, then clip, hip and archWall)
   face(): one flat convex polygon, points counter-clockwise seen from outside; uv in metres, u running
   left-to-right as seen from outside, so window and lettering textures read the right way round.
   prism(): a footprint ring swept up, walls + roof (ShapeGeometry, so concave rings and courts work).
   Curved parts (lathe, cylinders, spheres) keep their smooth normals and go in via add(). */
function kit(){
  const flat = new Map(), smooth = new Map();
  const bucket = (map, m) => map.get(m) ?? map.set(m, []).get(m);
  function face(m, pts){
    let nx = 0, ny = 0, nz = 0;
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length];
      nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); });
    const L = Math.hypot(nx, ny), a = pts[0], b = bucket(flat, m);
    const uv = p => Math.abs(nz) > L ? [p[0], p[1]] : [((p[0] - a[0]) * -ny + (p[1] - a[1]) * nx) / L, p[2]];
    for(let i = 1; i < pts.length - 1; i++) for(const p of [a, pts[i], pts[i + 1]]) b.push([p, uv(p)]);
  }
  const ccw = r => { let s = 0; r.forEach((p, i) => { const q = r[(i + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1]; }); return s > 0; };
  const walls = (m, r, z0, z1) => r.forEach((p, i) => { const q = r[(i + 1) % r.length];
    face(m, [[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]]); });
  function cap(m, ring, z, holes = []){
    const shape = new THREE.Shape(ring.map(p => new THREE.Vector2(...p)));
    shape.holes = holes.map(h => new THREE.Path(h.map(p => new THREE.Vector2(...p))));
    add(m, new THREE.ShapeGeometry(shape).translate(0, 0, z));
  }
  function prism(mWall, mTop, ring, z0, z1, holes = []){
    ring = ccw(ring) ? ring : ring.slice().reverse();
    walls(mWall, ring, z0, z1);
    for(const h of holes) walls(mWall, ccw(h) ? h.slice().reverse() : h, z0, z1);
    if(mTop) cap(mTop, ring, z1, holes);
  }
  const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  const box = (m, u0, v0, z0, u1, v1, z1, mTop = m) => prism(m, mTop, rect(u0, v0, u1, v1), z0, z1);
  function add(m, g){
    g = g.index ? g.toNonIndexed() : g;
    for(const k of Object.keys(g.attributes)) if(!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    bucket(smooth, m).push(g);
    return g;
  }
  // profile [[r, z], ...] bottom to top, turned about the vertical axis at (u, v)
  const lathe = (m, u, v, prof, n = 64, a0 = 0, da = 2 * Math.PI) =>
    add(m, new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(r, z)), n, a0, da).rotateX(Math.PI / 2).translate(u, v, 0));
  const cyl = (m, u, v, r0, r1, z0, z1, n = 32) =>
    add(m, new THREE.CylinderGeometry(r1, r0, z1 - z0, n).rotateX(Math.PI / 2).translate(u, v, (z0 + z1) / 2));
  function finish(){
    const group = new THREE.Group();
    for(const m of new Set([...flat.keys(), ...smooth.keys()])){
      const list = [...(smooth.get(m) ?? [])], f = flat.get(m);
      if(f?.length){
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(f.flatMap(([p]) => p), 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(f.flatMap(([, t]) => t), 2));
        g.computeVertexNormals();
        list.push(g);
      }
      const g = mergeGeometries(list).rotateZ(ROT);
      group.add(new THREE.Mesh(g, m));
    }
    return group;
  }
  return { face, walls, cap, prism, rect, box, add, lathe, cyl, finish };
}

// Canvas texture; uv are metres, so repeat = 1 / (metres the canvas covers).
function canvasTex(w, h, mu, mv, draw){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / mu, 1 / mv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// No environment map in the city, so glass gets a fake sky/ground reflection with a Fresnel rim.
function glass(color, sky = [0.42, 0.52, 0.62], opts = {}){
  const m = new THREE.MeshStandardMaterial({ color, roughness:0.25, metalness:0.1, ...opts });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    { vec3 vv = normalize(vViewPosition), rw = inverseTransformDirection(reflect(-vv, normal), viewMatrix);
      float fr = 0.3 + 0.7 * pow(1.0 - abs(dot(normal, vv)), 3.0);
      totalEmissiveRadiance += fr * mix(vec3(0.08, 0.085, 0.09), vec3(${sky.join(',')}), smoothstep(-0.15, 0.45, rw.z)); }`); };
  return m;
}


// The part of a footprint ring inside u0..u1, v0..v1 (Sutherland–Hodgman), to give wings of one BIN their own height.
// ponytail: a concave ring crossing a cut line several times leaves zero-width bridges; fine for these lots.
function clip(ring, u0, u1, v0, v1){
  const half = (r, f) => { const out = [];
    r.forEach((p, i) => { const q = r[(i + 1) % r.length], a = f(p), b = f(q);
      if(a >= 0) out.push(p);
      if((a >= 0) !== (b >= 0)){ const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
    return out; };
  for(const f of [p => p[0] - u0, p => u1 - p[0], p => p[1] - v0, p => v1 - p[1]]) ring = half(ring, f);
  return ring;
}
// Hipped roof over a rectangle, eaves at z0, ridge at z1 along the longer side.
function hip(k, m, u0, v0, u1, v1, z0, z1){
  if(u1 - u0 >= v1 - v0){ const h = (v1 - v0) / 2, vm = v0 + h;
    k.face(m, [[u0, v0, z0], [u1, v0, z0], [u1 - h, vm, z1], [u0 + h, vm, z1]]);
    k.face(m, [[u1, v1, z0], [u0, v1, z0], [u0 + h, vm, z1], [u1 - h, vm, z1]]);
    k.face(m, [[u0, v1, z0], [u0, v0, z0], [u0 + h, vm, z1]]);
    k.face(m, [[u1, v0, z0], [u1, v1, z0], [u1 - h, vm, z1]]);
  } else { const h = (u1 - u0) / 2, um = u0 + h;
    k.face(m, [[u1, v0, z0], [u1, v1, z0], [um, v1 - h, z1], [um, v0 + h, z1]]);
    k.face(m, [[u0, v1, z0], [u0, v0, z0], [um, v0 + h, z1], [um, v1 - h, z1]]);
    k.face(m, [[u0, v0, z0], [u1, v0, z0], [um, v0 + h, z1]]);
    k.face(m, [[u1, v1, z0], [u0, v1, z0], [um, v1 - h, z1]]);
  }
}
// A wall with arched openings cut through it, as a closed solid. axis 'u': runs along u, outer face at
// v = at, depth going +v (a south front); axis 'v': runs along v, outer face at u = at, depth going -u
// (an east front). arches = [[centre, width, spring height, rise = width / 2], ...] in the wall's (s, z).
function archWall(k, m, axis, at, s0, s1, z0, z1, depth, arches){
  const shape = new THREE.Shape([[s0, z0], [s1, z0], [s1, z1], [s0, z1]].map(p => new THREE.Vector2(...p)));
  for(const [c, w, zs, rise = w / 2] of arches){
    const R = (w * w / 4 + rise * rise) / (2 * rise), zc = zs + rise - R, t = Math.atan2(zs - zc, w / 2);
    const p = new THREE.Path(); p.moveTo(c - w / 2, z0); p.lineTo(c + w / 2, z0); p.lineTo(c + w / 2, zs);
    p.absarc(c, zc, R, t, Math.PI - t, false); p.lineTo(c - w / 2, z0); shape.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled:false, curveSegments:8 }).rotateX(Math.PI / 2);
  if(axis === 'u') g.translate(0, at + depth, 0); else g.rotateZ(Math.PI / 2).translate(at - depth, 0, 0);
  k.add(m, g);
}

// Footprint rings (grid metres around the anchor), simplified to 0.3 m.
const R1 = [60.8,87.3,67.3,87.3,67.3,96.2,75.7,96.2,75.7,101.9,81.5,101.9,81.5,96.1,87.5,96.1,87.5,48.2,93.3,48.6,93.3,38.0,100.8,37.9,101.0,2.3,93.4,2.4,93.4,-8.6,87.8,-8.6,87.7,-54.8,91.6,-58.9,91.7,-77.0,94.1,-77.0,96.5,-77.8,98.3,-79.6,99.1,-81.2,99.4,-84.3,97.8,-87.6,95.2,-89.3,91.5,-89.5,89.3,-88.4,87.6,-86.6,86.8,-84.2,86.9,-81.7,68.8,-81.7,65.0,-77.8,17.9,-77.7,17.7,-85.3,16.6,-87.3,14.7,-88.5,12.5,-88.7,10.4,-88.0,8.9,-86.3,8.0,-84.1,-0.8,-84.1,-0.7,-89.9,2.7,-90.2,5.8,-92.4,7.3,-95.9,7.3,-99.6,8.5,-101.5,-0.7,-101.7,0.3,-100.2,0.3,-96.6,-16.7,-96.6,-16.7,-99.6,-15.5,-101.6,-24.8,-101.6,-23.8,-100.2,-23.6,-95.3,-22.2,-92.3,-19.7,-90.4,-15.6,-89.9,-15.6,-84.0,-24.8,-84.0,-25.6,-86.3,-27.2,-87.9,-29.3,-88.6,-31.5,-88.4,-33.4,-87.1,-34.5,-85.2,-34.6,-77.3,-81.7,-77.2,-85.6,-81.2,-103.6,-81.2,-103.4,-83.7,-104.3,-86.1,-106.0,-88.0,-107.7,-88.8,-111.0,-89.0,-114.2,-87.3,-115.9,-84.7,-115.9,-80.9,-114.7,-78.7,-113.3,-77.4,-111.0,-76.4,-108.4,-76.5,-108.7,-58.5,-104.4,-54.8,-104.3,-6.0,-84.0,-5.8,-84.0,-11.5,-77.6,-11.6,-77.6,-13.1,-75.9,-13.1,-76.0,-6.6,-45.4,-6.6,-45.4,-21.8,-19.3,-22.0,-19.1,-5.5,-22.3,-5.2,-24.0,30.9,-21.1,33.7,4.9,33.7,7.8,30.7,7.8,29.6,57.1,29.5,57.1,34.8,53.5,34.8,53.5,40.6,57.1,40.6,57.0,53.6,24.1,53.1,23.8,91.1,60.8,90.3]
  .reduce((a, x, i, s) => (i % 2 || a.push([x, s[i + 1]]), a), []);
// BIN 1090575, split by use: the Gilder Center's west front (south to north), the terrace, the link wings.
const GILDER = [[-104.1,-6.3],[-103.9,10.0],[-98.1,11.8],[-95.4,17.4],[-86.6,18.9],[-84.9,25.1],[-86.4,27.2],
                [-86.5,38.3],[-82.0,39.8],[-78.7,44.3],[-69.0,46.5],[-69.0,51.4]];
const TERRACE = [[-75.5,52.2],[24.2,53.1],[23.7,91.1],[-76.1,87.7]];
const LINK_N = [[-40,52],[-40,33.8],[-21.2,33.8],[5.0,33.5],[8.0,29.3],[57.1,29.5],[57.1,34.8],[53.6,34.9],[53.6,40.6],[57.1,40.6],[57.1,53.6],[24.2,53.1]];
const LINK_S = [[-45.3,-22.1],[-18.9,-22.5],[-19.0,-5.3],[-22.0,-5.4],[-24.2,31.0],[-21.2,33.8],[-40,33.8],[-40,-6.5],[-45.3,-6.5]];

export default {
  name: 'American Museum of Natural History',
  lng: -73.974091, lat: 40.781160,             // area centroid of BINs 1083846 + 1090575
  hide: { bins: ['1083846', '1090575'] },
  build(){
    const k = kit();
    const M = (color, map, o = {}) => new THREE.MeshStandardMaterial({ color, map, roughness:0.9, ...o });
    // facade textures drawn in metres, z up
    const facade = (wm, hm, bg, draw, ppm = 12) => canvasTex(Math.round(wm * ppm), Math.round(hm * ppm), wm, hm, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); g.setTransform(ppm, 0, 0, -ppm, 0, h); draw(g); });
    const fill = (g, c, x, z, w, h) => { g.fillStyle = c; g.fillRect(x, z, w, h); };
    const arched = (g, c, x, z, w, h) => { fill(g, c, x, z, w, h); g.beginPath(); g.arc(x + w / 2, z + h, w / 2, 0, 2 * Math.PI); g.fill(); };
    const GL = '#2b2c2e';

    // Cady's 77th Street front: arcaded ground floor, paired windows, a balustraded band, attic, cornice
    const rom = M(0xffffff, facade(7.2, 24, '#a06d5d', g => {
      for(let z = 0; z < 24; z += 0.6) fill(g, '#93604f', 0, z, 7.2, 0.06);
      arched(g, GL, 1.8, 0.8, 3.6, 3.4);
      fill(g, '#b98876', 0, 6.6, 7.2, 0.5);
      for(const z of [8.0, 11.9, 15.8]){ fill(g, GL, 1.7, z, 1.4, 2.6); fill(g, GL, 4.1, z, 1.4, 2.6); }
      fill(g, '#b98876', 0, 19.0, 7.2, 0.6);
      fill(g, GL, 2.0, 20.1, 1.1, 1.7); fill(g, GL, 4.1, 20.1, 1.1, 1.7);
      fill(g, '#b48272', 0, 22.6, 7.2, 1.4);
    }));
    // the classical pink-granite wings on Central Park West and Columbus Avenue
    const cls = M(0xffffff, facade(6, 27, '#cbb8a3', g => {
      for(let z = 0; z < 5; z += 0.5) fill(g, '#b9a691', 0, z, 6, 0.06);
      fill(g, GL, 2.2, 1.2, 1.6, 2.6); arched(g, GL, 2.1, 7, 1.8, 4.2);
      fill(g, GL, 2.2, 14.5, 1.6, 3.2); fill(g, GL, 2.3, 19.5, 1.4, 2.4);
      fill(g, '#dccbb7', 0, 24.4, 6, 1.0); fill(g, GL, 2.5, 25.7, 1.0, 0.9);
    }));
    const inner = M(0xffffff, facade(5, 22, '#b3a593', g => { for(const z of [1.5, 6.5, 11.5, 16.5]) fill(g, GL, 1.6, z, 1.8, 2.4); }, 8));
    const brick = M(0xffffff, facade(4, 30, '#7d4d3e', g => { for(let z = 1.5; z < 28; z += 3.6) fill(g, GL, 1.1, z, 1.8, 1.9); }, 8));
    const pink = M(0xd5c2ae);                                   // plain Milford pink granite
    const tiles = M(0x86493a, null, { roughness:0.8 });         // red tile roofs
    const roof = M(0x7a766f);
    const copper = M(0x6f9a86, null, { roughness:0.6, metalness:0.2 });
    const pave = M(0xb9b3a8), lawn = M(0x6f8a4c);
    const white = M(0xe9eaea, null, { roughness:0.5 });
    const win = glass(0x1d2328);

    /* ---- BIN 1083846, split into the wings that front each street (heights from photos and LPC;
       the footprint's 147 ft is the corner towers) */
    k.prism(inner, roof, clip(R1, -84, 67, -57, 53), 0, 22);                 // inner halls and courts
    k.prism(rom, roof, clip(R1, -200, 200, -84.2, -57), 0, 24);              // 77th Street range
    hip(k, tiles, -104, -77.5, 88, -57, 24, 32);
    k.prism(cls, roof, clip(R1, 67, 87.9, -57, 48), 0, 27);                  // Central Park West wings
    k.prism(cls, roof, clip(R1, -200, -84, -57, 0), 0, 26);                  // Columbus Avenue wing (1908)
    k.prism(brick, roof, clip(R1, 61, 200, 48, 200), 0, 30);                 // 81st Street / CPW corner
    // inner library and pyramid-roofed hall (DoITT 2014 levels)
    k.box(inner, -20.9, -6.6, 0, 5.3, 2.1, 39.2, roof);
    k.box(inner, 5.2, -6.6, 0, 10.2, 10.9, 28.7, roof);
    k.box(inner, -31.4, -5.2, 0, -24, 30.2, 21.6, roof);
    hip(k, roof, -24, 2.5, 6.5, 32.5, 22, 26.2);

    // 77th Street: the central pavilion, its bridge and stairs, and the four round towers
    k.box(rom, -24.8, -84.0, 0, 8.0, -70, 29, roof);
    hip(k, tiles, -24.8, -84.0, 8.0, -70, 29, 37);
    k.box(rom, -16.7, -96.6, 0, 0.3, -84.0, 5.2, pave);                      // the arched stair bridge
    for(let i = 0; i < 10; i++) for(const [a, b] of [[-24.8, -16.7], [0.3, 8.5]])
      k.box(pink, a, -101.6 + i * 1.3, 0, b, -84.0, 0.5 + i * 0.47);
    for(const [u, v, r, zw, zc] of [[93.1, -83.3, 6.45, 31, 42.5], [-109.7, -82.7, 6.45, 31, 42.5],
                                    [12.9, -84.0, 4.95, 27, 35.5], [-29.7, -84.0, 4.85, 27, 35.5]]){
      k.cyl(rom, u, v, r, r, 0, zw, 32);
      k.cyl(rom, u, v, r + 0.35, r + 0.35, zw - 1.2, zw, 32);                 // corbelled eaves
      k.cyl(tiles, u, v, r + 0.6, 0.05, zw, zc, 32);
      k.cyl(copper, u, v, 0.25, 0.04, zc, zc + (zc > 40 ? 2.3 : 1.5), 6);     // finials: the SE/SW pair reach 44.8 m
    }
    for(const u of [-20.5, 3.6]){                                            // slender domed turrets on the pavilion
      k.cyl(rom, u, -84.6, 1.3, 1.3, 0, 33, 16);
      k.add(copper, new THREE.SphereGeometry(1.45, 16, 8, 0, 2 * Math.PI, 0, Math.PI / 2).rotateX(Math.PI / 2).translate(u, -84.6, 33));
    }

    /* ---- Theodore Roosevelt Memorial on Central Park West: an 18 m arch between four colossal Ionic
       columns whose entablature breaks forward over each one to carry a statue; attic above. */
    const TV = 20.1;                                                         // axis of the arch
    k.box(cls, 87.6, -8.6, 0, 93.3, 2.3, 26, roof);
    k.box(cls, 87.6, 37.9, 0, 93.3, 48.6, 26, roof);
    k.box(pink, 87.6, 2.3, 0, 98.0, 37.9, 26, roof);
    archWall(k, pink, 'v', 99.8, 2.3, 37.9, 0, 26, 1.2, [[TV, 10, 16]]);
    k.box(M(0x3a3226), 97.5, TV - 5, 0, 98.3, TV + 5, 21);                    // bronze-and-glass screen in the vault
    k.box(pink, 87.6, 2.3, 26, 99.2, 37.9, 32.5, roof);                      // attic with the inscription
    k.box(pink, 99.2, 2.0, 25.2, 100.2, 38.2, 26.2);                          // cornice
    for(const dv of [-15, -7.5, 7.5, 15]){
      const v = TV + dv;
      k.box(pink, 99.6, v - 1.6, 0, 102.6, v + 1.6, 3.6);                    // pedestal
      k.cyl(pink, 101.1, v, 1.15, 0.98, 3.6, 21.6, 20);                     // shaft
      k.box(pink, 99.7, v - 1.5, 21.6, 102.5, v + 1.5, 22.7);               // Ionic capital, squared
      k.box(pink, 99.6, v - 1.7, 22.7, 102.7, v + 1.7, 26.6);               // entablature breaking forward
      k.box(pink, 100.3, v - 1.0, 26.6, 102.1, v + 1.0, 27.6);              // statue plinth
      k.cyl(pink, 101.2, v, 0.85, 0.6, 27.6, 31.6, 10);                     // explorer, roughed out
      k.add(pink, new THREE.SphereGeometry(0.5, 10, 6).translate(101.2, v, 32.0));
    }
    for(let i = 0; i < 7; i++){ const w = (6 - i) * 0.6;                    // steps up from the park side
      k.box(pink, 99.8, 4 - w, 0, 103 + (6 - i) * 0.55, 36.2 + w, 0.45 * (i + 1)); }

    /* ---- Rose Center: glass cube with its white frame, the Hayden Sphere on its legs, and the stone
       screen wall on 81st Street with its low arched entrance. */
    const [C0, C1, D0, D1, CH] = [24.0, 60.8, 53.3, 90.7, 29.5];
    const cube = new THREE.MeshStandardMaterial({ color:0x9fb3bf, roughness:0.1, metalness:0.1, transparent:true,
      opacity:0.6, depthWrite:false, map: canvasTex(64, 64, 4.6, 4.9, (g, w, h) => {
        g.fillStyle = 'rgba(150,172,188,0.42)'; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(235,238,240,1)'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h); }) });
    const cg = glass(0x9fb3bf, [0.5, 0.6, 0.68]);                            // borrow the fake reflection
    cube.onBeforeCompile = cg.onBeforeCompile;
    k.box(cube, C0, D0, 0, C1, D1, CH);
    for(const [u, v] of [[C0, D0], [C1, D0], [C1, D1], [C0, D1]]) k.box(white, u - 0.35, v - 0.35, 0, u + 0.35, v + 0.35, CH + 0.2);
    for(let z = 4.9; z < CH; z += 4.9){                                      // floor-line trusses inside the glass
      k.box(white, C0 + 0.4, D0 + 0.4, z, C1 - 0.4, D0 + 1.2, z + 0.4);
      k.box(white, C0 + 0.4, D1 - 1.2, z, C1 - 0.4, D1 - 0.4, z + 0.4);
      k.box(white, C0 + 0.4, D0 + 0.4, z, C0 + 1.2, D1 - 0.4, z + 0.4);
      k.box(white, C1 - 1.2, D0 + 0.4, z, C1 - 0.4, D1 - 0.4, z + 0.4);
    }
    for(let u = C0 + 4.6; u < C1 - 1; u += 4.6) for(const v of [D0 + 0.8, D1 - 0.8]) k.box(white, u - 0.25, v - 0.25, 0, u + 0.25, v + 0.25, CH);
    for(let v = D0 + 4.7; v < D1 - 1; v += 4.7) for(const u of [C0 + 0.8, C1 - 0.8]) k.box(white, u - 0.25, v - 0.25, 0, u + 0.25, v + 0.25, CH);
    const SU = (C0 + C1) / 2, SV = (D0 + D1) / 2;
    k.add(M(0xeef2f6, null, { roughness:0.35, emissive:0x2a3442 }), new THREE.SphereGeometry(13.25, 64, 32).rotateX(Math.PI / 2).translate(SU, SV, 14.6));
    for(let i = 0; i < 3; i++){ const a = i * 2.094 + 0.5; k.cyl(white, SU + 5.5 * Math.cos(a), SV + 5.5 * Math.sin(a), 0.7, 0.5, 0, 3.4, 12); }
    archWall(k, M(0x8a7a6c), 'u', D1 + 0.1, C0 - 3, C1 + 3, 0, 6.5, 1.6, [[SU, 22, 1.2, 3.0]]);
    k.box(win, SU - 11, D1 - 0.2, 0, SU + 11, D1 + 0.1, 4.2);

    /* ---- BIN 1090575: link wings, the Arthur Ross Terrace over the garage, and the Gilder Center. */
    k.prism(inner, roof, LINK_S, 0, 22);
    k.prism(inner, roof, LINK_N, 0, 14);
    k.prism(pave, pave, TERRACE, 0, 1.5);
    k.box(lawn, -66, 58, 1.5, -30, 84, 1.6); k.box(lawn, -22, 58, 1.5, 14, 84, 1.6);
    gilder(k, pink, canvasTex);
    return k.finish();
  }
};

/* Gilder Center front: the footprint's west line smoothed into one flowing curve, its stone laid in five
   bands that bulge between recessed joints and wave along the front, curved window slots cut into the
   bands, and the tall glass atrium entrance. A canvas painted from the same masks colours it. */
function gilder(k, stone, canvasTex){
  const H = 28, BAND = H / 5, IN = 1.2;
  const chaikin = p => [p[0], ...p.slice(0, -1).flatMap((a, i) => { const b = p[i + 1];
    return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; }), p.at(-1)];
  const line = chaikin(chaikin(chaikin(GILDER.slice().reverse())));          // north to south: s runs left to right seen from the park
  const cum = [0]; for(let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const L = cum.at(-1), NS = Math.ceil(L / 1.0), NZ = 70;
  const at = s => { let i = 1; while(i < cum.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), a = line[i - 1], b = line[i], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
    return [a[0] + dx * t, a[1] + dy * t, dy / d, -dx / d]; };                // point, outward (right-hand) normal
  const ATR = [L * 0.47 - 5.5, L * 0.47 + 5.5];
  const slots = [[[3, 13], [19, 27], [L - 16, L - 4]], [[4, 18], [L * 0.6, L * 0.6 + 9], [L - 13, L - 2]],
                 [[2, 12], [L * 0.57, L * 0.57 + 16]], [[6, 21], [L * 0.62, L * 0.62 + 6], [L - 12, L - 3]], [[3, 19], [L * 0.56, L - 6]]];
  const isWin = (s, z) => { const f = Math.min(4, Math.floor(z / BAND)), t = z - f * BAND;
    if(t < 1.5 || t > 4.3) return false;
    return slots[f].some(([a, b]) => { if(s < a || s > b || (s > ATR[0] - 1 && s < ATR[1] + 1)) return false;
      const r = 1.4, c = s < a + r ? a + r : s > b - r ? b - r : s, dz = t - 2.9; return (s - c) ** 2 + dz * dz < r * r; }); };
  const isAtr = (s, z) => s > ATR[0] && s < ATR[1] && z < 22;
  const bulge = (s, z) => { const t = ((z + 0.9 * Math.sin(s / 9)) / BAND) % 1; return Math.pow(Math.sin(Math.PI * Math.max(0, t)), 0.6); };
  const off = (s, z) => isAtr(s, z) ? -1.0 : (z > H - 0.01 ? -IN : 0.9 * bulge(s, z) - (isWin(s, z) ? 0.7 : 0));

  const pos = [], uv = [], idx = [];
  for(let j = 0; j <= NZ; j++) for(let i = 0; i <= NS; i++){
    const s = L * i / NS, z = H * j / NZ, [x, y, nx, ny] = at(s), o = off(s, z);
    pos.push(x + nx * o, y + ny * o, z); uv.push(s / L, z / H);
  }
  for(let j = 0; j < NZ; j++) for(let i = 0; i < NS; i++){
    const a = j * (NS + 1) + i, b = a + 1, c = b + NS + 1, d = a + NS + 1;
    idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const ppm = 6, map = canvasTex(Math.round(L * ppm), H * ppm, 1, 1, (c, w, h) => {
    const img = c.createImageData(w, h);
    for(let py = 0; py < h; py++) for(let px = 0; px < w; px++){
      const s = (px + 0.5) / ppm, z = (h - py - 0.5) / ppm, o = (py * w + px) * 4;
      const col = isAtr(s, z) ? [70, 92, 110] : isWin(s, z) ? [44, 54, 62] : (v => [214 * v, 199 * v, 186 * v])(0.8 + 0.2 * bulge(s, z));
      img.data.set([...col, 255], o);
    }
    c.putImageData(img, 0, 0);
  });
  k.add(new THREE.MeshStandardMaterial({ map, roughness:0.85 }), g);
  // body behind the front, its roof following the curve
  const back = line.map((p, i) => { const [, , nx, ny] = at(cum[i]); return [p[0] - nx * IN, p[1] - ny * IN]; });
  k.prism(stone, new THREE.MeshStandardMaterial({ color:0x8a847a, roughness:0.95 }), [...back, [-40, -6.5], [-40, 52]], 0, H);
}
