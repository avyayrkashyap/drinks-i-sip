/* Trinity Church, Broadway at Wall Street (Richard Upjohn, 1839-46), Perpendicular Gothic in brownstone.

   Sources: NYC Building Footprints (BIN 1001028), the DoITT 2014 3D model's roof levels for it (nave
   ridge, aisles, tower stages, corner pinnacles, spire), LPC LP-0048 and the NHL nomination (nave and
   aisles, a tower projecting from the Broadway front, double-buttressed corners diminishing as they rise,
   four corner pinnacles with flying buttresses to the octagonal spire, clerestory piers ending in
   pinnacles, a two-bay chancel, roof of slight pitch), Wikipedia: spire and cross 281 ft (85.6 m).
   The church is turned round: its tower and entrance face Broadway (east), the chancel Trinity Place.
   Attached on the same footprint: All Saints' Chapel (1913, north), the 1877 chancel extension and
   the Manning Wing (1965, south-west).

   Anchor: the spire's axis. Local X runs along Wall Street's bearing (121.8°) toward Broadway. */
import { gothic, stone, plain, glass } from './st-patricks.js';

// ponytail: Perpendicular tracery, the bronze doors and the churchyard are left out; the Manning Wing is a plain gabled box.
const Z0 = -6;                     // the yard falls ~4 m from Broadway to Trinity Place
const T = 4.7;                     // tower half-size (core)
const NAVE = 6.0, AISLE = 11.9;    // clerestory and aisle half-widths
const WALL = 23.2, RIDGE = 26.7;   // clerestory parapet base, nave ridge
const AW = 13.6;                   // aisle wall top

