// node scripts/roads.test.mjs: the street network hangs together, and signals never show two greens at one junction.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
globalThis.fetch = async url => ({ ok:true, json:async () => JSON.parse(readFileSync(new URL(url), 'utf8')) });
const { roads, at, lamp, lamps } = await import('../roads.js');
const net = await roads(), p = {};

for(const [i, e] of net.edges.entries()){
  assert(e.f.length + e.back.length, `edge ${i} has a lane`);
  for(const d of [...e.f, ...e.back, ...e.bike]) assert(d > -e.L && d < e.R, `edge ${i}: its lanes are between its kerbs`);
  for(const d of e.back) assert(d < e.f[0], `edge ${i}: people drive on the right`);
  assert(e.s0 + e.s1 < e.len, `edge ${i}: its stop bars don't cross`);
  for(const k of e.kerb) for(let j = 0; j < k.length; j += 2) assert(k[j + 1] > k[j] && k[j] >= 0 && k[j + 1] <= e.len + 0.2, `edge ${i}: parking runs forwards`);
  if(e.work) assert(e.work.from > e.s0 && e.work.to < e.len - e.s1, `edge ${i}: works keep clear of the junctions`);
  // an edge starts and ends at its nodes, and at() finds both
  for(const [s, n] of [[0, net.nodes[e.a]], [e.len, net.nodes[e.b]]]){ at(e, s, 0, p); assert(Math.hypot(p.x - n.x, p.y - n.y) < 0.3, `edge ${i} meets its node`); }
  for(const [g, n] of [[e.pa, net.nodes[e.a]], [e.pb, net.nodes[e.b]]]) assert(g < 0 || n.signal !== null, `edge ${i} obeys a signal that exists`);
}
at({ pts:Float32Array.of(0, 0, 0, 0, 100, 5), cum:Float32Array.of(0, 100) }, 50, 3, p);     // going north, right is east
assert(p.x === 3 && p.y === 50 && p.z === 2.5);

// 6 Av's protected bike lane: against the kerb, outside the parked cars, on every block from 22 St to 25 St
for(const [x, y] of [[-2361, -4383], [-2320, -4309], [-2280, -4236]]){
  const e = net.near(x, y, 30).map(i => net.edges[i]).filter(e => e.cls === 2 && !e.inner && e.f.length > 1).sort((a, b) => Math.hypot(at(a, a.len / 2, 0).x - x, at(a, a.len / 2, 0).y - y) - Math.hypot(at(b, b.len / 2, 0).x - x, at(b, b.len / 2, 0).y - y))[0];
  assert(e.bike[0] < e.park[0] && e.park[0] < e.f[0], `6 Av at ${x}, ${y}: kerb, bikes, parked cars, traffic`);
}

// street lamps: every one a real place, none within 12 m of another, and each edge's own add up to them all
const all = lamps(net), seen = new Map();
assert(all.length / 4 > 50000 && all.every(Number.isFinite), 'the city is lit');
assert.equal(net.edges.reduce((n, e) => n + e.lamps.length / 3, 0), all.length / 4);
for(let i = 0; i < all.length; i += 4){
  const cx = Math.floor(all[i] / 12), cy = Math.floor(all[i + 1] / 12);
  for(let a = cx - 1; a <= cx + 1; a++) for(let b = cy - 1; b <= cy + 1; b++) for(const k of seen.get(a + '/' + b) || []) assert(Math.hypot(all[k] - all[i], all[k + 1] - all[i + 1]) > 11.99, 'one lamp to a corner');
  const c = cx + '/' + cy; (seen.get(c) || seen.set(c, []).get(c)).push(i);
}

const node = net.nodes.find(n => n.signal !== null);
for(let t = 0; t < 180; t += 0.25) assert(lamp(node, 0, t) === 2 || lamp(node, 1, t) === 2, 'one street stops while the other goes');
for(const g of [0, 1]) for(const c of [0, 1, 2]) assert([...Array(90).keys()].some(t => lamp(node, g, t) === c), 'every signal goes through all three');
console.log(`ok: ${net.edges.length} streets, ${net.nodes.filter(n => n.signal !== null).length} signalled nodes, ${net.edges.filter(e => e.work).length} work zones`);
