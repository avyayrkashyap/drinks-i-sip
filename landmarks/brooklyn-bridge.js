/* Brooklyn Bridge (John A. and Washington Roebling, 1883).

   Alignment: the OpenStreetMap outline of the river spans (way 375157262), 1,054 m from anchorage to
   anchorage, which matches the published 930 + 1,595.5 + 930 ft; the towers stand 283.5 m in from each
   end. Published figures (Wikipedia, NYC DOT, HAER): towers 276.5 ft (84.3 m) above high water, 140 x
   59 ft at the waterline, each pierced by two pointed arches 117 ft high over the roadway; deck 85 ft
   (25.9 m) wide on six stiffening trusses, about 127 ft clear at mid-span; four 15.75 in cables; the
   anchorages 119 x 129 ft and about 85 ft high; the approaches 1,562 ft (Manhattan) and 971 ft
   (Brooklyn) on masonry arches down to street level, grades taken from the city's terrain (USGS 3DEP
   via the AWS terrarium tiles that nyc.html draws). The elevated promenade runs between the inner
   trusses; diagonal stays fan from each tower top across about a third of each span.
   Colours: grey-buff granite towers and anchorages, the steel in "Brooklyn Bridge tan".

   The anchor is the middle of the main span, over the water (terrain 0.4 m there), so heights are
   metres above the river. Local frame: x along the bridge from Manhattan to Brooklyn (bearing 136.35°),
   y to its left (north-east), z up.

   This file also exports the bridge kit the other bridge modules use: girders along a profile, cables,
   hangers drawn as lines, alpha-cut truss materials that turn solid in the distance. */
import * as THREE from 'three';
import { plain, kit, walls, cap, box, geo, facade } from './chrysler.js';
import { stone } from './st-patricks.js';

const BEARING = 136.35;
const T = 243.15, A = 526.65, AL = 36;          // tower x, anchorage river face x, anchorage length
const ROAD = 12.95;                              // half the deck width

export default {
  name: 'Brooklyn Bridge',
  lng: -73.9963595, lat: 40.7056921, z: 0.4,
  hide: { bins: [] },
  build(){
    const k = kit();
    const granite = stone(0xc9c1b1, { course:0.9, block:1.8 }), tan = plain(0xc5b08a, 0.7), dark = plain(0x8a8070, 0.8);
    const asphalt = plain(0x7b776f, 0.95), wood = plain(0x9c8463, 0.9);
    const side = truss(4.6, 5.2, 24, paintTruss, '#c5b08a'), inner = truss(4.6, 9.6, 20, paintInner, '#c5b08a');
    const arches = facade(14, 30, 6, paintArcade, 0.03);

    // the roadway: a parabolic main span, side spans falling to the anchorages, then the approaches to the street
    const deck = x => { const ax = Math.abs(x);
      return ax <= T ? 43 - 5 * (x / T) ** 2 : ax <= A ? 38 - 11 * (ax - T) / (A - T) : ax <= A + AL ? 27 :
             x < 0 ? lerp(27, 11.9, (ax - A - AL) / (1000 - A - AL)) : lerp(27, 20.5, (ax - A - AL) / (830 - A - AL)); };
    const ground = x => x < 0 ? lerpPts([[-562, 5.1], [-627, 6.4], [-727, 3.9], [-827, 4.2], [-927, 7.5], [-1000, 11.9]], x)
                              : lerpPts([[563, 7.7], [623, 9.7], [723, 13.0], [830, 20.5]], x);
    const span = steps(-A - AL, A + AL, 8.0).concat([-T, T, -A, A]).sort((a, b) => a - b);
    girder(k, span, x => deck(x), x => deck(x) - 5.2, -ROAD, ROAD, { side, top:asphalt, bottom:dark, bay:4.6, depth:5.2 });
    girder(k, span.filter(x => Math.abs(x) <= A + AL), x => deck(x) + 4.4, x => deck(x) - 5.2, -2.9, 2.9, { side:inner, top:wood, bottom:dark, bay:4.6, depth:9.6 });
    for(const s of [-1, 1]){
      const xs = steps(s < 0 ? -1000 : A + AL, s < 0 ? -A - AL : 830, 14);
      girder(k, xs, x => deck(x), ground, -ROAD - 1, ROAD + 1, { side:arches, top:asphalt, bottom:granite, bay:14, depth:30, fromTop:true });
      // the anchorage: a granite block the roadway runs over
      const x0 = s * A, x1 = s * (A + AL), r = [[Math.min(x0, x1), -19.7], [Math.max(x0, x1), -19.7], [Math.max(x0, x1), 19.7], [Math.min(x0, x1), 19.7]];
      k.add(walls(r, -1, 26.8), granite); k.add(cap(r, 26.8, 1), granite);
      tower(k, s * T, granite);
    }

    // cables, hangers and the diagonal stays
    const lines = [];
    for(const y of [-12.6, -3.4, 3.4, 12.6]){
      const inr = Math.abs(y) < 5, foot = x => deck(x) + (inr ? 4.4 : 0.8);
      const main = sag(-T, 81, T, 81, 34.5, 40), west = sag(-A - 14, 25.5, -T, 81, 7.5, 18), east = sag(T, 81, A + 14, 25.5, 7.5, 18);
      for(const c of [west, main, east]) cable(k, tan, c, y, 0.24);
      for(const c of [west, main, east]) for(const x of steps(c[0][0], c.at(-1)[0], 4.6).slice(1, -1))
        if(Math.abs(x) < A && Math.abs(Math.abs(x) - T) > 9) lines.push([x, y, lerpPts(c, x)], [x, y, foot(x)]);
      for(const xt of [-T, T]) for(const dir of [-1, 1]) for(let d = 14; d <= 160; d += 7.3)
        lines.push([xt + dir * 7.8, y, 77], [xt + dir * d, y, foot(xt + dir * d)]);
    }
    const g = k.group();
    g.add(hangers(lines, 0x6d665a));
    g.rotation.z = (90 - BEARING) * Math.PI / 180;
    return new THREE.Group().add(g);
  }
};

