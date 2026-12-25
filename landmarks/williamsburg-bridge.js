/* Williamsburg Bridge (Leffert L. Buck, 1903).

   Alignment: the OpenStreetMap outline of the bridge (way 533212910), which widens round both towers
   (487.5 m apart, against the published 1,600 ft / 488 m main span) and the anchorages 182 m beyond them
   (596.5 ft side spans). Published figures: towers 335 ft (102 m) above the water, clearance 135 ft
   (41 m), deck 118 ft (36 m) wide, stiffening trusses 40 ft (12 m) deep, four 18.75 in cables in two
   pairs. Only the main span hangs from the cables: the side spans are trusses on steel bents, and the
   cables run straight down to the anchorages. The towers are open steel lattice, two legs braced to
   each other above the deck and joined by a lattice portal at the top. Approach grades from the city's
   terrain at Delancey Street and at Broadway in Williamsburg. Colour: the bridge's red.

   The anchor is the middle of the main span over the river (terrain -0.8 m). Local frame: x along the
   bridge from Brooklyn to Manhattan (bearing 291.83°), y to its left (south-west), z up. */
import * as THREE from 'three';
import { plain, kit, box } from './chrysler.js';
import { stone } from './st-patricks.js';
import { girder, cable, hangers, truss, sag, steps, lerpPts, viaduct } from './brooklyn-bridge.js';

const BEARING = 291.83;
const T = 243.75, A = 422.75, AL = 40;
const RED = 0x9e4a3d;

export default {
  name: 'Williamsburg Bridge',
  lng: -73.9721308, lat: 40.7135809, z: -0.76,
  hide: { bins: [] },
  build(){
    const k = kit();
    const red = plain(RED, 0.7), dark = plain(0x6e4038, 0.85), asphalt = plain(0x7b776f, 0.95);
    const granite = stone(0xb9b1a2, { course:0.9, block:1.8 });
    const side = truss(6.1, 12.2, 16, paintDeep, '#9e4a3d');
    const lattice = truss(4, 4, 24, paintLattice, '#9e4a3d');
    const ground = x => lerpPts([[-992.8, 15.8], [-891.8, 18.6], [-791.8, 15.6], [-690.8, 14.3], [-589.8, 13.0], [-488.8, 9.8], [-388.8, 6.4],
                                  [-312.8, 1.4], [316.2, 1.2], [417.2, 2.4], [518.2, 3.2], [618.2, 4.0], [719.2, 5.5], [820.2, 6.3], [921.2, 6.4], [1021.2, 7.6], [1097.2, 8.6]], x) - 0.6;
    const top = x => { const ax = Math.abs(x);
      return ax <= T ? 53.3 - 3 * (x / T) ** 2 : ax <= A + AL ? 50.3 - 4 * (ax - T) / (A + AL - T) :
             x < 0 ? lerpPts([[-992.8, 15.8], [-A - AL, 46.3]], x) : lerpPts([[A + AL, 46.3], [1097.2, 8.6]], x); };

    const xs = steps(-A - AL, A + AL, 9).concat([-T, T, -A, A]).sort((a, b) => a - b);
    girder(k, xs, top, x => top(x) - 12.2, -18, 18, { side, top:asphalt, bottom:dark, bay:6.1, depth:12.2 });
    for(const [x0, x1] of [[-992.8, -A - AL], [A + AL, 1097.2]]){
      viaduct(k, x0, x1, top, ground, 18, { deck:asphalt, steel:red, depth:2.8 });
    }
    // side spans stand on steel bents; anchorages of granite
    for(const s of [-1, 1]){
      for(const x of [s * 300, s * 360]) for(const y of [-15, 15]) k.add(box(x, y, ground(x) - 1, 2.6, 3, top(x) - 12.2 - ground(x) + 1), red);
      const xm = s * (A + AL / 2);
      k.add(box(xm, 0, ground(xm) - 2, AL, 44, top(s * A) - 12.2 - ground(xm) + 2), granite);
      tower(k, s * T, red, lattice, granite, top(s * T) - 12.2);
    }

    // cables in pairs: hung over the main span, straight to the anchorages over the side spans
    const lines = [];
    for(const y of [-17.4, -15.4, 15.4, 17.4]){
      const main = sag(-T, 99, T, 99, 47, 40);
      cable(k, red, main, y, 0.25);
      cable(k, red, [[-A - 10, top(-A) - 4], [-T, 99]], y, 0.25);
      cable(k, red, [[T, 99], [A + 10, top(A) - 4]], y, 0.25);
      if(Math.abs(y) > 16){
        const cz = x => lerpPts(main, x);
        for(const x of steps(-T, T, 6).slice(1, -1)) if(cz(x) - top(x) > 1) lines.push([x, y, cz(x)], [x, y, top(x)]);
      }
    }
    const g = k.group();
    g.add(hangers(lines, 0x6e3a31));
    g.rotation.z = (90 - BEARING) * Math.PI / 180;
    return new THREE.Group().add(g);
  }
};

