/* George Washington Bridge (Othmar Ammann, Cass Gilbert, 1931; lower deck 1962).

   Alignment: the OpenStreetMap outline of the bridge (way 392759062), whose tower footprints stand
   1,065 m apart (published main span 3,500 ft / 1,067 m); side spans of 610 ft (New Jersey, into the
   Palisades) and 650 ft (New York, to the anchorage in Fort Washington Park). Published figures:
   towers 604 ft (184 m) above the Hudson, 212 ft (65 m) clear at mid-span, a 119 ft (36 m) double
   deck on 29 ft stiffening trusses, four 36 in cables in two pairs. The towers are left as bare riveted
   steel lattice: two tapering legs joined by braced portals. Ground at both ends from the city's terrain
   (the cliff top in Fort Lee, 178th Street in Washington Heights). Colour: grey steel.

   The anchor is the middle of the main span over the Hudson (terrain about -1 m there). Local frame:
   x along the bridge from New Jersey to Manhattan (bearing 104.6°), y to its left (north), z up. */
import * as THREE from 'three';
import { plain, kit, box } from './chrysler.js';
import { stone } from './st-patricks.js';
import { girder, cable, hangers, truss, sag, steps, lerpPts, viaduct } from './brooklyn-bridge.js';

const BEARING = 104.59;
const T = 532.4, NJA = -718.6, NYA = 730.4;

export default {
  name: 'George Washington Bridge',
  lng: -73.9526528, lat: 40.8516649, z: -0.81,
  hide: { bins: [] },
  build(){
    const k = kit();
    const steel = plain(0x8e9294, 0.7), dark = plain(0x6c7073, 0.85), asphalt = plain(0x7b776f, 0.95);
    const granite = stone(0xa9a59c, { course:1.0, block:2.0 });
    const side = truss(6, 8.8, 18, paintTruss, '#8e9294'), lattice = truss(4, 4, 20, paintLattice, '#8e9294');
    const ground = x => lerpPts([[-947.6, 84.6], [-827.6, 80.7], [-747.6, 77.0], [-707.6, 77.0], [-666.6, 52.6], [-586.6, 3.2],
                                  [495.4, 2.3], [535.4, 5.7], [575.4, 13.6], [615.4, 20.5], [695.4, 29.0], [735.4, 32.6], [815.4, 34.1],
                                  [855.4, 47.7], [895.4, 51.4], [936.4, 53.5], [976.4, 54.7]], x) - 0.6;
    const top = x => x < -T ? lerpPts([[-947.6, 85.2], [NJA, 77.5], [-T, 71.3]], x) :
                     x <= T ? 73.8 - 2.5 * (x / T) ** 2 : lerpPts([[T, 71.3], [NYA, 66], [976.4, 55.3]], x);

    const xs = steps(-747.6, NYA + 30, 12).concat([-T, T]).sort((a, b) => a - b);
    girder(k, xs, top, x => top(x) - 8.8, -18, 18, { side, top:asphalt, bottom:dark, bay:6, depth:8.8 });
    viaduct(k, NYA + 30, 976.4, top, ground, 18, { deck:asphalt, steel, depth:3 });
    // the New York anchorage, and a granite pier where the deck meets the Palisades
    k.add(box(NYA + 8, 0, ground(NYA) - 2, 64, 62, top(NYA) - 8.8 - ground(NYA) + 2), granite);
    k.add(box(NJA - 10, 0, ground(NJA - 10) - 30, 30, 50, top(NJA - 10) - 8.8 - ground(NJA - 10) + 30), granite);
    for(const x of [-T, T]) tower(k, x, steel, lattice, granite, top(x) - 8.8);

    // cables in pairs over the legs; suspenders every 18 m (60 ft)
    const lines = [];
    for(const y of [-18.6, -16.4, 16.4, 18.6]){
      const main = sag(-T, 182, T, 182, 100, 48), nj = sag(NJA, 74, -T, 182, 12, 14), ny = sag(T, 182, NYA, 52, 12, 14);
      for(const c of [nj, main, ny]){
        cable(k, steel, c, y, 0.46);
        if(Math.abs(y) < 17) continue;
        const cz = x => lerpPts(c, x);
        for(const x of steps(c[0][0], c.at(-1)[0], 18).slice(1, -1)) if(cz(x) - top(x) > 1.5 && Math.abs(Math.abs(x) - T) > 10)
          lines.push([x, y, cz(x)], [x, y, top(x)], [x, y * 16.4 / 18.6, cz(x)], [x, y * 16.4 / 18.6, top(x)]);
      }
    }
    const g = k.group();
    g.add(hangers(lines, 0x6d7173));
    g.rotation.z = (90 - BEARING) * Math.PI / 180;
    return new THREE.Group().add(g);
  }
};

/* A tower: two lattice legs tapering from 24 x 17 m to 14 x 9 m, each over a pair of cables, joined by
   braced portals under the deck, twice above it and at the crown. */
function tower(k, x, steel, lattice, granite, deckBot){
  k.add(box(x, 0, -4, 36, 80, 8), granite);
  const lv = [[4, 27, 24, 17], [60, 24.5, 20, 14], [110, 22, 17, 11.5], [150, 20.2, 15, 10], [184, 19.4, 14, 9]];
  for(let i = 0; i + 1 < lv.length; i++){
    const [z0, c, w, d] = lv[i], z1 = lv[i + 1][0];
    for(const s of [-1, 1]){
      k.add(metric(box(x, s * c, z0, w, d, z1 - z0), 4), lattice);
      for(const dx of [-1, 1]) for(const dy of [-1, 1]) k.add(box(x + dx * (w / 2 - 0.5), s * c + dy * (d / 2 - 0.5), z0, 1.1, 1.1, z1 - z0), steel);
    }
  }
  for(const s of [-1, 1]) k.add(box(x, s * 19.4, 184, 15, 10, 2), steel);              // saddle housings
  for(const [z0, h, span] of [[deckBot - 9, 7, 36], [118, 7, 32], [158, 7, 30], [174, 10, 29]]){
    k.add(metric(box(x, 0, z0, 10, span, h), 4), lattice);
    k.add(box(x, 0, z0, 10.4, span, 0.9), steel); k.add(box(x, 0, z0 + h - 0.9, 10.4, span, 0.9), steel);
  }
}
// Box UVs in metres / s on every face, so the lattice keeps its scale.
function metric(g, s){
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for(let i = 0; i < p.count; i++){
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const [u, v] = ax > 0.5 ? [p.getY(i), p.getZ(i)] : ay > 0.5 ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, u / s, v / s);
  }
  return g;
}
function paintTruss(L){
  L(0, 0.35, 6, 0.35, 0.6); L(0, 8.45, 6, 8.45, 0.6); L(0, 0, 0, 8.8, 0.4); L(6, 0, 6, 8.8, 0.4); L(0, 0.4, 6, 8.4, 0.3);
  L(0, 4.4, 6, 4.4, 0.25);
}
function paintLattice(L){
  L(0, 0, 4, 4, 0.22); L(0, 4, 4, 0, 0.22); L(0, 0, 0, 4, 0.2); L(4, 0, 4, 4, 0.2); L(0, 2, 4, 2, 0.12);
}
