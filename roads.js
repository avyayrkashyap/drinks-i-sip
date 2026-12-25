/* The street network (roads.json, built by scripts/roads.py) that traffic.js drives on and furniture.js stands its
   signals and cones along. Scene metres; offsets across a street are metres to the right of its line, going a -> b.

   net.nodes[i]: { x, y, z, out: edges touching it, signal: null, or when its cycle starts (seconds) }
   net.edges[i]: { a, b, cls: 0 motorway, 1 primary, 2 secondary, 3 tertiary, 4 residential and lesser,
     pts: x, y, z per point, cum: metres along at each, len, L, R: to the kerb on either side, s0, s1: stop bars, from each end,
     f, back: offsets of the lanes running a -> b, and b -> a, park: [left, right] offset of the parked cars, or null,
     bus: the last of f is a bus lane, bike: offsets of the bike lanes, pa, pb: signal group facing those arriving at a, at b (-1: none),
     kerb: [left, right], each the stretches where a car can really park, [from, to, from, to...] metres along,
     corner: [to the right-hand kerb by a's stop bar, to the left-hand one by b's], as the street can widen at a junction,
     inner: a short piece inside one junction (between twin carriageways): nothing stops, parks or is painted on it,
     work: null or { side: 1 right, -1 left, from, to, lane: the closed one in f, -1 if only the parking lane, stack: a steam stack } } */
export const roads = () => (roads.net ||= fetch(new URL('./roads.json', import.meta.url)).then(r => { if(!r.ok) throw new Error('roads ' + r.status); return r.json(); }).then(unpack));

