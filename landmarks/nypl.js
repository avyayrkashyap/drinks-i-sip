/* New York Public Library, Stephen A. Schwarzman Building (Carrère and Hastings, 1911), Fifth Avenue
   between 40th and 42nd Streets.

   Sources: NYC Building Footprints (BIN 1034194, 125 ft to the top of the roofs); the OpenStreetMap
   building parts for the massing: the main block at 22 m around two light courts (15 m), the Rose Main
   Reading Room range along the Bryant Park side and the central block between the courts, both at 35 m
   under low hipped and gabled roofs, the front wings at 24 m, and the portico projecting onto Fifth
   Avenue. Facade: white Vermont marble; on Fifth Avenue a portico of three arches between paired
   Corinthian columns, tall round-headed windows along the wings over a rusticated base; the Reading
   Room range has its row of great arched windows over the park.

   Plan coordinates: metres on the Manhattan grid from the anchor, a along 41st Street (east-south-east,
   toward Fifth Avenue), b up the avenue; the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, slope, rect, inset, geo } from './chrysler.js';

const GRID = 29.0 * Math.PI / 180;
const MARBLE = '#e4dfd1';

export default {
  name: 'New York Public Library',
  lng: -73.98225, lat: 40.75319,
  hide: { bins: ['1034194'] },
  build(){
    const k = kit();
    const wall = facade(5, 22, 12, paintWall, 0.05), portico = facade(29.4, 22, 12, paintPortico, 0.05);
    const reading = facade(6.1, 13, 14, paintReading, 0.06), plainW = facade(5, 7, 12, R => { R(0, 0, 5, 7, MARBLE); R(0, 6.2, 5, 7, '#d3cdbd'); }, 0.04);
    const roof = plain(0x8b8680, 0.9), flat = plain(0x9c978f, 0.95);

    const lot = [[-41.26, -57.87], [39.74, -58.05], [39.69, -13.21], [39.95, 16.20], [39.83, 60.29], [5.13, 60.37], [5.13, 61.03],
                 [-6.54, 61.06], [-6.54, 60.32], [-41.48, 60.40], [-41.47, 49.43], [-41.82, -36.61], [-41.27, -46.99]];
    const courts = [rect(-10.3, -37.8, 14.0, -14.5), rect(-10.5, 15.9, 13.6, 41.9)];
    k.add(walls(lot, 0, 22, { bay:5, vz:22, snap:true }), wall);
    k.add(capHoles(lot, courts, 22), flat);
    for(const c of courts){ k.add(walls(c.slice().reverse(), 15, 22, { bay:5, vz:7 }), plainW); k.add(cap(c, 15, 1), flat); }
    // the portico on Fifth Avenue
    const por = [[39.69, -13.21], [46.19, -13.23], [46.16, 16.19], [39.95, 16.20]];
    k.add(walls([por[1], por[2]], 0, 22, { fit:true, vz:22, open:true }), portico);
    k.add(walls([por[0], por[1]], 0, 22, { bay:5, vz:22, open:true }), wall);
    k.add(walls([por[2], por[3]], 0, 22, { bay:5, vz:22, open:true }), wall);
    k.add(cap(por, 22, 1), flat);
    // front wings, the Reading Room range and the central block, with their low roofs
    const hip = (r, z0, z1, z2, inn, mat) => { k.add(walls(r, z0, z1, { bay:6.1, vz:13, v0:z0 }), mat); k.add(slope(r, inset(r, inn), z1, z2), roof); k.add(cap(inset(r, inn), z2, 1), roof); };
    hip(rect(26.6, -46.2, 37.9, -19.6), 22, 23, 24.5, 2.5, plainW);
    hip(rect(26.6, 20.7, 37.9, 47.0), 22, 23, 24.5, 2.5, plainW);
    hip(rect(-41.0, -47.9, -10.2, 49.4), 22, 29, 35, 6, reading);
    const cb = rect(-25.4, -14.6, 26.4, 16.1);
    k.add(walls(cb, 22, 29, { bay:6.1, vz:13, v0:22 }), plainW);
    k.add(slope(cb, [[-22, 0.75], [23, 0.75], [23, 0.75], [-22, 0.75]], 29, 35), roof);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

// A flat roof over a CCW ring with rectangular holes.
function capHoles(ring, holes, z){
  const P = [], N = [], U = [], all = ring.concat(...holes);
  for(const t of THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(...p)), holes.map(h => h.map(p => new THREE.Vector2(...p))))){
    let [a, b, c] = t.map(i => all[i]);
    if((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) [b, c] = [c, b];
    for(const p of [a, b, c]){ P.push(p[0], p[1], z); N.push(0, 0, 1); U.push(p[0] / 8, p[1] / 8); }
  }
  return geo(P, N, U);
}

function paintWall(R, A){                     // a 5 m bay: rusticated base, a tall arched window, the attic
  R(0, 0, 5, 22, MARBLE);
  for(let y = 0.6; y < 7; y += 0.75) R(0, y, 5, y + 0.06, '#cfc8b7');
  R(1.6, 1.2, 3.4, 5.2, '#2c3136', 1, 0.1);
  R(0, 7.0, 5, 7.6, '#d6d0c0');
  A(1.3, 8.4, 3.7, 15.8, '#2c3136', 1, 0.1);
  R(0.3, 8, 0.9, 16.5, '#ebe7db'); R(4.1, 8, 4.7, 16.5, '#ebe7db');            // pilasters
  R(0, 16.8, 5, 18.2, '#d3cdbd');                                              // entablature
  R(1.8, 18.8, 3.2, 20.6, '#2c3136', 1, 0.1);
  R(0, 21.4, 5, 22, '#cdc7b6');
}
function paintPortico(R, A){                  // 29.4 m: three arches between paired columns, the attic over them
  R(0, 0, 29.4, 22, MARBLE);
  R(0, 0, 29.4, 2.2, '#d4cebe');                                               // steps
  for(const c of [7.35, 14.7, 22.05]){ A(c - 2.3, 2.2, c + 2.3, 13.5, '#cfc8b7'); A(c - 1.9, 2.2, c + 1.9, 13.0, '#262b30', 1, 0.1); }
  for(const c of [3.2, 11.0, 18.4, 26.2]) for(const dx of [-1.1, 0.4]){ R(c + dx, 2.2, c + dx + 0.8, 15.2, '#efebe0'); R(c + dx + 0.62, 2.2, c + dx + 0.8, 15.2, '#cbc4b2'); }
  R(0, 15.2, 29.4, 17.2, '#d3cdbd');
  for(const c of [3.2, 11.0, 18.4, 26.2]) R(c - 1.4, 17.2, c + 1.6, 20.5, '#ddd7c8');   // statues' plinths
  R(0, 21.3, 29.4, 22, '#cdc7b6');
}
function paintReading(R, A){                  // the Reading Room's great arched windows, 13 m tall
  R(0, 0, 6.1, 13, MARBLE);
  A(1.2, 1.5, 4.9, 11.2, '#2c3136', 1, 0.1);
  R(0, 12.2, 6.1, 13, '#d3cdbd');
}
