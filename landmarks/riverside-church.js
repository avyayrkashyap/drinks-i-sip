/* Riverside Church, Riverside Drive between 120th and 122nd Streets (Allen, Pelton & Collens with Henry
   C. Pelton, 1927-30), Gothic Revival on a steel frame, clad in Indiana limestone.

   Sources: NYC Building Footprints (BIN 1081792: nave, tower, narthex and chapel, cloister wing), the
   DoITT 2014 3D model's roof levels for it (tower base and top, nave ridge, aisles, south blocks), less
   the 1.8 m its datum sits below the tower's foot; Wikipedia: tower 392 ft (119.5 m), 22 storeys,
   nave 215 x 89 ft, 100 ft high, five bays, chancel to the north, main portal under the tower on the
   Riverside Drive (west) front. The Martin Luther King Jr. Wing (BIN 1081791, south) and the low
   buildings east of the church stay generic.

   Anchor: the tower's axis. Local X runs north along the nave (bearing 29.3°), Y west toward the river. */
import { gothic, stone, plain, glass } from './st-patricks.js';

// ponytail: the tower's many small setbacks are three stages and a crown; carved portal and clerestory tracery are skipped.
const Z0 = -5;                         // the lot falls toward Riverside Drive
const NC = 0.7;                        // nave axis, west of the tower's
const CL = 13.25;                      // clerestory half-width (89 ft nave)
const NORTH = 62.5;

