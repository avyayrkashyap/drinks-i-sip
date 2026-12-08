/* 56 Leonard Street, "Jenga" (Herzog & de Meuron, 2017), Tribeca.

   Sources: NYC Building Footprints (BIN 1088646, which carries only 255 ft, so the city drew it short);
   the OpenStreetMap outline of the tower; published figures: 821 ft (250 m), 57 storeys of about
   4.4 m. The tower is a stack of floor slabs, each shifted a little from the one below so the glass
   walls step in and out in cantilevers, and at the top the stack breaks up into a pile of boxes jutting
   several metres out. Glass with white concrete slab edges. The stacking here is generated from a
   fixed seed, so it has the character of the real building, not its exact floor-by-floor offsets.

   Plan coordinates: metres on the downtown grid from the anchor (a along Leonard Street, b up Church
   Street); the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rect, rng } from './chrysler.js';

const GRID = 31.6 * Math.PI / 180;
const FL = 4.4, LOBBY = 9;

export default {
  name: '56 Leonard Street',
  lng: -74.0062842, lat: 40.7176520,
  hide: { bins: ['1088646'] },
  build(){
    const k = kit();
    const glass = facade(1.5, FL, 40, paintFloor, 0.12), lobby = facade(3, LOBBY, 16, paintLobby, 0.1);
    const slab = plain(0xe3e1dc, 0.85), roof = plain(0x9a9893, 0.9);
    const rand = rng(56), j = s => (rand() * 2 - 1) * s;

    const base = [-20, 18, -15, 14];
    k.add(walls(rect(-18.5, -13.5, 16.5, 12.5), 0, LOBBY, { bay:3, vz:LOBBY }), lobby);
    let z = LOBBY;
    for(let f = 0; f < 55;){
      const top = f >= 40, n = top ? 1 : f < 30 ? 2 : 1;
      const t = top ? (f - 40) / 14 : 0, shrink = 1 - 0.38 * t, wild = top ? 2 + 5 * t : 1.4;
      const cx = (base[0] + base[1]) / 2 + j(top ? 3 * t : 0), cy = (base[2] + base[3]) / 2 + j(top ? 3 * t : 0);
      const hx = (base[1] - base[0]) / 2 * shrink, hy = (base[3] - base[2]) / 2 * shrink;
      const r = rect(cx - hx + j(wild), cy - hy + j(wild), cx + hx + j(wild), cy + hy + j(wild));
      const z1 = z + n * FL;
      k.add(walls(r, z, z1, { bay:1.5, vz:FL, v0:LOBBY }), glass);
      k.add(cap(r, z1, 1), f + n >= 55 ? roof : slab);
      k.add(cap(r, z, -1), slab);
      z = z1; f += n;
    }
    const g = k.group();
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

// One storey: the white slab edge, then floor-to-ceiling glass in 1.5 m panes.
function paintFloor(R){
  R(0, 0, 1.5, FL, '#2f3d47', 1, 0.06);
  R(0, 0, 1.5, 0.55, '#e4e2dd');
  R(0, 0.55, 0.06, FL, '#9aa3a8', 0.4, 0.3);
  R(0, 2.9, 1.5, 2.96, '#6d777d', 0.6, 0.2);
}
function paintLobby(R){
  R(0, 0, 3, LOBBY, '#e4e2dd');
  R(0.1, 0.2, 2.9, LOBBY - 0.8, '#26313a', 1, 0.06);
}
