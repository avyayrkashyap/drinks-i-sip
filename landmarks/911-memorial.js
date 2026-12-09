/* The National September 11 Memorial (Michael Arad with Peter Walker, 2011), at the World Trade Center.
   Two pools stand in the footprints of the Twin Towers. Water falls 30 feet down all four sides of each
   into a basin, then 20 feet more into a smaller square void at its centre. The names of the 2,983 people
   killed on September 11, 2001 and February 26, 1993 are cut through the bronze parapets around the
   pools. Some 400 swamp white oaks stand on the plaza, and among them the Survivor Tree, the Callery pear
   found in the rubble and nursed back to health, west of the South Pool. The museum's pavilion
   (Snøhetta, 2014) stands between the pools.

   Sources: OpenStreetMap for the pools and the plaza's paving. Each pool is a 54.3 m (176 ft) square, its
   sides on the site's grid 29.3° east of north. NYC Building Footprints for the pavilion (BIN 1088798,
   23.8 m) and the plaza's two vent buildings. The Memorial's published figures for the depths, the grove
   and the Survivor Tree. The void's size, the parapets' section and the pavilion's sloping roof are from
   photographs.

   This is a place of mourning, so it is drawn plainly: granite, bronze, water and trees, nothing added.
   The names appear only as their rows of cut bronze. At this scale they couldn't be read, and they
   mustn't be made up.

   The pools go below the street, where the city's ground would hide them, so each opening is cut with the
   stencil buffer: mark where it shows, clear the depth there, then draw the pool only inside the mark.
   That happens in the transparent pass, after the city's ground shadows and before its ink.

   Plan coordinates: metres from the plaza's middle, u along the pools' sides to the east-south-east, v to
   the north-north-east; the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, geo, rect, rng } from './chrysler.js';
import { slab } from './hudson-yards.js';

const GRID = 29.3 * Math.PI / 180;
const POOLS = [[-33.7, 51.9], [33.7, -51.9]];                 // the North Pool and the South Pool
const HALF = 27.15, LIP = 1.1, FALL = 9.1, VOID = 9.2, DROP = 6.1;
const PLAZA = [[-125, 88], [-54, -101], [33, -108], [100, -106], [51, 91]];
const PAVILION = [[25.2, 16.0], [6.3, 10.7], [4.4, -4.2], [64.6, -2.7], [56.7, 32.3]];
const VENTS = [[-87, -56, -33, 10], [-70, -45, -67, -35]];    // u0, u1, v0, v1 with room round them
const SURVIVOR = [-7, -57];
const toEN = ([u, v, ...rest]) => [u * Math.cos(GRID) + v * Math.sin(GRID), -u * Math.sin(GRID) + v * Math.cos(GRID), ...rest];

export default {
  name: 'National September 11 Memorial',
  lng: -74.0131285, lat: 40.7115847,
  hide: { bins: ['1088798'] },
  trees: grove(),
  build(){
    const k = kit(), pit = kit();
    const stone = plain(0x46423d, 0.8), bronze = facade(2.4, 1.1, 80, paintNames, 0.08), paving = facade(8, 8, 24, paintPaving, 0.03);
    const pavilion = facade(1.5, 4.2, 20, paintPavilion, 0.12);
    // inside the pools: drawn only where the openings show (see above)
    const cut = m => Object.assign(m, { transparent:true, stencilWrite:true, stencilRef:1, stencilFunc:THREE.EqualStencilFunc });
    const lip = cut(plain(0x2b2e31, 0.6)), falls = cut(facade(1.2, 1, 400, paintFalls, 0.05)), foam = cut(plain(0xdfe6e8, 0.7));
    const basin = cut(facade(4, 4, 32, paintBasin, 0.3)), dark = cut(plain(0x0b0d0f, 1));

    // the plaza, level over the dips the elevation model has where the pools are, with a kerb round it
    const holes = POOLS.map(([u, v]) => rect(u - HALF - LIP, v - HALF - LIP, u + HALF + LIP, v + HALF + LIP));
    k.add(floor(PLAZA, holes, 0.12), paving);
    k.add(walls(PLAZA, -3, 0.12, { bay:2, vz:1 }), stone);
    k.add(slab(PAVILION, 0, u => 23.8 - 8.5 * (u - 4) / 61), pavilion);

    for(const [u, v] of POOLS){
      const sq = h => rect(u - h, v - h, u + h, v + h), inward = h => sq(h).reverse();
      // the parapet: granite outside, its bronze top sloping up toward the pool like a lectern
      k.add(walls(sq(HALF + LIP), -3, 0.9, { bay:2, vz:1 }), stone);
      k.add(band(u, v, HALF + LIP, HALF, 0.9, 1.1, 2.4, 1.1), bronze);
      // the water comes over the weir just under the bronze, falls to the basin, crosses it and drops into the void
      pit.add(walls(inward(HALF), 0.45, 1.1, { bay:2, vz:1 }), lip);
      pit.add(walls(inward(HALF), -FALL, 0.45, { bay:1.2, vz:FALL + 0.45, v0:-FALL }), falls);
      pit.add(band(u, v, HALF, HALF - 1.6, -FALL, -FALL), foam);
      pit.add(band(u, v, HALF - 1.6, VOID + 0.5, -FALL, -FALL, 4, 4), basin);
      pit.add(band(u, v, VOID + 0.5, VOID, -FALL, -FALL), lip);
      pit.add(walls(inward(VOID), -FALL - DROP, -FALL, { bay:1.2, vz:DROP, v0:-FALL - DROP }), falls);
      pit.add(cap(sq(VOID), -FALL - DROP, 1), dark);
    }

    const g = k.group(), inside = pit.group();
    inside.children.forEach(m => { m.renderOrder = -1; m.userData.noShadow = true; });
    g.add(...inside.children, ...openings());
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

/* The openings at the bronze's inner edge, drawn twice before the pools: first to mark (stencil 1) where
   they show past everything already drawn, then to clear the depth there so the pools behind can draw.
   Neither writes colour; both are transparent so they come after the ground shadows (render order -10). */
