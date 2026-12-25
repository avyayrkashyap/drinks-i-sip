// node scripts/traffic.test.mjs: a few minutes of Midtown's traffic, watched for collisions, red lights run and gridlock.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
globalThis.fetch = async u => ({ ok:true, json:async () => JSON.parse(readFileSync(new URL(u), 'utf8')) });
const { roads, at, lamp } = await import('../roads.js'), { simulator } = await import('../traffic.js');

const net = await roads(), kinds = [{ len:4.6, avenue:20, street:10, cab:true }, { len:4.8, avenue:60, street:70 }, { len:7.5, avenue:7, street:6 }, { len:12.2, avenue:3, street:0, bus:true }, { len:1.8, avenue:5, street:5, bike:true }];
const PLACES = { 'Times Square':[-1728, -2669], 'Flatiron':[-2048, -4515], 'Broadway and 79':[-1180, 178], 'the Village':[-3175, -5380] }, STEP = 0.05;
const only = process.argv[2];

// Does the lane a turn leads to begin at the junction it leaves, or a few short links away, not counting its own street? If not it's driving back down it.
const begins = new Map(), met = t => {
  const from = t.start.of, to = t.to.of, end = to.dir > 0 ? to.e.a : to.e.b;
  let front = [from.dir > 0 ? from.e.b : from.e.a];
  for(let hop = 0; hop < 6; hop++){
    if(front.includes(end)) return true;
    front = [...new Set(front.flatMap(n => net.nodes[n].out.filter(i => i !== to.i && (net.edges[i].inner || net.edges[i].len < 100)).map(i => net.edges[i].a === n ? net.edges[i].b : net.edges[i].a)))];
  }
  return false;
};

for(const [name, [x, y]] of Object.entries(PLACES)) if(!only || name === only){
  const sim = simulator(net, kinds), { cars } = sim, was = new Map(), o = {}, p = {};
  sim.now = 1000;
  for(const _ of sim.reach(x, y, 450, true));
  const n0 = cars.length;
  assert(n0 > 80, `${name}: only ${n0} vehicles`);
  let far = 0, sum = 0, count = 0, turns = 0, changes = 0, merged = 0, stood = 0;
  for(let i = 0; i < 240 / STEP; i++){
    sim.step(STEP);
    for(const c of cars){
      const l = c.on, e = l.turn ? null : l.of.e, seen = was.get(c), w = seen && seen.id === c.id ? seen : null, where = `${name}, ${sim.t.toFixed(1)} s, ${l.turn ? 'junction after' : 'edge'} ${(l.turn ? l.start : l).of.i}`;
      if(c.ahead) assert(c.p <= c.ahead.p - c.ahead.len + 1e-6, `${where}: two in the same place, ${c.p} and ${c.ahead.p - c.ahead.len}`);
      assert(c.ahead ? c.ahead.behind === c && c.ahead.on === l : l.head === c, `${where}: out of line`);
      if(w && w.on !== l && l.turn && l.start === w.on && w.on.of.signal >= 0){ turns++; assert(lamp(w.on.of.node, w.on.of.signal, sim.t - STEP) < 2, `${where}: ran a red`); }
      if(l.turn){ if(!begins.has(l)) begins.set(l, met(l)); assert(begins.get(l), `${where}: the wrong way up ${l.to.of.i}`); }
      if(w && !l.turn && !w.on.turn && w.on !== l) changes++;
      if(e){
        if(e.work && e.work.lane >= 0 && l.of.dir > 0 && !l.bike && e.work.lane === l.k){ const [a, b] = l.shut; assert(c.p < a || c.p - c.len > b, `${where}: among the cones`); }
        assert(l.of.dir > 0 || e.back.length, `${where}: the wrong way`);
      }
      sim.place(c, p);
      if(e && c.p > c.len){                                 // pointing the way its side of the street runs
        const s = l.of.dir > 0 ? Math.max(e.s0, 3) + c.p - c.len / 2 : e.len - Math.max(e.s1, 3) - c.p + c.len / 2;
        at(e, s, 0, o); assert((o.dx * p.dx + o.dy * p.dy) * l.of.dir > 0.3, `${where}: facing the wrong way`);
      }
      if(w){                                                // no jumps, and no spinning on the spot
        const d = Math.hypot(p.x - w.x, p.y - w.y), a = Math.acos(Math.min(1, p.dx * w.dx + p.dy * w.dy));
        assert(d < c.v * STEP * 1.3 + 0.12, `${where}: jumped ${d.toFixed(2)} m at ${c.v.toFixed(1)} m/s`);
        far = Math.max(far, a);
        Object.assign(w, { on:l, x:p.x, y:p.y, dx:p.dx, dy:p.dy });
      }else was.set(c, { id:c.id, on:l, x:p.x, y:p.y, dx:p.dx, dy:p.dy });
      if(i >= 180 / STEP){ sum += c.v; count++; if(c.v < 0.1) stood++; }
    }
  }
  const mean = sum / count;
  console.log(`${name}: ${n0} -> ${cars.length} vehicles (wanted ${sim.target.toFixed(0)}), ${mean.toFixed(1)} m/s, ${Math.round(100 * stood / count)}% standing, ${turns} lights passed, ${changes} lane changes, sharpest turn ${far.toFixed(2)} rad a step`);
  assert(turns > 100 && mean > 2, `${name}: gridlock, ${mean} m/s`);
}
console.log('traffic: ok');
