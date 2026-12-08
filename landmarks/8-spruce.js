/* 8 Spruce Street, New York by Gehry (Frank Gehry, 2011), formerly the Beekman Tower.

   Sources: NYC Building Footprints (BIN 1087485, the lot between Spruce, Gold and William Streets);
   the OpenStreetMap building parts for the tower's plan, the strips by which its east and west faces
   step back at 90, 140 and 180 m, and the five-storey school podium (26-37 m); published height 870 ft
   (265 m), 76 storeys. Facade: stainless-steel panels folded into ripples that wander across the
   east, west and north faces, painted here as soft vertical folds of light and shade, with the window
   bands behind; the south face is flat. The podium is red-brown brick.

   Plan coordinates: metres from the anchor on the Manhattan grid frame (a east-south-east, b north-
   north-east) as the OSM parts give them; the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rng } from './chrysler.js';

const GRID = 29.0 * Math.PI / 180;
const FL = 3.3;

export default {
  name: '8 Spruce Street',
  lng: -74.00559, lat: 40.71104,
  hide: { bins: ['1087485'] },
  build(){
    const k = kit();
    const steel = facade(14, 6 * FL, 16, paintRipple, 0.25), flat = facade(3, 4 * FL, 20, paintFlat, 0.2);
    const brick = facade(3, 10, 14, paintBrick, 0.05), roof = plain(0x8d8b86, 0.9);
    const blk = (ring, z0, z1, mat, o) => { k.add(walls(ring, z0, z1, o), mat); k.add(cap(ring, z1, 1), roof); };
    const S = { bay:14, vz:6 * FL, v0:0 };

    const lot = [[-6.69, 22.01], [-8.57, 17.87], [-13.31, 7.41], [-16.5, 0.36], [-18.94, -5.14], [-21.77, -11.97], [-24.69, -18.99], [-28.58, -28.38],
                 [-21.47, -31.39], [27.65, -51.51], [28.47, -44.41], [29.68, -33.7], [30.98, -22.09], [32.2, -11.29], [33.59, 1.08], [34.22, 6.28], [-0.88, 19.61]];
    blk(ccw(lot), 0, 26, brick, { bay:3, vz:10 });
    blk(ccw([[21.83, -21.51], [29.53, -1.03], [19.1, 2.95], [11.07, -17.23]]), 26, 37, brick, { bay:3, vz:10 });

    // the tower and its setback strips; the south face (along Spruce Street) is the flat one
    const main = ccw([[-14.26, -5.57], [-21.82, -24.58], [12.59, -38.27], [19.61, -20.63], [11.07, -17.23], [19.1, 2.95], [2.02, 9.75], [-5.47, -9.07]]);
    main.forEach((p, i) => {
      const q = main[(i + 1) % main.length];
      k.add(walls([p, q], 26, 265, i === 1 ? { bay:3, vz:4 * FL, open:true } : { ...S, open:true }), i === 1 ? flat : steel);
    });
    k.add(cap(main.slice().reverse(), 265, 1), roof);
    for(const [ring, z1] of [
      [[[-14.26, -5.57], [-21.82, -24.58], [-23.73, -23.82], [-16.17, -4.81]], 140], [[[-16.17, -4.81], [-18.13, -4.03], [-25.7, -23.04], [-23.73, -23.82]], 90],
      [[[12.59, -38.27], [15.84, -39.56], [22.86, -21.92], [21.83, -21.51], [19.61, -20.63]], 180], [[[18.54, -40.63], [15.84, -39.56], [22.86, -21.92], [25.56, -23.0]], 140],
      [[[23.01, -42.42], [18.54, -40.63], [25.56, -23.0], [30.03, -24.78]], 90],
      [[[19.1, 2.95], [2.02, 9.75], [2.8, 11.72], [19.88, 4.93]], 180], [[[19.88, 4.93], [20.44, 6.33], [3.36, 13.12], [2.8, 11.72]], 140]])
      blk(ccw(ring), 26, z1, steel, S);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};
const ccw = r => { let a = 0; r.forEach(([x, y], i) => { const [x2, y2] = r[(i + 1) % r.length]; a += x * y2 - x2 * y; }); return a < 0 ? r.slice().reverse() : r; };

// Six storeys of rippled stainless steel: folds drawn as vertical bands of light and shade that drift
// from storey to storey, window strips across them.
function paintRipple(R){
  const rand = rng(8), W = 14;
  R(0, 0, W, 6 * FL, '#b9bcbe', 0.55, 0.25);
  for(let f = 0; f < 6; f++){
    const z = f * FL;
    R(0, z + 1.15, W, z + FL - 0.35, '#46525c', 0.9, 0.1);                 // the glass behind the folds
    for(let x = 0; x < W; x += 1.5) R(x, z + 1.15, x + 0.08, z + FL - 0.35, '#9aa0a4', 0.4, 0.3);
    if(rand() < 0.4){ const x = rand() * (W - 2); R(x, z + 1.15, x + 1.5, z + FL - 0.35, '#7a8186', 0.5, 0.2); }
  }
  // the folds: bands of light and shade over everything, drifting sideways as they rise
  for(let y = 0; y < 6 * FL; y += 0.55) for(let x = 0; x < W; x += 0.35){
    const t = Math.sin((x + 1.2 * Math.sin(y / (6 * FL) * 2 * Math.PI)) / W * 4 * Math.PI) * 0.5 + 0.5;
    R(x, y, x + 0.35, y + 0.55, t > 0.5 ? `rgba(235,238,240,${(t - 0.5) * 0.7})` : `rgba(40,45,50,${(0.5 - t) * 0.7})`, 0.6, 0.2);
  }
}
function paintFlat(R){
  R(0, 0, 3, 4 * FL, '#bfc2c4', 0.5, 0.25);
  for(let f = 0; f < 4; f++) R(0.1, f * FL + 1.0, 2.9, f * FL + FL - 0.3, '#384350', 0.9, 0.1);
  R(1.45, 0, 1.55, 4 * FL, '#a9adb0', 0.4, 0.3);
}
function paintBrick(R){
  R(0, 0, 3, 10, '#9c6650');
  R(0.6, 0.8, 2.4, 3.6, '#2b3035', 1, 0.1);
  R(0.7, 5.2, 2.3, 8.4, '#2b3035', 1, 0.1);
}
