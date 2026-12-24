/* High Bridge (John B. Jervis, 1848; river span rebuilt in steel 1928), over the Harlem River between
   Highbridge Park in Manhattan and University Heights in the Bronx.

   Alignment: the OpenStreetMap outline of the bridge (way 393767161), whose widenings mark the two
   piers of the steel arch 131 m apart (published 450 ft) and the masonry arcade beyond. Published
   figures: about 140 ft (43 m) above the river, a 24 ft walkway, masonry arches of about 80 ft on the
   Bronx side. Ground under the arcade from the city's terrain; the Manhattan abutment runs into the
   cliff of Highbridge Park. The arcade's arch spacing is evened out.

   The anchor is over the river (terrain 1.5 m). Local frame: x along the bridge from Manhattan to the
   Bronx (bearing 97.25°), y to its left (north), z up. */
import * as THREE from 'three';
import { plain, kit, box } from './chrysler.js';
import { stone } from './st-patricks.js';
import { girder, cable, steps, lerpPts, hangers } from './brooklyn-bridge.js';

const BEARING = 97.25, DECK = 42, Y = 3.7;
const ground = x => lerpPts([[-160, 30], [-150, 17.1], [-130, 6.0], [-110, 4.6], [-85, 5.1], [-73, 1.9], [-49, 5.7], [-36, 2.7], [-24, 0.4],
                             [-12, 0], [37, 0], [50, 1.1], [74, 1.8], [111, 2.8], [148, 3.8], [172, 5.1], [185, 7.5], [197, 13.0], [222, 14.6], [234, 16.9]], x) - 0.5;

export default {
  name: 'High Bridge',
  lng: -73.9301362, lat: 40.8423137, z: 1.51,
  hide: { bins: [] },
  build(){
    const k = kit();
    const granite = stone(0xa7a297, { course:0.7, block:1.4 }), steel = plain(0x6f7a74, 0.7), walk = plain(0x8a857c, 0.95);
    // the walkway deck, level from the cliff to the Bronx
    girder(k, steps(-160, 234, 12), () => DECK, () => DECK - 1.6, -Y, Y, { side:steel, top:walk, bottom:steel, bay:4, depth:1.6 });
    // the steel arch between its two masonry piers (x = -102.6 and 39.1): two ribs, columns up to the deck
    const [a0, a1] = [-102.6, 39.1], rise = 26, zs = 10;
    const rib = steps(a0, a1, (a1 - a0) / 24).map(x => [x, zs + rise * (1 - ((x - (a0 + a1) / 2) / ((a1 - a0) / 2)) ** 2)]);
    for(const y of [-2.6, 2.6]) cable(k, steel, rib, y, 0.9, false);
    const lines = [];
    for(const x of steps(a0, a1, (a1 - a0) / 14).slice(1, -1)){
      const z = lerpPts(rib, x);
      for(const y of [-2.6, 2.6]) k.add(box(x, y, z, 0.5, 0.5, DECK - 1.6 - z), steel);
      lines.push([x, -2.6, z], [x, 2.6, DECK - 1.6]);
    }
    for(const x of [a0, a1]) k.add(box(x, 0, ground(x) - 1, 7, 9, zs + 1 - ground(x)), granite);
    // masonry: the Manhattan abutment and the Bronx arcade of round arches
    k.add(box(-130, 0, ground(-130) - 1, 54, 2 * Y + 0.6, DECK - 1.6 - ground(-130) + 1), granite);
    arcade(k, a1 + 3.5, 234, 7, granite);
    const g = k.group();
    g.add(hangers(lines, 0x5c655f));
    g.rotation.z = (90 - BEARING) * Math.PI / 180;
    return new THREE.Group().add(g);
  }
};

// A masonry arcade from x0 to x1: n round arches on piers, the spandrel wall up to the deck. Built as
// the elevation (with the arches cut out) extruded across the bridge.
function arcade(k, x0, x1, n, mat){
  const span = (x1 - x0) / n, pier = 4.2, sh = new THREE.Shape();
  sh.moveTo(x0, ground(x0) - 1);
  for(let i = 0; i < n; i++){
    const a = x0 + i * span + pier / 2, b = x0 + (i + 1) * span - pier / 2, r = (b - a) / 2, zs = Math.min(DECK - 6 - r, ground((a + b) / 2) + 12);
    sh.lineTo(a, ground(a) - 1); sh.lineTo(a, zs);
    for(let j = 1; j < 10; j++){ const t = Math.PI * (1 - j / 10); sh.lineTo((a + b) / 2 + r * Math.cos(t), zs + r * Math.sin(t)); }
    sh.lineTo(b, zs); sh.lineTo(b, ground(b) - 1);
  }
  sh.lineTo(x1, ground(x1) - 1); sh.lineTo(x1, DECK - 1.6); sh.lineTo(x0, DECK - 1.6);
  const g = new THREE.ExtrudeGeometry(sh, { depth:2 * Y + 0.6, bevelEnabled:false, curveSegments:1 });
  g.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, Y + 0.3, 0, 1, 0, 0, 0, 0, 0, 1));
  k.add(g, mat);
}
