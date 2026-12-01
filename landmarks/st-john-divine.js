/* Cathedral of St. John the Divine, Amsterdam Avenue at 112th Street: Heins & LaFarge's Romanesque
   choir and crossing (1892-1911), Cram's Gothic nave and west front (1916-41, towers 1982-92 and
   unfinished), transepts never built.

   Sources: NYC Building Footprints (BIN 1082706, 183 m long west front to the easternmost chapel), the
   DoITT 2014 3D model's roof levels for the same DOITT id (nave ridge, double aisles and their pier
   pinnacles, the south tower and its corner turrets, the crossing dome's profile, the choir roof,
   the seven radiating chapels), less the 4.1 m its ground datum sits below the Amsterdam Avenue
   front. Wikipedia: 601 ft (183 m) long, west front 207 ft (63 m) wide, nave 248 x 146 ft with a
   174-177 ft (54 m) ridge, rose window 40 ft (12 m), crossing 100 ft square with a 93 ft (28 m) dome,
   north tower to the nave roof and the south tower ~50 ft taller.

   Anchor: the centre of the crossing dome. Local X runs east along the axis (bearing 118.6°). */
import { gothic, stone, plain, glass, spokes } from './st-patricks.js';

// ponytail: portal sculpture and the nave's inner tracery are skipped; the crossing's exterior is a plain block and the
// seven chapels are octagons. The separate buildings of the close (Synod Hall etc.) stay generic.
const Z0 = -4;
const NC = 0.8;                         // the nave's axis sits 0.8 m north of the crossing's
const NAVE = 9.1, INNER = 15.4, OUTER = 22.3;
const FRONT = -105.5, NARTHEX = -86.6, CROSS = 17.9;

