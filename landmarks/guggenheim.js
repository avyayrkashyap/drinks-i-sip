/* Solomon R. Guggenheim Museum, Fifth Avenue between 88th and 89th (Frank Lloyd Wright, 1959;
   Gwathmey Siegel annex, 1992).

   Sources: NYC Building Footprints (BIN 1046946: the lot, the rotunda's 19 m top radius bulging over
   the Fifth Avenue sidewalk), the DoITT 2014 3D model's roof levels for the same building (rotunda
   parapet, twelve-sided dome, monitor, service cores, 88th Street wing; its heights sit 6.1 m above
   today's footprint data, which matches the annex's published 135 ft / 41 m, so 6.1 m is taken off),
   Wikipedia/LPC: six-story main gallery widening as it rises, oculus ~95 ft (29 m) high inside, four-story
   monitor to the north joined by a second-story "bridge", ten-story limestone-grid annex 32 ft wide.

   Anchor: the centre of the main rotunda (from the footprint arc and the model's dome).
   Modelled in grid metres (u east-south-east across Fifth Avenue, v north-north-east up it), then
   turned 29° to true north. */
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

export default {
  name: 'Solomon R. Guggenheim Museum',
  lng: -73.958962, lat: 40.782918,             // centre of the main rotunda
  hide: { bins: ['1046946'] },
  build(){
    const k = kit();
    const white = new THREE.MeshStandardMaterial({ color:0xd8d4ca, roughness:0.85 });      // painted gunite
    const gap = new THREE.MeshStandardMaterial({ color:0x2b2d31, roughness:0.6 });         // recessed skylight strips
    const roof = new THREE.MeshStandardMaterial({ color:0x8e8a82, roughness:0.95 });
    const cap = new THREE.MeshStandardMaterial({ color:0x9a9890, roughness:0.6, metalness:0.3 });
    const dark = new THREE.MeshStandardMaterial({ color:0x77797c, roughness:0.5, metalness:0.3 });
    const win = glass(0x1c2328);
    const dome = glass(0x4f6e66, [0.45, 0.6, 0.58]);
    const stone = new THREE.MeshStandardMaterial({ color:0xffffff, roughness:0.9,          // annex limestone grid
      map: canvasTex(128, 128, 3, 3, (g, w, h) => {
        g.fillStyle = '#b8ad9b'; g.fillRect(0, 0, w, h);
        for(let i = 0; i < 4; i++) for(let j = 0; j < 4; j++){                    // panels vary a little
          g.fillStyle = `hsl(36, 14%, ${64 + ((i * 7 + j * 3) % 5) * 1.2}%)`; g.fillRect(i * 32 + 1, j * 32 + 1, 30, 30); }
      }) });

    /* ---- main rotunda: five bands, each wider than the one below, split by dark recessed strips.
       Heights scaled from elevations to the model's parapet (23.6 m); radii grow to the footprint's 19 m. */
    const bands = [[3.0, 8.8, 15.5, 16.1], [9.45, 11.75, 16.2, 16.8], [12.4, 15.1, 16.9, 17.5],
                   [15.75, 18.85, 17.6, 18.3], [19.5, 23.3, 18.35, 19.0]];
    bands.forEach(([z0, z1, rb, rt], i) => {
      const rin = rb - 1.0;
      k.lathe(white, 0, 0, [[rin, z0], [rb - 0.35, z0], [rb - 0.05, z0 + 0.15], [rb, z0 + 0.4], [rt, z1], [rin + 0.3, z1]], 96);
      const next = bands[i + 1];
      if(next) k.cyl(gap, 0, 0, rb - 0.6, rb - 0.6, z1, next[0], 96);
    });
    k.lathe(white, 0, 0, [[19.0, 23.3], [19.0, 23.6], [18.7, 23.6], [18.7, 23.0]], 96);        // parapet lip
    k.lathe(roof, 0, 0, [[18.7, 23.0], [14.6, 23.0]], 96);                                    // roof deck
    k.cyl(white, 0, 0, 14.6, 14.6, 23.0, 24.3, 96);                                             // dome curb
    k.lathe(roof, 0, 0, [[14.6, 24.3], [14.0, 24.3]], 48);
    // the twelve-sided skylight: glass skirt, then a ribbed metal crown (model: 25.5 / 29.7 / 31.4 m)
    k.lathe(dome, 0, 0, [[14.0, 24.3], [9.5, 28.6]], 12, Math.PI / 12);
    k.lathe(cap, 0, 0, [[9.5, 28.6], [6.0, 30.4], [2.5, 31.3], [0.01, 31.45]], 12, Math.PI / 12);
    k.cyl(white, 0, 0, 14.6, 14.6, 0, 3.0, 64);                                                // ground-floor drum
    k.cyl(win, -6, 0, 9.5, 9.5, 0.2, 2.7, 40);                                                 // café/lobby glazing behind

    /* ---- the "bridge": second-story band along Fifth Avenue from the rotunda to the monitor, its
       lettering along the bottom, and the glass lobby wall recessed beneath it. */
    k.box(white, -14.8, -4, 3.0, -5, 30, 7.6, roof);
    k.box(win, -11.5, 6, 0, -9, 26, 3.0);
    for(const v of [8, 15, 22]) k.box(white, -12.4, v - 0.5, 0, -11.4, v + 0.5, 3.0);        // lozenge piers, squared off
    const letters = new THREE.MeshStandardMaterial({ transparent:true, alphaTest:0.4, roughness:0.6,
      map: canvasTex(2048, 64, 26, 0.8, (g, w, h) => {
        g.fillStyle = '#3b3a36'; g.font = '500 46px Futura, "Century Gothic", sans-serif'; g.textBaseline = 'middle';
        if('letterSpacing' in g) g.letterSpacing = '14px';
        g.fillText('THE SOLOMON R. GUGGENHEIM MUSEUM', 10, h / 2);
      }) });
    letters.map.wrapS = letters.map.wrapT = THREE.ClampToEdgeWrapping;
    // face west: seen from Fifth Avenue the text runs north (v = 30) to south (v = 4)
    k.face(letters, [[-14.83, 29, 3.15], [-14.83, 3, 3.15], [-14.83, 3, 3.95], [-14.83, 29, 3.95]]);
    letters.map.offset.set(0, -3.15 / 0.8);                     // uv.v is height in metres; start the strip at 3.15 m

    /* ---- monitor (Thannhauser building): round base, bridge band, glazed third story, cantilevered
       fourth-story fascia (squared to a hexagon here) and a low dark hexagonal roof. */
    const MU = -7.1, MV = 33.4;
    k.cyl(white, MU, MV, 6.5, 6.5, 0, 3.0, 48);
    k.cyl(white, MU, MV, 7.7, 7.7, 3.0, 7.6, 64);
    k.lathe(roof, MU, MV, [[7.7, 7.6], [0.01, 7.6]], 48);
    k.cyl(win, MU, MV, 7.0, 7.0, 7.6, 11.2, 48);
    k.cyl(white, MU, MV, 8.2, 8.2, 11.2, 14.2, 6);
    k.lathe(roof, MU, MV, [[7.1, 14.2], [0.01, 14.2]], 6, Math.PI / 6);
    k.lathe(dark, MU, MV, [[6.9, 14.2], [7.0, 14.6], [4.5, 15.4], [0.01, 16.0]], 6, Math.PI / 6);

    /* ---- the rest of the low building: 88th Street café wing (five round portholes), service and
       office blocks behind, the stair/elevator cores that rise above the rotunda roof. */
    k.box(white, 3.3, -18.4, 0, 16.4, -9.6, 12.1, roof);
    for(let i = 0; i < 5; i++) k.add(dark, new THREE.CircleGeometry(0.55, 20).rotateX(Math.PI / 2).translate(5.5 + i * 2.2, -18.43, 1.5));
    k.box(white, 16.4, -7.1, 0, 20.0, 12.3, 19.0, roof);
    k.box(white, -2, -9.6, 0, 16.4, 11.5, 15.0, roof);
    k.box(white, -4.9, 18.8, 0, 4.7, 34, 15.2, roof);
    k.box(white, -2, 34, 0, 4.7, 42.6, 10.9, roof);
    k.box(white, -4.6, 11.5, 0, 0.9, 17.2, 29.2, roof);
    k.box(white, 11.9, 5.4, 0, 20.0, 11.6, 29.2, roof);

    /* ---- Gwathmey Siegel annex: 41.6 m (footprint), limestone grid, ribbon windows toward the park
       and 89th Street, rooftop plant. */
    k.box(stone, 4.7, 11.5, 0, 15.2, 42.6, 41.6, roof);
    k.box(roof, 7, 20, 41.6, 13, 36, 43.6);
    for(const z of [26.0, 28.6, 31.2, 33.7])           // the four slots toward the park (reservoir photo)
      k.face(win, [[4.67, 28.1, z], [4.67, 20.2, z], [4.67, 20.2, z + 0.6], [4.67, 28.1, z + 0.6]]);
    for(let f = 0; f < 7; f++){ const z = 13.3 + f * 4.0;                    // office floors on 89th Street
      k.face(win, [[13.5, 42.63, z], [6.5, 42.63, z], [6.5, 42.63, z + 1.1], [13.5, 42.63, z + 1.1]]); }
    return k.finish();
  }
};
