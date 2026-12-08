/* MetLife Building, formerly Pan Am (Emery Roth & Sons, Pietro Belluschi, Walter Gropius, 1963),
   200 Park Avenue, astride Park Avenue north of Grand Central.

   Sources: NYC Building Footprints (BIN 1085630, which carries only the 157 ft base height, so the
   city drew it as a low block); the OpenStreetMap building parts for the tower's elongated octagon,
   the 6-storey base filling the lot and the 2-storey setback above it, registered to that lot; published
   figures: 808 ft (246 m), 59 storeys. The tower's long faces each fold into three planes, the middle
   one facing up and down Park Avenue. Facade: precast concrete in a close grid of mullions over dark
   glass, broken by two louvred mechanical bands (fitted by eye from photos) and the crown band
   under the roof.

   Plan coordinates: metres on the Manhattan grid around the tower's centre, a across Park Avenue
   (east-south-east), b up the avenue; the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rng } from './chrysler.js';

const GRID = 29.0 * Math.PI / 180;
const FL = 3.75, BAY = 1.55;

export default {
  name: 'MetLife Building',
  lng: -73.9767221, lat: 40.7534261,     // the middle of the tower
  hide: { bins: ['1085630'] },
  build(){
    const k = kit();
    const tower = facade(BAY, 4 * FL, 24, paintTower, 0.05), base = facade(BAY * 2, 30, 12, paintBase, 0.06);
    const louvre = facade(BAY, 8, 24, paintLouvre, 0.03), roof = plain(0x77746f, 0.95);
    const T = { bay:BAY, vz:4 * FL };

    const lot = [[-45.39, 67.37], [-45.40, -28.38], [-44.42, -28.38], [-44.42, -28.79], [-39.61, -28.80], [-39.61, -45.32], [39.29, -45.57],
                 [39.29, -28.92], [45.29, -28.94], [45.30, 66.96], [44.59, 66.96], [44.59, 67.76], [-44.87, 68.06]];
    k.add(walls(lot, 0, 30, { bay:BAY * 2, vz:30 }), base); k.add(cap(lot, 30, 1), roof);
    const step = [[-32.94, -20.78], [-32.96, -27.54], [30.67, -27.75], [30.69, -21.28], [38.67, -21.31], [38.68, -16.83], [38.8, 16.25],
                  [38.94, 55.21], [-39.21, 55.48], [-39.34, 15.49], [-39.45, -15.78], [-39.47, -20.76]];
    k.add(walls(step, 30, 38, T), tower); k.add(cap(step, 38, 1), roof);

    const oct = [[-45.45, 13.56], [-45.45, -14.2], [-39.45, -15.78], [-19.0, -21.17], [21.66, -21.11], [38.68, -16.83], [45.48, -15.13],
                 [45.45, 14.27], [38.8, 16.25], [23.1, 21.14], [-18.83, 21.16], [-39.34, 15.49]];
    for(const [z0, z1, m] of [[38, 94, tower], [94, 101.5, louvre], [101.5, 230, tower], [230, 238, louvre], [238, 246, tower]])
      k.add(walls(oct, z0, z1, m === louvre ? { bay:BAY, vz:8, v0:z0 } : T), m);
    k.add(cap(oct, 246, 1), roof);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

function paintTower(R){
  const rand = rng(200);
  R(0, 0, BAY, 4 * FL, '#a9a69f');
  for(let f = 0; f < 4; f++){
    const z = f * FL, b = rand() < 0.15;
    R(0.32, z + 1.05, BAY - 0.08, z + FL - 0.05, b ? '#5f5e5a' : '#272c32', b ? 0.3 : 1, b ? 0.6 : 0.1);
    R(0.32, z + 0.1, BAY - 0.08, z + 1.05, '#8f8c85');
  }
  R(0, 0, 0.32, 4 * FL, '#bdbab2');                    // the precast mullion, lit side
}
function paintLouvre(R){
  R(0, 0, BAY, 8, '#86847e');
  for(let y = 0.6; y < 7.4; y += 0.35) R(0.1, y, BAY - 0.1, y + 0.17, '#4d4c49');
  R(0, 0, 0.32, 8, '#a9a69f');
}
function paintBase(R){
  R(0, 0, BAY * 2, 30, '#a6a39b');
  R(0.3, 0.5, BAY * 2 - 0.3, 7.5, '#262b30', 1, 0.1);
  for(let z = 9; z < 29; z += 4.2) R(0.4, z, BAY * 2 - 0.4, z + 2.6, '#2a2f35', 1, 0.1);
}