function build(){
  const k = gothic(), { use, box, prism, xsec, ysec, ngon, pyramid, roofX, lancet, rose, pinnacle,
    spire, merlonsX, merlonsY, frustum } = k;
  const E = 0, N = Math.PI / 2, W = Math.PI, S = -Math.PI / 2, sides = [1, -1];

  /* nave: five huge bays between buttresses, steep metal roof, low aisles under the clerestory */
  use('stone');
  box(12.4, NORTH, NC - CL, NC + CL, Z0, 38.5);
  box(12.4, NORTH, -13.65, 15.6, Z0, 19.7);
  use('roof');
  roofX(12.4, NORTH, NC - CL - 0.5, NC + CL + 0.5, 38.3, 49.2);
  for(const s of sides) xsec([[NC + s * CL, 21.2], [NC + s * CL, 19.6], [s > 0 ? 15.6 : -13.65, 19.6]], 12.4, NORTH);
  const bays = [12.4, 22.4, 32.4, 42.4, 52.4, NORTH];
  for(let i = 0; i < bays.length; i++) for(const s of sides){
    const x = bays[i], yw = s > 0 ? 15.6 : -13.65, yc = NC + s * CL;
    use('stone');
    if(i > 0 && i < bays.length - 1){
      box(x - 0.9, x + 0.9, yw, yw + s * 1.0, Z0, 19.9);
      box(x - 0.8, x + 0.8, yc, yc + s * 1.1, 19.7, 40.2);
      pinnacle(x, yc + s * 0.55, 40.2, 1.2, 1.2, 2.6);
    }
    if(i < bays.length - 1){
      const c = (x + bays[i + 1]) / 2;
      box(x, bays[i + 1], yc - 0.3, yc + 0.3, 38.5, 39.4);                                  // eave arcade band
      use('glass');
      lancet(c, yc, 22.5, s > 0 ? N : S, 5.4, 14.2);
      lancet(c - 1.6, yw, 5, s > 0 ? N : S, 1.7, 8.5); lancet(c + 1.6, yw, 5, s > 0 ? N : S, 1.7, 8.5);
    }
  }
  /* chancel end: gable with a great window, flanking turrets */
  use('stone');
  box(NORTH, NORTH + 0.8, NC - CL, NC + CL, Z0, 38);
  xsec([[NC - CL - 0.8, 37.8], [NC + CL + 0.8, 37.8], [NC, 50.2]], NORTH - 0.4, NORTH + 0.8);
  for(const s of sides){ const y = NC + s * (CL + 0.2);
    prism(ngon(NORTH - 0.6, y, 1.6, 8), Z0, 41); pyramid(ngon(NORTH - 0.6, y, 1.7, 8), 41, [NORTH - 0.6, y, 45.5], true); }
  use('glass'); lancet(NORTH + 0.85, NC, 20, E, 7.5, 16.5); rose(NORTH + 0.85, NC, 38.2, E, 2.6, 16);

  /* tower: broad base with the portal, a shaft stepping in at each stage, belfry, crown of pinnacles */
  use('stone');
  box(-15.6, 12.4, -13.6, 14.1, Z0, 44.5);
  box(-15.9, 12.7, -13.9, 14.4, 43.6, 44.9);
  for(const y of [10.4, -10.4]){ prism(ngon(-13.2, y, 2.7, 8), Z0, 47); pyramid(ngon(-13.2, y, 2.8, 8), 47, [-13.2, y, 51], true); }
  const stages = [[44.5, 72, 9.0, 1.3], [72, 95, 8.0, 1.0], [95, 110, 7.0, 0.8]];
  for(const [z0, z1, h, b] of stages){
    box(-h, h, -h, h, z0, z1);
    for(const cx of [-1, 1]) for(const cy of [-1, 1]){                                     // corner buttresses
      const x = cx * h, y = cy * h;
      box(x - 1.3, x + 1.3, y - 1.3, y + 1.3, z0, z1 - 1.5);
      frustum(x - 1.3, x + 1.3, y - 1.3, y + 1.3, z1 - 1.5, z1, 0.9);
      if(z1 < 110) pinnacle(x + cx * 0.6, y + cy * 0.6, z1, 0.9, 1.4, 3.6);
    }
    box(-h - 0.3, h + 0.3, -h - 0.3, h + 0.3, z1 - 0.6, z1);                               // string course
  }
  // crown
  box(-6.75, 6.75, -6.75, 6.75, 110, 112.6);
  pyramid([[-6, -6], [6, -6], [6, 6], [-6, 6]], 112.6, [0, 0, 115.5]);
  for(const cx of [-1, 1]) for(const cy of [-1, 1]){
    prism(ngon(cx * 6.2, cy * 6.2, 1.15, 8), 105, 113.5); spire(cx * 6.2, cy * 6.2, 113.5, 1.2, 119.5, { crockets:4, size:0.25 });
  }
  for(const a of [E, N, S, W]) for(const d of [-2.6, 2.6]){
    const nx = Math.cos(a), ny = Math.sin(a), x = nx * 6.75 - ny * d, y = ny * 6.75 + nx * d;
    pinnacle(x, y, 112.6, 0.8, 0.8, 3.4);
  }
  for(const a of [E, N, S, W]){
    const nx = Math.cos(a), ny = Math.sin(a);
    pinnacle(nx * 6.75, ny * 6.75, 112.6, 1.0, 1.4, 4.6);
  }
  use('glass');
  for(const a of [E, N, S, W]){
    const nx = Math.cos(a), ny = Math.sin(a), face = (h, d) => [nx * h - ny * d, ny * h + nx * d];
    for(const d of [-2.4, 0, 2.4]){ const [x, y] = face(7.0, d); lancet(x, y, 97, a, 1.7, 11.5); }
    for(const d of [-2.2, 0, 2.2]){ const [x, y] = face(8.0, d); lancet(x, y, 76, a, 1.6, 15); }
    for(const d of [-1.8, 1.8]){ const [x, y] = face(9.0, d); lancet(x, y, 50, a, 1.6, 17); }
  }
  // west portal (Riverside Drive) under the tower, and the window above it
  use('door'); lancet(0, 14.12, 0, N, 7.5, 15.5);
  use('stone'); xsec([[13.4, 0], [15.0, 0], [15.0, 21.5], [13.4, 21.5]], -5.6, -4.4); xsec([[13.4, 0], [15.0, 0], [15.0, 21.5], [13.4, 21.5]], 4.4, 5.6);
  ysec([[-5.6, 17], [5.6, 17], [0, 23]], 13.6, 15.0);
  use('glass'); lancet(0, 14.15, 25, N, 5.0, 14); lancet(-15.65, 0, 33, W, 3.0, 8);

  /* south: narthex and chapel block, its side wings; east: stair tower, cloister wing to Claremont */
  use('stone');
  box(-28.1, -15.6, -6.9, 6.7, Z0, 26.5);
  box(-28.3, -15.6, -16.3, -6.9, Z0, 11.9);
  box(-27.4, -15.6, 6.7, 12.9, Z0, 13.7);
  box(-16.5, -10.7, -14.65, -6.9, Z0, 18.4);
  box(-10.7, -4.7, -16.6, -13.6, Z0, 24.45);
  box(-29.56, -9.7, -21.95, -16.3, Z0, 8.2);
  box(-9.7, 4.6, -26.2, -13.6, Z0, 8.2);
  box(-9.77, -4.0, -44.1, -26.2, Z0, 11.6);
  merlonsY(-44, -26.4, -9.77, 11.6, 0.4, 0.6, 0.7, 0.6); merlonsY(-44, -26.4, -4.0, 11.6, 0.4, 0.6, 0.7, 0.6);
  merlonsX(-29.3, -9.9, -21.95, 8.2, 0.4, 0.6, 0.7, 0.6);
  use('roof'); roofX(-28.4, -15.6, -7.2, 7.0, 26.3, 31.7);
  use('stone'); xsec([[-7.3, 26], [7.1, 26], [-0.1, 32.4]], -28.7, -27.8);
  use('glass');
  for(const x of [-25.5, -21.8, -18.2]) for(const s of sides) lancet(x, s > 0 ? 6.7 : -6.9, 14.5, s > 0 ? N : S, 1.8, 8);
  lancet(-28.15, 0, 9, W, 4.0, 13); rose(-28.15, 0, 23, W, 1.6, 12);
  for(const x of [-26, -22, -18]) lancet(x, 12.9, 3, N, 1.6, 6);

  return k.finish({
    stone:stone(0xcdc6b6, { course:0.6, block:1.5 }), roof:plain(0x8b959c, 0.6, 0.1), glass:glass(), door:plain(0x2d2924, 0.5, 0.3)
  }, 29.3);
}

export default {
  name:'Riverside Church',
  lng:-73.96314, lat:40.8119047,                  // the tower's axis
  hide:{ bins:['1081792'] },
  build
};