function openings(){
  const quads = POOLS.map(([u, v]) => cap(rect(u - HALF, v - HALF, u + HALF, v + HALF), 1.1, 1));
  const geom = quads.length > 1 ? merge(quads) : quads[0];
  const common = { colorWrite:false, transparent:true, alphaTest:0.5, stencilWrite:true, stencilRef:1 };
  const mark = new THREE.MeshBasicMaterial({ ...common, depthWrite:false, stencilFunc:THREE.AlwaysStencilFunc,
    stencilZPass:THREE.ReplaceStencilOp, stencilZFail:THREE.ZeroStencilOp });
  const clear = new THREE.MeshBasicMaterial({ ...common, depthFunc:THREE.AlwaysDepth, stencilFunc:THREE.EqualStencilFunc });
  clear.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  gl_Position.z = gl_Position.w;'); };
  clear.customProgramCacheKey = () => 'memorial-clear';
  return [[mark, -3], [clear, -2]].map(([m, order]) => Object.assign(new THREE.Mesh(geom, m), { renderOrder:order, userData:{ noShadow:true } }));
}
function merge(gs){
  const g = new THREE.BufferGeometry();
  for(const a of ['position', 'normal', 'uv']) g.setAttribute(a, new THREE.Float32BufferAttribute(gs.flatMap(x => [...x.attributes[a].array]), gs[0].attributes[a].itemSize));
  return g;
}

/* The ring between two squares round (u, v), half a outside and b inside, at za on the outside and zb on
   the inside. Texture u runs along each side, v inward from the outer edge, tu by tv metres a tile. */
