/* Robert F. Kennedy (Triborough) Bridge: the suspension span over Hell Gate, Wards Island to Astoria
   (Othmar Ammann, Aymar Embury II, 1936).

   Alignment: the OpenStreetMap roadways of the span (ways 808614661 and 808614662), 834 m from
   anchorage to anchorage, matching the published 705 + 1,380 + 705 ft; the towers stand on the two
   shores either side of the water the OSM bridge outline crosses. Published figures: towers 315 ft
   (96 m), 143 ft (44 m) clear at mid-span, two main cables, an eight-lane deck on stiffening trusses.
   The towers are plain steel portals with a round-arched crown strut. Only this span is modelled; the
   Harlem River lift span and the Bronx Kill crossing are not. Colour: grey-green steel.

   The anchor is mid-span over Hell Gate (terrain -2.0 m). Local frame: x along the span from Wards
   Island to Astoria (bearing 150.04°), y to its left (north-east), z up. */
import * as THREE from 'three';
import { plain, kit, box } from './chrysler.js';
import { stone } from './st-patricks.js';
import { girder, cable, hangers, truss, sag, steps, lerpPts } from './brooklyn-bridge.js';

const BEARING = 150.04;
const T = 210.3, A = 425;

export default {
  name: 'RFK Bridge, Hell Gate span',
  lng: -73.9267137, lat: 40.7796960, z: -2.04,
  hide: { bins: [] },
  build(){
    const k = kit();
    const steel = plain(0x98a29b, 0.7), dark = plain(0x6b716d, 0.85), asphalt = plain(0x7b776f, 0.95);
    const concrete = stone(0xb2ada2, { course:1.0, block:2.0 });
    const side = truss(5, 6, 20, paintTruss, '#98a29b');
    const ground = x => lerpPts([[-413, 5.5], [-236, 4.9], [-185, 3.8], [-160, 1.5], [168, 4.1], [219, 11.7], [270, 11.6], [345, 12.5], [421, 15.3]], x) - 0.6;
    const top = x => { const ax = Math.abs(x); return ax <= T ? 50 - 3 * (x / T) ** 2 : 47 - 5 * (ax - T) / (A - T); };

    girder(k, steps(-A, A, 10).concat([-T, T]).sort((a, b) => a - b), top, x => top(x) - 6, -14.5, 14.5, { side, top:asphalt, bottom:dark, bay:5, depth:6 });
    for(const s of [-1, 1]){
      const xa = s * (A - 12);
      k.add(box(xa, 0, ground(xa) - 2, 30, 40, top(xa) - 6 - ground(xa) + 2), concrete);   // anchorage
      for(const x of [s * 300, s * 360]) k.add(box(x, 0, ground(x) - 1, 3, 26, top(x) - 6 - ground(x) + 1), concrete);
      tower(k, s * T, steel, concrete, top(s * T) - 6, ground(s * T));
    }
    const lines = [];
    for(const y of [-13, 13]){
      const main = sag(-T, 93, T, 93, 40, 36), w = sag(-A + 8, 38, -T, 93, 6, 12), e = sag(T, 93, A - 8, 38, 6, 12);
      for(const c of [w, main, e]){
        cable(k, steel, c, y, 0.3);
        const cz = x => lerpPts(c, x);
        for(const x of steps(c[0][0], c.at(-1)[0], 9).slice(1, -1)) if(cz(x) - top(x) > 1) lines.push([x, y, cz(x)], [x, y, top(x)]);
      }
    }
    const g = k.group();
    g.add(hangers(lines, 0x626a65));
    g.rotation.z = (90 - BEARING) * Math.PI / 180;
    return new THREE.Group().add(g);
  }
};

function tower(k, x, steel, concrete, deckBot, g){
  k.add(box(x, 0, g - 3, 14, 38, 6), concrete);
  for(const s of [-1, 1]){
    k.add(box(x, s * 13, g + 3, 6, 4.6, 50 - g), steel);
    k.add(box(x, s * 13, 53, 5.2, 4.0, 43), steel);
  }
  k.add(box(x, 0, deckBot - 4, 4.6, 22, 3.6), steel);
  k.add(box(x, 0, 66, 3.6, 22, 3), steel);
  const sh = new THREE.Shape(), pts = [[-11, 82]];
  for(let i = 0; i <= 10; i++){ const a = Math.PI * i / 10; pts.push([-11 * Math.cos(a), 82 + 7 * Math.sin(a)]); }
  pts.push([11, 82], [11, 96], [-11, 96]);
  pts.forEach(([y, z], i) => i ? sh.lineTo(y, z) : sh.moveTo(y, z));
  k.add(new THREE.ExtrudeGeometry(sh, { depth:3.8, bevelEnabled:false, curveSegments:1 })
    .applyMatrix4(new THREE.Matrix4().set(0, 0, 1, x - 1.9, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1)), steel);
}
function paintTruss(L){
  L(0, 0.3, 5, 0.3, 0.5); L(0, 5.7, 5, 5.7, 0.5); L(0, 0, 0, 6, 0.35); L(0, 0.3, 5, 5.7, 0.25);
}
