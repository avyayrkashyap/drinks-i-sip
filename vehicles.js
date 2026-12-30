/* The fleet: what drives and parks on New York's streets, for traffic.js to place. Modelled here in code at true
   size (metres, front along +x, wheels on z = 0) from the usual overall dimensions, a few clean facets each.

   A kind is one shape in one mesh. The instance's colour paints only its painted panels; glass, tyres, trim, livery,
   lights and signs keep their own (aPart says which is which), so the whole fleet shares one material.
   Windows, wheel arches and lamps are flat panels laid a centimetre or two proud of a closed body: the ink is taken
   from the body alone, so the lines are its silhouette and few real creases, not a tangle round every wheel.

     material   the bodies'. Needs instanceColor (the paint) and aState, a vec2 per instance: how hard it's braking, and
                1 if it's being driven, 0 if it's parked with its lights off
     shadow     { geometry, material }: one InstancedMesh for the whole fleet, each instance the vehicle's own matrix
                scaled by (len, wid, 1): the soft dark under it, and after dark the light its lamps throw on the road.
                Reads aState too
     kinds      [{ name, len, wid, hgt, shape, far, ink, paints:[[colour, weight]], avenue, street, parked }]
                far: two or three boxes in the same colours, their ends lit as lamps, for past ~0.45 m a pixel */
import * as THREE from 'three';

// Colour, then how far it's: painted by the instance, a headlight, a tail light, lit from inside after dark.
const HUES = {
  paint:['#ffffff', 1], white:['#f1eee6'], silver:['#a9abad'], grey:['#7d7f82'], trim:['#1d1d21'], tyre:['#17161a'], arch:['#0b0b0e'], hub:['#9a9b9e'],
  glass:[['#12161f', '#5a7085']], side:[['#10131a', '#2c3743']],
  head:['#f7f2e0', 0, 1], tail:['#a01d17', 0, 0, 1], roof:['#fbf3d8', 0, 0, 0, 1], sign:['#ffab2e', 0, 0, 0, 1],
  saloon:[['#1a2230', '#3d4f60'], 0, 0, 0, 0.55], blue:['#1f57a8'], sky:['#8fb9de'], yellow:['#f4b81c'], red:['#b9231d'], orange:['#d9622b'],
  jacket:['#2b3140'], helmet:['#e8e4da'],
  nose:['#ffffff', 1, 0.3], rump:['#ffffff', 1, 0, 0.35],        // far off, a whole end of the car stands for its lamps
  blueRump:['#1f57a8', 0, 0, 0.35], redRump:['#b9231d', 0, 0, 0.35],
};
for(const k in HUES){ const [c, ...part] = HUES[k]; HUES[k] = { c:[c].flat().map(x => new THREE.Color(x)), part:[0, 1, 2, 3].map(i => (part[i] || 0) * 255) }; }

const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/* A shape being drawn, flat face by flat face. Faces are given as corners in order either way round and turned to
   look away from s.mid, so every part (roughly convex) sets its middle first and its mirror image needs no care. */
