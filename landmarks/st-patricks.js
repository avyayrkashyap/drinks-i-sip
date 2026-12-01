/* St. Patrick's Cathedral, Fifth Avenue between 50th and 51st (Renwick, 1858-78; Lady Chapel 1901-06).

   Sources: NYC Building Footprints (BINs below), the DoITT 2014 3D building model's roof levels for the
   same DOITT ids (towers, ridges, aisles, Lady Chapel, flèche), Wikipedia/LPC for the published figures:
   332 ft (101 m) long to the apse buttresses, 174 ft wide at the transepts (footprint: 46 m), spires
   329.5 ft (100.4 m), towers 32 ft square to 136 ft then 54 ft octagonal lanterns, clerestory top 104 ft,
   rose window 26 ft, transept windows 28 x 58 ft, slate roofs with green copper aisle roofs.

   Anchor: the crossing, where the nave and transept axes meet (local X east along the axis, bearing
   118.6°; Y toward 51st Street).

   This file also exports `gothic`, the small geometry kit the other three church modules share. */
import * as THREE from 'three';

/* ------------------------------------------------------------------ kit
   Everything is built in a local frame: X along the church's axis, Y across it, Z up, metres from the
   anchor. Triangles are pushed straight into one position array per material; each tri is turned so
   its normal faces away from a reference point `o` (inside the solid), so primitives never worry about
   winding. finish() bakes the axis bearing in and returns one Mesh per material. */
