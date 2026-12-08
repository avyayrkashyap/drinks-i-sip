/* 30 Rockefeller Plaza, the Comcast (formerly RCA, GE) Building (Raymond Hood and others, 1933).

   Sources: NYC Building Footprints (BIN 1076262, the whole lot from Rockefeller Plaza to Sixth Avenue);
   the OpenStreetMap building parts of the tower, registered to that lot, for its heights and setbacks;
   published figures: 850 ft (259 m) to the roof, 66 storeys. The slab runs east-west: a 19 m spine
   with 6 m wings to north and south. The east end (on the plaza) steps back at 45, 125, 133, 175, 190,
   220, 235 and 245 m, the wings faster than the spine, so the narrow east face tapers in tiers; the
   west end rises sheer to 245 m and steps once to the roof. Around it the low block fills the lot to
   10 m, 20 m, and 40-43 m on the Sixth Avenue half.
   Facade: Indiana limestone piers between recessed strips of windows and dark aluminium spandrels, so
   the whole slab reads in fine vertical stripes.

   Plan coordinates: metres on the Manhattan grid from the anchor, a along 49th/50th Street (east-south-
   east), b up the avenues (north-north-east); the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rect, rng } from './chrysler.js';

const GRID = 29.2 * Math.PI / 180;       // the cross streets bear 119.2° on the footprint
const FL = 3.75, BAY = 1.45;
const SPINE = [-3.2, 16.1], WINGS = [-9.2, 22.06];

export default {
  name: '30 Rockefeller Plaza',
  lng: -73.97920, lat: 40.75891,
  hide: { bins: ['1076262'] },
  build(){
    const k = kit();
    const lime = facade(BAY, 4 * FL, 24, paintSlab, 0.05), roof = plain(0x7c7871, 0.95), garden = plain(0x6f7f5c, 1);
    const S = { bay:BAY, vz:4 * FL };
    const blk = (ring, z0, z1, top = roof) => { k.add(walls(ring, z0, z1, S), lime); k.add(cap(ring, z1, 1), top); };

    // the low block: the whole lot to 10 m, then 20 m, then the Sixth Avenue half to 40 and 43 m
    const lot = [[-128.84, -23.71], [-118.33, -23.78], [-108.83, -23.85], [-108.82, -21.24], [-37.29, -21.73], [5.74, -22.03], [30.04, -22.19],
                 [32.05, -22.21], [32.09, -9.92], [33.92, -9.94], [34.04, 22.39], [32.2, 22.4], [32.25, 35.17], [-14.55, 35.49], [-107.69, 36.12],
                 [-107.71, 29.3], [-128.65, 29.44]];
    blk(lot, 0, 10);
    blk(rect(-103.0, -17.5, 18.95, 31.2), 10, 20);
    blk(rect(-103.0, -17.3, -5.3, 31.3), 20, 40);
    blk(rect(-103.0, -17.3, -30.8, 31.3), 40, 43, garden);

    // the slab: spine and wings, each end stepping back with height
    const slab = (Wc, Ww, Ew, Ec) => Ew == null ? rect(Wc, SPINE[0], Ec, SPINE[1]) :
      [[Ww, WINGS[0]], [Ew, WINGS[0]], [Ew, SPINE[0]], [Ec, SPINE[0]], [Ec, SPINE[1]], [Ew, SPINE[1]], [Ew, WINGS[1]], [Ww, WINGS[1]],
       [Ww, SPINE[1]], [Wc, SPINE[1]], [Wc, SPINE[0]], [Ww, SPINE[0]]];
    for(const [z0, z1, Ec, Ew] of [[10, 45, 34.05, 29.31], [45, 125, 34.05, 24.7], [125, 133, 34.05, 18.94], [133, 175, 31.55, 18.94],
                                   [175, 190, 31.55, 11.9], [190, 220, 29.31, 11.9], [220, 235, 29.31, 3.65], [235, 245, 24.7, 3.65]])
      blk(slab(-66.3, -48.8, Ew, Ec), z0, z1);
    blk(slab(-45.73, null, null, 24.7), 245, 259.5);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

/* One bay, four storeys: a limestone pier, then the recessed strip of window over dark spandrel. */
function paintSlab(R){
  const rand = rng(30);
  R(0, 0, BAY, 4 * FL, '#d6cfbc');
  for(let f = 0; f < 4; f++){
    const z = f * FL, blind = rand() < 0.2;
    R(0.78, z, BAY - 0.04, z + 1.3, '#77715f', 0.1, 0.5);                                   // aluminium spandrel
    R(0.78, z + 1.3, BAY - 0.04, z + FL - 0.1, blind ? '#6d6a63' : '#30353b', blind ? 0.3 : 1, blind ? 0.6 : 0.1);
  }
  R(0.7, 0, 0.78, 4 * FL, '#a9a291');                                                          // the pier's shadowed edge
}