function draft(){
  const pos = [], nor = [], col = [], part = [], idx = [], inkPos = [], c = new THREE.Color();
  const n = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), at = new THREE.Vector3();
  const s = {
    mid:[0, 0, 0],
    normal(p){
      n.set(0, 0, 0); at.set(0, 0, 0);
      p.forEach((v, i) => { a.fromArray(v); b.fromArray(p[(i + 1) % p.length]); n.add(b.clone().cross(a).negate()); at.add(a); });
      n.normalize();
      return at.divideScalar(p.length).sub(a.fromArray(s.mid)).dot(n) < 0 ? n.negate() : n;
    },
    // Corners into triangles facing the way n does.
    cut(p){
      const axes = Math.abs(n.x) > Math.max(Math.abs(n.y), Math.abs(n.z)) ? [1, 2] : Math.abs(n.y) > Math.abs(n.z) ? [0, 2] : [0, 1];
      const tris = p.length < 5 ? [[0, 1, 2], [0, 2, 3]].slice(0, p.length - 2) : THREE.ShapeUtils.triangulateShape(p.map(v => new THREE.Vector2(v[axes[0]], v[axes[1]])), []);
      return tris.flatMap(t => { const [u, v, w] = t.map(i => new THREE.Vector3(...p[i])); return v.sub(u).cross(w.sub(u)).dot(n) < 0 ? [t[0], t[2], t[1]] : t; });
    },
    /* arches: [from, to] along x where the body's lower edges run over a wheel, and shouldn't be inked across it. The edge is broken there and
       gets a sliver too thin for the ink to tell from the edge itself, facing as the side does: two faces in line, so no crease
       (see landmarkInk, whose points are 2 cm apart: a foot at an odd centimetre could miss). */
    arches:[],
    notched(p){
      return p.flatMap((v, i) => { const w = p[(i + 1) % p.length], run = Math.abs(v[1] - w[1]) + Math.abs(v[2] - w[2]) < 1e-6 && v[2] < 0.7;
        const cuts = run ? s.arches.flat().filter(x => (x - v[0]) * (x - w[0]) < 0).sort((a, b) => (a - b) * (w[0] - v[0])) : [];
        return [v, ...cuts.map(x => [x, v[1], v[2]])]; });
    },
    // inked: its edges are drawn. hue null: only its ink
    face(p, hue, inked = false){
      s.normal(p);
      if(inked){
        const q = s.notched(p), side = Math.abs(n.y) > 0.9;
        for(const i of s.cut(q)) inkPos.push(...q[i]);
        if(side) for(const [a, b] of s.arches){ const v = q.find(v => v[0] === a), r = v && [v, [b, v[1], v[2]], [b, v[1], v[2] + 0.004], [a, v[1], v[2] + 0.004]]; if(r) for(const i of s.cut(r)) inkPos.push(...r[i]); }
      }
      if(!hue) return s;
      const flat = s.cut(p);
      const h = HUES[hue], zs = p.map(v => v[2]), lo = Math.min(...zs), hi = Math.max(...zs), base = pos.length / 3;
      for(const v of p){
        pos.push(...v); nor.push(n.x, n.y, n.z); part.push(...h.part);
        c.copy(h.c[0]).lerp(h.c.at(-1), hi > lo ? (v[2] - lo) / (hi - lo) : 0).toArray(col, col.length);
      }
      idx.push(...flat.map(i => i + base));
      return s;
    },
    // A panel on a four-cornered face: the part of it from u0 to u1 (first corner to second) and v0 to v1 (first to fourth), standing `out` proud.
    on([p, q, r, t], [u0, u1, v0, v1], hue, out = 0.012){
      const w = s.normal([p, q, r, t]).clone().multiplyScalar(out).toArray(), k = (u, v) => mixed(mixed(p, q, u), mixed(t, r, u), v).map((x, i) => x + w[i]);
      return s.face([k(u0, v0), k(u1, v0), k(u1, v1), k(u0, v1)], hue);
    },
    /* A box, or one that narrows upward: from x0 to x1 and y either side of the middle at the foot, top:[x0, x1, y] where they differ at the
       head. hue: one for all, or { side, top, front, back }. Returns its faces' corners for panels: on the sides and the top u runs from the
       back to the front, on the ends from right to left; v runs up (across, on the top). */
    box(x0, x1, y, z0, z1, hue, { top:[u0, u1, v] = [x0, x1, y], ink = true, arches = [] } = {}){
      const h = typeof hue === 'string' ? {} : hue, k = (x, y, z) => [x, y, z];
      s.mid = [(x0 + x1) / 2, 0, (z0 + z1) / 2];
      s.arches = arches;
      const f = { front:[k(x1, -y, z0), k(x1, y, z0), k(u1, v, z1), k(u1, -v, z1)], back:[k(x0, -y, z0), k(x0, y, z0), k(u0, v, z1), k(u0, -v, z1)],
                  left:[k(x0, y, z0), k(x1, y, z0), k(u1, v, z1), k(u0, v, z1)], right:[k(x0, -y, z0), k(x1, -y, z0), k(u1, -v, z1), k(u0, -v, z1)] };
      const get = n => typeof hue === 'string' ? hue : h[n] ?? hue.side;
      for(const n in f) s.face(f[n], get(n === 'left' || n === 'right' ? 'side' : n), ink);
      s.face(f.top = [k(u0, -v, z1), k(u1, -v, z1), k(u1, v, z1), k(u0, v, z1)], get('top'), ink);
      if(ink) s.face([k(x0, -y, z0), k(x1, -y, z0), k(x1, y, z0), k(x0, y, z0)], null, true);     // closes the outline; nobody sees under a car
      return f;
    },
    // A pair of wheels at x, their outer faces at y: tyre, hub and tread (only what shows below the body, if it has one there);
    // arch: the radius of the dark above them, 0 for none
    wheels(x, y, r, { arch = r + 0.07, sill = 0.24, wide = 0.24, N = 10 } = {}){
      const ring = (r, y, N, a0 = 0) => Array.from({ length:N }, (_, i) => { const a = a0 + i / N * 2 * Math.PI; return [x + Math.cos(a) * r, y, R + Math.sin(a) * r]; }), R = r;
      for(const g of [1, -1]){
        s.mid = [x, g * (y - 0.12), r];
        if(arch){ const a = Math.asin((sill - r) / arch); s.face(Array.from({ length:7 }, (_, i) => { const t = a + (Math.PI - 2 * a) * i / 6; return [x + Math.cos(t) * arch, g * (y - 0.015), r + Math.sin(t) * arch]; }), 'arch'); }
        const rim = ring(r, g * y, N, -Math.PI / 2 - Math.PI / N);
        s.face(rim, 'tyre').face(ring(r * 0.58, g * (y + 0.012), 6), 'hub');
        for(let i = 0; i < N; i++){ if(arch && i > 2 && i < N - 2) continue; const p = rim[i], q = rim[(i + 1) % N], w = g * (y - wide); s.face([p, q, [q[0], w, q[2]], [p[0], w, p[2]]], 'tyre'); }
      }
      return s;
    },
    done(){
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('aPart', new THREE.BufferAttribute(new Uint8Array(part), 4, true));
      g.setIndex(idx);
      g.computeBoundingSphere();
      return g;
    },
    inkOf(inkShape){
      if(!inkPos.length) return null;
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(inkPos, 3)), group = new THREE.Group();
      group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial()));
      return inkShape(group);
    }
  };
  return s;
}

