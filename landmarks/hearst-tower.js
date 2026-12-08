/* Hearst Tower (Norman Foster, 2006) on the Hearst Magazine Building (Joseph Urban, 1928), 300 West
   57th Street at Eighth Avenue.

   Sources: NYC Building Footprints (BIN 1025451: the 1928 base filling the lot); the OpenStreetMap
   building parts for the 30 m base and the tower's footprint within it; published figures: 597 ft
   (182 m), 46 storeys, a 160 x 120 ft tower on a steel diagrid of four-storey triangles whose corners
   fold back in "bird's mouth" notches, rising out of the hollowed-out six-storey Art Deco base of cast
   stone, pylons and allegorical figures, with a glass roof over the atrium between them.

   Plan coordinates: metres on the Manhattan grid from the anchor, a along 56th/57th Street (east-south-
   east, toward Eighth Avenue), b up the avenue; the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rect, octagon } from './chrysler.js';

const GRID = 29.0 * Math.PI / 180;
const MOD = 13.2, W = 6.1;              // one diagrid triangle: four storeys of 3.3 m, a bay of 20 ft

export default {
  name: 'Hearst Tower',
  lng: -73.9835846, lat: 40.7665327,
  hide: { bins: ['1025451'] },
  build(){
    const k = kit();
    const grid = facade(W, MOD, 24, paintDiagrid, 0.1), notch = facade(W, MOD, 24, paintNotch, 0.1);
    const base = facade(6, 30, 14, paintBase, 0.06), roof = plain(0x8a8a86, 0.9);
    const atrium = facade(4, 4, 8, R => { R(0, 0, 4, 4, '#4a5d68', 0.9, 0.1); R(0, 0, 4, 0.12, '#b9bdc0'); R(0, 0, 0.12, 4, '#b9bdc0'); }, 0.15);

    const lot = [[-34.41, -28.30], [-15.48, -28.36], [-0.51, -28.41], [-0.51, -27.01], [21.31, -27.08], [24.82, -23.78], [24.81, 27.74],
                 [24.34, 28.33], [21.29, 32.20], [-14.02, 32.31], [-34.43, 32.37]];
    k.add(walls(lot, 0, 30, { bay:6, vz:30, snap:true }), base);
    k.add(cap(lot, 30, 1), roof);
    k.add(cap(rect(-32, -26, 22.5, 29.8), 30.05, 1), atrium);                  // glass roof over the atrium

    // the tower: a 48.8 x 36.6 m box whose corners fold back; faces in whole diagrid bays
    const [a0, a1, b0, b1, c] = [-30.4, 18.4, -16.7, 19.9, 3.05];
    const body = octagon(24.4, c, (a0 + a1) / 2, (b0 + b1) / 2, 18.3);
    for(let i = 0; i < 8; i++){
      const p = body[i], q = body[(i + 1) % 8];
      k.add(walls([p, q], 30, 182, { bay:W, vz:MOD, v0:30 - MOD / 2, snap:true, open:true }), i % 2 ? grid : notch);
    }
    k.add(cap(body, 182, 1), roof);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

// One diagrid bay: blue-grey glass on a storey grid, crossed by the silver diagonals of the triangles.
function paintDiagrid(R, A, P){
  R(0, 0, W, MOD, '#3f5868', 1, 0.08);
  for(let y = 0; y < MOD; y += 3.3) R(0, y, W, y + 0.3, '#8c969c', 0.3, 0.3);
  for(let x = 0; x < W; x += 1.525) R(x, 0, x + 0.08, MOD, '#7e888e', 0.3, 0.3);
  const d = 0.75;
  P([[0, 0], [d, 0], [W, MOD - 0.0001], [W - d, MOD]], '#c9cdd0', 0.35, 0.3);
  P([[W - d, 0], [W, 0], [d, MOD], [0, MOD - 0.0001]], '#c9cdd0', 0.35, 0.3);
  R(0, 0, W, 0.5, '#c9cdd0', 0.35, 0.3); R(0, MOD - 0.5, W, MOD, '#c9cdd0', 0.35, 0.3);
}
// The folded corners: darker, set back, with the diagonals crossing them as chevrons.
function paintNotch(R, A, P){
  R(0, 0, W, MOD, '#2e4250', 1, 0.08);
  for(let y = 0; y < MOD; y += 3.3) R(0, y, W, y + 0.3, '#7d878d', 0.3, 0.3);
  P([[0, 0], [0.8, 0], [W / 2 + 0.4, MOD / 2], [W / 2 - 0.4, MOD / 2]], '#b9bec1', 0.35, 0.3);
  P([[W - 0.8, 0], [W, 0], [W / 2 + 0.4, MOD / 2], [W / 2 - 0.4, MOD / 2]], '#b9bec1', 0.35, 0.3);
}
// The 1928 base: cast-stone pylons, three tall storeys of windows over the shopfronts, a parapet with figures.
function paintBase(R){
  R(0, 0, 6, 30, '#cbb998');
  R(0, 0, 6, 0.8, '#a99a7e');
  R(1.2, 0.8, 4.8, 6.0, '#2b3137', 1, 0.1);
  for(const [y0, y1] of [[7.5, 11], [12, 15.5], [16.5, 20]]) R(1.6, y0, 4.4, y1, '#2c3238', 1, 0.1);
  R(1.6, 11, 4.4, 12, '#b3a383'); R(1.6, 15.5, 4.4, 16.5, '#b3a383');
  R(0, 21, 6, 22, '#bcab8b');
  R(0.2, 22.5, 1.2, 28, '#d8c8a8'); R(0.45, 27, 0.95, 28.6, '#bfae8e');     // pylon with a figure
  R(2.0, 23.5, 4.0, 26.5, '#2c3238', 1, 0.1);
  R(0, 29.2, 6, 30, '#b8a789');
}
