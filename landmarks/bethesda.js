/* Bethesda Fountain, on the terrace by the Lake in Central Park (Calvert Vaux and Jacob Wrey Mould; Emma Stebbins'
   Angel of the Waters, 1873).

   From the bottom: a pool 96 ft (29.3 m) across behind a rim of polished Westerly granite; in it a carved octagonal
   plinth; a ring of short columns round a core, bearing a great octagonal basin of bluestone, water jetting from its
   corners; in that, four bronze putti, Temperance, Purity, Health and Peace, round a ribbed shaft; a round bronze basin with
   a leaved rim, dripping all round; a heap of rocks; and the Angel, 8 ft (2.44 m) tall, just alighted, lilies in one hand
   and the other held out over the water. 25 ft (7.6 m) in all.

   Sources: NYC Parks' monument record for the sizes and materials; photographs for the rest, close rather than measured. The
   city's own record of it gives way to this. The figures are modelled by scripts/sculpt.mjs.

   Metres from the middle of the pool, y toward the Lake; the group turns it so the Angel faces the terrace steps. */
import * as THREE from 'three';
import { plain, kit } from './chrysler.js';
import { statue, carved, carving } from '../statues.js';

const FACING = 209, POOL = 14.65, BASIN = 2.75, { PI, cos, sin } = Math;
const ring = (n, f, a0 = 0) => Array.from({ length:n }, (_, i) => f(a0 + i / n * 2 * PI, i));

// turned about the axis from [radius, height] pairs; with few sides, flat-faced, a face (not a corner) to the front
function turned(pts, n){
  const g = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), n, n < 12 ? PI / n : 0).rotateX(PI / 2);
  if(n >= 12) return g;
  const flat = g.toNonIndexed(); flat.computeVertexNormals(); return flat;
}

export default {
  name: 'Bethesda Fountain',
  lng: -73.97084, lat: 40.77431,
  hide: { statues: 12 },
  sculpture: true, lamplit: true,                     // no lights of its own (a scheme for them is part of its 2026 restoration)
  build(){
    const k = kit(), fine = kit(), granite = plain(0xa89a90, 0.5), blue = plain(0x7f8588, 0.8), bronze = plain(0x59614f, 0.6), water = plain(0x6f9bae, 0.15);
    const drops = new THREE.MeshStandardMaterial({ color:0xf4f8fa, transparent:true, opacity:0.65, depthWrite:false });
    // the pool
    k.add(turned([[POOL - 0.75, 0.1], [POOL - 0.75, 0.62], [POOL - 0.68, 0.7], [POOL - 0.08, 0.7], [POOL, 0.62], [POOL, 0.5], [POOL - 0.12, 0.42], [POOL - 0.12, 0.12], [POOL + 0.12, 0.06], [POOL + 0.12, -3]].reverse(), 72), granite);
    k.add(new THREE.CircleGeometry(POOL - 0.7, 72).translate(0, 0, 0.5), water);
    // the plinth, its columns, and the great basin on them
    k.add(turned([[2.15, 0.45], [2.15, 0.62], [2.05, 0.7], [1.85, 0.74], [1.8, 0.8], [1.8, 1.02], [1.9, 1.08], [1.9, 1.16], [0, 1.16]], 8), blue);
    k.add(turned([[0.8, 1.1], [0.8, 1.95]], 8), blue);
    for(const [x, y] of ring(8, a => [1.3 * cos(a), 1.3 * sin(a)])) k.add(turned([[0.25, 1.16], [0.25, 1.24], [0.19, 1.3], [0.17, 1.36], [0.16, 1.78], [0.19, 1.82], [0.27, 1.92], [0.27, 1.98]], 10).translate(x, y, 0), blue);
    k.add(turned([[1.55, 1.96], [1.62, 2.06], [1.8, 2.1], [2.3, 2.26], [BASIN - 0.1, 2.42], [BASIN - 0.1, 2.5], [BASIN, 2.54], [BASIN, 2.72], [BASIN - 0.08, 2.78], [BASIN - 0.3, 2.78], [BASIN - 0.34, 2.6], [0, 2.6]], 8), blue);
    k.add(turned([[BASIN - 0.33, 2.7], [0, 2.7]], 8), water);
    for(const [x, y] of ring(8, a => [(BASIN - 0.06) * cos(a), (BASIN - 0.06) * sin(a)], PI / 8)) k.add(new THREE.SphereGeometry(0.14, 8, 6).translate(x, y, 2.6), blue);   // a boss at each corner, where the jets are
    // the bronze stand for the putti, the ribbed shaft and the upper basin
    k.add(turned([[1.42, 2.6], [1.42, 2.82], [1.34, 2.88], [1.2, 2.9], [1.16, 3.02], [0, 3.02]], 8), bronze);
    k.add(turned([[0.5, 3.02], [0.44, 3.1], [0.3, 3.16], [0.27, 3.9], [0.36, 4.0], [0.5, 4.06]], 20), bronze);
    for(const [x, y] of ring(12, a => [0.29 * cos(a), 0.29 * sin(a)])) fine.add(new THREE.CylinderGeometry(0.05, 0.05, 0.78, 6).rotateX(PI / 2).translate(x, y, 3.54), bronze);
    k.add(turned([[0.4, 4.02], [0.7, 4.1], [1.1, 4.2], [1.38, 4.32], [1.46, 4.4], [1.5, 4.42], [1.5, 4.52], [1.44, 4.56], [1.34, 4.54], [1.2, 4.46], [0, 4.4]], 40), bronze);
    for(const [x, y, a] of ring(30, a => [1.44 * cos(a), 1.44 * sin(a), a])) fine.add(new THREE.SphereGeometry(1, 6, 4).scale(0.05, 0.12, 0.11).rotateZ(a).translate(x, y, 4.36), bronze);     // the leaves under its rim
    k.add(new THREE.CircleGeometry(1.3, 40).translate(0, 0, 4.5), water);
    // water: a jet from each corner of the great basin into the pool, threads falling from the leaves above
    for(const [c, s] of ring(8, a => [cos(a), sin(a)], PI / 8)){
      const at = (r, z) => new THREE.Vector3(r * c, r * s, z);
      k.add(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(at(BASIN, 2.62), at(BASIN + 0.95, 2.7), at(BASIN + 1.35, 0.5)), 10, 0.035, 5), drops);
      k.add(new THREE.CircleGeometry(0.34, 12).translate((BASIN + 1.35) * c, (BASIN + 1.35) * s, 0.53), drops);
    }
    for(const [x, y, i] of ring(30, (a, i) => [1.54 * cos(a), 1.54 * sin(a), i])) k.add(new THREE.CylinderGeometry(0.012, 0.02 + 0.008 * (i % 3), 1.62, 4, 1, true).rotateX(PI / 2).translate(x, y, 3.52), drops);

    const g = k.group(), ribs = fine.group().children[0], patina = carving(0x59614f), A = statue('putto', 1.16), B = statue('puttoB', 1.16);
    for(const i of [0, 1, 2, 3]){ const a = PI / 4 + i * PI / 2; g.add(carved(i % 2 ? B : A, patina, 0.8 * cos(a), 0.8 * sin(a), 3.03, a - PI / 2)); }
    g.add(carved(statue('rock', 0.82), patina, 0, 0, 4.46), carved(statue('angel', 2.44), patina, 0, 0, 5.24));
    ribs.userData.noInk = true;                                                                    // the ribs and leaves: too close-set for outlines
    g.add(ribs);
    g.rotation.z = -FACING * PI / 180;
    return new THREE.Group().add(g);
  }
};
