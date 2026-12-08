/* United Nations Secretariat Building (Wallace Harrison with Le Corbusier, Oscar Niemeyer and others,
   1952), First Avenue at 43rd Street.

   Sources: NYC Building Footprints (BIN 1083875, roof 156.3 m); published figures: 39 storeys, 505 ft,
   287 x 72 ft. A thin slab: its long east and west faces are blue-green glass in an aluminium grid, its
   narrow north and south ends solid white Vermont marble; dark louvred mechanical floors cross the glass
   at the 6th, 16th and 28th floors and at the top (fitted by eye from photos).

   Plan coordinates: metres on the Manhattan grid from the anchor, a across the slab (east-south-east,
   toward the river), b along it (north-north-east); the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rect, rng } from './chrysler.js';

const GRID = 29.0 * Math.PI / 180;
const FL = 3.95, MUL = 1.3;

export default {
  name: 'United Nations Secretariat',
  lng: -73.9681182, lat: 40.7489103,
  hide: { bins: ['1083875'] },
  build(){
    const k = kit();
    const glass = facade(MUL, 4 * FL, 32, paintGlass, 0.08), louvre = facade(MUL, 2 * FL, 32, paintLouvre, 0.03);
    const marble = facade(4, 4, 8, R => { R(0, 0, 4, 4, '#e8e7e2'); R(0, 0, 4, 0.04, '#d8d7d1'); R(0, 0, 0.04, 4, '#d8d7d1'); }, 0.04);
    const roof = plain(0x8a8883, 0.95), lobby = facade(MUL * 2, 6, 24, R => { R(0, 0, MUL * 2, 6, '#3c4246'); R(0.1, 0, MUL * 2 - 0.1, 5.7, '#1f272b', 1, 0.08); }, 0.08);
    const [a0, a1, b0, b1] = [-10.16, 10.84, -40.88, 45.67];
    const H = 156.3, bands = [[5, 7], [15, 17], [27, 29], [37.6, 39.6]].map(([f0, f1]) => [f0 * FL, f1 * FL]);
    for(const [p, q] of [[[a1, b0], [a1, b1]], [[a0, b1], [a0, b0]]]){          // the glass faces, east and west
      let z = 6;
      k.add(walls([p, q], 0, 6, { bay:MUL * 2, vz:6, open:true }), lobby);
      for(const [z0, z1] of bands){
        k.add(walls([p, q], z, z0, { bay:MUL, vz:4 * FL, open:true }), glass);
        k.add(walls([p, q], z0, Math.min(z1, H), { bay:MUL, vz:2 * FL, v0:z0, open:true }), louvre);
        z = z1;
      }
    }
    for(const [p, q] of [[[a0, b0], [a1, b0]], [[a1, b1], [a0, b1]]])           // the marble ends
      k.add(walls([p, q], 0, H, { bay:4, vz:4, open:true }), marble);
    k.add(cap(rect(a0, b0, a1, b1), H, 1), roof);
    k.add(walls(rect(a0 + 3, b0 + 12, a1 - 3, b1 - 12), H, H + 3, { bay:4, vz:4 }), marble);   // rooftop plant
    k.add(cap(rect(a0 + 3, b0 + 12, a1 - 3, b1 - 12), H + 3, 1), roof);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

function paintGlass(R){
  const rand = rng(1952);
  R(0, 0, MUL, 4 * FL, '#a4adb1', 0.2, 0.35);                                  // aluminium grid
  for(let f = 0; f < 4; f++){
    const z = f * FL, b = rand() < 0.25;
    R(0.06, z + 0.06, MUL - 0.06, z + 1.0, '#2f4a4c', 0.9, 0.1);                // spandrel glass
    R(0.06, z + 1.06, MUL - 0.06, z + FL - 0.06, b ? '#6f7f7c' : '#2d4648', b ? 0.6 : 1, b ? 0.4 : 0.06);
  }
}
function paintLouvre(R){
  R(0, 0, MUL, 2 * FL, '#565a5b');
  for(let y = 0.2; y < 2 * FL - 0.2; y += 0.28) R(0.05, y, MUL - 0.05, y + 0.14, '#33373a');
}