function band(u, v, a, b, za, zb, tu = 4, tv = 4){
  const P = [], U = [], O = rect(-a, -a, a, a), I = rect(-b, -b, b, b);
  for(let i = 0; i < 4; i++){
    const j = (i + 1) % 4, d = [(O[j][0] - O[i][0]) / (2 * a), (O[j][1] - O[i][1]) / (2 * a)];
    const uv = p => [((p[0] - O[i][0]) * d[0] + (p[1] - O[i][1]) * d[1]) / tu, ((p[1] - O[i][1]) * d[0] - (p[0] - O[i][0]) * d[1]) / tv];
    for(const [p, z] of [[O[i], za], [O[j], za], [I[j], zb], [O[i], za], [I[j], zb], [I[i], zb]]){ P.push(u + p[0], v + p[1], z); U.push(...uv(p)); }
  }
  const g = geo(P, new Array(P.length).fill(0), U);
  g.computeVertexNormals();
  return g;
}
// A level floor over a ring with holes, facing up; texture in plan metres / 8.
function floor(ring, holes, z){
  const all = [ring, ...holes].flat(), P = [], N = [], U = [], V = r => r.map(p => new THREE.Vector2(p[0], p[1]));
  for(const t of THREE.ShapeUtils.triangulateShape(V(ring), holes.map(V))){
    let [a, b, c] = t.map(i => all[i]);
    if((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) [b, c] = [c, b];
    for(const [x, y] of [a, b, c]){ P.push(x, y, z); N.push(0, 0, 1); U.push(x / 8, y / 8); }
  }
  return geo(P, N, U);
}

// The grove: oaks in rows along the paving's bands, clear of the pools' walks, the pavilion, the vents and
// the Survivor Tree. In metres east/north of the anchor, for the city to plant as its own trees.
function grove(){
  const r = rng(2001), out = [], [su, sv] = SURVIVOR;
  const inPlaza = (u, v) => PLAZA.every(([au, av], i) => {
    const [bu, bv] = PLAZA[(i + 1) % PLAZA.length];
    return ((bu - au) * (v - av) - (bv - av) * (u - au)) / Math.hypot(bu - au, bv - av) > 3;
  });
  const clear = (u, v) => POOLS.every(([pu, pv]) => Math.max(Math.abs(u - pu), Math.abs(v - pv)) > HALF + LIP + 6)
    && !(u > -0.6 && u < 69.6 && v > -9.2 && v < 37.3)
    && VENTS.every(([u0, u1, v0, v1]) => u < u0 || u > u1 || v < v0 || v > v1)
    && Math.hypot(u - su, v - sv) > 7;
  for(let v = -104, row = 0; v < 92; v += 6.8, row++) for(let u = -128 + (row % 2) * 3.2; u < 102; u += 6.4){
    const p = [u + r() - 0.5, v + r() - 0.5];
    if(inPlaza(...p) && clear(...p)) out.push([...p, 10.5 + 2 * r(), 3.4 + 0.6 * r(), r() < 0.5 ? '#4b6530' : '#53703a']);
  }
  out.push([su, sv, 9, 3.8, '#66873a']);                         // the Survivor Tree, a little lighter
  return out.map(toEN);
}

// Falling water: the weir's comb splits it into even streams that run together into white veils, over
// black granite, and foam where it lands. One tile is a wall's full height.
function paintFalls(R){
  const r = rng(911);
  R(0, 0, 1.2, 1, '#2e3438');
  for(let x = 0; x < 1.2; x += 0.024) R(x, 1 - 0.55 - 0.45 * r(), x + 0.008 + 0.006 * r(), 1, `rgba(226,233,236,${0.55 + 0.35 * r()})`, 0.15, 0.3);
  for(let i = 0; i < 40; i++){ const x = r() * 1.15; R(x, 0, x + 0.02 + 0.05 * r(), 0.2 + 0.6 * r(), `rgba(240,244,246,${0.25 + 0.3 * r()})`, 0.1, 0.35); }
  R(0, 0, 1.2, 0.06, 'rgba(245,248,249,0.9)', 0.05, 0.5);
}
// The basin: dark water with ripples running from the falls toward the void.
function paintBasin(R){
  R(0, 0, 4, 4, '#3b4a54', 0.5, 0.1);
  for(let y = 0.3; y < 4; y += 0.8) R(0, y, 4, y + 0.05, 'rgba(214,224,228,0.45)', 0.2, 0.2);
}
// The bronze: rows of names cut through it, drawn only as rows of dark cuts. Its inner edge is a lighter lip.
function paintNames(R){
  const r = rng(2983);
  R(0, 0, 2.4, 1.1, '#4d3c2c', 0, 0.45);
  for(let y = 0.16; y < 1; y += 0.13)
    for(let x = 0.05 + r() * 0.1; x < 2.35;){ const w = 0.2 + r() * 0.35; R(x, y, Math.min(x + w, 2.35), y + 0.035, '#17110c', 0, 0.9); x += w + 0.08 + r() * 0.06; }
  R(0, 1.04, 2.4, 1.1, '#6a5440', 0, 0.4);
}
// The plaza's granite, laid in long bands parallel to the pools.
function paintPaving(R){
  R(0, 0, 8, 8, '#bdb7ac');
  for(let y = 0; y < 8; y += 0.8){ R(0, y, 8, y + 0.03, '#a59f94'); R((y * 2.7) % 8, y, (y * 2.7) % 8 + 0.03, y + 0.8, '#aaa498'); }
}
// The pavilion: glass behind bands of polished steel.
function paintPavilion(R){
  R(0, 0, 1.5, 4.2, '#3d4a55', 1, 0.06);
  R(0, 0, 0.55, 4.2, '#c7cbcd', 0.35, 0.25);
  R(0.9, 0, 1.05, 4.2, '#aeb4b8', 0.35, 0.25);
}