function build(){
  const k = gothic(), { use, box, prism, xsec, ysec, ngon, pyramid, roofX, hip, lancet, rose, panel,
    pinnacle, spire, beam, merlonsX, quad, frustum } = k;
  const E = 0, N = Math.PI / 2, W = Math.PI, S = -Math.PI / 2, sides = [1, -1];
  const roundWin = (x, y, z, a, w, h) => panel(x, y, z, a, k.roundShape(w, h));

  /* nave: tall central vessel, tall inner aisles, low outer aisles, pinnacled piers every 9 m */
  use('nave');
  box(NARTHEX, -CROSS, NC - NAVE, NC + NAVE, Z0, 42);
  for(const s of sides){
    const y = v => NC + s * v;
    box(NARTHEX, -CROSS, y(NAVE), y(INNER), Z0, 38.9);
    box(NARTHEX, -CROSS, y(INNER), y(19.1), Z0, 19.5);
    box(NARTHEX, -CROSS, y(19.1), y(OUTER), Z0, 16.7);
  }
  use('slate');
  roofX(NARTHEX, -CROSS, NC - NAVE - 0.4, NC + NAVE + 0.4, 41.8, 54.4);
  for(const s of sides){
    const y = v => NC + s * v;
    xsec([[y(NAVE), 39.8], [y(NAVE), 38.8], [y(INNER), 38.8], [y(INNER), 39.0]], NARTHEX, -CROSS);
    xsec([[y(INNER), 20.6], [y(INNER), 19.4], [y(19.1), 19.4]], NARTHEX, -CROSS);
    xsec([[y(19.1), 17.6], [y(19.1), 16.6], [y(OUTER), 16.6]], NARTHEX, -CROSS);
  }
  const piers = [-81.6, -72.5, -63.0, -54.0, -45.0, -36.0, -26.9];
  const edges = [NARTHEX, ...piers, -CROSS];
  for(let i = 0; i < edges.length - 1; i++) for(const s of sides){
    const y = v => NC + s * v, c = (edges[i] + edges[i + 1]) / 2, a = s > 0 ? N : S, wide = edges[i + 1] - edges[i] > 7;
    use('glass');
    if(wide){
      lancet(c - 1.3, y(OUTER), 2.5, a, 2.0, 9.5); lancet(c + 1.3, y(OUTER), 2.5, a, 2.0, 9.5);
      rose(c, y(OUTER), 12.4, a, 1.7, 12);
      lancet(c - 1.5, y(INNER), 22.5, a, 2.3, 10.5); lancet(c + 1.5, y(INNER), 22.5, a, 2.3, 10.5);
      rose(c, y(INNER), 33.4, a, 2.1, 14);
    }
  }
  for(const [j, x] of piers.entries()) for(const s of sides){
    const y = v => NC + s * v, big = j % 2 === 1;
    use('nave');
    box(x - 0.8, x + 0.8, y(NAVE), y(INNER), 38.9, 41.75);                           // pier across the inner aisle
    box(x - 0.9, x + 0.9, y(OUTER - 0.4), y(OUTER + 0.8), Z0, 17.5);                  // outer buttress
    box(x - 0.8, x + 0.8, y(18.6), y(20.2), 17.5, 35.4);                              // pier above the outer aisle
    pinnacle(x, y(19.4), 35.4, 1.3, 1.5, 3.6);
    beam([x, y(19.0), 33.2], [x, y(INNER + 0.2), 37.6], 0.7, 0.9);                    // flyer
    prism(ngon(x, y(INNER), 1.25, 8), 38.9, big ? 46.5 : 43.5);
    spire(x, y(INNER), big ? 46.5 : 43.5, 1.3, big ? 53.7 : 48.4, { crockets:5, size:0.3 });
  }

  /* west front: five portals, the 40 ft rose, a north tower stopped at the nave roof and a south
     tower ~13 m higher with corner turrets */
  use('nave');
  box(FRONT, NARTHEX, -30.0, 30.6, Z0, 43.9);
  xsec([[-11.6, 42.5], [12.2, 42.5], [NC, 55.4]], FRONT - 0.2, NARTHEX + 2);           // central gable
  pinnacle(FRONT + 0.3, NC, 55.0, 0.8, 1.0, 2.2);
  for(const [yc, top, turret] of [[-19.7, 56.5, 61.4], [20.3, 43.9, 45.0]]){
    box(-104.6, -88.4, yc - 8.05, yc + 8.05, 43.9, top);
    for(const cx of [-101.65, -91.25]) for(const cy of [yc - 5.35, yc + 5.35]){
      box(cx - 2.95, cx + 2.95, cy - 2.7, cy + 2.7, Z0, turret - 1.2);               // corner buttress masses
      frustum(cx - 2.95, cx + 2.95, cy - 2.7, cy + 2.7, turret - 1.2, turret, 0.6);
    }
    for(const cy of [yc - 8.4, yc + 8.4]) box(FRONT - 1.7, FRONT, cy - 1.1, cy + 1.1, Z0, 30);
    use('glass');
    if(top > 50) for(const d of [-2.2, 2.2]){                                         // south tower's belfry lancets
      lancet(-104.7, yc + d, 44.5, W, 2.2, 10.5);
      lancet(-96.5 + d, yc - 8.1, 44.5, S, 2.2, 10.5); lancet(-96.5 + d, yc + 8.1, 44.5, N, 2.2, 10.5);
    }
    for(const d of [-1.8, 1.8]) lancet(FRONT - 0.05, yc + d, 24, W, 2.0, 11);
    use('door'); lancet(FRONT - 0.05, yc, 0, W, 4.6, 11.5);
    use('nave');
  }
  for(const cy of [-11.6, 12.2]){ box(FRONT - 1.7, FRONT, cy - 1.2, cy + 1.2, Z0, 40); pinnacle(FRONT - 0.85, cy, 40, 1.6, 2.5, 4.5); }
  use('door');
  lancet(FRONT - 0.05, NC, 0, W, 9.0, 18.5);                                          // Portal of Paradise
  lancet(FRONT - 0.05, -7.6, 0, W, 3.6, 9.5); lancet(FRONT - 0.05, 9.0, 0, W, 3.6, 9.5);
  use('nave'); ysec([[FRONT - 1.2, 16], [FRONT, 16], [FRONT, 24.5]], NC - 5.6, NC + 5.6);
  xsec([[NC - 5.6, 16], [NC + 5.6, 16], [NC, 24.5]], FRONT - 1.2, FRONT);
  use('glass'); rose(FRONT - 0.08, NC, 25.5, W, 6.1, 32);
  use('nave'); spokes(k, FRONT - 0.1, NC, 31.6, W, 6.0, 8);

  /* crossing: a squat square block carrying Guastavino's low dome */
  use('choir');
  box(-CROSS, CROSS, -18.7, 18.6, Z0, 40.8);
  box(-CROSS - 0.4, CROSS + 0.4, -19.1, 19.0, 39.9, 41.1);
  for(const cx of [-1, 1]) for(const cy of [-1, 1]){
    const x = cx * (CROSS - 1.8), y = cy * 16.8;
    prism(ngon(x, y, 2.2, 8), 40.8, 42.6); pyramid(ngon(x, y, 2.3, 8), 42.6, [x, y, 44.4], true);
  }
  use('glass');
  for(const s of sides){ rose(0, s * 18.7, 22, s > 0 ? N : S, 6.5, 28); }
  use('choir'); for(const s of sides) spokes(k, 0, s * 18.75, 28.5, s > 0 ? N : S, 6.4, 6);
  use('dome');
  const R = 21.5, zc = 30.0, r0 = 15.4, rings = 7, segs = 36;                          // spherical cap
  const ringAt = i => { const r = r0 * (1 - i / rings); return [r, zc + Math.sqrt(R * R - r * r)]; };
  const o = [0, 0, 30];
  for(let i = 0; i < rings; i++){
    const [ra, za] = ringAt(i), [rb, zb] = ringAt(i + 1);
    for(let j = 0; j < segs; j++){
      const a0 = j / segs * 2 * Math.PI, a1 = (j + 1) / segs * 2 * Math.PI;
      const p = (r, z, a) => [r * Math.cos(a), r * Math.sin(a), z];
      if(i === rings - 1) k.tri(p(ra, za, a0), p(ra, za, a1), [0, 0, zb], o);
      else quad(p(ra, za, a0), p(ra, za, a1), p(rb, zb, a1), p(rb, zb, a0), o);
    }
  }
  prism(ngon(0, 0, r0 + 0.3, segs), 40.8, ringAt(0)[1] + 0.2);
  use('nave'); box(-0.12, 0.12, -0.12, 0.12, 51.6, 54.6); box(-0.12, 0.12, -0.7, 0.7, 53.4, 53.65);

  /* choir: Romanesque, steep hipped roof over a rounded apse; ambulatory and seven chapels */
  const AX = 43.4, CW = 15.7;
  use('choir');
  box(CROSS, AX, -CW, CW, Z0, 33.5);
  const apse = ngon(AX, 0, CW, 8, 0, -Math.PI / 2, Math.PI / 2);
  prism(apse, Z0, 33.5);
  for(const s of sides) box(CROSS, AX, s > 0 ? CW : -19.8, s > 0 ? 19.8 : -CW, Z0, 17.2);
  prism(ngon(AX, 0, 20.4, 8, 0, -Math.PI / 2, Math.PI / 2), Z0, 17.2);
  use('roofb');
  roofX(CROSS, AX, -CW - 0.5, CW + 0.5, 33.2, 47.7);
  hip(ngon(AX, 0, CW + 0.5, 8, 0, -Math.PI / 2, Math.PI / 2), 33.2, [AX, 0, 47.7]);
  for(const s of sides) xsec([[s * CW, 19.2], [s * CW, 17.1], [s * 20.0, 17.1]], CROSS, AX);
  use('nave'); box(AX - 0.15, AX + 0.15, -0.15, 0.15, 47.5, 51.5);                    // the angel's post on the apse
  use('glass');
  for(const s of sides) for(const x of [23.5, 30.6, 37.7]) roundWin(x, s * CW, 22, s > 0 ? N : S, 3.0, 9.5);
  for(let i = 0; i < 8; i++){ const a = -Math.PI / 2 + (i + 0.5) * Math.PI / 8, rr = CW * Math.cos(Math.PI / 16);
    roundWin(AX + rr * Math.cos(a), rr * Math.sin(a), 22, a, 2.6, 9); }
  // chapels: two oblong ones beside the choir, five apsidal ones round the ambulatory
  const chapels = [[66.4, 0, 6.6, 18.8], [64.0, 12.0, 5.6, 17.4], [64.0, -12.0, 5.6, 17.4], [54.4, 21.0, 6.4, 16.8], [54.4, -21.0, 6.4, 16.8]];
  for(const [x, y, r, h] of chapels){
    use('choir'); prism(ngon(x, y, r, 8), Z0, h);
    use('copper'); pyramid(ngon(x, y, r + 0.3, 8), h, [x, y, h + r * 0.7]);
    use('glass'); const a = Math.atan2(y, x - AX); roundWin(x + r * 0.92 * Math.cos(a), y + r * 0.92 * Math.sin(a), 5, a, 2.2, 7);
  }
  for(const s of sides){
    use('choir'); box(27.3, 46.9, s > 0 ? 19.8 : -33.2, s > 0 ? 32.6 : -19.8, Z0, 17.3);
    use('copper'); roofX(27.3, 46.9, s > 0 ? 19.6 : -33.4, s > 0 ? 32.8 : -19.6, 17.1, 22.5);
    use('glass'); for(const x of [31, 37, 43]) roundWin(x, s > 0 ? 32.6 : -33.2, 4, s > 0 ? N : S, 2.0, 7);
  }
  use('choir');
  for(const deg of [-72, -40, -12, 12, 40, 72]){                                       // turrets between chapels
    const a = deg * Math.PI / 180, x = AX + 21.5 * Math.cos(a), y = 21.5 * Math.sin(a), tall = Math.abs(deg) === 12;
    prism(ngon(x, y, 1.1, 8), Z0, tall ? 32 : 28); pyramid(ngon(x, y, 1.2, 8), tall ? 32 : 28, [x, y, tall ? 36.5 : 32], true);
  }

  /* the north transept's unfinished stub: low walls round an open court */
  use('nave');
  box(-17.6, -15.3, 18.6, 44, Z0, 12.8); box(13.7, 17.4, 18.6, 44, Z0, 12.8);
  box(-15.3, 13.7, 35, 44, Z0, 9.4);
  merlonsX(-17.4, 17.2, 44.1, 12.8 - 3.4, 0.5, 0.8, 0.9, 0.8);

  return k.finish({
    nave:stone(0xb2aa9b, { course:0.6, block:1.4 }), choir:stone(0x9f927f, { course:0.5, block:1.0 }),
    slate:plain(0x55595e, 0.7), roofb:plain(0x5e5853, 0.75), copper:plain(0x76998a, 0.55, 0.1), dome:plain(0x8b8f88, 0.7),
    glass:glass(), door:plain(0x2c2722, 0.5, 0.3)
  }, 118.6);
}

export default {
  name:'Cathedral of St. John the Divine',
  lng:-73.9615186, lat:40.8036633,                // centre of the crossing dome
  hide:{ bins:['1082706'] },
  build
};
