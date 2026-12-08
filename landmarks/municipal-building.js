/* Manhattan Municipal Building, David N. Dinkins Municipal Building (McKim, Mead & White, 1914),
   1 Centre Street.

   Sources: NYC Building Footprints (BIN 1001394, roof 552 ft / 168 m); the OpenStreetMap building
   parts (registered to that footprint) for the massing: the 25-storey U-shaped block (107 m) wrapped
   round a court that opens to the north-west behind a 25 m colonnade screen, copper pyramid roofs on
   the wing ends, the tower stages at 107-123 and 123-149 m, four corner tempietti with pyramid caps,
   the colonnaded drum to 165 m, its lantern and roof to 177 m, and Adolph Weinman's gilded Civic Fame
   to 183 m (published: 580 ft to the top of the statue). Facade: pale granite and glazed terracotta,
   a Corinthian colonnade at the base, regular windows above, columns round the drum.

   Plan coordinates: metres east and north of the anchor (the parts are given in true directions). */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, slope, frustum, circle } from './chrysler.js';

const FL = 3.9, STONE = '#e3ddca';

export default {
  name: 'Municipal Building',
  lng: -74.00410, lat: 40.71296,
  hide: { bins: ['1001394'] },
  build(){
    const k = kit();
    const wall = facade(2.7, 4 * FL, 18, paintWall, 0.05), base = facade(5, 25, 12, paintBase, 0.05);
    const drum = facade(2.2, 15.8, 18, paintDrum, 0.05), roof = plain(0x9d9686, 0.9), copper = plain(0x7da08e, 0.6), gold = plain(0xc9a24a, 0.4, 0.3);
    const W = { bay:2.7, vz:4 * FL, v0:25 };
    const blk = (ring, z0, z1, mat = wall, o = W, top = roof) => { k.add(walls(ccw(ring), z0, z1, o), mat); k.add(cap(ring, z1, 1), top); };

    const main = [[52.49, -24.4], [53.58, -25.17], [57.73, -19.64], [62.14, -13.31], [66.22, -7.32], [70.35, -1.51], [69.4, -0.85], [76.73, 9.51],
                  [75.45, 10.42], [72.15, 47.83], [72.85, 48.8], [51.08, 64.5], [35.19, 42.4], [37.52, 40.73], [43.53, 36.43], [43.87, 26.17],
                  [33.68, 12.06], [30.67, 8.08], [28.04, 4.04], [25.25, 0.06], [15.79, -12.9], [6.01, -16.31], [-0.17, -11.87], [-2.49, -10.21],
                  [-18.44, -32.27], [3.83, -48.42], [4.79, -47.11], [44.0, -33.38], [45.41, -34.39]];
    k.add(walls(ccw(main), 0, 25, { bay:5, vz:25 }), base);
    blk(main, 25, 107);
    const screen = [[35.19, 42.4], [37.52, 40.73], [22.12, 19.25], [16.59, 11.51], [-0.17, -11.87], [-2.49, -10.21], [10.77, 8.3], [19.69, 20.76]];
    blk(screen, 0, 25, base, { bay:5, vz:25 });
    for(const r of [[[14.56, -26.54], [-1.2, -15.34], [-12.86, -31.76], [2.9, -42.95]], [[67.59, 48.45], [51.83, 59.63], [40.17, 43.23], [55.93, 32.03]]]){
      const c = r.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]);
      k.add(slope(ccw(r), ccw(r).map(() => c), 107, 113), copper);
    }

    // the tower
    blk([[59.82, 4.0], [53.59, 7.63], [53.25, 7.11], [43.63, 13.06], [43.92, 13.59], [37.71, 17.31], [33.68, 11.23], [34.06, 11.01], [27.02, 1.47],
         [26.74, 1.66], [22.4, -4.3], [28.21, -7.88], [28.61, -7.36], [37.96, -13.0], [37.63, -13.59], [44.25, -17.73], [48.61, -11.55],
         [48.02, -11.1], [54.57, -1.83], [55.38, -2.28]], 107, 123);
    blk([[39.66, -10.06], [45.26, -9.03], [45.03, -7.8], [47.14, -6.29], [48.62, -4.2], [49.18, -2.74], [49.45, -1.14], [51.34, -0.73], [50.16, 4.9],
         [47.87, 4.42], [46.51, 5.88], [45.39, 6.68], [43.87, 7.37], [42.18, 7.75], [41.83, 9.61], [36.22, 8.57], [36.62, 6.45], [34.72, 4.79],
         [33.62, 3.05], [33.0, 1.3], [30.26, 0.72], [31.44, -4.9], [33.8, -4.41], [34.81, -5.9], [36.14, -7.15], [37.86, -8.15], [39.38, -8.55]], 123, 149);
    for(const [x, y] of [[39.0, 12.4], [27.25, -3.3], [54.5, 3.0], [43.5, -13.3]]){              // corner tempietti
      const r = circle(3.2, 8, x, y, Math.PI / 8);
      blk(r, 123, 135, drum, { bay:2.2, vz:15.8, v0:123 });
      k.add(slope(r, r.map(() => [x, y]), 135, 144), roof);
    }
    const C = [41.2, -0.5];
    k.add(walls(circle(6.7, 18, ...C), 149, 164.8, { bay:2.2, vz:15.8, v0:149 }), drum);
    k.add(cap(circle(7.2, 18, ...C), 164.8, 1), roof);
    k.add(frustum(4.6, 0.6, 164.8, 176.8, 18, ...C), roof);
    k.add(frustum(0.6, 0.3, 176.8, 179.5, 6, ...C), gold);                                       // Civic Fame
    k.add(frustum(0.9, 0.2, 179.5, 182.8, 6, ...C), gold);
    return k.group();
  }
};
const ccw = r => { let a = 0; r.forEach(([x, y], i) => { const [x2, y2] = r[(i + 1) % r.length]; a += x * y2 - x2 * y; }); return a < 0 ? r.slice().reverse() : r; };

function paintWall(R){
  R(0, 0, 2.7, 4 * FL, STONE);
  for(let f = 0; f < 4; f++) R(0.7, f * FL + 0.9, 2.0, f * FL + FL - 0.4, '#2c3136', 1, 0.1);
  R(0, 0, 0.25, 4 * FL, '#d6cfba');
}
function paintBase(R, A){                     // the Corinthian colonnade and the arches behind it
  R(0, 0, 5, 25, STONE);
  A(1.2, 0, 3.8, 14, '#3a3c3d', 0.4, 0.3);
  R(0.1, 0, 1.0, 17, '#efeadb'); R(4.0, 0, 4.9, 17, '#efeadb');
  R(0, 17, 5, 19.5, '#d3ccb8');
  R(1.5, 20.5, 3.5, 23.5, '#2c3136', 1, 0.1);
}
function paintDrum(R){
  R(0, 0, 2.2, 15.8, '#3a3d3f', 0.3, 0.3);
  R(0, 0, 0.9, 15.8, '#ece6d4');
  R(0, 0, 2.2, 1.2, STONE); R(0, 14.2, 2.2, 15.8, STONE);
}
