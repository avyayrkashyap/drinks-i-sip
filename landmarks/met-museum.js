/* The Metropolitan Museum of Art, Fifth Avenue at 82nd Street, in Central Park.

   Sources: NYC Building Footprints (BIN 1083810, one footprint with five light courts; roof max 87.8 ft /
   26.8 m), Wikipedia/LPC: Richard Morris Hunt's Fifth Avenue front (completed by R. H. Hunt, 1902) in
   Indiana limestone, a central pavilion of three tall arched entrances between paired Corinthian columns
   whose entablatures carry blocks of uncarved stone, the Great Hall's three saucer domes behind; the
   McKim, Mead & White wings (1911-17) that step forward at each end; Kevin Roche's glass-walled additions:
   the Sackler Wing (Temple of Dendur) with its sloped glass wall toward the park, the American Wing's
   Engelhard Court, the Rockefeller Wing, the Lehman Wing's glass pyramid, and the Cantor Roof Garden on
   the Wallace Wing. Facade proportions from photos: pavilion 64 m wide (footprint), arches 9.4 m wide
   rising 15 m above the 3.4 m terrace, columns 13 m on 2 m pedestals, uncarved blocks topping out at the
   footprint's 26.8 m.

   Anchor: the area centroid of the footprint.
   Modelled in grid metres (u east-south-east toward Fifth Avenue, v north-north-east up it), then turned
   29° to true north. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROT = -29 * Math.PI / 180;            // the Manhattan grid's avenues run 29° east of true north

/* ------------------------------------------------------------------ kit (amnh.js and met-museum.js carry the same, plus clip and hip)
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

const pairs = a => a.reduce((o, x, i) => (i % 2 || o.push([x, a[i + 1]]), o), []);
// Footprint (grid metres around the anchor, simplified to 0.3 m) and its light courts.
const RING = pairs([-37.5,140.3,-27.0,140.2,-27.0,146.3,-28.5,146.3,-28.5,154.4,-22.2,154.4,-22.2,145.1,-20.3,145.1,-20.3,147.2,40.3,146.8,40.3,144.3,41.8,144.3,41.8,153.2,74.3,153.0,74.3,151.7,85.0,151.7,84.8,89.3,73.9,89.3,73.7,31.5,75.2,31.5,75.0,-32.8,73.7,-32.8,73.6,-89.6,85.7,-89.7,85.6,-102.1,86.2,-102.1,86.0,-152.1,74.7,-152.0,74.7,-153.5,42.2,-153.3,42.3,-140.8,40.0,-140.7,40.0,-147.0,-21.1,-146.7,-21.1,-144.5,-23.1,-144.4,-23.2,-153.6,-29.7,-153.6,-29.6,-145.7,-27.7,-145.7,-27.7,-142.0,-83.8,-141.6,-83.7,-89.9,-62.1,-90.1,-62.0,-51.8,-61.1,-51.8,-61.0,-15.8,-67.4,-15.8,-71.6,-19.9,-71.7,-28.7,-80.4,-28.6,-104.1,-5.5,-104.0,5.1,-81.2,28.1,-71.8,28.0,-71.8,19.0,-67.4,15.3,-61.3,15.3,-61.2,53.3,-60.5,53.2,-60.5,88.6,-82.6,88.8,-85.2,91.1,-85.1,138.3,-82.5,140.6]);
const COURTS = [[36.0,-61.1,37.5,-61.1,37.5,-52.2,14.9,-52.1,14.9,-61.0], [-8.5,36.1,-14.2,36.2,-14.2,35.2,-18.5,35.2,-18.5,36.3,-19.7,36.3,-19.7,23.8,-8.5,23.7],
                [56.9,84.5,57.0,75.7,64.7,75.7,64.6,84.6], [-21.3,-26.3,-21.3,-30.6,-8.6,-30.7,-8.5,-25.5,-21.3,-25.5]].map(pairs);
const VC = -0.65;                                 // axis of the central pavilion (82nd Street)

export default {
  name: 'The Metropolitan Museum of Art',
  lng: -73.963456, lat: 40.779446,                // area centroid of the footprint
  hide: { bins: ['1083810'] },
  build(){
    const k = kit();
    const M = (color, map, o = {}) => new THREE.MeshStandardMaterial({ color, map, roughness:0.9, ...o });
    const facade = (wm, hm, bg, draw, ppm = 12) => canvasTex(Math.round(wm * ppm), Math.round(hm * ppm), wm, hm, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h); g.setTransform(ppm, 0, 0, -ppm, 0, h); draw(g); });
    const fill = (g, c, x, z, w, h) => { g.fillStyle = c; g.fillRect(x, z, w, h); };
    const GL = '#2a2b2d', LS = '#d3cbbb', HI = '#e2dbcd', LO = '#c3bbaa';

    // Hunt's Fifth Avenue bays: rusticated basement, pedimented windows, arched upper windows between
    // pilasters, entablature, attic panel
    const hunt = M(0xffffff, facade(9, 23, LS, g => {
      for(let z = 0; z < 3.4; z += 0.45) fill(g, LO, 0, z, 9, 0.05);
      fill(g, GL, 3.9, 1.0, 1.2, 1.3); fill(g, LO, 0, 3.4, 9, 0.4);
      fill(g, GL, 3.5, 4.8, 2.0, 3.6);
      g.fillStyle = HI; g.beginPath(); g.moveTo(3.1, 8.6); g.lineTo(5.9, 8.6); g.lineTo(4.5, 9.7); g.fill();
      fill(g, HI, 0, 10.2, 9, 0.5);
      fill(g, GL, 3.2, 11.2, 2.6, 4.6); g.fillStyle = GL; g.beginPath(); g.arc(4.5, 15.8, 1.3, 0, 2 * Math.PI); g.fill();
      fill(g, '#dcd5c5', 0, 3.8, 0.7, 14.2); fill(g, '#dcd5c5', 8.3, 3.8, 0.7, 14.2);
      fill(g, LO, 0, 18.0, 9, 1.6); fill(g, HI, 0, 19.6, 9, 0.5); fill(g, LO, 1.5, 20.8, 6, 1.5);
    }));
    // McKim, Mead & White wings: pilasters and blind panels, few windows
    const mmw = M(0xffffff, facade(7.5, 23, LS, g => {
      for(let z = 0; z < 3.8; z += 0.45) fill(g, LO, 0, z, 7.5, 0.05);
      fill(g, GL, 3.0, 1.2, 1.5, 1.2);
      fill(g, '#dcd5c5', 0, 3.8, 1.0, 14.5); fill(g, '#cbc3b2', 2.3, 6, 3.2, 9);
      fill(g, LO, 0, 18.3, 7.5, 1.6); fill(g, HI, 0, 19.9, 7.5, 0.5); fill(g, LO, 1.2, 21, 5, 1.2);
    }));
    // Roche-era and interior wings: plain coursed limestone
    const lime = M(0xffffff, facade(4, 2, '#cdc5b4', g => { fill(g, '#bfb7a6', 0, 0, 4, 0.04); fill(g, '#bfb7a6', 0, 1, 4, 0.04);
      fill(g, '#bfb7a6', 0, 0, 0.04, 1); fill(g, '#bfb7a6', 2, 1, 0.04, 1); }, 16));
    const stone = M(0xd6cebf), roof = M(0x85827b), lead = M(0x8f8f8a, null, { roughness:0.6, metalness:0.2 });
    const sky = glass(0x26323a), dark = glass(0x1c2226);
    const clear = new THREE.MeshStandardMaterial({ color:0x9eb2bc, roughness:0.1, transparent:true, opacity:0.32, depthWrite:false });
    clear.onBeforeCompile = sky.onBeforeCompile;
    const green = M(0x5d7b42);

    /* ---- the one footprint, split into wings with their own heights (cut lines along the grid) */
    const R = RING, B = 999;
    k.prism(hunt, roof, clip(R, 44, 73.8, -89.7, 89.3), 0, 23, [COURTS[2]]); // Hunt's range; the pavilion front is built below
    k.prism(mmw, roof, clip(R, 41, B, 89.3, B), 0, 23);                      // MMW north wing
    k.prism(mmw, roof, clip(R, 42, B, -B, -89.7), 0, 23);                    // MMW south wing
    k.prism(lime, roof, clip(R, -62, 44, -100, 89.3), 0, 20, [COURTS[0], COURTS[1], COURTS[3]]);
    k.prism(lime, roof, clip(R, -20.3, 41, 89.3, 108), 0, 20);
    k.prism(lime, roof, clip(R, -B, -20.3, 89.3, 130), 0, 18);               // American Wing
    k.prism(lime, roof, clip(R, -B, -60, 130, B), 0, 18);
    k.prism(lime, roof, clip(R, -28, -20.3, 130, B), 0, 18);
    k.prism(lime, roof, clip(R, -B, -62, -100, -29), 0, 20);
    k.prism(lime, roof, clip(R, -B, -27.7, -133, -100), 0, 20);              // Rockefeller Wing
    k.prism(lime, roof, clip(R, -27.7, 42, -B, -100), 0, 24);                // Wallace Wing
    k.prism(lime, roof, clip(R, -B, -62, -29, 28.2), 0, 11);                 // Lehman Wing

    /* ---- Hunt's central pavilion: three arches, paired columns on pedestals, entablature breaking
       forward over each pair, uncarved blocks; the attic; the grand stair down to the plaza. */
    archWall(k, stone, 'v', 75.1, -32.8, 31.5, 0, 23, 1.4, [-17.1, 0, 17.1].map(d => [VC + d, 9.4, 13.7]));
    for(const d of [-17.1, 0, 17.1]){
      k.box(dark, 73.75, VC + d - 4.7, 3.4, 74.0, VC + d + 4.7, 18.4);       // lunettes and doors in the arches
      k.box(stone, 73.75, VC + d - 4.7, 3.4, 74.3, VC + d + 4.7, 13.2);      // the stone screen below them
    }
    k.box(stone, 72, -32.8, 23, 75.1, 31.5, 26.0, roof);                     // attic
    k.box(stone, 74.9, -33.0, 22.4, 75.6, 31.7, 23.2);                       // cornice
    for(const d of [-27.2, -9.0, 9.0, 27.2]){
      const c = VC + d;
      k.box(stone, 75.4, c - 2.4, 3.4, 77.8, c + 2.4, 5.4);                  // pedestal
      for(const s of [-1.3, 1.3]){
        k.cyl(stone, 76.6, c + s, 0.78, 0.66, 5.4, 17.6, 16);                // fluted shaft (plain here)
        k.cyl(stone, 76.6, c + s, 0.7, 1.0, 17.6, 18.7, 16);                 // Corinthian capital, a flared drum
      }
      k.box(stone, 74.8, c - 2.6, 18.7, 77.9, c + 2.6, 22.9, roof);          // entablature
      k.box(stone, 75.0, c - 2.5, 22.9, 77.8, c + 2.5, 26.8, roof);          // the uncarved block
    }
    for(let i = 0; i < 20; i++)                                              // grand stair, 3.4 m in 20 risers
      k.box(stone, 73.7, -45 - (19 - i) * 0.1, 0, 79 + (19 - i) * 0.65, 44 + (19 - i) * 0.1, 0.17 * (i + 1));

    // Great Hall: three saucer domes behind the pavilion
    for(const d of [-16, 0, 16]){
      const r = 7.5, h = 3.2, Rs = (r * r + h * h) / (2 * h);
      k.add(lead, new THREE.SphereGeometry(Rs, 32, 6, 0, 2 * Math.PI, 0, Math.asin(r / Rs)).rotateX(Math.PI / 2).translate(62, VC + d, 23.6 - Rs + h));
      k.cyl(lead, 62, VC + d, r + 0.3, r + 0.3, 23, 23.6, 32);
    }

    // gallery skylights across the main body (the second-floor painting galleries are top-lit)
    for(const [v, u0, u1] of [[-88, -55, 40], [-74, -55, 40], [-40, -55, 10], [-12, -55, -25], [6, -5, 40], [44, -55, 40], [60, -55, 40], [76, -55, 40]]){
      const w = 3.5, z0 = 20, h = 2.4;
      k.face(sky, [[u0, v - w, z0], [u1, v - w, z0], [u1, v, z0 + h], [u0, v, z0 + h]]);
      k.face(sky, [[u1, v + w, z0], [u0, v + w, z0], [u0, v, z0 + h], [u1, v, z0 + h]]);
      k.face(sky, [[u0, v + w, z0], [u0, v - w, z0], [u0, v, z0 + h]]);
      k.face(sky, [[u1, v - w, z0], [u1, v + w, z0], [u1, v, z0 + h]]);
    }

    /* ---- Sackler Wing: the Temple of Dendur's hall, its glass wall sloping down to the park on the
       north and a glass roof; the temple, gate and reflecting pool inside. */
    k.face(lime, [[-20.3, 147.2, 0], [-20.3, 108, 0], [-20.3, 108, 20], [-20.3, 137, 20]]);
    k.face(clear, [[41, 147.2, 0], [-20.3, 147.2, 0], [-20.3, 137, 20], [41, 137, 20]]);
    k.face(clear, [[-20.3, 108, 20], [41, 108, 20], [41, 137, 20], [-20.3, 137, 20]]);
    for(let u = -14.2; u < 41; u += 6.1){                                    // mullions
      k.face(stone, [[u + 0.3, 147.3, 0], [u, 147.3, 0], [u, 137.1, 20.05], [u + 0.3, 137.1, 20.05]]);
      k.face(stone, [[u, 108, 20.05], [u + 0.3, 108, 20.05], [u + 0.3, 137.1, 20.05], [u, 137.1, 20.05]]);
    }
    k.face(M(0xbdb5a5), [[-20.3, 108, 0.03], [41, 108, 0.03], [41, 147.2, 0.03], [-20.3, 147.2, 0.03]]);
    k.face(dark, [[-14, 131, 0.06], [32, 131, 0.06], [32, 140, 0.06], [-14, 140, 0.06]]);
    const sand = M(0xc7a678);
    k.box(sand, -2, 116, 0, 24, 131, 0.6);
    k.box(sand, 0, 120, 0.6, 13, 127, 6.4); k.box(sand, -0.3, 119.7, 6.4, 13.3, 127.3, 7.0);
    k.box(sand, 20, 119.5, 0.6, 22, 127.5, 8.6);

    /* ---- American Wing: Engelhard Court's glass lean-to facing the park */
    k.face(sky, [[-28, 140.4, 0], [-60, 140.4, 0], [-60, 130, 18], [-28, 130, 18]]);

    /* ---- Rockefeller Wing: sloped glass wall toward the park on the south */
    k.face(sky, [[-83.8, -141.6, 0], [-27.7, -141.6, 0], [-27.7, -133, 20], [-83.8, -133, 20]]);
    k.face(lime, [[-83.8, -133, 0], [-83.8, -141.6, 0], [-83.8, -133, 20]]);

    /* ---- Cantor Roof Garden on the Wallace Wing: planters and a pergola */
    for(const [u0, v0, u1, v1] of [[-14, -138, 10, -136], [-14, -112, 10, -110], [-16, -136, -14, -112], [10, -136, 12, -112]])
      k.box(green, u0, v0, 24, u1, v1, 25.1);
    for(let u = -8; u <= 4; u += 4) for(const v of [-130, -118]) k.box(stone, u - 0.2, v - 0.2, 24, u + 0.2, v + 0.2, 26.6);
    k.box(stone, -8.3, -130.3, 26.6, 4.3, -117.7, 26.8);

    /* ---- Lehman Wing: glass pyramid over its court */
    const base = [[-66, -24], [-79, -24], [-98, -5], [-98, 5], [-79, 24], [-66, 24]], apex = [-79, 0, 21];
    base.forEach((p, i) => { const q = base[(i + 1) % base.length]; k.face(sky, [[q[0], q[1], 11], [p[0], p[1], 11], apex]); });
    return k.finish();
  }
};
