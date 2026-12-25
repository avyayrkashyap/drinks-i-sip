/* Manhattan Bridge (Leon Moisseiff, Gustav Lindenthal, 1909).

   Alignment: the OpenStreetMap ways of the bridge (upper roadways 46179210 and 46179217, cycleway and
   footway, which jog round the towers at 651 and 1,096 m from the Brooklyn end of way 46179210, so the
   main span is 445 m against the published 1,470 ft / 448 m). Published figures: side spans 725 ft
   (221 m), towers 336 ft (102 m) above the water, clearance 135 ft (41 m), four 21 in cables over four
   stiffening trusses, deck about 37 m wide with the subway tracks on the lower level. Approach grades
   come from the city's terrain at both ends (Flatbush Avenue Extension and Canal Street). Towers: two
   braced steel legs, each under a pair of cables, joined by a portal arch near the top and crowned with
   ball finials. Colour: the bridge's light blue.

   The anchor is the middle of the main span over the river (terrain -5.1 m there, so heights are
   above that water). Local frame: x along the bridge from Brooklyn to Manhattan (bearing 337.16°),
   y to its left (west), z up. */
import * as THREE from 'three';
import { plain, kit, box } from './chrysler.js';
import { stone } from './st-patricks.js';
import { girder, cable, hangers, truss, sag, steps, lerpPts, viaduct } from './brooklyn-bridge.js';

const BEARING = 337.16;
const T = 222.5, A = 443.5, AL = 32;

export default {
  name: 'Manhattan Bridge',
  lng: -73.9904663, lat: 40.7069704, z: -5.05,
  hide: { bins: [] },
  build(){
    const k = kit();
    const blue = plain(0x8aa9c4, 0.7), dark = plain(0x627585, 0.8), asphalt = plain(0x7b776f, 0.95);
    const granite = stone(0xbdb5a5, { course:0.9, block:1.8 });
    const side = truss(5.6, 7.3, 22, paintTruss, '#8aa9c4');
    const ground = x => lerpPts([[-873.5, 25.5], [-772.5, 21.5], [-671.5, 16.5], [-570.5, 10.8], [-470.5, 9.8], [-369.5, 8.4],
                                  [-293.5, 5.3], [293.5, 5.0], [362.5, 6.1], [462.5, 8.5], [563.5, 12.4], [664.5, 14.7], [765.5, 16.0], [941.5, 17.8]], x) - 0.6;
    const top = x => { const ax = Math.abs(x);
      return ax <= T ? 48.5 - 2.5 * (x / T) ** 2 : ax <= A + AL ? 46 - 5 * (ax - T) / (A + AL - T) :
             x < 0 ? lerpPts([[-873.5, 25.5], [-A - AL, 41]], x) : lerpPts([[A + AL, 41], [941.5, 17.8]], x); };

    // the stiffened deck between the anchorages, the steel approach viaducts beyond
    const xs = steps(-A - AL, A + AL, 9).concat([-T, T, -A, A]).sort((a, b) => a - b);
    girder(k, xs, top, x => top(x) - 7.3, -17.5, 17.5, { side, top:asphalt, bottom:dark, bay:5.6, depth:7.3 });
    for(const [x0, x1] of [[-873.5, -A - AL - 30], [A + AL + 30, 941.5]]) viaduct(k, x0, x1, top, ground, 17.5, { deck:asphalt, steel:blue, depth:2.6 });
    // anchorages: granite blocks under the roadway, with a slot down the middle for the subway (subway.js)
    for(const s of [-1, 1]){
      const x0 = s * A, x1 = s * (A + AL + 30);
      k.add(box((x0 + x1) / 2, 0, -2, Math.abs(x1 - x0), 25, top(x1) - 8.6 + 2), granite);
      for(const y of [-17.75, 17.75]) k.add(box((x0 + x1) / 2, y, -2, Math.abs(x1 - x0), 10.5, top(s * A) - 7.3 + 2), granite);
      girder(k, [s * (A + AL), x1].sort((a, b) => a - b), top, x => top(x) - 2.6, -17.5, 17.5, { side:blue, top:asphalt, bottom:blue, bay:6, depth:2.6 });
      tower(k, s * T, blue, granite, top(s * T) - 7.3);
    }

    // four cables, hangers every 6 m
    const lines = [];
    for(const y of [-16, -6.5, 6.5, 16]){
      const main = sag(-T, 97, T, 97, 46, 40), west = sag(-A - 20, 32, -T, 97, 8, 16), east = sag(T, 97, A + 20, 32, 8, 16);
      for(const c of [west, main, east]) cable(k, blue, c, y, 0.3);
      for(const c of [west, main, east]){
        const cz = x => lerpPts(c, x);
        for(const x of steps(c[0][0], c.at(-1)[0], 6).slice(1, -1)) if(Math.abs(Math.abs(x) - T) > 4 && Math.abs(x) < A) lines.push([x, y, cz(x)], [x, y, top(x)]);
      }
    }
    const g = k.group();
    g.add(hangers(lines, 0x5d7489));
    g.rotation.z = (90 - BEARING) * Math.PI / 180;
    return new THREE.Group().add(g);
  }
};

/* A tower at x: two tapering steel legs, each under a pair of cables, braced under the deck and joined by
   the portal arch at the top, with ball finials; granite footings. */
function tower(k, x, steel, granite, deckBot){
  k.add(box(x, 0, -3, 14, 46, 7), granite);
  for(const s of [-1, 1]){
    const y = s * 11.25;
    for(const [z0, z1, w, d] of [[4, 38, 6.5, 14], [45.5, 72, 5.6, 12.5], [72, 98, 4.8, 11.5]]) k.add(box(x, y, z0, w, d, z1 - z0), steel);
    k.add(box(x, s * 15.3, 38, 6.5, 5.9, 7.5), steel);                                // open to the subway at its level
    k.add(box(x, y, 98, 6, 13, 1.4), steel);                                          // cap
    for(const dy of [-4.5, 4.5]){ k.add(box(x, y + dy, 99.4, 1.4, 1.4, 1.8), steel);
      k.add(new THREE.SphereGeometry(1.0, 8, 6).translate(x, y + dy, 102), steel); }  // finials
  }
  k.add(box(x, 0, deckBot - 6, 4, 11, 5), steel);                                     // strut under the deck
  // the portal: a beam with an arched soffit between the legs
  const sh = new THREE.Shape(), pts = [[-5, 84]];
  for(let i = 0; i <= 8; i++){ const a = Math.PI * i / 8; pts.push([-5 * Math.cos(a), 84 + 6 * Math.sin(a)]); }
  pts.push([5, 84], [5, 97], [-5, 97]);
  pts.forEach(([y, z], i) => i ? sh.lineTo(y, z) : sh.moveTo(y, z));
  k.add(new THREE.ExtrudeGeometry(sh, { depth:3.6, bevelEnabled:false, curveSegments:1 })
    .applyMatrix4(new THREE.Matrix4().set(0, 0, 1, x - 1.8, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1)), steel);
  k.add(box(x, 0, 58, 3, 10, 2.5), steel);                                            // mid-height strut
}

function paintTruss(L){                         // Warren truss with verticals, 5.6 m panels, 7.3 m deep
  L(0, 0.3, 5.6, 0.3, 0.55); L(0, 7.0, 5.6, 7.0, 0.55);
  L(0, 0, 0, 7.3, 0.35); L(5.6, 0, 5.6, 7.3, 0.35);
  L(0, 0.3, 5.6, 7.0, 0.3);
}