/* A car, from its side view: the lower body's top line runs lip (the bonnet's front edge), cowl (the windscreen's foot), back (the rear
   window's foot), deck (the boot's rear edge), each [x, z]; roof: [rear x, front x, half width]; axles [rear x, front x]. Its corners
   are bevelled in plan and its sides lean in a little: bends too shallow to ink. win: side windows, [from, to] along the glasshouse. */
function car({ L, W, H, r = 0.33, sill = 0.24, bump = 0.52, bevel = 0.42, lip, cowl, back, deck, roof:[q0, q1, v], axles, win = [[0.07, 0.49], [0.53, 0.94]], winV = [0.08, 0.86],
               screen = [0.05, 0.95, 0.03, 0.95], rear = [0.08, 0.92, 0.12, 0.9], lamp = [0.04, 0.26, 0.47, 0.86], tails = [0.02, 0.24, 0.42, 0.88], grille = [0.02, 0.98, 0.38, 0.93], taxi = false, rails = false, van = false }){
  const s = draft(), X = L / 2, b0 = Math.min(-X + bevel, back[0]), b1 = X - bevel;
  const p = (x, z, g) => [x, g * (W / 2 - 0.32 * Math.max(0, x - b1, b0 - x) - 0.07 * (z - sill)), z];
  const line = [deck, back, cowl, lip], top = x => { const i = Math.max(1, line.findIndex(q => q[0] >= x)), [a, b] = [line[i - 1], line[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
  const rim = [...new Set([...line.map(q => q[0]), b0, b1])].sort((a, b) => a - b), run = (lo, hi) => rim.filter(x => x >= lo && x <= hi);
  const across = (x0, z0, x1, z1) => [p(x0, z0, -1), p(x0, z0, 1), p(x1, z1, 1), p(x1, z1, -1)], low = sill + 0.05, foot = X - 0.07;
  s.mid = [0, 0, 0.6];
  s.arches = axles.map(x => [x - r, x + r]);
  for(const g of [1, -1]){
    s.face([p(b0, sill, g), ...run(b0, b1).map(x => p(x, top(x), g)), p(b1, sill, g)], 'paint', true);
    s.face([p(-foot, low, g), p(-X, bump, g), ...run(-X, b0).map(x => p(x, top(x), g)), p(b0, sill, g)], 'paint', true);
    s.face([p(foot, low, g), p(X, bump, g), ...run(b1, X).reverse().map(x => p(x, top(x), g)), p(b1, sill, g)], 'paint', true);
  }
  const chin = across(foot, low, X, bump), nose = across(X, bump, ...lip), heel = across(-foot, low, -X, bump), tail = across(-X, bump, ...deck);
  for(const f of [chin, nose, heel, tail]) s.face(f, 'paint', true);
  for(const [from, to] of [[deck, back], [cowl, lip]]){ const xs = run(from[0], to[0]); s.face([...xs.map(x => p(x, top(x), 1)), ...xs.reverse().map(x => p(x, top(x), -1))], 'paint', true); }
  s.face([p(-foot, low, 1), p(b0, sill, 1), p(b1, sill, 1), p(foot, low, 1), p(foot, low, -1), p(b1, sill, -1), p(b0, sill, -1), p(-foot, low, -1)], null, true);
  s.arches = [];
  // the glasshouse, sharing its feet with the body's shoulder
  const k = (x, g) => [x, g * v, H];
  s.mid = [(q0 + q1) / 2, 0, (H + cowl[1]) / 2 - 0.1];
  const wind = [...[-1, 1].map(g => p(...cowl, g)), k(q1, 1), k(q1, -1)], hatch = [...[-1, 1].map(g => p(...back, g)), k(q0, 1), k(q0, -1)];
  s.face(wind, 'paint', true).on(wind, screen, 'glass').face(hatch, 'paint', true).on(hatch, rear, 'glass');
  for(const g of [1, -1]){
    const f = [p(...back, g), p(...cowl, g), k(q1, g), k(q0, g)];
    s.face(f, 'paint', true);
    for(const [a, b] of win) s.on(f, [a, b, ...winV], 'side');
  }
  s.face([k(q0, -1), k(q1, -1), k(q1, 1), k(q0, 1)], 'paint', true);
  // the ends: lamps, grille, bumpers, a plate
  s.mid = [0, 0, 0.6];
  for(const [u0, u1] of [[0, 1], [1, 0]]){
    const at = ([a, b, c, d]) => u0 ? [1 - b, 1 - a, c, d] : [a, b, c, d];
    s.on(nose, at(lamp), 'head', 0.025).on(tail, at(tails), 'tail', 0.02);
  }
  s.on(nose, grille, 'trim').on(chin, [0.14, 0.86, 0.1, 0.62], 'trim').on(heel, [0.08, 0.92, 0, 0.5], 'trim').on(tail, [0.4, 0.6, 0.3, 0.62], 'white', 0.02);
  for(const x of axles) s.wheels(x, W / 2 + 0.01, r, { sill });
  s.mid = [0, 0, 0];
  if(rails) for(const g of [1, -1]) s.on([k(q0, -1), k(q1, -1), k(q1, 1), k(q0, 1)], [0.05, 0.92, 0.5 + g * 0.42 - 0.025, 0.5 + g * 0.42 + 0.025], 'trim', 0.03);
  if(taxi){
    s.on([k(q1 - 1.02, -1), k(q1 - 0.48, -1), k(q1 - 0.48, 1), k(q1 - 1.02, 1)], [0, 1, 0.16, 0.84], 'trim', 0.02);
    s.box(q1 - 0.92, q1 - 0.58, 0.4, H, H + 0.2, 'roof', { top:[q1 - 0.85, q1 - 0.65, 0.35], ink:false });
  }
  const far = draft();
  far.box(-X, X, W / 2 - 0.03, sill * 0.6, (cowl[1] + back[1]) / 2 - 0.03, { side:'paint', front:'nose', back:'rump', top:'paint' });
  far.box(back[0], cowl[0], W / 2 - 0.08, cowl[1] - 0.03, H, { side:van ? 'paint' : 'side', front:'glass', back:van ? 'paint' : 'glass', top:'paint' }, { top:[q0, q1, v] });
  if(taxi) far.mid = [0, 0, 0], far.face([[q1 - 0.95, -0.45], [q1 - 0.95, 0.45], [q1 - 0.55, 0.45], [q1 - 0.55, -0.45]].map(p => [...p, H + 0.1]), 'roof');
  return { s, far, len:L, wid:W, hgt:taxi ? H + 0.2 : H };
}

// The big vehicles are boxes on a frame. Their lamps: a pair on each end, from v0 to v1 up it.
const lamps = (s, front, back, v0 = 0.08, v1 = 0.2, w = 0.14) => { for(const u of [0.04, 0.96 - w]){ s.on(front, [u, u + w, v0, v1], 'head', 0.03); s.on(back, [u, u + w, v0, v1], 'tail', 0.03); } };
const sides = (s, f, panels, hue) => { for(const p of panels) s.on(f.left, p, hue).on(f.right, p, hue); };
// far off: a cab with a dark windscreen, and whatever it hauls
const simple = (cab, load, hues) => { const d = draft(), f = d.box(...cab, { front:'nose', ...hues }); d.on(f.front, [0.05, 0.95, 0.5, 0.92], 'glass'); if(load) d.box(...load, { ...hues, top:hues.bed ?? hues.top, back:hues.tail ?? 'rump' }); return d; };

function boxTruck(){
  const s = draft();
  s.box(-3.6, 3.3, 0.5, 0.5, 1.05, 'trim', { ink:false });
  const load = s.box(-3.75, 1.6, 1.2, 1.02, 3.4, 'paint'), cab = s.box(1.78, 3.7, 1.04, 0.46, 2.4, 'paint', { top:[1.78, 3.3, 0.94], arches:[[2.38, 3.22]] });
  s.on(cab.front, [0.06, 0.94, 0.48, 0.92], 'glass').on(cab.front, [0, 1, 0, 0.3], 'trim');
  s.on(load.back, [0.06, 0.94, 0.06, 0.92], 'silver');
  for(const v of [0.25, 0.42, 0.59, 0.76]) s.on(load.back, [0.06, 0.94, v, v + 0.012], 'grey', 0.02);
  s.on(load.back, [0, 1, -0.16, -0.02], 'trim');
  sides(s, cab, [[0.22, 0.86, 0.5, 0.88]], 'side');
  lamps(s, cab.front, load.back, 0.13, 0.25);
  s.wheels(2.8, 1.06, 0.42, { sill:0.46 }).wheels(-2.3, 1.16, 0.42, { arch:0 });
  return { s, far:simple([1.78, 3.7, 1.04, 0.4, 2.4], [-3.75, 1.6, 1.2, 0.6, 3.4], { side:'paint', top:'paint' }), len:7.5, wid:2.4, hgt:3.4 };
}

function bus(){
  const s = draft(), b = s.box(-6.1, 6.1, 1.28, 0.34, 3.0, { side:'blue', top:'white' }, { top:[-6.04, 5.86, 1.2], arches:[[2.85, 3.85], [-4.1, -3.1]] });
  s.on(b.front, [0.04, 0.96, 0.38, 0.8], 'glass').on(b.front, [0.1, 0.9, 0.84, 0.965], 'trim').on(b.front, [0.15, 0.27, 0.865, 0.94], 'sign', 0.02).on(b.front, [0.33, 0.85, 0.865, 0.94], 'sign', 0.02)
    .on(b.front, [0, 1, 0.21, 0.35], 'yellow').on(b.front, [0, 1, 0, 0.065], 'trim');
  s.on(b.back, [0, 1, 0.46, 0.53], 'yellow').on(b.back, [0.16, 0.84, 0.1, 0.42], 'trim').on(b.back, [0.2, 0.8, 0.58, 0.8], 'trim').on(b.back, [0.36, 0.64, 0.86, 0.94], 'sign');
  lamps(s, b.front, b.back, 0.09, 0.18);
  sides(s, b, [[0, 1, 0.3, 0.36]], 'white');
  sides(s, b, [0.035, 0.16, 0.285, 0.565, 0.69].map(u => [u, u + 0.115, 0.42, 0.79]), 'saloon');
  s.on(b.left, [0.41, 0.555, 0.42, 0.79], 'saloon').on(b.left, [0.815, 0.965, 0.42, 0.79], 'side');
  s.on(b.right, [0.42, 0.54, 0.04, 0.79], 'saloon').on(b.right, [0.875, 0.965, 0.04, 0.79], 'saloon').on(b.right, [0.8, 0.865, 0.66, 0.76], 'sign');   // the doors, at the kerb
  s.box(-5.2, -2.4, 0.95, 3.0, 3.25, 'silver', { top:[-5.1, -2.5, 0.88] });                 // air conditioning, and the batteries' housing
  s.box(0.6, 3.9, 0.95, 3.0, 3.22, 'white', { top:[0.7, 3.8, 0.88] });
  s.wheels(3.35, 1.3, 0.5, { sill:0.34 }).wheels(-3.6, 1.3, 0.5, { sill:0.34 });
  const far = draft(), f = far.box(-6.1, 6.1, 1.28, 0.2, 3.05, { side:'blue', top:'white', front:'blue', back:'blueRump' }, { top:[-6.04, 5.86, 1.2] });
  far.on(f.front, [0.04, 0.96, 0.4, 0.96], 'saloon').on(f.front, [0, 1, 0.05, 0.36], 'yellow').on(f.top, [0.08, 0.3, 0.14, 0.86], 'silver', 0.05);
  sides(far, f, [[0.03, 0.97, 0.44, 0.8]], 'saloon');
  return { s, far, len:12.2, wid:2.6, hgt:3.25 };
}

function garbageTruck(){
  const s = draft();
  s.box(-3.9, 4.3, 0.5, 0.55, 1.1, 'trim', { ink:false });
  const cab = s.box(2.85, 4.6, 1.2, 0.6, 2.9, 'white', { top:[2.85, 4.42, 1.12], arches:[[3.15, 4.15]] }), load = s.box(-3.3, 2.6, 1.24, 1.05, 3.3, 'white', { top:[-3.3, 2.45, 1.12] });
  const tail = s.box(-4.65, -3.3, 1.2, 0.7, 3.25, 'white', { top:[-4.0, -3.3, 1.1] });
  s.on(cab.front, [0.06, 0.94, 0.46, 0.9], 'glass').on(cab.front, [0, 1, 0, 0.17], 'trim').on(cab.front, [0.24, 0.76, 0.22, 0.4], 'trim');
  sides(s, cab, [[0.2, 0.86, 0.48, 0.86]], 'side');
  sides(s, load, [0.02, 0.21, 0.4, 0.59, 0.78, 0.96].map(u => [u, u + 0.02, 0.02, 0.98]), 'silver');
  s.on(tail.back, [0.1, 0.9, 0.16, 0.52], 'arch', 0.02).on(tail.back, [0.1, 0.9, 0.56, 0.61], 'orange', 0.02);
  lamps(s, cab.front, tail.back, 0.04, 0.12);
  s.wheels(3.65, 1.22, 0.5, { sill:0.6 }).wheels(-1.7, 1.2, 0.5, { arch:0 }).wheels(-2.8, 1.2, 0.5, { arch:0 });
  return { s, far:simple([2.85, 4.6, 1.2, 0.4, 2.9], [-4.6, 2.6, 1.22, 0.7, 3.3], { side:'white', top:'white', front:'white' }), len:9.25, wid:2.5, hgt:3.3 };
}

function fireEngine(){
  const s = draft(), body = s.box(-4.7, 1.55, 1.24, 0.5, 2.4, 'red', { arches:[[-3.28, -2.22]] }), cab = s.box(1.55, 4.7, 1.24, 0.5, 2.8, { side:'red', top:'white' }, { top:[1.6, 4.5, 1.16], arches:[[2.57, 3.63]] });
  s.on(cab.front, [0.05, 0.95, 0.48, 0.9], 'glass').on(cab.front, [0.26, 0.74, 0.12, 0.42], 'silver').on(cab.front, [0, 1, 0, 0.09], 'silver');
  sides(s, cab, [[0.1, 0.42, 0.48, 0.86], [0.52, 0.9, 0.48, 0.86]], 'side');
  sides(s, cab, [[0, 1, 0.3, 0.38]], 'white');
  sides(s, body, [[0.04, 0.2, 0.42, 0.92], [0.5, 0.68, 0.18, 0.92], [0.72, 0.98, 0.18, 0.92]], 'silver');
  sides(s, body, [[0, 0.5, 0.32, 0.4]], 'white');
  s.on(body.top, [0.03, 0.96, 0.12, 0.88], 'trim').on(body.back, [0, 1, 0.1, 0.3], 'white').on(body.back, [0.2, 0.8, 0.36, 0.92], 'silver');
  lamps(s, cab.front, body.back, 0.14, 0.26);
  const ladder = s.box(-4.4, 1.3, 0.42, 2.75, 2.92, 'silver');
  for(let i = 0; i < 7; i++) s.on(ladder.top, [0.04 + i * 0.137, 0.12 + i * 0.137, 0.16, 0.84], 'trim', 0.02);
  s.box(3.5, 3.85, 0.85, 2.8, 2.98, 'red');
  s.wheels(3.1, 1.26, 0.53, { sill:0.5 }).wheels(-2.75, 1.26, 0.53, { sill:0.5 });
  const far = simple([1.55, 4.7, 1.24, 0.3, 2.8], [-4.7, 1.55, 1.24, 0.3, 2.4], { side:'red', top:'white', front:'red', bed:'red', tail:'redRump' });
  return { s, far, len:9.4, wid:2.5, hgt:2.98 };
}

// A delivery rider on an electric bike, the insulated bag behind. The paint is the bag's.
function rider(){
  const s = draft();
  s.wheels(-0.58, 0.04, 0.33, { arch:0, wide:0.08, N:8 }).wheels(0.58, 0.04, 0.33, { arch:0, wide:0.08, N:8 });
  s.box(-0.5, 0.5, 0.05, 0.36, 0.72, 'trim', { top:[-0.3, 0.52, 0.05], ink:false });
  s.box(0.44, 0.52, 0.3, 0.98, 1.05, 'trim', { ink:false });
  s.box(-0.12, 0.2, 0.15, 0.36, 0.95, 'jacket', { top:[-0.3, 0.0, 0.17], ink:false });
  s.box(-0.3, 0.02, 0.2, 0.92, 1.48, 'jacket', { top:[-0.05, 0.22, 0.18], ink:false });
  s.box(0.06, 0.32, 0.11, 1.5, 1.77, 'helmet', { top:[0.08, 0.28, 0.08], ink:false });
  s.box(-0.82, -0.32, 0.26, 0.92, 1.44, 'paint');
  const far = draft();
  far.box(-0.8, -0.32, 0.26, 0.4, 1.44, 'paint');
  far.box(-0.3, 0.5, 0.18, 0.2, 1.7, 'jacket', { top:[-0.05, 0.28, 0.13] });
  return { s, far, len:1.85, wid:0.6, hgt:1.77 };
}

/* The mix, weighed by eye from Manhattan's streets: colours by weight, and how often a kind turns up on avenues, on side streets and among parked
   cars. Every large new cab is a hybrid of the first shape; a few are the outer boroughs' green. */
const TAXI = '#f7b718', COLOURS = [['#2a2c33', 26], ['#f0eee8', 24], ['#4d5259', 15], ['#8c9196', 12], ['#b9bcbd', 9], ['#27406b', 7], ['#8e2320', 5], ['#5f6a58', 2]];
const DARK = [['#26282e', 70], ['#42464d', 20], ['#eceae4', 10]];
const KINDS = [
  { name:'cab', avenue:17, street:9, parked:0.6, paints:[[TAXI, 95], ['#8cc152', 5]], make:() => car({ L:4.6, W:1.87, H:1.68, r:0.36, sill:0.28, bump:0.6, axles:[-1.32, 1.38], deck:[-2.27, 1.08],
    back:[-2.2, 1.12], cowl:[0.98, 1.1], lip:[2.18, 0.94], roof:[-1.72, 0.24, 0.68], win:[[0.05, 0.27], [0.3, 0.58], [0.61, 0.93]], taxi:true }) },
  { name:'old cab', avenue:4, street:2, parked:0.2, paints:[[TAXI, 1]], make:() => car({ L:5.4, W:1.98, H:1.48, r:0.35, axles:[-1.32, 1.6], deck:[-2.64, 0.98], back:[-1.72, 1.02],
    cowl:[0.92, 1.0], lip:[2.58, 0.8], roof:[-1.12, 0.16, 0.72], taxi:true }) },
  { name:'sedan', avenue:22, street:24, parked:28, paints:[['#2a2c33', 40], ...COLOURS.slice(1)], make:() => car({ L:4.8, W:1.85, H:1.45, r:0.34, axles:[-1.4, 1.42], deck:[-2.34, 1.0], back:[-1.8, 1.03],
    cowl:[1.0, 0.96], lip:[2.25, 0.74], roof:[-0.98, 0.14, 0.66] }) },
  { name:'hatchback', avenue:5, street:8, parked:12, paints:COLOURS, make:() => car({ L:4.1, W:1.77, H:1.5, axles:[-1.36, 1.2], deck:[-2.02, 0.96], back:[-1.95, 1.0],
    cowl:[0.9, 0.98], lip:[1.92, 0.76], roof:[-1.5, 0.08, 0.63] }) },
  { name:'suv', avenue:18, street:22, parked:30, paints:COLOURS, make:() => car({ L:4.65, W:1.88, H:1.7, r:0.36, sill:0.28, bump:0.6, axles:[-1.34, 1.4], deck:[-2.29, 1.1], back:[-2.22, 1.14],
    cowl:[0.98, 1.12], lip:[2.22, 0.96], roof:[-1.78, 0.24, 0.69], win:[[0.05, 0.27], [0.3, 0.58], [0.61, 0.93]], rails:true }) },
  { name:'big suv', avenue:11, street:9, parked:8, paints:DARK, make:() => car({ L:5.6, W:2.04, H:1.9, r:0.4, sill:0.32, bump:0.68, axles:[-1.55, 1.75], deck:[-2.77, 1.2], back:[-2.72, 1.24],
    cowl:[1.3, 1.24], lip:[2.68, 1.12], roof:[-2.45, 0.72, 0.78], win:[[0.04, 0.27], [0.3, 0.6], [0.63, 0.94]], rails:true }) },
  { name:'minivan', avenue:5, street:6, parked:8, paints:COLOURS, make:() => car({ L:5.1, W:1.98, H:1.75, r:0.35, axles:[-1.5, 1.55], deck:[-2.52, 1.06], back:[-2.46, 1.1],
    cowl:[1.42, 1.06], lip:[2.42, 0.84], roof:[-2.1, 0.42, 0.74], win:[[0.04, 0.3], [0.33, 0.63], [0.66, 0.94]] }) },
  { name:'van', avenue:7, street:9, parked:7, paints:[['#f0eee8', 85], ['#8c9196', 8], ['#2a2c31', 7]], make:() => car({ L:5.9, W:2.04, H:2.5, r:0.36, sill:0.3, bump:0.62, bevel:0.36, axles:[-1.75, 1.95], deck:[-2.9, 1.24], back:[-2.84, 1.3],
    cowl:[2.12, 1.3], lip:[2.84, 1.04], roof:[-2.76, 1.36, 0.84], win:[[0.8, 0.96]], winV:[0.05, 0.56], screen:[0.05, 0.95, 0.03, 0.74], rear:[0.1, 0.9, 0.16, 0.58], van:true }) },
  { name:'box truck', avenue:6, street:5, parked:2.5, paints:[['#f0eee8', 78], ['#5a3d28', 22]], make:boxTruck },
  { name:'bus', avenue:3, street:0, parked:0, paints:[['#ffffff', 1]], make:bus },
  { name:'garbage truck', avenue:0.6, street:1.5, parked:0, paints:[['#ffffff', 1]], make:garbageTruck },
  { name:'fire engine', avenue:0.25, street:0.25, parked:0, paints:[['#ffffff', 1]], make:fireEngine },
  { name:'rider', avenue:5, street:5, parked:0, paints:[['#25a79b', 4], ['#d9602c', 3], ['#1c1d21', 3], ['#b3262a', 2]], make:rider },
];

export default ({ HOUR, washed, lifted, inkShape }) => {
  const material = new THREE.MeshStandardMaterial({ vertexColors:true, roughness:1 });
  material.defines.MOVES = '';                           // drifts and puddles stay where they lie, and would crawl over it: see weather/snow.js and rain.js
  material.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aPart; attribute vec2 aState; uniform vec2 uLamps; varying vec3 vLit;`)
      .replace('#include <color_vertex>', `
        vColor = vec4(color, 1.0);
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, aPart.x);
        #endif
        float on = uLamps.x * aState.y;
        vLit = aPart.y * on * vec3(1.0, 0.86, 0.60) + aPart.z * (0.32 * on + 0.75 * aState.x) * vec3(1.0, 0.06, 0.03) + aPart.w * on * vec3(1.0, 0.72, 0.36);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLit;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        wGlow = vLit;`);
  };
  material.customProgramCacheKey = () => 'vehicle';
  lifted(washed(material));

  /* What a vehicle does to the road, on one quad: the soft dark under it, and after dark its headlights' pool ahead and its tail lights'
     red behind. Blended as light added over shade (premultiplied), so it's one draw for the whole fleet. */
  const shade = lifted(new THREE.ShaderMaterial({ uniforms:{ uLamps:HOUR.uLamps, uTint:HOUR.uTint }, transparent:true, depthWrite:false, toneMapped:false,
    blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneMinusSrcAlphaFactor,
    vertexShader:`
      attribute vec2 aState; uniform vec2 uLamps; varying vec2 vAt, vHalf; varying vec2 vOn;
      void main(){
        vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        vOn = size.y < 1.2 ? vec2(0.0) : uLamps.x * vec2(aState.y, aState.y * 0.5 + aState.x * 0.6);   // none for a bicycle
        vHalf = size * 0.5;
        vAt = position.xy * (size + 1.2);
        if(position.x > 0.0) vAt.x += 11.0 * step(0.01, vOn.x); else vAt.x -= 3.0 * step(0.01, vOn.y);
        vAt.y *= 1.0 + 0.9 * step(0.01, vOn.x);
        vec3 transformed = vec3(vAt / size, 0.04);
        #include <project_vertex>
      }`,
    fragmentShader:`
      uniform vec3 uTint; varying vec2 vAt, vHalf, vOn;
      void main(){
        vec2 q = abs(vAt) - vHalf + 0.5;
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.5, dark = 0.62 * (1.0 - smoothstep(-0.45, 0.5, d));
        float a = vAt.x - vHalf.x, b = -vAt.x - vHalf.x, w = 0.75 + 0.16 * max(a, 0.0), y = vAt.y / w, z = vAt.y / 0.9;
        // the lamps' pools replace a little of the road's own colour, or they'd be lost on a street that's lit already
        float white = vOn.x * smoothstep(-0.2, 1.0, a) * (1.0 - smoothstep(0.5, 11.0, a)) * exp(-y * y);
        float red = min(vOn.y, 1.0) * smoothstep(-0.2, 0.3, b) * (1.0 - smoothstep(0.2, 3.4, b)) * exp(-z * z);
        gl_FragColor = vec4(vec3(0.018, 0.016, 0.045) * uTint * dark + white * vec3(0.42, 0.37, 0.28) + red * vec3(0.45, 0.025, 0.015), max(dark, 0.18 * white + 0.5 * red));
      }` }));

  const kinds = KINDS.map(({ make, ...k }) => { const { s, far, ...size } = make(); return { ...k, ...size, shape:s.done(), far:far.done(), ink:s.inkOf(inkShape) }; });
  return { material, kinds, shadow:{ geometry:new THREE.PlaneGeometry(1, 1), material:shade } };
};