export function gothic(){
  const parts = {};
  let P = null;
  const use = k => (P = parts[k] ??= []);
  const tri = (a, b, c, o) => {
    if(o){
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const mx = (a[0] + b[0] + c[0]) / 3 - o[0], my = (a[1] + b[1] + c[1]) / 3 - o[1], mz = (a[2] + b[2] + c[2]) / 3 - o[2];
      if(nx * mx + ny * my + nz * mz < 0){ const t = b; b = c; c = t; }
    }
    P.push(...a, ...b, ...c);
  };
  const quad = (a, b, c, d, o) => { tri(a, b, c, o); tri(a, c, d, o); };
  const mid = pts => pts.reduce((s, p) => s.map((v, i) => v + p[i] / pts.length), pts[0].map(() => 0));

  // Convex polygon pts (2D, any winding) swept from h0 to h1; map(s, t, h) places it in 3D.
  function sweep(pts, h0, h1, map, caps = [true, true]){
    const c = mid(pts), o = map(c[0], c[1], (h0 + h1) / 2);
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length];
      quad(map(p[0], p[1], h0), map(q[0], q[1], h0), map(q[0], q[1], h1), map(p[0], p[1], h1), o); });
    for(const [h, on] of [[h0, caps[0]], [h1, caps[1]]]) if(on)
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; tri(map(c[0], c[1], h), map(p[0], p[1], h), map(q[0], q[1], h), o); });
  }
  const up = (x, y, z) => [x, y, z], alongX = (y, z, x) => [x, y, z], alongY = (x, z, y) => [x, y, z];
  const prism = (pts, z0, z1, bottom = z0 > 0) => sweep(pts, z0, z1, up, [bottom, true]);
  const box = (x0, x1, y0, y1, z0, z1) => prism([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1);
  const xsec = (pts, x0, x1) => sweep(pts, x0, x1, alongX);       // cross-section in (y, z), run along X
  const ysec = (pts, y0, y1) => sweep(pts, y0, y1, alongY);       // cross-section in (x, z), run along Y
  const ngon = (cx, cy, r, n, a0 = Math.PI / n, from = 0, to = 2 * Math.PI) => {
    const out = [], full = to - from >= 2 * Math.PI - 1e-6, k = full ? n : Math.round((to - from) / (2 * Math.PI / n));
    for(let i = 0; i < (full ? n : k + 1); i++){ const a = (full ? a0 : from) + i * (full ? 2 * Math.PI / n : (to - from) / k);
      out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return out;
  };
  function pyramid(pts, z0, apex, bottom = false){
    const o = [...mid(pts), z0 + (apex[2] - z0) / 4];
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; tri([p[0], p[1], z0], [q[0], q[1], z0], apex, o); });
    if(bottom) pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; tri([o[0], o[1], z0], [p[0], p[1], z0], [q[0], q[1], z0], o); });
  }
  // Gabled roofs: eaves at zE, ridge zR, ridge along X (roofX) or Y (roofY).
  const roofX = (x0, x1, y0, y1, zE, zR) => xsec([[y0, zE], [y1, zE], [(y0 + y1) / 2, zR]], x0, x1);
  const roofY = (x0, x1, y0, y1, zE, zR) => ysec([[x0, zE], [x1, zE], [(x0 + x1) / 2, zR]], y0, y1);
  // Hipped/half-polygon roofs: a pyramid over an apse polygon up to the ridge end.
  const hip = (pts, zE, apex) => pyramid(pts, zE, apex);
  // A frustum: box whose top is inset (mansard and hipped flat roofs, tapering stages).
  function frustum(x0, x1, y0, y1, z0, z1, k){
    const b = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], t = [[x0 + k, y0 + k], [x1 - k, y0 + k], [x1 - k, y1 - k], [x0 + k, y1 - k]];
    const o = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    for(let i = 0; i < 4; i++){ const j = (i + 1) % 4; quad([...b[i], z0], [...b[j], z0], [...t[j], z1], [...t[i], z1], o); }
    tri([...t[0], z1], [...t[1], z1], [...t[2], z1], o); tri([...t[0], z1], [...t[2], z1], [...t[3], z1], o);
  }
  // A flat panel on a vertical face: base centre (x, y, z), outward normal angle a (radians, in the local
  // frame), outline in face coords [s, h]. Sits 6 cm proud of the wall.
  function panel(x, y, z, a, outline, proud = 0.06){
    const nx = Math.cos(a), ny = Math.sin(a), tx = -ny, ty = nx;
    const at = ([s, h]) => [x + tx * s + nx * proud, y + ty * s + ny * proud, z + h];
    const c = mid(outline), o = [x - nx, y - ny, z + c[1]];
    outline.forEach((p, i) => tri(at(c), at(p), at(outline[(i + 1) % outline.length]), o));
  }
  const lancetShape = (w, h) => { const r = Math.min(0.8 * w, h * 0.6);
    return [[-w / 2, 0], [w / 2, 0], [w / 2, h - r], [w * 0.38, h - r * 0.4], [0, h], [-w * 0.38, h - r * 0.4], [-w / 2, h - r]]; };
  const roundShape = (w, h) => [[-w / 2, 0], [w / 2, 0], ...ngon(0, h - w / 2, w / 2, 8, 0, 0, Math.PI)];
  const lancet = (x, y, z, a, w, h) => panel(x, y, z, a, lancetShape(w, h));
  const rose = (x, y, z, a, r, n = 20) => panel(x, y, z, a, ngon(0, r, r, n));
  // Pinnacle: square shaft and a four-sided spirelet with a knob of a finial.
  function pinnacle(x, y, z0, w, shaft, spire){
    const h = w / 2;
    box(x - h, x + h, y - h, y + h, z0, z0 + shaft);
    pyramid([[x - h * 1.15, y - h * 1.15], [x + h * 1.15, y - h * 1.15], [x + h * 1.15, y + h * 1.15], [x - h * 1.15, y + h * 1.15]], z0 + shaft, [x, y, z0 + shaft + spire], true);
  }
  // Octagonal (n-sided) spire with crockets: little blocks climbing every arris.
  function spire(cx, cy, z0, r, z1, { n = 8, crockets = 10, size = 0.45 } = {}){
    const base = ngon(cx, cy, r, n, Math.PI / n);
    pyramid(base, z0, [cx, cy, z1], true);
    for(const [px, py] of base) for(let i = 1; i <= crockets; i++){
      const t = i / (crockets + 1) * 0.92, s = size * (1 - t * 0.6), x = px + (cx - px) * t, y = py + (cy - py) * t, z = z0 + (z1 - z0) * t;
      const ox = (px - cx) / r * s * 0.6, oy = (py - cy) / r * s * 0.6;
      box(x + ox - s / 2, x + ox + s / 2, y + oy - s / 2, y + oy + s / 2, z - s / 2, z + s / 2);
    }
  }
  // Slanted beam of rectangular section (flying buttresses): w wide (horizontal), d deep.
  function beam(p, q, w, d){
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], L = Math.hypot(dx, dy, dz);
    const hx = -dy / Math.hypot(dx, dy) * w / 2, hy = dx / Math.hypot(dx, dy) * w / 2;
    const ux = (-dx * dz) / (L * Math.hypot(dx, dy)) * d / 2, uy = (-dy * dz) / (L * Math.hypot(dx, dy)) * d / 2, uz = Math.hypot(dx, dy) / L * d / 2;
    const c = (pt, sx, sz) => [pt[0] + sx * hx + sz * ux, pt[1] + sx * hy + sz * uy, pt[2] + sz * uz];
    const ends = [p, q].map(pt => [c(pt, -1, -1), c(pt, 1, -1), c(pt, 1, 1), c(pt, -1, 1)]);
    const o = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    for(let i = 0; i < 4; i++){ const j = (i + 1) % 4; quad(ends[0][i], ends[0][j], ends[1][j], ends[1][i], o); }
    quad(...ends[0], o); quad(...ends[1], o);
  }
  // Battlements along X or Y: merlons on a wall top.
  function merlonsX(x0, x1, y, z, t = 0.5, w = 0.7, h = 0.8, gap = 0.7){
    for(let x = x0; x + w <= x1 + 1e-6; x += w + gap) box(x, x + w, y - t / 2, y + t / 2, z, z + h);
  }
  function merlonsY(y0, y1, x, z, t = 0.5, w = 0.7, h = 0.8, gap = 0.7){
    for(let y = y0; y + w <= y1 + 1e-6; y += w + gap) box(x - t / 2, x + t / 2, y, y + w, z, z + h);
  }
  // Bake the axis bearing (degrees clockwise from north) into the vertices: local X -> that bearing.
  function finish(materials, bearing){
    const g = new THREE.Group(), m = new THREE.Matrix4().makeRotationZ((90 - bearing) * Math.PI / 180);
    for(const [k, arr] of Object.entries(parts)){
      if(!arr.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      geo.applyMatrix4(m);
      geo.computeVertexNormals();                // non-indexed, so these are flat face normals
      g.add(new THREE.Mesh(geo, materials[k]));
    }
    return g;
  }
  return { use, tri, quad, sweep, prism, box, xsec, ysec, ngon, pyramid, roofX, roofY, hip, frustum, panel,
           lancet, rose, roundShape, pinnacle, spire, beam, merlonsX, merlonsY, finish };
}