/* A tower at x: a battered granite pier to the roadway, then two pointed arches between three piers, the
   cornice and the cable saddles under the coping at 84.3 m. */
function tower(k, x, mat){
  k.add(box(x, 0, -2, 21, 46, 4), mat);                                        // the caisson's footing
  k.add(box(x, 0, 2, 18, 42.7, 35.5), mat);
  const sh = new THREE.Shape(), pts = [[-21.1, 37.5]];
  for(const [y0, y1] of [[-13.9, -3.6], [3.6, 13.9]]){
    const w = y1 - y0, zs = 72 - 0.866 * w;
    pts.push([y0, 37.5], [y0, zs]);
    for(let i = 1; i <= 6; i++){ const a = i / 6 * Math.PI / 3; pts.push([y1 - w * Math.cos(a), zs + w * Math.sin(a)]); }
    for(let i = 5; i >= 0; i--){ const a = i / 6 * Math.PI / 3; pts.push([y0 + w * Math.cos(a), zs + w * Math.sin(a)]); }
    pts.push([y1, 37.5]);
  }
  pts.push([21.1, 37.5], [20.4, 84.3], [-20.4, 84.3]);
  pts.forEach(([y, z], i) => i ? sh.lineTo(y, z) : sh.moveTo(y, z));
  const g = new THREE.ExtrudeGeometry(sh, { depth:16.4, bevelEnabled:false, curveSegments:1 });
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, x - 8.2, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
  k.add(g, mat);
  k.add(box(x, 0, 78.6, 17.6, 43.4, 1.6), mat);                                // cornice
  k.add(box(x, 0, 84.3, 15.4, 39.6, 0.8), mat);                                // coping
}