/* A tower: two open lattice legs (8 m square, tapering) on granite footings, X-braced to each other above
   the deck, a lattice portal across the top. */
function tower(k, x, steel, lattice, granite, deckBot){
  k.add(box(x, 0, -3, 14, 48, 6), granite);
  for(const s of [-1, 1]){
    const y = s * 16.4;
    for(const [z0, z1, w] of [[3, 50, 8], [50, 99, 6.8]]){
      k.add(metric(box(x, y, z0, w, w, z1 - z0), 4), lattice);
      for(const dx of [-1, 1]) for(const dy of [-1, 1]) k.add(box(x + dx * (w / 2 - 0.4), y + dy * (w / 2 - 0.4), z0, 0.9, 0.9, z1 - z0), steel);   // corner posts
    }
    k.add(box(x, y, 99, 7.6, 7.6, 2.2), steel);                                       // saddle housing
  }
  k.add(metric(box(x, 0, 90, 4.5, 26, 8), 4), lattice);                                          // top portal
  k.add(box(x, 0, 97, 4.8, 26, 1.0), steel); k.add(box(x, 0, 90, 4.8, 26, 0.8), steel);
  k.add(metric(box(x, 0, deckBot - 5, 4.5, 26, 4), 4), lattice);                                 // strut under the deck
  for(const [z0, z1] of [[60, 88]]){                                                  // X-bracing between the legs
    const L = Math.hypot(25.6, z1 - z0), a = Math.atan2(z1 - z0, 25.6);
    for(const s of [-1, 1]) k.add(new THREE.BoxGeometry(0.8, L, 0.8).toNonIndexed().rotateX(s * a).translate(x, 0, (z0 + z1) / 2), steel);
  }
}

// Box UVs in metres / s on every face, so a lattice texture keeps its scale.
function metric(g, s){
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for(let i = 0; i < p.count; i++){
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    const [u, v] = ax > 0.5 ? [p.getY(i), p.getZ(i)] : ay > 0.5 ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, u / s, v / s);
  }
  return g;
}
function paintDeep(L){                           // the 40 ft trusses: Pratt panels with a mid-height strut
  L(0, 0.35, 6.1, 0.35, 0.7); L(0, 11.85, 6.1, 11.85, 0.7);
  L(0, 0, 0, 12.2, 0.45); L(6.1, 0, 6.1, 12.2, 0.45);
  L(0, 11.8, 6.1, 0.4, 0.35); L(0, 6.1, 6.1, 6.1, 0.15);
}
function paintLattice(L){                        // tower legs: double lattice
  L(0, 0, 4, 4, 0.25); L(0, 4, 4, 0, 0.25); L(0, 2, 4, 2, 0.18);
  L(0, 0, 0, 4, 0.2); L(4, 0, 4, 4, 0.2);
}
