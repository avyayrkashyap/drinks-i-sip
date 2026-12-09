/* 33 Thomas Street, the AT&T Long Lines Building (John Carl Warnecke, 1974), Tribeca.

   Sources: NYC Building Footprints (BIN 1085517: a 60 by 36.7 m rectangle on the downtown grid, its roof
   at 533.5 ft, 162.6 m); published figures: 550 ft to the top, 29 storeys of about 5.5 m, built to keep
   telephone switching equipment running through a nuclear blast, and so without a single window. Its
   precast concrete walls are clad in pinkish-grey granite and gathered between deep piers that stand
   proud of them and rise past the roof; banks of louvred ventilation hoods jut out at two levels.

   Plan coordinates: metres from the anchor (the rectangle's middle), a along Thomas Street to the
   east-south-east, b square to it; the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rect } from './chrysler.js';

const GRID = 30.8 * Math.PI / 180;
const A = 30, B = 18.35, ROOF = 162.6, TOP = 167.6, FLOOR = 5.6;

export default {
  name: '33 Thomas Street',
  lng: -74.0058924, lat: 40.7165310,
  hide: { bins: ['1085517'] },
  build(){
    const k = kit();
    const granite = facade(3, FLOOR, 24, paintGranite), pierFace = facade(2, FLOOR, 24, paintPier);
    const louvres = facade(2, 3, 24, paintLouvres), roof = plain(0x8e8781, 0.95), lip = plain(0xa99990, 0.9);
    const block = (r, z0, z1, mat, opts) => { k.add(walls(r, z0, z1, opts), mat); k.add(cap(r, z1, 1), lip); k.add(cap(r, z0, -1), lip); };

    // the shaft: nothing but granite, floor after floor
    k.add(walls(rect(-A, -B, A, B), 0, ROOF, { bay:3, vz:FLOOR }), granite);
    k.add(cap(rect(-A, -B, A, B), ROOF, 1), roof);

    // piers: square towers at the corners, slimmer ones between, all standing out and running up past the roof
    for(const sa of [-1, 1]) for(const sb of [-1, 1]){
      const x = sa * (A - 2.6), y = sb * (B - 2.6);
      block(rect(x - 3.6, y - 3.6, x + 3.6, y + 3.6), 0, TOP, pierFace, { bay:2, vz:FLOOR });
    }
    for(const a of [-10.5, 10.5]) for(const sb of [-1, 1]) block(rect(a - 1.8, sb * B - 1.2, a + 1.8, sb * B + 1.2), 0, TOP - 1.5, pierFace, { bay:2, vz:FLOOR });
    for(const sa of [-1, 1]) block(rect(sa * A - 1.2, -1.8, sa * A + 1.2, 1.8), 0, TOP - 1.5, pierFace, { bay:2, vz:FLOOR });

    // two banks of ventilation hoods, each a louvred box jutting from every face between the corner towers
    for(const [z, h] of [[44, 7.5], [150, 9]]){
      block(rect(-A + 6.2, B - .2, A - 6.2, B + 2.6), z, z + h, louvres, { bay:2, vz:3 });
      block(rect(-A + 6.2, -B - 2.6, A - 6.2, -B + .2), z, z + h, louvres, { bay:2, vz:3 });
      block(rect(A - .2, -B + 6.2, A + 2.6, B - 6.2), z, z + h, louvres, { bay:2, vz:3 });
      block(rect(-A - 2.6, -B + 6.2, -A + .2, B - 6.2), z, z + h, louvres, { bay:2, vz:3 });
    }
    // and the machinery on the roof, inside the parapet the piers make
    block(rect(-14, -8, 14, 8), ROOF, ROOF + 4, granite, { bay:3, vz:FLOOR });

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

// One panel: pinkish granite, a hairline joint round it, a faint streak where the rain runs down.
function paintGranite(R){
  R(0, 0, 3, FLOOR, '#b8a69b');
  R(1.2, 0, 1.6, FLOOR, '#b19f94');
  R(0, 0, .05, FLOOR, '#8d7d73');
  R(0, 0, 3, .06, '#8d7d73');
}
// The piers are the same stone in narrower, deeper-cut courses.
function paintPier(R){
  R(0, 0, 2, FLOOR, '#ab998e');
  R(0, 0, .08, FLOOR, '#85766c');
  R(0, 2.8, 2, 2.86, '#8f8075');
  R(0, 0, 2, .06, '#85766c');
}
// Louvres: dark slats under a lighter lip, all the way along.
function paintLouvres(R){
  R(0, 0, 2, 3, '#7a706a');
  for(let y = .15; y < 2.8; y += .42) R(0, y, 2, y + .2, '#2c2825');
}
