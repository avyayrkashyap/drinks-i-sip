/* Woolworth Building (Cass Gilbert, 1913), 233 Broadway.

   Sources: NYC Building Footprints (BIN 1087167) for the lot and its west-facing light court; the
   OpenStreetMap building parts of the tower for its stages, corner turrets and roof; Wikipedia/LPC for
   the published figures: 792 ft (241.4 m) to the top, about 60 storeys of ~4 m, a 30-storey U-shaped
   base (wings along Park Place and Barclay Street around a court open to the west) under a two-storey
   copper roof, the tower flush with Broadway: 84 x 86 ft to the 45th floor, 69 x 71 ft to the 50th,
   octagonal above, with turrets at the corners of the 45th and 50th-floor setbacks, a pyramidal roof
   with four tourelles, and an octagonal lantern with pointed windows under the spire.
   Facades: limestone for the lowest four storeys, then cream glazed terracotta; continuous piers (six
   on the Broadway face of the tower) with dark windows and blue-grey spandrels between them; belt
   courses over the 4th, 9th, 14th, 19th and 24th storeys and an ogee-arched canopy at the 27th; the
   roofs are copper, green with age.

   Plan coordinates: metres on the downtown grid around the tower axis, a along Park Place (east-south-
   east, toward Broadway), b up Broadway (north-north-east); the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, slope, inset, octagon, frustum, rng } from './chrysler.js';

const GRID = 31.0 * Math.PI / 180;       // Broadway's bearing here, from the footprint
const FL = 4.0, BAY = 2.3;

export default {
  name: 'Woolworth Building',
  lng: -74.0081908, lat: 40.7123916,     // the tower axis
  hide: { bins: ['1087167'] },
  build(){
    const k = kit();
    const base = facade(BAY, 112, 10, paintBase, 0.05), tower = facade(BAY, 4 * FL, 16, paintTower, 0.05);
    const copper = facade(2, 2, 8, R => { R(0, 0, 2, 2, '#7fa594', 0.08, 0.6); R(0, 0, 0.12, 2, '#6c9282', 0.08, 0.6); }, 0.06);
    const roof = plain(0x8b857a, 0.95), gilt = plain(0xc8b27a, 0.5);
    const lantern = facade(1.2, 5.5, 32, R => { R(0, 0, 1.2, 5.5, '#ddd5c0'); R(0.3, 0.6, 0.9, 4.2, '#2b3036', 1, 0.1); R(0.45, 4.2, 0.75, 4.8, '#2b3036', 1, 0.1); }, 0.05);
    const T = { bay:BAY, vz:4 * FL, v0:112 };

    // The base: the lot, 28 storeys of wall under the copper roof (floors 29-30)
    const lot = [[-44.02, -21.62], [14.67, -21.78], [14.63, 22.22], [-44.05, 22.38], [-44.04, 6.42], [-15.22, 6.35], [-15.21, -5.55], [-44.03, -5.47]];
    k.add(walls(lot, 0, 112, { bay:BAY, vz:112 }), base);
    const top = inset(lot, 3.2);
    k.add(slope(lot, top, 112, 121, { bay:2, vz:2 }), copper);
    k.add(cap(top, 121, 1), roof);

    // The tower: stages to the 45th and 50th floors, chamfered where the turrets stand, then the octagon
    const s1 = octagon(14.75, 3.4), s2 = octagon(12.1, 3.5), s3 = octagon(10.05, 5.9);
    k.add(walls(s1, 112, 170, T), tower); k.add(cap(s1, 170, 1), roof);
    k.add(walls(s2, 170, 194, T), tower); k.add(cap(s2, 194, 1), roof);
    k.add(walls(s3, 194, 203, T), tower);
    const s4 = octagon(3.4, 1.4);
    k.add(slope(s3, s4, 203, 225, { bay:2, vz:2 }), copper);
    k.add(walls(s4, 225, 230.5, { bay:1.2, vz:5.5, v0:225 }), lantern);
    k.add(slope(s4, s4.map(() => [0, 0]), 230.5, 237, { bay:2, vz:2 }), copper);
    k.add(frustum(0.35, 0.05, 237, 241.4, 6), gilt);
    // dormers on the four faces of the pyramid
    for(let q = 0; q < 4; q++){
      const a = q * Math.PI / 2, c = Math.cos(a), s = Math.sin(a), ring = [[6.6, -1.1], [9.4, -1.1], [9.4, 1.1], [6.6, 1.1]].map(([x, y]) => [x * c - y * s, x * s + y * c]);
      k.add(walls(ring, 205, 210, { bay:1.2, vz:5.5, v0:204 }), lantern);
      k.add(slope(ring, [[7.4, 0], [9.4, 0], [9.4, 0], [7.4, 0]].map(([x, y]) => [x * c - y * s, x * s + y * c]), 210, 212), copper);
    }
    // turrets: at the chamfered corners from the base roof to the 45th floor, and four tourelles at the 50th
    for(const [sa, sb] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]){
      const t1 = octagon(1.6, 0.5, sa * 12.85, sb * 12.85), t2 = octagon(2.5, 0.75, sa * 8.6, sb * 8.8);
      k.add(walls(t1, 112, 172, T), tower);
      k.add(slope(t1, t1.map(() => [sa * 12.85, sb * 12.85]), 172, 176.5), copper);
      k.add(walls(t2, 194, 208, T), tower);
      k.add(slope(t2, t2.map(() => [sa * 8.6, sb * 8.8]), 208, 216), copper);
    }

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

/* ---------------------------------------------------------------- facades (metres, y up from the tile's foot) */
const CREAM = '#e6dfcc', LIME = '#dcd5c3', WIN = '#2c3138', SPAN = '#8a9299';
function bay(R, z, h, rand){
  const blind = rand() < 0.18;
  R(0.75, z + 1.1, BAY - 0.45, z + h - 0.35, blind ? '#5f5c56' : WIN, blind ? 0.3 : 1, blind ? 0.6 : 0.1);
  R(0.75, z + 0.15, BAY - 0.45, z + 1.1, SPAN);
  R(1.38, z + 1.1, 1.48, z + h - 0.35, '#cfc6b1');                            // mullion
}
function paintBase(R, A){
  const rand = rng(11);
  R(0, 0, BAY, 112, CREAM);
  R(0, 0, BAY, 20, LIME);
  A(0.35, 0.3, BAY - 0.15, 14.5, WIN, 1, 0.1);                                 // three-storey bays
  R(0.35, 15.5, BAY - 0.15, 19.2, WIN, 1, 0.1);                                // their attic storey
  for(let f = 5; f < 28; f++) bay(R, (f - 1) * FL, FL, rand);
  for(const f of [4, 9, 14, 19, 24]) R(0, f * FL - 0.2, BAY, f * FL + 0.45, '#cfc5ae');   // belt courses
  R(0, 26 * FL, BAY, 28 * FL, '#d6cdb7');                                      // the 27th-floor canopy of ogee arches
  A(0.3, 26 * FL + 0.4, BAY - 0.1, 28 * FL - 0.6, '#3d434a', 0.6, 0.3);
  R(0, 28 * FL - 0.4, BAY, 28 * FL, '#bfb59f');
}
function paintTower(R){
  const rand = rng(5);
  R(0, 0, BAY, 4 * FL, CREAM);
  for(let f = 0; f < 4; f++) bay(R, f * FL, FL, rand);
  R(0, 0, 0.55, 4 * FL, '#e8e1cf');                                            // the pier, lit edge
  R(0.45, 0, 0.55, 4 * FL, '#c9bfaa');
}