/* Stone with courses: a shader patch darkens joints and varies block tone on vertical faces, in the
   mesh's own metres, and fades out where blocks get smaller than a few pixels (no shimmer). */
export function stone(hex, { course = 0.6, block = 1.3, rough = 0.85 } = {}){
  const m = new THREE.MeshStandardMaterial({ color:hex, roughness:rough });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSP; varying vec3 vSN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSP = position; vSN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSP; varying vec3 vSN;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 tg = vec2(-vSN.y, vSN.x); float tl = length(tg);
        float vert = smoothstep(0.6, 0.9, tl);                 // vertical faces only
        tg /= max(tl, 1e-4);
        float r = vSP.z / ${course.toFixed(3)}, row = floor(r);
        float s = dot(vSP.xy, tg) / ${block.toFixed(3)} + 0.5 * mod(row, 2.0);
        vec2 f = fract(vec2(s, r)), fw = fwidth(vec2(s, r)) + 1e-4;
        vec2 e = smoothstep(vec2(0.0), fw * 1.5 + 0.02, min(f, 1.0 - f));
        float fade = 1.0 - smoothstep(0.12, 0.4, max(fw.x, fw.y));
        float h = fract(sin(dot(vec2(row, floor(s)), vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb *= 1.0 + vert * fade * ((h - 0.5) * 0.12 - (1.0 - e.x * e.y) * 0.22);
      }`);
  };
  m.customProgramCacheKey = () => `stone${course}/${block}`;
  return m;
}
export const plain = (hex, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color:hex, roughness, metalness });
// Stained glass reads as near-black from outside by day, with a faint sheen.
export const glass = () => plain(0x1c222c, 0.3, 0.2);
// Tracery across a rose window centred at (x, y, z) facing a: n stone bars through the centre.
export function spokes(k, x, y, z, a, r, n){
  for(let i = 0; i < n; i++){
    const t = i * Math.PI / n, c = Math.cos(t), s = Math.sin(t);
    k.panel(x, y, z, a, [[-r, -0.13], [r, -0.13], [r, 0.13], [-r, 0.13]].map(([u, v]) => [u * c - v * s, u * s + v * c]), 0.1);
  }
}

/* ------------------------------------------------------------------ the cathedral */
// ponytail: no flying buttresses (St. Patrick's has none), no statuary or cresting; rectory and residence are boxes with
// copper hipped tops. Add tracery/niches only if street-level close-ups need them.
const Z0 = -3;                                    // walls start below the anchor so slopes never show a gap
const WALL = 31.7, RIDGE = 41.7;                  // clerestory top (104 ft), ridge (3D model)
const NAVE = 7.8;                                 // half-width of the high nave, transepts, choir
const AISLE = 18.9;                               // aisle + chapel outer walls
const TX = -53.8, TY = 11.65, TH = 4.9;           // towers: centres and half-size (32 ft square)

function build(){
  const k = gothic(), { use, box, prism, roofX, roofY, xsec, ysec, ngon, hip, pyramid, lancet, rose,
    pinnacle, spire, frustum } = k;
  const E = 0, N = Math.PI / 2, W = Math.PI, S = -Math.PI / 2;      // outward normals in the local frame
  const sides = [1, -1];

  /* nave, west of the crossing: high nave with clerestory gablets, aisles under green copper */
  use('stone');
  box(-49, -7.9, -NAVE, NAVE, Z0, WALL);
  for(const s of sides){
    box(-49, -7.9, s > 0 ? NAVE : -AISLE, s > 0 ? AISLE : -NAVE, Z0, 18.5);
    box(-49, -7.9, s * AISLE - 0.25, s * AISLE + 0.25, 18.5, 19.6);                  // parapet
  }
  const bays = [-49, -42.15, -35.3, -28.45, -21.6, -14.75, -7.9];
  for(let i = 0; i < bays.length; i++) for(const s of sides){
    const x = bays[i];
    if(i > 0 && i < bays.length - 1){                                                // aisle buttresses
      use('stone'); box(x - 0.8, x + 0.8, s > 0 ? AISLE : -AISLE - 1.1, s > 0 ? AISLE + 1.1 : -AISLE, Z0, 19.2);
      pinnacle(x, s * (AISLE + 0.5), 19.2, 1.4, 2.6, 4.2);
      pinnacle(x, s * (NAVE + 0.4), WALL - 0.6, 1.0, 2.4, 3.2);                       // clerestory piers
    }
    if(i < bays.length - 1){
      const c = (x + bays[i + 1]) / 2;
      use('glass'); lancet(c, s * AISLE, 5.5, s > 0 ? N : S, 4.1, 8.2);
      lancet(c, s * NAVE, 23.4, s > 0 ? N : S, 4.4, 7.9);
      use('stone'); ysec([[c - 2.7, WALL - 1], [c + 2.7, WALL - 1], [c, WALL + 3.4]], s > 0 ? NAVE - 0.2 : -NAVE - 0.4, s > 0 ? NAVE + 0.4 : -NAVE + 0.2);
    }
  }
  use('slate'); roofX(-49, -7.9, -NAVE - 0.5, NAVE + 0.5, WALL - 0.3, RIDGE);
  use('copper'); for(const s of sides) xsec([[s * NAVE, 21.3], [s * NAVE, 18.4], [s * (AISLE - 0.3), 18.4], [s * (AISLE - 0.3), 18.9]], -49, -7.9);

  /* west front: two towers, octagonal lanterns, crocketed spires; central gable with the rose */
  use('stone');
  box(-58.6, -49, -TY + TH, TY - TH, Z0, WALL);
  ysec([[-58.7, WALL - 1], [-57.4, WALL - 1], [-57.4, 44.6]], -TY + TH, TY - TH);     // gable thickness...
  xsec([[-TY + TH, WALL - 0.5], [TY - TH, WALL - 0.5], [0, 44.6]], -58.7, -57.4);      // ...and its triangle
  pinnacle(-58.0, 0, 44.0, 1.0, 1.4, 2.4);
  for(const s of sides){
    use('stone'); pinnacle(-58.4, s * (TY - TH - 0.4), WALL - 1, 1.2, 4.5, 5);         // gable flanking pinnacles
    const y = s * TY;
    box(TX - TH, TX + TH, y - TH, y + TH, Z0, 41.5);
    box(TX - TH - 0.3, TX + TH + 0.3, y - TH - 0.3, y + TH + 0.3, 40.6, 41.8);       // cornice
    for(const cx of [-1, 1]) for(const cy of [-1, 1]){                                // stepped corner buttresses
      const bx = TX + cx * (TH + 0.2), by = y + cy * (TH + 0.2);
      box(bx - 1.3, bx + 1.3, by - 1.3, by + 1.3, Z0, 16);
      box(bx - 1.0, bx + 1.0, by - 1.0, by + 1.0, 16, 30);
      box(bx - 0.75, bx + 0.75, by - 0.75, by + 0.75, 30, 41.8);
      pinnacle(bx, by, 41.8, 1.5, 3.6, 5.2);                                          // clustered pinnacles
      pinnacle(bx - cx * 1.6, by, 41.8, 0.9, 2.2, 3.4);
      pinnacle(bx, by - cy * 1.6, 41.8, 0.9, 2.2, 3.4);
    }
    prism(ngon(TX, y, 4.45, 8), 41.8, 58);                                            // lantern
    for(let i = 0; i < 8; i++){
      const a = (i + 0.5) * Math.PI / 4, [px, py] = [TX + 4.0 * Math.cos(a), y + 4.0 * Math.sin(a)];
      use('stone'); pinnacle(TX + 4.7 * Math.cos(i * Math.PI / 4 + Math.PI / 8), y + 4.7 * Math.sin(i * Math.PI / 4 + Math.PI / 8), 55, 0.7, 2.2, 3.6);
      use('glass'); lancet(px + 0.4 * Math.cos(a), py + 0.4 * Math.sin(a), 45.5, a, 1.3, 8.5);
    }
    use('stone');
    spire(TX, y, 58, 4.1, 99.2, { crockets:14, size:0.55 });
    prism(ngon(TX, y, 3.2, 8), 70, 70.8);                                             // spire bands
    prism(ngon(TX, y, 2.2, 8), 81, 81.7);
    box(TX - 0.12, TX + 0.12, y - 0.12, y + 0.12, 99.2, 100.4);                       // cross
    box(TX - 0.12, TX + 0.12, y - 0.55, y + 0.55, 99.75, 99.95);
    use('glass');                                                                     // tower windows, three faces
    for(const [x0, yy, a] of [[TX - TH, y, W], [TX, y + s * TH, s > 0 ? N : S]]){
      for(const d of [-1.1, 1.1]){
        const px = a === W ? x0 : x0 + d, py = a === W ? yy + d : yy;
        lancet(px, py, 30.5, a, 1.6, 8.2); lancet(px, py, 18.5, a, 1.5, 6.5);
      }
    }
    use('door'); lancet(TX - TH, y, 0, W, 3.6, 8.5);
  }
  use('door'); lancet(-58.6, 0, 0, W, 9.4, 15.5);                                     // main portal (31 x 51 ft)
  use('stone'); ysec([[-59.7, 13.5], [-58.6, 13.5], [-58.6, 22.5], [-59.7, 13.6]], -6.4, 6.4);
  xsec([[-6.4, 13.5], [6.4, 13.5], [0, 22.8]], -59.6, -58.5);                         // portal gable
  pinnacle(-59.1, 6.4, 13.5, 0.9, 3, 3.5); pinnacle(-59.1, -6.4, 13.5, 0.9, 3, 3.5);
  use('glass'); rose(-58.75, 0, 23.0, W, 3.96, 24);
  use('stone'); spokes(k, -58.75, 0, 23.0 + 3.96, W, 3.9, 6);                       // rose tracery

  /* transepts: high gabled arms with big windows, flanked by octagonal stair turrets */
  use('stone');
  box(-7.9, 7.9, -23, 23, Z0, WALL);
  for(const s of sides){
    box(-15.7, -7.9, s > 0 ? AISLE : -23, s > 0 ? 23 : -AISLE, Z0, 20.5);
    box(7.9, 15.2, s > 0 ? AISLE : -23, s > 0 ? 23 : -AISLE, Z0, 20.5);
    ysec([[-NAVE - 0.6, WALL - 0.6], [NAVE + 0.6, WALL - 0.6], [0, RIDGE + 0.6]], s > 0 ? 22.0 : -23.2, s > 0 ? 23.2 : -22.0);
    pinnacle(0, s * 22.7, RIDGE + 0.2, 1.0, 1.6, 3.2);
    for(const x of [-8.5, 8.5]){ prism(ngon(x, s * 22.3, 1.55, 8), Z0, 35); pyramid(ngon(x, s * 22.3, 1.7, 8), 35, [x, s * 22.3, 43.5], true); }
    for(const x of [-15.2, 14.7]){ box(x - 0.8, x + 0.8, s * 22.2 - 0.9, s * 22.2 + 0.9, Z0, 22); pinnacle(x, s * 22.2, 22, 1.3, 2.2, 3.6); }
    use('glass'); lancet(0, s * 23.2, 10, s > 0 ? N : S, 8.5, 17.7);
    lancet(-11.8, s * 23, 5.5, s > 0 ? N : S, 3.6, 9); lancet(11.4, s * 23, 5.5, s > 0 ? N : S, 3.6, 9);
    use('door'); lancet(0, s * 23.2, 0, s > 0 ? N : S, 4.6, 8.2);
    use('copper'); xsec([[s * 18.9, 20.5], [s * 23, 20.5], [s * 23, 20.8], [s * 18.9, 21.4]], -15.7, 15.2);
    use('stone');
  }
  use('slate'); roofY(-NAVE - 0.5, NAVE + 0.5, -22.4, 22.4, WALL - 0.3, RIDGE);
  use('gold'); box(-0.15, 0.15, -0.15, 0.15, RIDGE, RIDGE + 4.6);                       // gilded crossing finial

  /* choir and five-sided apse, ambulatory and choir aisles */
  use('stone');
  box(7.9, 28.1, -NAVE, NAVE, Z0, WALL);
  const apse = ngon(28.1, 0, NAVE, 5, 0, -Math.PI / 2, Math.PI / 2);
  prism(apse, Z0, WALL);
  for(const s of sides) box(15.2, 36.1, s > 0 ? NAVE : -AISLE, s > 0 ? AISLE : -NAVE, Z0, 21);
  box(28.1, 36.1, -NAVE, NAVE, Z0, 21);
  use('slate'); roofX(7.9, 28.1, -NAVE - 0.5, NAVE + 0.5, WALL - 0.3, RIDGE);
  hip(ngon(28.1, 0, NAVE + 0.5, 5, 0, -Math.PI / 2, Math.PI / 2), WALL - 0.3, [28.1, 0, RIDGE]);
  use('copper'); for(const s of sides) xsec([[s * NAVE, 23.6], [s * NAVE, 20.9], [s * (AISLE - 0.3), 20.9], [s * (AISLE - 0.3), 21.3]], 15.2, 36.1);
  box(28.1, 36.1, -NAVE, NAVE, 21, 21.6);
  use('glass');
  for(const s of sides) for(const x of [11.3, 18.0, 24.7]) lancet(x, s * NAVE, 23.4, s > 0 ? N : S, 4.4, 7.9);
  for(let i = 0; i < 5; i++){ const a = -Math.PI / 2 + (i + 0.5) * Math.PI / 5;
    lancet(28.1 + NAVE * Math.cos(Math.PI / 5 / 2) * Math.cos(a), NAVE * Math.cos(Math.PI / 10) * Math.sin(a), 23.4, a, 4.0, 7.9); }
  for(const s of sides) for(const x of [18.6, 25.4, 32.2]) lancet(x, s * AISLE, 6, s > 0 ? N : S, 3.6, 8.5);
  use('stone');
  for(const s of sides) for(const x of [15.2, 21.9, 28.8, 36.1]){
    box(x - 0.7, x + 0.7, s > 0 ? AISLE : -AISLE - 1, s > 0 ? AISLE + 1 : -AISLE, Z0, 21.5);
    pinnacle(x, s * (AISLE + 0.5), 21.5, 1.2, 2.2, 3.8);
  }
  for(let i = 0; i <= 5; i++){ const a = -Math.PI / 2 + i * Math.PI / 5;                // apse buttress pinnacles
    pinnacle(28.1 + (NAVE + 0.4) * Math.cos(a), (NAVE + 0.4) * Math.sin(a), WALL - 0.6, 1.0, 2.4, 3.2); }

  /* Lady Chapel: lower, French Gothic, three-sided apse, copper roof and flèche */
  const LX = 53.4, LW = 5.3;
  box(36.1, LX, -LW, LW, Z0, 19.5);
  const lapse = ngon(LX, 0, LW, 3, 0, -Math.PI / 2, Math.PI / 2);
  prism(lapse, Z0, 19.5);
  for(const s of sides){
    box(36.1, 43.5, s > 0 ? LW : -12, s > 0 ? 12 : -LW, Z0, 17);
    prism(ngon(39.1, s * 7.9, 1.35, 8), Z0, 24); pyramid(ngon(39.1, s * 7.9, 1.5, 8), 24, [39.1, s * 7.9, 28.2], true);
    for(const x of [44.6, 49.0]){ box(x - 0.55, x + 0.55, s > 0 ? LW : -LW - 1, s > 0 ? LW + 1 : -LW, Z0, 18.5); pinnacle(x, s * (LW + 0.5), 18.5, 0.9, 1.8, 3); }
  }
  use('copper');
  roofX(36.1, LX, -LW - 0.4, LW + 0.4, 19.2, 28.4);
  hip(ngon(LX, 0, LW + 0.4, 3, 0, -Math.PI / 2, Math.PI / 2), 19.2, [LX, 0, 28.4]);
  for(const s of sides) frustum(36.1, 43.5, s > 0 ? LW : -12, s > 0 ? 12 : -LW, 17, 18.6, 0.8);
  prism(ngon(45.8, 0, 0.9, 8), 27.5, 31.5); spire(45.8, 0, 31.5, 1.05, 43.6, { crockets:6, size:0.25 });
  use('glass');
  for(const s of sides) for(const x of [46.8, 51.2]) lancet(x, s * LW, 5, s > 0 ? N : S, 2.6, 11);
  for(let i = 0; i < 3; i++){ const a = -Math.PI / 3 + i * Math.PI / 3;
    lancet(LX + LW * 0.866 * Math.cos(a), LW * 0.866 * Math.sin(a), 5, a, 2.4, 11); }

  /* rectory (Madison & 51st) and archbishop's residence (Madison & 50th): marble, copper-topped */
  use('stone');
  box(47.1, 61.4, 14.3, 30.8, Z0, 18.2); box(40.7, 47.1, 20.2, 30.8, Z0, 17.8);
  box(41.6, 61.3, -30.9, -14.1, Z0, 18.2);
  for(const y of [18.5, 26.5, -18.5, -26.5]) xsec([[y - 2.2, 17.6], [y + 2.2, 17.6], [y, 22]], 60.3, 61.6);   // Madison gables
  ysec([[51.8, 17.6], [56.2, 17.6], [54, 22]], 29.7, 31.0); ysec([[48.8, 17.6], [53.2, 17.6], [51, 22]], -31.1, -29.8);
  use('copper'); frustum(47.1, 61.4, 14.3, 30.8, 18.2, 20.5, 1.6); frustum(40.7, 47.1, 20.2, 30.8, 17.8, 20.2, 1.4);
  frustum(41.6, 61.3, -30.9, -14.1, 18.2, 20.6, 1.6);
  use('glass');
  for(const [x, y, a, n] of [[61.4, 22.5, E, 4], [61.3, -22.5, E, 4], [54, 30.8, N, 3], [51, -30.9, S, 4]])
    for(let i = 0; i < n; i++) for(const z of [2.5, 7, 11.5]){
      const d = (i - (n - 1) / 2) * 3.2;
      lancet(a === E ? x : x + d, a === E ? y + d : y, z, a, 1.3, 3.0);
    }

  return k.finish({
    stone:stone(0xe4dfd3, { course:0.55, block:1.2 }), slate:plain(0x3b3f45, 0.7), copper:plain(0x6f9c87, 0.55, 0.15),
    glass:glass(), door:plain(0x2a2520, 0.6, 0.3), gold:plain(0xc9a14a, 0.45, 0.1)
  }, 118.6);
}

export default {
  name:"St. Patrick's Cathedral",
  lng:-73.9761313, lat:40.7584972,                // crossing of the nave and transept axes
  hide:{ bins:['1081150', '1081149', '1082595', '1090615'] },   // cathedral, rectory, residence, 2017 garden structure (h 0)
  build
};
