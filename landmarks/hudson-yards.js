/* Hudson Yards (2016–2022), over the West Side rail yards: 10, 15, 30, 35 and 50 Hudson Yards, the
   mall (20 Hudson Yards), the Shed and the Vessel, as one piece.

   Sources: NYC Building Footprints for every outline (BINs below; 10 Hudson Yards' record carries only
   45 m and 30 Hudson Yards' covers the mall's whole lot, so the city drew them wrong) and published
   figures for heights: 30 HY 1,270 ft (387 m) with the Edge, a glass-floored wedge jutting 24 m out at
   335 m; 35 HY 1,009 ft (308 m) in limestone and glass, stepping back; 15 HY 917 ft (280 m), glass,
   flaring at the crown; 10 HY 895 ft (273 m) with its top cut on a slant; 50 HY 985 ft (300 m) on a
   broad base, stepping in; the Shed's quilted shell 37 m tall over its base; the Vessel 46 m tall, a
   copper-clad lattice of 154 flights of stairs widening from 15 m across to 46 m.

   Plan coordinates: metres from the Vessel on the West Side grid, s along the cross streets to the
   east-south-east, a up the avenues to the north-north-east; the group turns them to true east/north.
   Setbacks and crowns follow photographs, so they're close rather than measured. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, geo, rect } from './chrysler.js';

const GRID = 28.8 * Math.PI / 180;

export default {
  name: 'Hudson Yards',
  lng: -74.00217, lat: 40.75374,
  hide: { bins: ['1088961', '1089323', '1089411', '1091590', '1090274', '1091045', '1090391', '1090967'] },
  build(){
    const k = kit();
    const glass = facade(1.5, 4.2, 20, paintGlass(['#46596b', '#3c4e60']), 0.1);
    const silver = facade(1.5, 4.2, 20, paintGlass(['#6f8294', '#617487']), 0.1);
    const blue = facade(1.5, 4.2, 20, paintGlass(['#355a7a', '#2e4f6d']), 0.1);
    const stone = facade(3, 4.2, 20, paintLimestone, 0.06), mallFace = facade(4, 6, 16, paintMall, 0.08);
    const quilt = facade(6, 6, 16, paintQuilt), roof = plain(0x8f8d88, 0.9), deck = plain(0xd9d6cf, 0.8);
    const tower = (r, z0, z1, mat) => { k.add(walls(r, z0, z1, { bay:1.5, vz:4.2 }), mat); k.add(cap(r, z1, 1), roof); };

    // 10 Hudson Yards: a slab whose top is sliced down toward the south-east
    k.add(slab(rect(70, -100, 141, -52), 0, (s, a) => 273 - 26 * (s - 70) / 71), silver);
    // 20 Hudson Yards, the mall, between it and 30 along Tenth Avenue
    tower(rect(54, -48, 158, 52), 0, 44, mallFace);
    // 30 Hudson Yards: narrowing as it rises, its crown cut on a slant, the Edge jutting south at 335 m
    for(const [z0, z1, i] of [[0, 120, 0], [120, 240, 2.5], [240, 330, 5]]) tower(rect(100 + i, 54 + i, 160 - i, 111 - i), z0, z1, glass);
    k.add(slab(rect(106, 60, 154, 105), 330, (s, a) => 387 - 30 * (a - 60) / 45), glass);
    edge(k, deck, 130, 60, 335);
    // 35 Hudson Yards: limestone and glass, stepping back on the north and west
    let r35 = [-80, 55, -27, 112];
    for(const [z0, z1] of [[0, 120], [120, 200], [200, 262], [262, 308]]){
      tower(rect(r35[0], r35[1], r35[2], r35[3]), z0, z1, stone);
      r35 = [r35[0] + 6, r35[1] + 2, r35[2] - 1, r35[3] - 8];
    }
    // 15 Hudson Yards: glass tubes bundled, the crown flaring out
    tower(rect(-12, -84, 31, -43), 0, 250, blue);
    k.add(flare(rect(-12, -84, 31, -43), 250, 280, 3), blue);
    k.add(cap(rect(-15, -87, 34, -40), 280, 1), roof);
    // the Shed, its quilted shell nested over the arts building beside 15
    k.add(walls(chamfered(-81, -88, -50, -39, 4), 0, 37, { bay:6, vz:6 }), quilt);
    k.add(cap(chamfered(-81, -88, -50, -39, 4), 37, 1), quilt);
    // 50 Hudson Yards, across Tenth: a broad base stepping in twice
    tower(rect(64, 137, 157, 184), 0, 62, silver);
    tower(rect(70, 139, 151, 182), 62, 205, silver);
    tower(rect(80, 142, 141, 179), 205, 300, silver);

    const g = k.group();
    g.add(vessel());
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

// A prism over ring from z0 up to a top that varies across the plan, top(s, a), capped on the slant.
export function slab(ring, z0, top){
  const P = [], N = [], U = [], n = ring.length;
  for(let i = 0; i < n; i++){
    const [ax, ay] = ring[i], [bx, by] = ring[(i + 1) % n], L = Math.hypot(bx - ax, by - ay), nx = (by - ay) / L, ny = -(bx - ax) / L;
    const ta = top(ax, ay), tb = top(bx, by);
    for(const [x, y, z, u] of [[ax, ay, z0, 0], [bx, by, z0, L], [bx, by, tb, L], [ax, ay, z0, 0], [bx, by, tb, L], [ax, ay, ta, 0]]){
      P.push(x, y, z); N.push(nx, ny, 0); U.push(u / 1.5, z / 4.2);
    }
  }
  const c = cap(ring, 0, 1), cp = c.attributes.position;
  for(let i = 0; i < cp.count; i++) cp.setZ(i, top(cp.getX(i), cp.getY(i)));
  const walls = geo(P, N, U);
  c.computeVertexNormals();
  return mergeTwo(walls, c);
}
// Walls that lean out by d over their height: the crown of 15 Hudson Yards.
function flare(ring, z0, z1, d){
  const P = [], N = [], U = [], n = ring.length, cx = ring.reduce((s, p) => s + p[0], 0) / n, cy = ring.reduce((s, p) => s + p[1], 0) / n;
  const out = ([x, y]) => { const l = Math.hypot(x - cx, y - cy); return [x + (x - cx) / l * d * 1.4, y + (y - cy) / l * d * 1.4]; };
  for(let i = 0; i < n; i++){
    const a = ring[i], b = ring[(i + 1) % n], A = out(a), B = out(b), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L;
    for(const [p, z, u] of [[a, z0, 0], [b, z0, L], [B, z1, L], [a, z0, 0], [B, z1, L], [A, z1, 0]]){ P.push(p[0], p[1], z); N.push(nx, ny, .3); U.push(u / 1.5, z / 4.2); }
  }
  return geo(P, N, U);
}
const chamfered = (x0, y0, x1, y1, c) => [[x0 + c, y0], [x1 - c, y0], [x1, y0 + c], [x1, y1 - c], [x1 - c, y1], [x0 + c, y1], [x0, y1 - c], [x0, y0 + c]];
function mergeTwo(a, b){
  const g = new THREE.BufferGeometry();
  for(const k of ['position', 'normal', 'uv']){
    const x = a.attributes[k], y = b.index ? b.toNonIndexed().attributes[k] : b.attributes[k];
    g.setAttribute(k, new THREE.Float32BufferAttribute([...x.array, ...y.array], x.itemSize));
  }
  return g;
}

// The Edge: a wedge of floor 24 m out from the tower's south face, glass walls leaning outward.
function edge(k, deck, s, a, z){
  const tip = [s, a - 24], left = [s - 15, a], right = [s + 15, a];
  const floor = [left, right, tip];
  k.add(cap(floor.map(([x, y]) => [x, y]), z, 1), deck);
  k.add(cap(floor, z - 1.6, -1), deck);
  k.add(walls([left, tip, right], z - 1.6, z, { open:true, bay:2, vz:1.6 }), deck);
  const glass = new THREE.MeshStandardMaterial({ color:0xbfd5e2, transparent:true, opacity:.35, side:THREE.DoubleSide, depthWrite:false });
  k.add(walls([left, tip, right], z, z + 3.6, { open:true, bay:2, vz:3.6 }), glass);
}

// The Vessel: copper bands of stairs crossing up an inverted cone, a lattice of diamonds.
function vessel(){
  const P = [], N = [], C = [], copper = new THREE.Color('#b0643a'), under = new THREE.Color('#8a4a2a');
  const BANDS = 16, STEPS = 18, H = 45.7, W = .9;
  const at = (t, ang, side) => { const r = 7.6 + 15.3 * t + side * .35; return [r * Math.cos(ang), r * Math.sin(ang), H * t]; };
  for(let i = 0; i < BANDS; i++) for(const dir of [-1, 1]){
    for(let j = 0; j < STEPS; j++){
      const t0 = j / STEPS, t1 = (j + 1) / STEPS;
      const ang = t => (i / BANDS) * 2 * Math.PI + dir * t * 2.2;
      for(const side of [1, -1]){                 // the outer face in copper, the inner in shadow
        const col = side > 0 ? copper : under;
        const q = [[t0, -W], [t0, W], [t1, W], [t1, -W]].map(([t, w]) => at(t, ang(t) + w / (7.6 + 15.3 * t), side));
        const n = new THREE.Vector3(...q[1]).sub(new THREE.Vector3(...q[0])).cross(new THREE.Vector3(...q[3]).sub(new THREE.Vector3(...q[0]))).normalize().multiplyScalar(side);
        for(const v of side > 0 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : [q[0], q[2], q[1], q[0], q[3], q[2]]){ P.push(...v); N.push(n.x, n.y, n.z); C.push(col.r, col.g, col.b); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  // alphaTest only marks it for the city to leave un-inked: outlining every band edge turns the lattice black
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors:true, roughness:.55, metalness:.2, side:THREE.DoubleSide, alphaTest:.01 }));
}

// Glass curtain wall: two tints of glass pane to pane, slim mullions, a spandrel at each floor.
function paintGlass([a, b]){
  return R => {
    R(0, 0, 1.5, 4.2, a, 1, .06);
    R(.75, 0, 1.5, 4.2, b, 1, .06);
    R(0, 0, .07, 4.2, '#c9d1d6', .2, .4);
    R(0, 3.5, 1.5, 4.2, '#59636b', .3, .3);
  };
}
// 35 Hudson Yards: limestone fins and spandrels framing deep glass.
function paintLimestone(R){
  R(0, 0, 3, 4.2, '#d8cdb8');
  R(.45, .7, 2.55, 3.9, '#41505e', 1, .06);
  R(1.48, .7, 1.52, 3.9, '#cfc4af');
}
// The mall: stone piers and broad glazing.
function paintMall(R){
  R(0, 0, 4, 6, '#cdc6ba');
  R(.5, 1, 3.5, 5.4, '#4a5a68', 1, .08);
}
// The Shed: ETFE cushions, milky white, in a diamond grid of steel.
function paintQuilt(R, A, P){
  R(0, 0, 6, 6, '#e8edef');
  P([[0, 3], [3, 0], [3.15, 0], [0, 3.15]], '#5b6670');
  P([[3, 6], [6, 3], [6, 3.15], [3.15, 6]], '#5b6670');
  P([[3, 0], [6, 3], [5.85, 3], [2.85, 0]], '#5b6670');
  P([[0, 3], [3, 6], [2.85, 6], [0, 3.15]], '#5b6670');
  R(2.6, 2.6, 3.4, 3.4, '#ffffff');
}