function build(){
  const k = gothic(), { use, box, prism, xsec, ysec, ngon, pyramid, lancet, panel, pinnacle, spire, beam,
    merlonsX, merlonsY, roofX } = k;
  const E = 0, N = Math.PI / 2, W = Math.PI, S = -Math.PI / 2, sides = [1, -1];

  /* nave and aisles, seven bays from the tower to the chancel */
  use('stone');
  box(-49.3, -5.4, -NAVE, NAVE, Z0, WALL);
  for(const s of sides){
    box(-37.8, -5.4, s > 0 ? NAVE : -AISLE, s > 0 ? AISLE : -NAVE, Z0, AW);
    merlonsX(-37.6, -5.6, s * AISLE, AW, 0.45, 0.6, 0.9, 0.5);                          // panelled parapets
    merlonsX(-49.1, -5.6, s * NAVE, WALL, 0.45, 0.6, 0.9, 0.5);
    box(-37.8, -5.4, s * AISLE - 0.25, s * AISLE + 0.25, AW, AW + 0.3);
  }
  const bays = Array.from({ length:8 }, (_, i) => -37.8 + i * (37.8 - 5.4) / 7);
  for(let i = 0; i < bays.length; i++) for(const s of sides){
    const x = bays[i];
    use('stone');
    box(x - 0.45, x + 0.45, s > 0 ? AISLE : -AISLE - 0.9, s > 0 ? AISLE + 0.9 : -AISLE, Z0, AW + 0.6);
    pinnacle(x, s * (AISLE + 0.3), AW + 0.6, 0.75, 1.6, 3.0);
    pinnacle(x, s * (NAVE + 0.2), WALL - 0.4, 0.8, 3.0, 4.6);                           // clerestory piers
    if(i < bays.length - 1){
      const c = (x + bays[i + 1]) / 2;
      use('glass'); lancet(c, s * AISLE, 3.2, s > 0 ? N : S, 2.6, 7.4);
      lancet(c, s * NAVE, 17.0, s > 0 ? N : S, 2.5, 5.3);
    }
  }
  use('roof');
  roofX(-49.3, -5.4, -NAVE - 0.3, NAVE + 0.3, WALL - 0.2, RIDGE);
  for(const s of sides) xsec([[s * NAVE, 16.6], [s * NAVE, AW - 0.1], [s * (AISLE - 0.3), AW - 0.1], [s * (AISLE - 0.3), AW + 0.2]], -37.8, -5.4);

  /* chancel: two bays at nave height, the panelled east gable (here facing Trinity Place), low vestries */
  use('stone');
  for(const s of sides) box(-49.3, -37.8, s > 0 ? NAVE : -AISLE, s > 0 ? AISLE : -NAVE, Z0, 12.8);
  ysec([[-49.6, WALL - 0.6], [-48.6, WALL - 0.6], [-48.6, RIDGE + 0.9], [-49.6, RIDGE + 0.9]], -NAVE - 0.4, NAVE + 0.4);
  merlonsY(-NAVE, NAVE, -49.1, RIDGE + 0.9, 0.5, 0.6, 0.8, 0.5);
  for(const s of sides) pinnacle(-49.0, s * (NAVE + 0.2), WALL - 0.6, 1.0, 5.4, 3.4);
  use('glass'); lancet(-49.35, 0, 12.6, W, 5.2, 9.6);
  for(const s of sides) lancet(-43.5, s * NAVE, 15.5, s > 0 ? N : S, 2.5, 6);

  /* tower: double-buttressed corners stepping back at each stage, belfry lancets, clock, pinnacles */
  use('stone');
  box(-T, T, -T, T, Z0, 42.9);
  box(-T - 0.35, T + 0.35, -T - 0.35, T + 0.35, 41.9, 42.9);
  merlonsX(-T, T, T + 0.1, 42.9, 0.5, 0.7, 1.1, 0.5); merlonsX(-T, T, -T - 0.1, 42.9, 0.5, 0.7, 1.1, 0.5);
  merlonsY(-T, T, T + 0.1, 42.9, 0.5, 0.7, 1.1, 0.5); merlonsY(-T, T, -T - 0.1, 42.9, 0.5, 0.7, 1.1, 0.5);
  const stages = [[Z0, 12.5, 1.9], [12.5, 23.8, 1.4], [23.8, 32.6, 0.95], [32.6, 39.5, 0.55]];
  for(const cx of [-1, 1]) for(const cy of [-1, 1]) for(const [z0, z1, d] of stages){
    const x = cx * T, y = cy * T;
    box(cx > 0 ? x : x - d, cx > 0 ? x + d : x, y - cy * 1.3, y, z0, z1);              // buttress along X
    box(x - cx * 1.3, x, cy > 0 ? y : y - d, cy > 0 ? y + d : y, z0, z1);               // and along Y
  }
  for(const cx of [-1, 1]) for(const cy of [-1, 1]){
    const x = cx * (T - 0.2), y = cy * (T - 0.2);
    prism(ngon(x, y, 0.95, 8), 39.5, 47.5);
    spire(x, y, 47.5, 1.0, 53.2, { crockets:4, size:0.22 });
    beam([x - cx * 0.5, y - cy * 0.5, 45.5], [cx * 2.6, cy * 2.6, 47.8], 0.35, 0.5);   // little flyers to the spire
  }
  use('glass');
  for(const [x, y, a] of [[T, 0, E], [0, T, N], [0, -T, S], [-T, 0, W]]) for(const d of [-1.35, 1.35]){
    const tx = -Math.sin(a), ty = Math.cos(a);
    lancet(x + tx * d, y + ty * d, 29.5, a, 1.6, 9.2);
  }
  for(const [x, y, a] of [[T, 0, E], [0, T, N], [0, -T, S]])                          // clock in a diamond
    panel(x, y, 22.7, a, [[0, -1.5], [1.5, 0], [0, 1.5], [-1.5, 0]].map(([s, h]) => [s, h + 1.5]), 0.12);
  lancet(T, 0, 9.5, E, 4.4, 10.5);                                                    // great window over the door
  use('door'); lancet(T + 0.05, 0, 0, E, 3.0, 6.4);

  /* spire: octagonal, crocketed, with four lucarnes at its foot */
  use('stone');
  spire(0, 0, 42.9, 3.9, 84.5, { crockets:16, size:0.42 });
  prism(ngon(0, 0, 2.6, 8), 57, 57.6); prism(ngon(0, 0, 1.6, 8), 69, 69.5);
  for(const a of [E, N, S, W]){
    const x = 3.0 * Math.cos(a), y = 3.0 * Math.sin(a);
    box(x - 0.8, x + 0.8, y - 0.8, y + 0.8, 42.9, 46.2);
    pyramid([[x - 0.9, y - 0.9], [x + 0.9, y - 0.9], [x + 0.9, y + 0.9], [x - 0.9, y + 0.9]], 46.2, [x, y, 48.4], true);
  }
  box(-0.1, 0.1, -0.1, 0.1, 84.5, 85.6); box(-0.1, 0.1, -0.45, 0.45, 84.95, 85.15);  // cross

  /* Broadway porches flanking the tower at the aisle ends */
  for(const s of sides){
    use('stone');
    box(-10.6, -5.4, s > 0 ? AISLE : -16.4, s > 0 ? 16.4 : -AISLE, Z0, 7.2);
    xsec([[s * AISLE, 7.0], [s * 16.6, 7.0], [s * 16.6, 7.6]], -10.8, -5.2);
    ysec([[-5.6, 6.8], [-5.2, 6.8], [-5.2, 9.4]], s > 0 ? AISLE : -16.4, s > 0 ? 16.4 : -AISLE);
    for(const y of [AISLE + 0.4, 16.0]) pinnacle(-5.4, s * y, 7.2, 0.6, 1.4, 1.8);
    use('door'); lancet(-5.35, s * 14.2, 0, E, 2.0, 4.4);
    use('glass'); lancet(-5.4, s * (AISLE - 3.0), 4.0, E, 2.2, 7.0);                    // aisle ends beside the tower
  }

  /* All Saints' Chapel, chancel extension, Manning Wing and the far-west vestry */
  use('stone');
  box(-55.6, -38.4, AISLE, 19.1, Z0, 11.6);
  box(-55.6, -49.3, -AISLE, AISLE, Z0, 8.6);
  box(-57.6, -34.8, -24.9, -AISLE, Z0, 8.2);
  box(-62.7, -55.6, 6.6, 17.6, Z0, 6.8);
  merlonsX(-55.4, -38.6, 19.1, 11.6, 0.45, 0.6, 0.8, 0.5);
  for(const x of [-53.2, -47.2, -41.2]) pinnacle(x, 19.3, 11.6, 0.7, 1.4, 2.0);
  use('roof');
  roofX(-55.6, -38.4, AISLE, 19.1, 11.4, 14.4);
  roofX(-57.6, -34.8, -24.9 - 0.3, -AISLE + 0.3, 8.0, 10.9);
  use('glass');
  for(const x of [-52.2, -46.4, -40.6]) lancet(x, 19.1, 3.0, N, 2.4, 6.4);
  for(const x of [-54, -49.5, -45, -40.5, -36]) lancet(x, -24.9, 2.5, S, 1.6, 3.6);

  return k.finish({
    stone:stone(0x86695c, { course:0.5, block:1.1 }), roof:plain(0x8f8074, 0.75), glass:glass(), door:plain(0x2f2a24, 0.5, 0.3)
  }, 121.8);
}

export default {
  name:'Trinity Church',
  lng:-74.0118865, lat:40.7078893,                // the spire's axis, over the Broadway tower
  hide:{ bins:['1001028'] },
  build
};
