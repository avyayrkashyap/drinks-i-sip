/* Queensboro Bridge, the Ed Koch Queensboro Bridge (Gustav Lindenthal, Henry Hornbostel, 1909).

   Alignment: the OpenStreetMap outline of the bridge (way 500906008), which marks every pier under both
   trusses; its pier spacing (139, 300, 192, 361, 143 m) matches the published spans of 459, 984, 630,
   1,182 and 469 ft, 3,724 ft from anchor pier to anchor pier, and puts the trusses 33.5 m apart.
   Published figures: clearance 130 ft (40 m), the four steel towers over the river and island piers with
   their finials about 350 ft (107 m) above the water; a cantilever bridge whose top chords are eyebar
   chains, so the profile rises to a peak over each tower and sags between, and drops to the anchor piers
   at the ends. Masonry piers under the towers; steel approach viaducts to Queens Plaza and Second Avenue,
   graded to the city's terrain. Colour: grey-beige steel, granite piers.

   The anchor is the middle of the west channel span (terrain 1.6 m there). Local frame: x along the
   bridge from Queens to Manhattan (bearing 299.84°), y to its left (south-west), z up. */
import * as THREE from 'three';
import { plain, kit, box, geo } from './chrysler.js';
import { stone } from './st-patricks.js';
import { girder, necklace, truss, sag, steps, lerpPts, hangers, viaduct } from './brooklyn-bridge.js';

const BEARING = 299.84;
const P = [-811.5, -672.5, -372.5, -180.5, 180.5, 323.5];          // the six piers, Queens to Manhattan
const Y = 16.75, PEAK = 92, BOT = 40;

export default {
  name: 'Queensboro Bridge',
  lng: -73.9572765, lat: 40.7580740, z: 1.56,
  hide: { bins: [] },
  build(){
    const k = kit();
    const steel = plain(0xa59f91, 0.75), dark = plain(0x77726a, 0.85), asphalt = plain(0x7b776f, 0.95);
    const granite = stone(0xbcb4a3, { course:0.9, block:1.8 });
    const web = truss(6, 6, 18, paintWeb, '#a59f91');
    const ground = x => lerpPts([[-1494.5, 4.0], [-1100, 3.7], [-900, 2.4], [-811.5, 2.0], [250, 4.0], [323.5, 12.0], [400, 13.0], [584, 19.3]], x) - 0.6;
    const bot = x => BOT + 1.5 * Math.cos(Math.PI * Math.min(1, Math.abs(x - (P[0] + P[5]) / 2) / ((P[5] - P[0]) / 2))) ;   // a gentle camber
    // the top chord: chains from tower to tower, falling to the anchor piers
    const chain = [[P[0], BOT + 14]];
    for(let i = 1; i < 5; i++){
      if(i > 1) chain.push(...sag(P[i - 1], PEAK, P[i], PEAK, i === 3 ? 26 : 38, 16).slice(1));
      else chain.push(...sag(P[0], BOT + 14, P[1], PEAK, 10, 10).slice(1));
    }
    chain.push(...sag(P[4], PEAK, P[5], BOT + 14, 10, 10).slice(1));
    const top = x => lerpPts(chain, x);

    // the two trusses: open web between the deck chord and the chains; the deck between them
    const xs = [...new Set(chain.map(p => p[0]))].sort((a, b) => a - b);
    for(const y of [-Y, Y]) panel(k, xs, top, bot, y, web);
    for(const y of [-Y, Y]) for(const [f, z] of [[top, 0], [bot, 0]]) chord(k, xs, x => f(x) + z, y, 1.4, steel);
    for(const y of [-Y, Y]) necklace(k, chain.map(([x, z]) => [x, z + 0.7]), y);
    girder(k, xs, x => bot(x) + 1.2, x => bot(x) - 1.5, -Y - 4.5, Y + 4.5, { side:dark, top:asphalt, bottom:dark, bay:6, depth:2.7, ends:false });
    girder(k, xs, x => bot(x) + 10.5, x => bot(x) + 9.6, -Y + 1, Y - 1, { side:dark, top:asphalt, bottom:dark, bay:6, depth:0.9, ends:false });   // upper deck
    // verticals at every panel point, read as lines
    const lines = [];
    for(const x of steps(P[0], P[5], 12)) for(const y of [-Y, Y]) lines.push([x, y, bot(x)], [x, y, top(x)]);

    // towers over the four river and island piers: posts above the chains, a portal, four finials
    for(const [i, x] of P.entries()){
      const big = i > 0 && i < 5;
      for(const y of [-Y, Y]){
        k.add(box(x, y, -3, big ? 12 : 16, 8, bot(x) - 1), granite);                // masonry pier
        k.add(box(x, y, bot(x) - 4, big ? 13 : 17, 9, 2.5), granite);
        if(!big) continue;
        k.add(box(x, y, bot(x), 3.4, 3.4, PEAK + 4 - bot(x)), steel);
        for(const dx of [-2.2, 2.2]){                                                 // the finials
          k.add(box(x + dx, y, PEAK + 2, 1.4, 1.4, 6), steel);
          k.add(new THREE.ConeGeometry(0.9, 9, 6).rotateX(Math.PI / 2).translate(x + dx, y, PEAK + 12.5).toNonIndexed(), steel);
        }
      }
      if(big){ k.add(box(x, 0, PEAK - 6, 2.4, 2 * Y, 3), steel); k.add(box(x, 0, bot(x) + 14, 2.0, 2 * Y, 2), steel); }
    }
    // the approaches: deck girders on steel bents down to Queens Plaza and Second Avenue
    const road = x => x < P[0] ? lerpPts([[-1494.5, 4.0], [P[0], bot(P[0]) + 1.2]], x) : lerpPts([[P[5], bot(P[5]) + 1.2], [584, 19.3]], x);
    for(const [x0, x1] of [[-1494.5, P[0]], [P[5], 584]]) viaduct(k, x0, x1, road, ground, Y + 2, { deck:asphalt, steel, depth:2.6 });

    const g = k.group();
    g.add(hangers(lines, 0x77726a));
    g.rotation.z = (90 - BEARING) * Math.PI / 180;
    return new THREE.Group().add(g);
  }
};

// A vertical sheet at y between bot(x) and top(x), u = x / 6, v = z / 6 (the web texture in metres).
function panel(k, xs, top, bot, y, mat){
  const P = [], N = [], U = [];
  for(let i = 0; i + 1 < xs.length; i++){
    const a = xs[i], b = xs[i + 1];
    for(const [x, z] of [[a, bot(a)], [b, bot(b)], [b, top(b)], [a, bot(a)], [b, top(b)], [a, top(a)]]){ P.push(x, y, z); N.push(0, -1, 0); U.push(x / 6, z / 6); }
  }
  k.add(geo(P, N, U), mat);
}
// A chord: a square bar of side w along the profile f(x) at y.
function chord(k, xs, f, y, w, mat){
  for(let i = 0; i + 1 < xs.length; i++){
    const a = xs[i], b = xs[i + 1], za = f(a), zb = f(b), L = Math.hypot(b - a, zb - za);
    k.add(new THREE.BoxGeometry(L, w, w).toNonIndexed().rotateY(-Math.atan2(zb - za, b - a)).translate((a + b) / 2, y, (za + zb) / 2), mat);
  }
}
function paintWeb(L){                            // a double-intersection lattice, 6 m panels
  L(0, 0, 6, 6, 0.32); L(0, 6, 6, 0, 0.32); L(0, 3, 3, 6, 0.18); L(3, 0, 6, 3, 0.18); L(0, 3, 3, 0, 0.18); L(3, 6, 6, 3, 0.18);
}