/* ================================================================ bridge kit */
export const lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t));
export const lerpPts = (pts, x) => { if(x <= pts[0][0]) return pts[0][1];
  for(let i = 1; i < pts.length; i++) if(x <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
  return pts.at(-1)[1]; };
// x0..x1 in about `step` metre steps, both ends included
export const steps = (x0, x1, step) => { const n = Math.max(1, Math.round((x1 - x0) / step)); return Array.from({ length:n + 1 }, (_, i) => x0 + (x1 - x0) * i / n); };
// A parabolic cable from (x0, z0) to (x1, z1) dropping `drop` below the chord at mid-span: n + 1 points [x, z].
export const sag = (x0, z0, x1, z1, drop, n) => steps(x0, x1, (x1 - x0) / n).map(x => { const t = (x - x0) / (x1 - x0); return [x, z0 + (z1 - z0) * t - 4 * drop * t * (1 - t)]; });

/* A girder (or viaduct) along the bridge: for each x in xs, from bot(x) to top(x), y0..y1 wide. The sides
   take `side` with u = x / bay and v = (z - bottom) / depth (or measured down from the top with fromTop). */
export function girder(k, xs, top, bot, y0, y1, { side, top:topMat, bottom, bay = 4, depth = 5, fromTop = false, ends = true }){
  const S = [], SN = [], SU = [], Tp = [], TN = [], TU = [], B = [], BN = [], BU = [];
  const v = (z, x) => fromTop ? 1 - (top(x) - z) / depth : (z - bot(x)) / depth;
  for(let i = 0; i + 1 < xs.length; i++){
    const a = xs[i], b = xs[i + 1];
    if(b - a < 1e-6) continue;
    const ta = top(a), tb = top(b), ba = bot(a), bb = bot(b);
    for(const [y, s] of [[y0, -1], [y1, 1]]){
      const q = [[a, ba], [b, bb], [b, tb], [a, ba], [b, tb], [a, ta]];
      for(const [x, z] of (s < 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]])){ S.push(x, y, z); SN.push(0, s, 0); SU.push(x / bay, v(z, x)); }
    }
    const tn = norm3([-(tb - ta), 0, b - a]);
    for(const [x, y, z] of [[a, y0, ta], [b, y0, tb], [b, y1, tb], [a, y0, ta], [b, y1, tb], [a, y1, ta]]){ Tp.push(x, y, z); TN.push(...tn); TU.push(x / 8, y / 8); }
    const bn = norm3([bb - ba, 0, -(b - a)]);
    for(const [x, y, z] of [[a, y0, ba], [b, y1, bb], [b, y0, bb], [a, y0, ba], [a, y1, ba], [b, y1, bb]]){ B.push(x, y, z); BN.push(...bn); BU.push(x / 8, y / 8); }
  }
  if(ends) for(const [x, s] of [[xs[0], -1], [xs.at(-1), 1]]){
    const t = top(x), bt = bot(x), q = [[x, y0, bt], [x, y1, bt], [x, y1, t], [x, y0, bt], [x, y1, t], [x, y0, t]];
    for(const p of (s > 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]])){ B.push(...p); BN.push(s, 0, 0); BU.push(p[1] / 8, p[2] / 8); }
  }
  topMat.userData.road = true;                 // lit by its own lamps after dark (city.js)
  k.add(geo(S, SN, SU), side); k.add(geo(Tp, TN, TU), topMat); k.add(geo(B, BN, BU), bottom);
}
const norm3 = v => { const l = Math.hypot(...v) || 1; return v.map(c => c / l); };

// The string of lamps along a cable (or anything else through points [[x, z], ...] at y, x rising), about 12 m apart.
// Not drawn as they are: city.js lights them after dark.
const LAMPS = new THREE.PointsMaterial({ visible:false });
export function necklace(k, pts, y){
  const P = steps(pts[0][0], pts.at(-1)[0], 12).flatMap(x => [x, y, lerpPts(pts, x) + 0.5]), none = P.map(() => 0);
  k.add(geo(P, none, none.slice(P.length / 3)), LAMPS);
}
// A cable through points [[x, z], ...] at y: a square tube r across, no end caps, with its lamps unless `lamps` is false.
export function cable(k, mat, pts, y, r, lamps = true){
  if(lamps) necklace(k, pts, y);
  const P = [], N = [], U = [];
  for(let i = 0; i + 1 < pts.length; i++){
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], d = norm3([x1 - x0, 0, z1 - z0]), up = [-d[2], 0, d[0]];
    const ring = [[0, 1, 0], up, [0, -1, 0], up.map(c => -c)];
    for(let j = 0; j < 4; j++){
      const n0 = ring[j], n1 = ring[(j + 1) % 4], c0 = n0.map((c, m) => (c + n1[m]) * 0.5), nn = norm3(c0);
      const p = (x, z, n) => [x + n[0] * r, y + n[1] * r, z + n[2] * r];
      const q = [p(x0, z0, n0), p(x1, z1, n1), p(x1, z1, n0), p(x0, z0, n0), p(x0, z0, n1), p(x1, z1, n1)];
      for(const v of q){ P.push(...v); N.push(...nn); U.push(0, 0); }
    }
  }
  // keep faces outward whichever way the polyline runs
  const g = geo(P, N, U);
  if(pts.length > 1 && pts[1][0] < pts[0][0]) flip(g);
  k.add(g, mat);
}
function flip(g){ const p = g.attributes.position.array; for(let i = 0; i < p.length; i += 9) for(let c = 0; c < 3; c++){ const t = p[i + 3 + c]; p[i + 3 + c] = p[i + 6 + c]; p[i + 6 + c] = t; } }
// Hangers, stays and other thin members: one draw of 1-pixel lines. pairs = [a, b, a, b, ...] as [x, y, z].
export function hangers(pairs, hex){
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pairs.flat(), 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color:hex }));
}
/* An open-web truss: members painted white on black (L(x0, y0, x1, y1, width) in metres) make an alpha
   map; the steel itself is one flat colour. Instead of a hard alpha cut, each pixel is kept or dropped
   against a 4x4 ordered dither of the (mipmapped) coverage, so up close the members are crisp and far
   off the lattice thins to the right amount of see-through haze, never to a black or solid sheet. */
