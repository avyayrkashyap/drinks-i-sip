/* Seagram Building (Ludwig Mies van der Rohe with Philip Johnson, 1958), 375 Park Avenue.

   Sources: NYC Building Footprints (BIN 1036465: slab, spine and bustle in one outline; the plaza on
   Park Avenue lies outside it); the OpenStreetMap building parts for the heights of the slab (161.7 m
   to the top of the mechanical floors; 515 ft / 157 m to the roof is the published figure), the bustle
   (40 m) and the low Four Seasons wing (20 m). The slab is five bays of 27'9" along Park Avenue by
   three deep, with a one-bay spine three bays wide behind it rising the full height.
   Facade: bronze I-beam mullions at 4'7" over bronze-tinted glass and bronze spandrels, so the tower
   reads dark brown; the ground floor is a recessed glass lobby behind the columns, and the top storeys
   carry bronze louvres.

   Plan coordinates: metres on the Manhattan grid from the anchor, a along 52nd/53rd Street (east-south-
   east, away from Park Avenue), b up the avenue; the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rect, rng } from './chrysler.js';

const GRID = 28.6 * Math.PI / 180;
const FL = 3.9, MUL = 1.41;

export default {
  name: 'Seagram Building',
  lng: -73.9719854, lat: 40.7584046,
  hide: { bins: ['1036465'] },
  build(){
    const k = kit();
    const bronze = facade(MUL, 4 * FL, 32, paintBronze, 0.07), louvre = facade(MUL, 8, 32, paintLouvre, 0.03);
    const lobby = facade(MUL * 2, 7.6, 24, paintLobby, 0.08), roof = plain(0x5c5852, 0.95), granite = plain(0x8d8678, 0.8);
    const T = { bay:MUL, vz:4 * FL };
    const tower = (ring, z1) => {
      k.add(walls(ring, 0, 7.6, { bay:MUL * 2, vz:7.6 }), lobby);
      k.add(walls(ring, 7.6, z1 - 8, T), bronze);
      k.add(walls(ring, z1 - 8, z1, { bay:MUL, vz:8, v0:z1 - 8 }), louvre);
      k.add(cap(ring, z1, 1), roof);
    };
    tower(rect(-31.1, -22.95, -4.55, 20.66), 157.0);                // the slab
    tower(rect(-4.55, -14.69, 3.84, 12.11), 161.7);                 // the spine
    const bustle = [[3.84, -31.86], [29.19, -31.88], [29.13, 28.62], [3.82, 28.67]];
    k.add(walls(bustle, 0, 20, T), bronze); k.add(cap(bustle, 20, 1), roof);
    const upper = rect(3.84, -9.1, 29.1, 17.3);
    k.add(walls(upper, 20, 40, T), bronze); k.add(cap(upper, 40, 1), roof);
    for(const [a, b] of [[[-4.55, -22.95], [-4.55, -14.69]], [[-4.55, 12.11], [-4.55, 20.66]]])     // low links slab to bustle
      k.add(cap([[a[0], a[1]], [3.84, a[1]], [3.84, b[1]], [b[0], b[1]]], 20, 1), granite);
    for(const r of [rect(-4.55, -22.95, 3.84, -14.69), rect(-4.55, 12.11, 3.84, 20.66)]) k.add(walls(r, 0, 20, T), bronze);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

function paintBronze(R){
  const rand = rng(375);
  R(0, 0, MUL, 4 * FL, '#3a2f25', 0.15, 0.45);
  for(let f = 0; f < 4; f++){
    const z = f * FL, b = rand() < 0.3;
    R(0.1, z + 0.95, MUL - 0.1, z + FL - 0.05, b ? '#6b5e4c' : '#2b2622', b ? 0.4 : 1, b ? 0.5 : 0.08);   // bronze-tinted glass, blinds
    R(0.1, z + 0.08, MUL - 0.1, z + 0.95, '#31281f', 0.3, 0.35);                                         // spandrel
  }
  R(0, 0, 0.12, 4 * FL, '#715c44', 0.2, 0.4);                                                             // the I-beam mullion
}
function paintLouvre(R){
  R(0, 0, MUL, 8, '#3d3227', 0.15, 0.45);
  for(let y = 0.3; y < 7.8; y += 0.3) R(0.1, y, MUL - 0.1, y + 0.14, '#28211b');
}
function paintLobby(R){
  R(0, 0, MUL * 2, 7.6, '#3a2f25', 0.15, 0.45);
  R(0.1, 0.0, MUL * 2 - 0.1, 7.3, '#1e2226', 1, 0.08);
  R(MUL - 0.05, 0, MUL + 0.05, 7.3, '#4d4033');
}
