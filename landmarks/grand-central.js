/* Grand Central Terminal (Reed & Stem, Warren & Wetmore, 1913), 89 East 42nd Street: the head house.

   Sources: NYC Building Footprints (BIN 1035381, roof 150 ft / 45.8 m to the top of the sculpture);
   published descriptions and photos for the rest: the 42nd Street front of three great arched windows
   between paired columns, a granite base, Bedford limestone above, an attic over the cornice and in its
   middle Jules Coutan's Glory of Commerce group around the 13 ft Tiffany clock; behind it the Main
   Concourse (275 x 120 ft, 125 ft high) running east-west under a low roof, with three arched windows
   at each end over Vanderbilt Avenue and the east side; lower office wings around it. Heights other
   than the roof and the concourse are fitted by eye from photos.

   Plan coordinates: metres on the Manhattan grid from the anchor, a along 42nd Street (east-south-east),
   b up Park Avenue (north-north-east); the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, slope, rect, box, rng } from './chrysler.js';

const GRID = 29.0 * Math.PI / 180;
const LIME = '#d9d0bd', GRANITE = '#b9b2a6', WIN = '#2d3238';

export default {
  name: 'Grand Central Terminal',
  lng: -73.97722, lat: 40.75272,
  hide: { bins: ['1035381'] },
  build(){
    const k = kit();
    const wall = facade(3.2, 16, 12, paintWall, 0.05), front = facade(85.8, 37, 10, paintFront, 0.06);
    const ends = facade(36, 37, 10, R => paintEnds(R, 36), 0.06), attic = facade(3.2, 6, 12, paintAttic, 0.05);
    const roof = plain(0x6b6863, 0.95), skylight = facade(2, 2, 8, R => { R(0, 0, 2, 2, '#4d5357', 0.6, 0.3); R(0, 0, 0.2, 2, '#77746e'); }, 0.1);
    const stone = plain(0xd5ccb8, 0.85), clock = facade(14, 10, 24, paintClock, 0.05);
    const blk = (ring, z0, z1, mat = wall, o = { bay:3.2, vz:16 }) => { k.add(walls(ring, z0, z1, o), mat); k.add(cap(ring, z1, 1), roof); };

    // the lot: office wings round the concourse, about 24 m
    const lot = [[-44.40, -43.40], [41.41, -43.86], [41.45, -23.53], [43.84, -23.55], [43.99, 43.17], [-47.31, 43.67], [-47.45, -23.34], [-44.35, -23.36]];
    k.add(walls([...lot.slice(1), lot[0]], 0, 24, { bay:3.2, vz:16, open:true }), wall);   // the 42nd Street side is the front below
    k.add(cap(lot, 24, 1), roof);
    // 42nd Street pavilion: three arched windows, cornice at 31 m, attic to 36.5 m
    const pav = [[-44.40, -43.40], [41.41, -43.86], [41.42, -30], [-44.38, -29.6]];
    k.add(walls([pav[0], pav[1]], 0, 37, { fit:true, vz:37, open:true }), front);
    k.add(walls([pav[1], pav[2], pav[3], pav[0]], 24, 31, { bay:3.2, vz:16, open:true }), wall);
    k.add(cap(pav, 31, 1), roof);
    const att = [[-41.9, -43.0], [38.9, -43.4], [38.9, -32], [-41.9, -31.6]];
    k.add(walls([att[1], att[2], att[3], att[0]], 31, 36.5, { bay:3.2, vz:6, v0:31, open:true }), attic);
    k.add(cap(att, 36.5, 1), roof);
    k.add(box(-1.5, -43.25, 36.5, 15, 1.2, 4.5), stone);                           // the sculpture group and the clock
    k.add(walls([[-9, -43.95], [6, -44.05]], 36.5, 46.5, { fit:true, vz:10, v0:36.5, open:true }), clock);
    k.add(box(-1.5, -43.2, 41, 9, 1.5, 5.8), stone);

    // the Main Concourse: 84 x 37 m, 38 m to the eaves, a low roof with a skylit ridge
    const con = rect(-42, -12.5, 42, 24.5);
    k.add(walls([con[1], con[2]], 24, 38, { fit:true, vz:37, v0:0, open:true }), ends);
    k.add(walls([con[3], con[0]], 24, 38, { fit:true, vz:37, v0:0, open:true }), ends);
    k.add(walls([con[0], con[1]], 24, 38, { bay:3.2, vz:16, open:true }), wall);
    k.add(walls([con[2], con[3]], 24, 38, { bay:3.2, vz:16, open:true }), wall);
    k.add(slope(con, [[-36, 6], [36, 6], [36, 6.01], [-36, 6.01]], 38, 44.5, { bay:2, vz:2 }), roof);
    k.add(slope(rect(-30, 3, 30, 9), rect(-29, 5.6, 29, 6.4), 44.3, 45.3, { bay:2, vz:2 }), skylight);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

/* ---------------------------------------------------------------- facades */
function paintWall(R){
  const rand = rng(42);
  R(0, 0, 3.2, 16, LIME);
  R(0, 0, 3.2, 6, GRANITE);
  R(0.8, 1.0, 2.4, 5.2, WIN, 1, 0.1);
  for(let f = 0; f < 3; f++){ const z = 7.5 + f * 2.8, b = rand() < 0.2; R(0.95, z, 2.25, z + 1.9, b ? '#66625b' : WIN, b ? 0.3 : 1, b ? 0.6 : 0.1); }
  R(0, 6.0, 3.2, 6.4, '#cbc2ae');
}
function paintAttic(R){
  R(0, 0, 3.2, 6, LIME);
  R(1.0, 1.2, 2.2, 3.4, WIN, 1, 0.1);
  R(0, 5.3, 3.2, 6, '#c9c0ac');
}
// The 42nd Street front, 85.8 m wide: corner bays, then the three arches between paired columns.
function paintFront(R, A){
  const W = 85.8, mid = W / 2;
  R(0, 0, W, 37, LIME);
  R(0, 0, W, 6.5, GRANITE);
  for(const x of [3, 8, W - 11, W - 6]){ R(x, 1, x + 2.6, 5.4, WIN, 1, 0.1); for(let z = 8; z < 28; z += 4) R(x + 0.4, z, x + 2.2, z + 2.4, WIN, 1, 0.1); }
  for(const c of [mid - 19, mid, mid + 19]){
    A(c - 5.3, 1.0, c + 5.3, 27.5, '#a8a08f');                                    // the arch's reveal
    A(c - 4.8, 1.0, c + 4.8, 27.0, '#2b3036', 1, 0.1);
    for(let x = c - 4.8; x < c + 4.8; x += 1.6) R(x, 6, x + 0.15, 26, '#7d796f');  // iron mullions
    for(let z = 6; z < 26; z += 2.2) R(c - 4.8, z, c + 4.8, z + 0.15, '#7d796f');
    R(c - 4.8, 0, c + 4.8, 6.0, '#3b3a37');                                       // doors
  }
  for(const c of [mid - 28.5, mid - 9.5, mid + 9.5, mid + 28.5]) for(const dx of [-2.2, 1.0]) {   // paired columns
    R(c + dx, 6.5, c + dx + 1.2, 28, '#e1d9c7'); R(c + dx + 1.0, 6.5, c + dx + 1.2, 28, '#bdb49f');
  }
  R(0, 28, W, 31, '#cfc6b2'); R(0, 30.6, W, 31, '#b5ac98');                       // entablature and cornice
  R(0, 31, W, 37, LIME);
  for(let x = 4; x < W - 4; x += 3.2) R(x, 32.3, x + 1.2, 34.5, WIN, 1, 0.1);      // attic windows
}
// The concourse's end walls: three arched windows over the side wings' roofs.
function paintEnds(R, W){
  const rand = rng(9);
  R(0, 0, W, 37, LIME);
  for(const c of [W / 2 - 11, W / 2, W / 2 + 11]){
    A2(R, c, rand);
  }
  R(0, 35.5, W, 37, '#c9c0ac');
}
function A2(R, c, rand){
  R(c - 4.4, 25, c + 4.4, 34.5, '#a8a08f');
  R(c - 4.0, 25.2, c + 4.0, 34.2, '#2b3036', 1, 0.1);
  for(let x = c - 4.0; x < c + 4.0; x += 1.35) R(x, 25.2, x + 0.12, 34.2, '#7d796f');
}
function paintClock(R, A, P){
  R(0, 0, 14, 10, '#d4cbb7', 0, 0.85);
  P([[0, 0], [14, 0], [11, 6], [7, 10], [3, 6]], '#cbc1ac');                     // Mercury, Hercules and Minerva, roughly
  P([[5.6, 0.4], [8.4, 0.4], [8.4, 3.2], [5.6, 3.2]], '#c8ad6c', 0.3, 0.4);      // the clock
  P([[6.2, 1.0], [7.8, 1.0], [7.8, 2.6], [6.2, 2.6]], '#e9e3cf', 0.2, 0.4);
}