export function truss(wm, hm, ppm, paint, hex){
  const c = Object.assign(document.createElement('canvas'), { width:Math.round(wm * ppm), height:Math.round(hm * ppm) });
  const g = c.getContext('2d'), H = c.height;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, H);
  g.strokeStyle = '#fff'; g.lineCap = 'square';
  paint((x0, y0, x1, y1, w) => { g.lineWidth = Math.max(1.5, w * ppm); g.beginPath(); g.moveTo(x0 * ppm, H - y0 * ppm); g.lineTo(x1 * ppm, H - y1 * ppm); g.stroke(); });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ color:hex, alphaMap:t, alphaTest:0.5, side:THREE.DoubleSide, roughness:0.7 });
  m.shadowSide = THREE.FrontSide;            // only the sunward face of a truss casts, so the far truss never shades the deck
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `{
        ivec2 q = ivec2(mod(gl_FragCoord.xy, 4.0));
        const float B[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
        if(diffuseColor.a < (B[q.x + 4 * q.y] + 0.5) / 16.0) discard;
        diffuseColor.a = 1.0; }`);
  };
  m.customProgramCacheKey = () => 'lm-truss-dither';
  return m;
}

/* A steel approach viaduct from x0 to x1: a plate-girder deck `depth` deep and `half` wide each side,
   on bents every `span` m: three columns and a cap beam, from the ground to the deck. */
export function viaduct(k, x0, x1, top, ground, half, { deck, steel, depth = 2.2, span = 28 }){
  girder(k, steps(x0, x1, 12), top, x => top(x) - depth, -half, half, { side:steel, top:deck, bottom:steel, bay:6, depth });
  for(const x of steps(x0, x1, span).slice(1, -1)){
    const zb = top(x) - depth, g = ground(x) - 0.5;
    if(zb - g < 2) continue;
    k.add(box(x, 0, zb - 1.3, 1.5, 2 * half - 1.5, 1.3), steel);
    for(const y of [-0.72 * half, 0, 0.72 * half]) k.add(walls([[x - 0.6, y - 0.6], [x + 0.6, y - 0.6], [x + 0.6, y + 0.6], [x - 0.6, y + 0.6]], g, zb - 1.3), steel);
  }
}

/* ---------------------------------------------------------------- textures */
function paintTruss(L){                       // 4.6 m panel, 5.2 m deep: chords, a vertical, crossed diagonals
  L(0, 0.25, 4.6, 0.25, 0.5); L(0, 4.95, 4.6, 4.95, 0.5);
  L(0, 0, 0, 5.2, 0.35); L(4.6, 0, 4.6, 5.2, 0.35);
  L(0, 0.3, 4.6, 4.9, 0.18); L(0, 4.9, 4.6, 0.3, 0.18);
}
function paintInner(L){                       // the inner trusses carry the promenade: 9.6 m deep
  L(0, 0.25, 4.6, 0.25, 0.5); L(0, 5.0, 4.6, 5.0, 0.4); L(0, 9.35, 4.6, 9.35, 0.5);
  L(0, 0, 0, 9.6, 0.35); L(4.6, 0, 4.6, 9.6, 0.35);
  L(0, 0.3, 4.6, 4.9, 0.18); L(0, 4.9, 4.6, 0.3, 0.18);
  for(let x = 0; x < 4.6; x += 1.15) L(x, 5.0, x, 6.1, 0.08);   // promenade railings
  L(0, 6.1, 4.6, 6.1, 0.1);
}
function paintArcade(R, A){                   // approach viaduct: granite with arches, measured down from the parapet at 30 m
  R(0, 0, 14, 30, '#c4bcab');
  A(2.5, 0, 11.5, 23.5, '#4b4740');
  R(0, 28.6, 14, 30, '#b5ad9c');
  for(let y = 1; y < 30; y += 1.1) R(0, y, 14, y + 0.05, '#b8b09f');
}