function unpack({ nodes:N, edges:E, works, corners }){
  const m = v => v / 10, some = v => v === null ? null : v / 10;
  const nodes = Array.from({ length:N.length / 4 }, (_, i) => ({ x:m(N[4 * i]), y:m(N[4 * i + 1]), z:m(N[4 * i + 2]), signal:N[4 * i + 3] < 0 ? null : m(N[4 * i + 3]), out:[] }));
  const grid = new Map(), CELL = 200, cell = (x, y) => Math.floor(x / CELL) * 1e4 + Math.floor(y / CELL);
  const edges = E.map(([a, b, cls, L, R, s0, s1, pa, pb, f, back, park, bus, bike, kerb, inner, p], i) => {
    const pts = new Float32Array(p.length), cum = new Float32Array(p.length / 3);
    for(let k = 0; k < 3; k++) for(let j = k, v = 0; j < p.length; j += 3) pts[j] = (v += p[j]) / 10;
    for(let j = 1; j < cum.length; j++) cum[j] = cum[j - 1] + Math.hypot(pts[3 * j] - pts[3 * j - 3], pts[3 * j + 1] - pts[3 * j - 2]);
    nodes[a].out.push(i); if(b !== a) nodes[b].out.push(i);
    // filed under every 200 m square its points (never more than 25 m apart) are in
    for(let j = 0, last = null; j < pts.length; j += 3){ const k = cell(pts[j], pts[j + 1]); if(k !== last){ const g = grid.get(k) || grid.set(k, new Set()).get(k); g.add(i); last = k; } }
    return { a, b, cls, L:m(L), R:m(R), s0:m(s0), s1:m(s1), pa, pb, f:f.map(m), back:back.map(m), park:park.map(some), bus:!!bus, bike:bike.map(m), kerb:kerb.map(k => k.map(m)), inner:!!inner, corner:[m(corners[2 * i]), m(corners[2 * i + 1])], pts, cum, len:cum.at(-1), work:null };
  });
  for(const [i, side, from, to, lane, stack] of works) edges[i].work = { side, from, to, lane, stack:!!stack };
  // the edges that come within about r metres of a point
  const near = (x, y, r) => { const out = new Set();
    for(let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for(let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++)
      for(const e of grid.get(i * 1e4 + j) || []) out.add(e);
    return [...out]; };
  return { nodes, edges, near };
}

// The point s metres along an edge from a and d metres to the right of its line, and which way a -> b runs there (in plan).
export function at(e, s, d, out = {}){
  const { cum, pts } = e;
  let lo = 0, hi = cum.length - 2;
  while(lo < hi){ const mid = (lo + hi + 1) >> 1; if(cum[mid] <= s) lo = mid; else hi = mid - 1; }
  const i = lo * 3, l = cum[lo + 1] - cum[lo] || 1, t = (s - cum[lo]) / l, dx = (pts[i + 3] - pts[i]) / l, dy = (pts[i + 4] - pts[i + 1]) / l;
  out.x = pts[i] + dx * l * t + dy * d; out.y = pts[i + 1] + dy * l * t - dx * d; out.z = pts[i + 2] + (pts[i + 5] - pts[i + 2]) * Math.min(Math.max(t, 0), 1);
  out.dx = dx; out.dy = dy;
  return out;
}

/* A signal's 90 seconds: the bigger street's green (group 0), then the other's (group 1), each ending in yellow and a moment
   when both are red. A cycle starts node.signal seconds late, so the greens run along an avenue at 25 mph. */
export const CYCLE = { length:90, green:[[0, 46], [51, 84]], yellow:3.5 };
// 0 green, 1 yellow, 2 red
export function lamp(node, group, t){
  const c = (((t - node.signal) % 90) + 90) % 90, [from, to] = CYCLE.green[group];
  return c >= from && c < to ? 0 : c >= to && c < to + CYCLE.yellow ? 1 : 2;
}

/* Where the street lamps stand along an edge: [metres along, side (1 right, -1 left), power, ...]. Avenues have them down
   both kerbs, a side street one kerb and then the other, and there's one by each junction. Laid out by rule, as the city
   publishes no map of them; everything that's lit by them or draws them goes by lamps(), so it all agrees. */
export const LAMP = { height:8.6, reach:2.6, back:0.6 };    // a cobra-head's height and arm, and how far behind the kerb its post is
function lampsOn(e){
  const from = e.s0 + 4, run = e.len - e.s1 - 4 - from, out = [];
  if(e.inner || run < 6) return out;
  const both = e.cls && (e.cls < 3 || e.L + e.R > 13), gap = e.cls ? 32 : 45, n = Math.max(1, Math.round(run / gap)), power = e.cls && e.cls < 4 ? 1 : 0.9;
  for(let i = 0; i <= n; i++){
    if(both) out.push(from + run * i / n, 1, power, from + run * Math.min(i + 0.5, n) / n, -1, power);
    else out.push(from + run * i / n, i % 2 ? -1 : 1, power);
  }
  return out;
}
/* Every lamp there is: x, y and the ground's z under its head, then its power. Where streets meet, or two carriageways share a
   median, one lamp serves both: none stands within 12 m of another. Leaves each edge's own in edge.lamps, as lampsOn has them. */
export function lamps(net){
  if(net.lamps) return net.lamps;
  const out = [], p = {}, taken = new Map(), C = 12, [sx, sy] = [-1726, -2702];   // Times Square, where the signs light the street like day
  for(const e of net.edges){
    e.lamps = [];
    for(let i = 0, l = lampsOn(e); i < l.length; i += 3){
      at(e, l[i], l[i + 1] * ((l[i + 1] > 0 ? e.R : e.L) + LAMP.back - LAMP.reach), p);
      const cx = Math.floor(p.x / C), cy = Math.floor(p.y / C);
      let clear = true;
      for(let a = cx - 1; a <= cx + 1 && clear; a++) for(let b = cy - 1; b <= cy + 1 && clear; b++)
        for(const k of taken.get(a * 1e5 + b) || []) if(Math.hypot(out[k] - p.x, out[k + 1] - p.y) < C) clear = false;
      if(!clear) continue;
      const c = cx * 1e5 + cy;
      (taken.get(c) || taken.set(c, []).get(c)).push(out.length);
      out.push(p.x, p.y, p.z, l[i + 2] * (1 + 1.5 * Math.exp(-(((p.x - sx) / 60) ** 2 + ((p.y - sy) / 220) ** 2))));
      e.lamps.push(l[i], l[i + 1], l[i + 2]);
    }
  }
  return net.lamps = Float32Array.from(out);
}
