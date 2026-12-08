/* The Dakota (Henry J. Hardenbergh, 1884), 1 West 72nd Street at Central Park West.

   Sources: NYC Building Footprints (BIN 1028637: the perimeter block and its central courtyard,
   50.9 m to the highest roof); published descriptions and photos for the rest: a German Renaissance
   apartment house of honey-coloured brick with brown sandstone trim, eight storeys of wall under steep
   slate roofs with copper cresting, a tall pyramidal-roofed pavilion at each corner, gabled dormers and
   chimneys along the roof, the carriage arch on 72nd Street. Wall and ridge heights are fitted by eye
   to the footprint's roof height.

   Plan coordinates: metres on the Manhattan grid from the anchor, a along 72nd Street (east-south-east,
   toward the park), b up Central Park West; the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, slope, rect, box, inset } from './chrysler.js';

const GRID = 29.1 * Math.PI / 180;
const EAVE = 30.5, RIDGE = 43, FL = 3.6;

export default {
  name: 'The Dakota',
  lng: -73.9761730, lat: 40.7767282,
  hide: { bins: ['1028637'] },
  build(){
    const k = kit();
    const brick = facade(3.6, EAVE, 14, paintWall, 0.05), slate = plain(0x58625c, 0.85), copper = plain(0x7fa08e, 0.6);
    const sandstone = plain(0x9c7a5c, 0.85), gableMat = facade(5, 6, 14, paintGable, 0.05);
    const W = { bay:3.6, vz:EAVE, snap:true };

    const outer = [[-32.51, -25.23], [28.85, -25.55], [28.89, 37.70], [-5.68, 37.88], [-32.66, 38.02], [-32.69, 21.44], [-30.18, 21.43],
                   [-30.24, -8.77], [-32.48, -8.76]];
    const court = [[-14.10, -9.16], [10.84, -9.29], [10.90, 20.90], [-13.25, 21.03], [-14.11, -2.40]];
    k.add(walls(outer, 0, EAVE, W), brick);
    k.add(walls(court.slice().reverse(), 0, EAVE, W), brick);               // courtyard walls face in
    k.add(walls(outer, EAVE - 0.6, EAVE + 0.4, { bay:1, vz:1 }), sandstone); // cornice band

    // the roofs: slopes up from the street and from the court to a ridge ring round the block
    const ro = rect(-32.6, -25.4, 28.9, 37.9), ridge = inset(ro, 9.2), ri = rect(-14.1, -9.2, 10.9, 21.0);
    k.add(slope(ro, ridge, EAVE + 0.4, RIDGE), slate);
    k.add(slope(ri.slice().reverse(), ridge.slice().reverse(), EAVE, RIDGE), slate);
    for(const r of [ridge]) k.add(walls(r, RIDGE, RIDGE + 0.5, { bay:1, vz:1 }), copper);

    // corner pavilions with tall pyramid roofs, gables at mid-front, chimneys
    for(const [a, b] of [[-32.6, -25.4], [28.9, -25.4], [28.9, 37.9], [-32.6, 37.9]]){
      const ca = a - Math.sign(a) * 6.5, cb = b - Math.sign(b) * 6.5, r = rect(ca - 6.5, cb - 6.5, ca + 6.5, cb + 6.5);
      k.add(walls(r, EAVE, EAVE + 3.5, W), brick);
      k.add(slope(r, r.map(() => [ca, cb]), EAVE + 3.5, 50.9), slate);
      k.add(box(ca, cb, 50.9, 0.4, 0.4, 2.2), copper);
    }
    for(const [x, y, ang] of [[-1.8, -25.45, 0], [28.9, 6.2, Math.PI / 2], [-1.8, 37.9, Math.PI], [-31.4, 6.2, -Math.PI / 2],
                              [-17, -25.45, 0], [14, -25.45, 0], [-17, 37.9, Math.PI], [14, 37.9, Math.PI], [28.9, -10, Math.PI / 2], [28.9, 22, Math.PI / 2]]){
      gable(k, x, y, ang, gableMat, slate);
    }
    for(const [x, y] of [[-24, -16], [-8, -16.5], [8, -16.5], [20, -12], [20, 12], [20, 28], [-8, 29], [-24, 28], [-24, 5]])
      k.add(box(x, y, RIDGE - 4, 1.6, 2.6, 6.5), brick);

    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

// A dormer gable on the roof, its face flush with the wall below: a 5 m wide front with a stepped top.
function gable(k, x, y, ang, face, roof){
  const c = Math.cos(ang), s = Math.sin(ang), T = ([u, v]) => [x + u * c - v * s, y + u * s + v * c];
  const ring = [[-2.5, 0], [2.5, 0], [2.5, 4], [-2.5, 4]].map(T);    // u along the wall, v inward
  k.add(walls([ring[0], ring[1]], EAVE, EAVE + 6, { fit:true, vz:6, v0:EAVE, open:true }), face);
  for(const [p, q] of [[ring[1], ring[2]], [ring[3], ring[0]]]) k.add(walls([p, q], EAVE, EAVE + 3, { bay:1, vz:1, open:true }), face);
  k.add(slope([ring[3], ring[0], ring[1], ring[2]], [T([0, 4]), T([0, 0]), T([0, 0]), T([0, 4])], EAVE + 3, EAVE + 6), roof);
}

function paintWall(R){
  R(0, 0, 3.6, EAVE, '#c7a676');
  R(0, 0, 3.6, 4.2, '#a8875f');                                          // sandstone ground storey
  R(0.9, 0.6, 2.7, 3.6, '#2a2f34', 1, 0.1);
  for(let f = 0; f < 7; f++){
    const z = 4.2 + f * FL;
    R(0.95, z + 0.7, 2.65, z + 2.9, '#2b3035', 1, 0.1);
    R(0.85, z + 0.55, 2.75, z + 0.7, '#9f7f5d');                          // sill
    R(0.85, z + 2.9, 2.75, z + 3.15, '#9f7f5d');                          // lintel
  }
  for(const z of [4.2, 11.4, 22.2]) R(0, z - 0.25, 3.6, z + 0.2, '#a3835f');
}
function paintGable(R){
  R(0, 0, 5, 6, '#c7a676');
  R(1.6, 0.6, 3.4, 3.0, '#2b3035', 1, 0.1);
  R(2.1, 3.6, 2.9, 5.0, '#2b3035', 1, 0.1);
  R(0, 3.0, 5, 3.3, '#a3835f');
}
