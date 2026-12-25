/* The traffic: cars parked along the kerbs, and a few hundred vehicles driving the streets around the view.

   simulator() is the driving, on roads.js's network and nothing else, so it runs in node too (scripts/traffic.test.mjs).
   Each vehicle keeps to a track, a lane or the curve it takes across a junction, following whoever is ahead by the
   Intelligent Driver Model. Before a stop bar it needs the light, room for itself beyond the junction, and its turn
   among those bound for the same lane; then it claims that lane, and those who claim it later fall in behind.
   ponytail: nothing yields to crossing traffic, the signals keep it apart. So a left turn across the other side, or a
   corner without a light, can pass through an oncoming car; it needs a list of crossing tracks to wait for if that shows.

   Below that is the drawing. Vehicles are vehicles.js's, each kind in up to three instanced meshes: the full shape, its
   ink, and a plain box for when it's a few pixels long. The parked ones come first in each and are uploaded only when
   the view changes, the moving ones after them every frame. */
import { roads, at, lamp } from './roads.js';

// By class of street (see roads.js): cruising speed in m/s, and vehicles to a kilometre of lane on a busy afternoon
const CRUISE = [18, 11.5, 11, 9.5, 8], DENSITY = [13, 21, 17, 11, 7], RIDERS = 5;
// The driver model: m/s², m/s², metres left to the car ahead at a stand, seconds behind it on the move
const ACCEL = 1.8, BRAKE = 2.5, GAP = 2, HEADWAY = 1.1;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v, dist3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);      // (Math.hypot leaves garbage)

/* kinds: [{ len, avenue, street, bus, bike, cab }]: length in metres, share of the traffic on either sort of street.
   Give it an area with reach() and run the job that returns; then step(dt) and draw from cars with place(). */
export function simulator({ nodes, edges, near }, kinds, { most = 700, seed = 7 } = {}){
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const cars = [], spare = [], o = {};
  const sim = { cars, t:0, now:0, busy:1, step, reach, place, target:0 };
  let live = [], gates = [], open = 0, tick = 0, born = 0;            // the groups of lanes in reach, those where traffic enters, and how much altogether

  /* ---------------------------------------------------------------- LANES
     Built as they're first needed. A group is the lanes of an edge that run one way, leftmost first. */
  const groups = edges.map(() => [null, null]), ends = [];
  /* The stretch of an edge to drive and queue on, between its stop bars. Where two streets run into each other at a narrow
     angle their lanes lie on the same ground: the lesser one's stop short of that, so nobody stands there. */
  function stretch(i){
    if(ends[i]) return ends[i];
    const e = edges[i], cut = [Math.max(e.s0, 3), Math.max(e.s1, 3)], q = {};
    for(const end of [0, 1]) for(const j of nodes[end ? e.b : e.a].out){
      const f = edges[j], far = f.b === (end ? e.b : e.a);
      if(j === i || f.inner || f.a === f.b || f.cls > e.cls || f.cls === e.cls && j > i) continue;
      const shared = s => {                                   // s metres from the node, do lanes going the same way overlap?
        at(e, end ? e.len - s : s, 0, o); at(f, far ? f.len - s : s, 0, q);
        const same = end === +far ? 1 : -1, off = (o.x - q.x) * q.dy - (o.y - q.y) * q.dx;
        if((o.dx * q.dx + o.dy * q.dy) * same < 0.8) return false;
        const hit = (mine, theirs) => mine.some(d => theirs.some(t => Math.abs(off + d * same - t) < 2.2));
        return hit(e.f, same > 0 ? f.f : f.back) || hit(e.back, same > 0 ? f.back : f.f);
      };
      for(let s = cut[end]; s < Math.min(e.len, f.len, 45) && shared(s); s += 2) cut[end] = s + 2;
    }
    return ends[i] = [cut[0], e.len - cut[1]];
  }
  // an edge too short to stop on is driven across as part of the junction, as the inner ones are
  const through = i => { if(edges[i].inner) return true; const [from, to] = stretch(i); return to - from < 12; };
  const track = (pts, v, more) => ({ pts, len:pts.at(-1), v, of:null, k:0, d:0, bike:false, left:null, right:null, shut:null, slow:null, from:0, till:0,
    turn:false, start:null, to:null, also:null, head:null, tail:null, gone:null, slid:null, due:null, claims:[], turns:[], ...more });

  // The line d metres to the right of an edge, from one distance along it to another: x, y, z, metres along, for each point
  function bake(e, d, from, to){
    const out = [], step = Math.sign(to - from), { cum, pts:p } = e;
    const add = (x, y, z) => { const k = out.length; out.push(x, y, z, k ? out[k - 1] + Math.hypot(x - out[k - 4], y - out[k - 3]) : 0); };
    at(e, from, d, o); add(o.x, o.y, o.z);
    for(let i = step > 0 ? 1 : cum.length - 2; i > 0 && i < cum.length - 1; i += step){
      if((cum[i] - from) * step < 0.5 || (to - cum[i]) * step < 0.5) continue;
      const q = i * 3, l1 = cum[i] - cum[i - 1] || 1, l2 = cum[i + 1] - cum[i] || 1;     // mitred, so the line doesn't jump where the street bends
      const sx = (p[q] - p[q - 3]) / l1 + (p[q + 3] - p[q]) / l2, sy = (p[q + 1] - p[q - 2]) / l1 + (p[q + 4] - p[q + 1]) / l2, m = 2 * d / Math.max(sx * sx + sy * sy, 1.5);
      add(p[q] + sy * m, p[q + 1] - sx * m, p[q + 2]);
    }
    at(e, to, d, o); add(o.x, o.y, o.z);
    return new Float32Array(out);
  }

  function group(i, dir){
    const pair = groups[i], side = dir > 0 ? 0 : 1;
    if(pair[side]) return pair[side];
    const e = edges[i], lanes = dir > 0 ? e.f : [...e.back].sort((a, b) => b - a), [lo, hi] = stretch(i), from = dir > 0 ? lo : hi, to = dir > 0 ? hi : lo;
    const g = pair[side] = { i, e, dir, cls:e.cls, bus:e.bus && dir > 0 && lanes.length > 1, node:nodes[dir > 0 ? e.b : e.a], signal:dir > 0 ? e.pb : e.pa, lanes:null, bike:null, exits:null, live:false, fed:0 };
    const lane = (d, k, bike) => { const pts = bake(e, d, from, to), l = track(pts, bike ? 7 : CRUISE[e.cls], { of:g, k, d:d * dir, bike }), w = e.work; l.till = l.len;
      if(w && !bike && (w.side < 0 && e.back.length ? -1 : 1) === dir){
        const p = [w.from, w.to].map(s => (s - from) / (to - from) * l.len).sort((a, b) => a - b);
        l.slow = [p[0] - 12, p[1]];
        if(dir > 0 && w.lane === k) l.shut = p;
      }
      return l; };
    g.lanes = lanes.map((d, k) => lane(d, k, false));
    g.lanes.forEach((l, k) => { l.left = g.lanes[k - 1] || null; l.right = g.lanes[k + 1] || null; });
    const mid = e.back.length ? (Math.min(...e.f) + Math.max(...e.back)) / 2 : -Infinity, bike = e.bike.find(d => d > mid === dir > 0);
    if(bike !== undefined) g.bike = lane(bike, 0, true);
    return g;
  }

  const heading = (l, end) => { const p = l.pts, k = end ? p.length - 8 : 0; return Math.atan2(p[k + 5] - p[k + 1], p[k + 4] - p[k]); };
  const turned = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  /* Where a group leads: { to, angle (left is positive), lo, hi: the lanes to take it from, share, also: other lights on the way over }.
     Straight on from any lane, the turns from the outer ones; where there's no straight on, the lanes split. */
  function exits(g){
    if(g.exits) return g.exits;
    const found = [], seen = new Set([g.i]), h = heading(g.lanes[0], true), n = g.lanes.length;
    const lanesOut = (i, m) => { const e = edges[i]; return e.a === e.b ? 0 : e.a === m ? e.f.length : e.back.length; };
    (function walk(m, also, mid, deep){
      for(const i of nodes[m].out){
        if(seen.has(i) || !lanesOut(i, m)) continue;
        seen.add(i);
        const e = edges[i], on = e.a === m, end = on ? e.b : e.a, s = on ? e.pb : e.pa;
        if(through(i)){ if(deep < 4) walk(end, s >= 0 ? [...also, [nodes[end], s]] : also, [...mid, end], deep + 1); continue; }
        const to = group(i, on ? 1 : -1), angle = turned(h, heading(to.lanes[0], false));
        if(Math.abs(angle) > 2.7) continue;                 // no U-turns
        const on2 = nodes[end].out.some(j => j !== i && lanesOut(j, end));       // rather not up a dead end
        found.push({ to, angle, lo:0, hi:n - 1, main:false, also, mid, share:clamp(DENSITY[to.cls] * to.lanes.length / (DENSITY[g.cls] * n), 0.3, 2) * (on2 ? 1 : 0.01) });
      }
    })(g.dir > 0 ? g.e.b : g.e.a, [], [g.dir > 0 ? g.e.b : g.e.a], 0);
    const main = found.reduce((m, w) => !m || Math.abs(w.angle) < Math.abs(m.angle) ? w : m, null);
    if(main && (Math.abs(main.angle) < 0.9 || found.every(w => w.angle > 0 === main.angle > 0))){
      main.main = true;
      for(const w of found) if(w !== main){
        const near = Math.abs(w.angle) < 0.9 ? Math.ceil(n / 2) : 1;               // a fork is taken from half the lanes, a corner from the last
        if(w.angle > main.angle) w.hi = near - 1; else w.lo = n - near;
        w.share *= w.angle > main.angle && g.e.back.length ? 0.07 : 0.16;          // few turn left across the other side, which wouldn't wait for them
      }
      main.share = Math.max(main.share, 0.3);
    }else for(const w of found) if(w.angle > 0) w.hi = Math.ceil(n / 2) - 1; else w.lo = Math.floor(n / 2);
    // lights that are never green together with this one can't be waited for
    for(const w of found) w.also = w.also.filter(([m, s]) => { if(g.signal < 0) return true; let both = 0; for(let t = 0; t < 90; t++) if(!lamp(g.node, g.signal, t) && !lamp(m, s, t)) both++; return both > 8; });
    return g.exits = found;
  }

  // The curve across the junction from the end of a lane, for a vehicle of this kind
  function link(l, w, k){
    const G = w.to, m = G.lanes.length, last = m - 1 - (G.bus && !k.bus ? 1 : 0), e = l.pts.length - 4, x0 = l.pts[e], y0 = l.pts[e + 1], a0 = heading(l, true);
    let j = 0;
    if(k.bus && G.bus) j = m - 1;
    else if(!w.main) j = w.angle > 0 ? 0 : last;
    else{                                                    // straight on: of the lanes that line up with this one better than with its neighbours, the emptiest
      const a = a0 + w.angle / 2, c = Math.cos(a), s = Math.sin(a), from = l.of.lanes, n = from.length, side = (t, i) => t.pts[i] * s - t.pts[i + 1] * c;
      let most = -Infinity, close = Infinity;
      for(let q = 0; q <= last; q++){
        const at = side(G.lanes[q], 0), off = Math.abs(at - side(l, e)), t = G.lanes[q].tail, free = t ? t.p - t.len + 2 * t.v : 99;
        let mine = !l.bike;
        for(let r = 0; r < n && mine; r++) if(r !== l.k) mine = Math.abs(w.angle) > 0.9 ? Math.abs((r + 0.5) / n - (q + 0.5) / m) >= Math.abs((l.k + 0.5) / n - (q + 0.5) / m) : Math.abs(at - side(from[r], from[r].pts.length - 4)) >= off;
        if(mine ? free > most : most === -Infinity && off < close){ j = q; if(mine) most = free; close = off; }
      }
    }
    const shut = q => G.lanes[q].shut && G.lanes[q].shut[0] < 40;
    if(shut(j)) j = j > 0 && !shut(j - 1) ? j - 1 : j < m - 1 ? j + 1 : j;
    const to = k.bike && G.bike || G.lanes[j], old = l.turns.find(t => t.to === to);
    if(old) return old;
    const q = to.pts, x3 = q[0], y3 = q[1], a3 = heading(to, false), c0 = Math.cos(a0), s0 = Math.sin(a0), c3 = Math.cos(a3), s3 = Math.sin(a3), dist = Math.hypot(x3 - x0, y3 - y0);
    // handles most of the way to the corner, where the two lines meet; along a gentle bend a third of the way over
    const cross = c0 * s3 - s0 * c3, u = ((x3 - x0) * s3 - (y3 - y0) * c3) / cross, w3 = ((x3 - x0) * s0 - (y3 - y0) * c0) / cross;
    const sharp = Math.abs(cross) > 0.4 && u > 0 && w3 > 0 && u < 2 * dist && w3 < 2 * dist, h0 = sharp ? u * 0.62 : dist * 0.36, h3 = sharp ? w3 * 0.62 : dist * 0.36;
    const x1 = x0 + c0 * h0, y1 = y0 + s0 * h0, x2 = x3 - c3 * h3, y2 = y3 - s3 * h3, N = sharp ? 14 : 8, pts = new Float32Array(4 * N + 4);
    const z0 = l.pts[e + 2], z3 = q[2], zm = w.mid.reduce((s, i) => s + nodes[i].z, 0) / w.mid.length, bulge = 4 * clamp(zm - (z0 + z3) / 2, -0.6, 0.6);
    let bend = 0;
    for(let i = 0; i <= N; i++){
      const t = i / N, r = 1 - t, a = r * r * r, b = 3 * r * r * t, c = 3 * r * t * t, d = t * t * t, p = 4 * i;
      pts[p] = a * x0 + b * x1 + c * x2 + d * x3; pts[p + 1] = a * y0 + b * y1 + c * y2 + d * y3; pts[p + 2] = z0 + (z3 - z0) * t + bulge * t * r;
      if(i) pts[p + 3] = pts[p - 1] + Math.hypot(pts[p] - pts[p - 4], pts[p + 1] - pts[p - 3]);
      if(i > 1) bend = Math.max(bend, Math.abs(turned(Math.atan2(pts[p - 3] - pts[p - 7], pts[p - 4] - pts[p - 8]), Math.atan2(pts[p + 1] - pts[p - 3], pts[p] - pts[p - 4]))) / (pts[p + 3] - pts[p - 1] || 1));
    }
    const v = Math.min(l.v, to.v, Math.sqrt(5 * to.len), Math.max(2.8, Math.sqrt(2.4 / Math.max(bend, 1e-3))));       // slow enough for the bend, and to stop on a short street
    const t = track(pts, v, { turn:true, start:l, to, also:w.also });
    l.turns.push(t);
    return t;
  }

  /* ---------------------------------------------------------------- VEHICLES */
  // Each track's vehicles are a list from head to tail. a: whoever will be just ahead, or null to lead
  function join(c, l, a){
    const b = a ? a.behind : l.head;
    c.on = l; c.ahead = a; c.behind = b;
    if(a) a.behind = c; else l.head = c;
    if(b) b.ahead = c; else l.tail = c;
  }
  function leave(c){
    const l = c.on;
    if(c.ahead) c.ahead.behind = c.behind; else l.head = c.behind;
    if(c.behind) c.behind.ahead = c.ahead; else l.tail = c.ahead;
    c.ahead = c.behind = null;
  }
  function claim(c){ const to = c.turn.to; c.go = true; to.claims.push(c); if(to.due === c) to.due = null; }
  function unclaim(c){
    if(!c.go) return;
    c.go = false;
    const q = c.turn.to.claims;
    for(let i = q.indexOf(c); i < q.length - 1; i++) q[i] = q[i + 1];
    q.length--;
  }
  const rest = c => c.on.turn ? c.on.len - c.p : c.on.len - c.p + c.turn.len;      // metres to the lane it has claimed

  function add(l, k, p, v){
    let a = l.tail;
    while(a && a.p < p) a = a.ahead;
    const b = a ? a.behind : l.head;
    if(a && a.p - a.len < p + GAP || b && b.p > p - k.len - GAP) return null;
    const c = spare.pop() || { id:0, on:null, ahead:null, behind:null, fore:null, let:null, letT:0, prev:null, prev2:null, way:null, turn:null, k:null, len:0, p:0, v:0, pace:1, go:false, lat:0, q:0, span:0, brake:0, wait:0, r:0, g:0, b:0 };
    c.id = ++born; c.k = k; c.len = k.len; c.p = p; c.v = v; c.pace = (k.len > 6.5 ? 0.82 : 1) * (0.88 + 0.24 * rnd()); c.go = false; c.lat = c.q = c.span = c.brake = c.wait = 0;
    c.fore = c.let = c.prev = c.prev2 = null;
    if(k.paint) [c.r, c.g, c.b] = k.paint(rnd());
    join(c, l, a);
    plan(c, l);
    cars.push(c);
    return c;
  }
  function drop(i){
    const c = cars[i];
    unclaim(c); leave(c);
    c.on = null;
    spare.push(c);
    cars[i] = cars[cars.length - 1]; cars.length--;
  }

  const takes = (l, w) => l.bike || l.k >= w.lo && l.k <= w.hi;
  // Which way next: at random by how much traffic each way carries. only: just the ways open from the lane it's in
  function choose(c, l, only){
    const list = exits(l.of), k = c.k;
    let sum = 0, pick = null;
    for(let i = 0; i < list.length; i++){
      const w = list[i];
      if(only && !takes(l, w)) continue;
      const t = w.to.lanes[0].tail, full = t && t.v < 1 && t.p - t.len < 8;       // backed up to the corner: rather another way
      const g = (full ? 0.3 : 1) * w.share * (w.main ? 1 : k.len > 7 ? 0.5 : 1) * ((w.to.cls < 4 ? k.avenue : k.street) / Math.max(k.avenue, k.street) + 0.02) * (k.bike ? (w.to.bike ? 8 : 1) * (w.main ? 4 : 1) : 1);
      if(rnd() * (sum += g) < g) pick = w;
    }
    return pick;
  }
  function plan(c, l){
    c.way = choose(c, l, l.len - c.p < 40);
    c.turn = c.way && takes(l, c.way) ? link(l, c.way, c.k) : null;
  }

  const waiting = (c, to) => !c.on.turn && !c.go && c.turn && c.turn.to === to && c.on.len - c.p < 3 && (c.on.of.signal < 0 || !lamp(c.on.of.node, c.on.of.signal, sim.t));

  /* May it cross the stop bar D metres on? With the light, with room for it on the far side, and not into the middle
     of others already bound for the same lane from elsewhere. */
  function may(c, l, D){
    const n = c.turn, g = l.of;
    if(!n || c.ahead && !c.ahead.go) return false;
    if(g.signal >= 0){
      const s = lamp(g.node, g.signal, sim.t);
      if(s === 2 || s === 1 && (c.v * c.v < 7 * D + 0.5 || lamp(g.node, g.signal, sim.t + D / c.v) === 2)) return false;
    }
    if(c.go && D < c.v * c.v / 8) return true;               // too late to think again
    if(!c.go) for(let i = 0; i < n.also.length; i++) if(lamp(n.also[i][0], n.also[i][1], sim.t)) return false;
    const to = n.to, q = to.claims, a = to.tail, due = to.due, turn = due && due !== c && due.on && due.on !== l && waiting(due, to);
    let free = a ? a.p - a.len + (to.of.signal < 0 || !lamp(to.of.node, to.of.signal, sim.t + 3) ? a.v * 2.5 : a.v * a.v / 6) : to.len, ok = c.go || !turn, first = !a;
    for(let i = 0; i < q.length && q[i] !== c; i++){
      const b = q[i];
      if(!c.go && (b.on.turn ? b.on.start : b.on) !== l && rest(b) + b.len + 1 > D + n.len) ok = false;
      free -= b.len + GAP; first = false;
    }
    if(!first && free < c.len + 1.5) ok = false;
    if(!ok && !turn && D < 3 && !c.go) to.due = c;           // at the bar and kept from going: it's next, so lanes that run into one take turns
    return ok;
  }

  // What the driver minds: its own speed, how hard to hold back, and how far it could go at most (in one array, as numbers in closures are garbage)
  const mind = new Float64Array(3), PRESS = 1, CLEAR = 2;
  function see(gap, v){
    const V = mind[0], s = (GAP + Math.max(0, V * HEADWAY + V * (V - v) / 4.24)) / Math.max(gap, 0.2);
    if(s * s > mind[PRESS]) mind[PRESS] = s * s;
    if(gap - 0.4 < mind[CLEAR]) mind[CLEAR] = gap - 0.4;
  }
  // those ahead of it on the lane it has claimed, D metres on
  function merge(c, to, D){
    const i = to.claims.indexOf(c);
    if(i > 0){ const b = to.claims[i - 1]; see(D - rest(b) - b.len, b.v); }
    else if(to.tail) see(D + to.tail.p - to.tail.len, to.tail.v);
  }

  function step(dt){
    sim.t += dt; tick++;
    for(let i = cars.length - 1; i >= 0; i--) drive(cars[i], i, dt);
    // those that left are made up for where traffic comes into reach
    const short = sim.target - cars.length;
    if(short > 0 && gates.length && rnd() < dt * Math.min(0.5 + short * 0.1, 12)) enter();
  }

  function drive(c, i, dt){
    const l = c.on, D = l.len - c.p, a = c.ahead, k = c.k;
    let v0 = Math.min(l.v, k.bike ? 6.5 : 99) * c.pace;
    const V = mind[0] = c.v; mind[PRESS] = 0; mind[CLEAR] = 1e3;
    if(a) see(a.p - a.len - c.p, a.v);
    if(c.let && c.letT > sim.t && c.let.on){                  // making room for one that must move over
      const b = c.let, g = b.p - b.len + (b.on.of === l.of ? -c.p : c.go && c.turn.to.of === b.on.of ? rest(c) : -1e3);
      if(g > 0){ const s = mind[CLEAR]; see(g, b.v); mind[CLEAR] = s; }
    }
    if(l.turn){
      const f = c.fore;
      // the one that left the same lane before it: all the way over if it's bound for the same street, else until it has turned off
      if(!a && f && f.on && f.on !== l && f.on.start === l.start && f.p > c.p && (f.on.to.of === l.to.of || f.p - f.len < 5)) see(f.p - f.len - c.p, f.v);
      merge(c, l.to, D);
    }else{
      if(l.slow && c.p > l.slow[0] && c.p - c.len < l.slow[1]) v0 *= 0.7;
      if(l.shut && c.p < l.shut[0]) see(l.shut[0] - 5 - c.p, 0);
      const s = l.slid;                                       // one whose tail is still sliding out of this lane
      if(s && s.p > c.p && s.on && s.on.of === l.of && s.on !== l && s.q < s.len + 0.55 * s.span && s.p - s.len > c.p) see(s.p - s.len - c.p, s.v);
      if((tick + c.id) % 8 === 0 && !c.go && !l.bike && steer(c, l, D)) return drive(c, i, dt);
      if(!c.turn && D < 35 && exits(l.of).length){ c.way = choose(c, l, true); c.turn = link(l, c.way, k); }
      const n = c.turn;
      if(n){
        if(n.v < v0) v0 = Math.min(v0, Math.sqrt(n.v * n.v + 3.2 * D));
        const soon = D < V * V / 4.4 + V * 0.8 + 2.5, ok = (soon || c.go) && may(c, l, D);
        if(ok && !c.go) claim(c); else if(!ok && c.go) unclaim(c);
        if(c.go){
          const f = l.gone;
          if(!a && f && f.on && f.on.turn && f.on.start === l && (f.on.to.of === n.to.of || f.p - f.len < 5)) see(D + f.p - f.len, f.v);
          merge(c, n.to, D + n.len);
        }else if(!a && (soon || l.of.signal >= 0 && lamp(l.of.node, l.of.signal, sim.t))){
          see(D + 1.2, 0); mind[CLEAR] = Math.min(mind[CLEAR], D - 0.01);
          // held at a green because the way on is full: after a while, try another
          if(V < 0.1 && (l.of.signal < 0 || !lamp(l.of.node, l.of.signal, sim.t)) && (c.wait += dt) > 25){ c.wait = 0; c.way = choose(c, l, true); c.turn = link(l, c.way, k); }
        }else if(!a) mind[CLEAR] = Math.min(mind[CLEAR], D - 0.01);
      }else if(exits(l.of).length) mind[CLEAR] = Math.min(mind[CLEAR], D - 0.01);
    }
    const r = V / v0, acc = clamp(ACCEL * ((r < 1 ? 1 - r * r * r * r : 1.4 * (1 / (r * r) - 1)) - mind[PRESS]), -8, ACCEL), clear = mind[CLEAR];
    let v = Math.max(0, V + acc * dt), dp = v * dt;
    if(dp > clear){ dp = Math.max(0, clear); v = Math.min(v, dp / dt); }
    if(c.behind && !c.go && v < 0.02 && V < 0.02) v = 0;
    c.v = v; c.p += dp; c.q += dp;
    c.brake += ((acc < -0.7 || v < 0.3 ? 1 : 0) - c.brake) * Math.min(1, dt * 7);
    if(c.p > l.till && !l.turn && l.till < l.len) return drop(i);                  // a long road runs on out of reach
    if(c.p < l.len) return;
    if(l.turn){
      const to = l.to;
      if(!to.of.live || to.from > 0) return drop(i);
      unclaim(c); leave(c);
      c.p -= l.len; c.prev2 = c.prev; c.prev = l; c.wait = 0;
      join(c, to, to.tail);
      plan(c, to);
    }else if(c.go){
      leave(c);
      c.fore = l.gone; l.gone = c;
      c.p -= l.len; c.prev2 = c.prev; c.prev = l;
      join(c, c.turn, c.turn.tail);
    }else drop(i);                                           // the end of the road
  }

  /* Move over a lane, if it wants to and there's a gap: out of a lane that's coned off, toward its turn, out of the bus
     lane (or into it, for a bus), or past someone slow. The slide across takes span metres: see place(). */
  function steer(c, l, D){
    if(c.q < c.span + c.len || c.p < c.len + 3 || !l.left && !l.right) return false;
    const w = c.way, G = l.of, n = G.lanes.length, bus = c.k.bus, shut = l.shut && c.p < l.shut[0] && c.p > l.shut[0] - 110;
    let want = 0, must = true;
    const barred = (t, p) => !t || t.shut && p < t.shut[1] + c.len && p > t.shut[0] - 45;
    if(shut) want = barred(l.left, c.p) ? 1 : -1;
    else if(w && !takes(l, w) && (l.k < w.lo ? !G.bus || bus || l.k < n - 2 || D < 70 : true)) want = l.k < w.lo ? 1 : -1;
    else if(G.bus && !bus && l.k === n - 1 && !(w && w.lo === n - 1 && D < 70)) want = -1;
    else{
      must = false;
      if(G.bus && bus && l.k < n - 1 && w && w.main) want = 1;
      else if(c.ahead && c.ahead.v < 0.6 * l.v && c.ahead.p - c.p < 30 && D > 45){
        for(let s = -1; s < 2; s += 2){                       // whichever side is emptier, if it's worth it
          const t = s < 0 ? l.left : l.right;
          if(!t || w && !takes(t, w) || G.bus && !bus && t.k === n - 1) continue;
          let b = t.tail; while(b && b.p < c.p) b = b.ahead;
          if(!b || b.p - c.ahead.p > 14 && b.v >= c.ahead.v){ want = s; break; }
        }
      }
    }
    if(!want) return false;
    const t = want < 0 ? l.left : l.right, span = shut && c.v < 3 ? 8 : clamp(2.6 * c.v, 9, 28);
    if(barred(t, c.p) || !shut && D < span + 3 || c.v < 1.2 && !must) return false;
    let p = c.p * t.len / l.len;                             // level with where it is, whichever lane is the longer round a bend
    point(l, c.p - c.len / 2, A);
    for(let i = 0; i < 2; i++){ point(t, p - c.len / 2, B); p = clamp(p + (A.x - B.x) * B.dx + (A.y - B.y) * B.dy, c.len, t.len); }
    let f = null, b = t.tail;
    while(b && b.p < p){ f = b; b = b.ahead; }
    f ||= t.claims[0];
    const back = f ? p - c.len + (f.on === t ? -f.p : rest(f)) : 1e3, fv = f ? f.v : 0;
    if(b && b.p - b.len - p < 1.5 + Math.max(0.35 * c.v, 2 * (c.v - b.v), must ? 0 : 0.6 * span)) return false;
    const s = t.slid;                                          // nor beside one whose tail is still on its way out of there
    if(s && s.on && s.on.of === G && s.on !== t && s.q < s.len + 0.55 * s.span && s.p > p - c.len - 1 && s.p - s.len < p + 1) return false;
    if(back < (fv < 0.3 ? 0.1 : 1.5 + Math.max(0.4 * fv, 2.2 * (fv - c.v)))){
      while(f && f.on === t && f.p > p - c.len) f = f.behind || t.claims[0];      // those alongside go by; the next one waits
      if(must && f){ f.let = c; f.letT = sim.t + 1; }
      return false;
    }
    leave(c); l.slid = c;
    c.lat = l.d - t.d; c.q = 0; c.span = span; c.p = p;
    join(c, t, b);
    c.turn = w && takes(t, w) ? link(t, w, c.k) : null;
    return true;
  }

  /* ---------------------------------------------------------------- THE AREA IN REACH */
  const MIDTOWN = (x, y) => { const s = (0.485 * x + 0.875 * y + 3400) / 1600; return 0.55 + 1.25 * Math.exp(-s * s); };       // where the yellow cabs are, along the island
  const cabs = kinds.map(k => k.cab ? 1 : 0), drivers = kinds.map((_, i) => i).filter(i => !kinds[i].bike), rider = kinds.find(k => k.bike);
  function kindFor(l){
    if(l.bike) return rider;
    const s = l.of.cls < 4 ? 'avenue' : 'street', mid = MIDTOWN(l.pts[0], l.pts[1]);
    let sum = 0, pick = null;
    for(const i of drivers){ const g = kinds[i][s] * (cabs[i] ? mid : 1); if(rnd() * (sum += g) < g) pick = kinds[i]; }
    return pick;
  }
  const lanesOf = g => g.bike && rider ? [...g.lanes, g.bike] : g.lanes, load = l => l.bike ? RIDERS : DENSITY[l.of.cls];
  function fill(l, from, till, open){
    const each = 1000 / (load(l) * open);
    for(let p = till - rnd() * each; ; ){
      const k = kindFor(l);
      if(p - k.len < from + 1) return;
      if(!(l.shut && p > l.shut[0] - 25 && p - k.len < l.shut[1])) add(l, k, p, Math.min(l.v * 0.8, Math.sqrt(3 * (l.len - p))));
      p -= k.len + 3 - Math.log(1 - rnd()) * Math.max(each - k.len - 3, 1);
    }
  }
  function enter(){
    let u = rnd() * gates.sum, i = 0;
    while(i < gates.length - 1 && (u -= gates[i].load) > 0) i++;
    const { l } = gates[i], k = kindFor(l), p = l.from + k.len + 0.5;
    if(!k || p > l.till || l.shut && l.shut[0] < p + 20 || l.from === 0 && l.claims.length) return;
    let a = l.tail; while(a && a.p < l.from) a = a.ahead;
    const free = a ? a.p - a.len - p : 99;
    if(free > 8) add(l, k, p, Math.min(l.v * 0.8, a ? a.v + free * 0.2 : 99));
  }

  /* A job (a generator: run it a little each frame) that makes (x, y, r) the area with traffic in it: lanes that have come
     into reach get theirs, those out of reach lose it. fresh: everyone is dealt again, and the last three quarters of a
     minute driven through, so there are queues at the lights already. */
  function* reach(x, y, r, fresh){
    if(fresh) while(cars.length) drop(cars.length - 1);
    const now = [], more = [];
    for(const i of near(x, y, r)){
      const e = edges[i], p = e.pts;
      if(e.a === e.b || through(i)) continue;
      let lo = Infinity, hi = -Infinity;                      // how much of it is in reach: all, unless it's a long one
      for(let j = 0; j < p.length; j += 3) if(Math.hypot(p[j] - x, p[j + 1] - y) < r){ lo = Math.min(lo, e.cum[j / 3]); hi = Math.max(hi, e.cum[j / 3]); }
      if(hi < 0) continue;
      if(e.len < 500){ lo = 0; hi = e.len; }
      for(const dir of [1, -1]) if((dir > 0 ? e.f : e.back).length){
        const g = group(i, dir), was = g.live && !fresh; now.push(g);
        for(const l of lanesOf(g)){
          const from = e.len < 500 ? 0 : clamp((dir > 0 ? lo : e.len - hi) / e.len, 0, 1) * l.len, till = e.len < 500 ? l.len : clamp((dir > 0 ? hi : e.len - lo) / e.len, 0, 1) * l.len;
          if(!was) more.push(l, from, till);
          else{ if(from < l.from - 30) more.push(l, from, l.from - 10); if(till > l.till + 30) more.push(l, l.till + 10, till); }
          l.from = from; l.till = till;
        }
      }
      yield;
    }
    for(const g of live) g.live = false;
    for(const g of now){ g.live = true; g.fed = 0; }
    live = now;
    for(let i = cars.length - 1; i >= 0; i--){ const { on, p } = cars[i], l = on.turn ? on.to : on; if(!l.of.live || !on.turn && (p < l.from || p > l.till)) drop(i); }
    let sum = 0;
    for(const g of now) for(const l of lanesOf(g)) sum += (l.till - l.from) * load(l) / 1000;
    open = Math.max(0.02, sim.busy * Math.min(1, most / (sum * sim.busy))); sim.target = sum * open;
    let add = 0;
    for(let i = 0; i < more.length; i += 3) add += (more[i + 2] - more[i + 1]) * load(more[i]) / 1000;
    const full = clamp((sim.target - cars.length) / add, 0.02, open);              // no more than are missing
    for(let i = 0; i < more.length; i += 3){ fill(more[i], more[i + 1], more[i + 2], full); yield; }
    for(const g of now){ for(const w of exits(g)) w.to.fed++; yield; }
    // traffic comes in where a street's own begins out of reach, or begins from nothing: a tunnel, a car park
    const next = []; let total = 0;
    for(const g of now){
      const from = g.dir > 0 ? g.e.a : g.e.b, cut = nodes[from].out.some(i => { const e = edges[i]; if(i === g.i || through(i)) return false; const h = groups[i][e.b === from ? 0 : 1]; return (e.b === from ? e.f : e.back).length && !(h && h.live); });
      for(const l of lanesOf(g)) if(l.from > 0 || cut || !g.fed){ const q = load(l) * l.v; next.push({ l, load:q }); total += q; }
      yield;
    }
    gates = next; gates.sum = total;
    if(fresh) for(sim.t = sim.now - 45; sim.t < sim.now - 0.1; ){ step(0.15); yield; }
  }

  /* ---------------------------------------------------------------- WHERE IT IS
     The point that far back along a vehicle, as a share of its length, on the track under it: around a corner that's still the last one. */
  function spot(c, back, out){
    let l = c.on, p = c.p - back * c.len;
    if(p < 0 && c.prev){ l = c.prev; p += l.len; if(p < 0 && c.prev2){ l = c.prev2; p += l.len; } }
    point(l, p, out);
  }
  function point(l, p, out){
    const q = l.pts;
    let lo = 0, hi = q.length / 4 - 2;
    while(lo < hi){ const mid = (lo + hi + 1) >> 1; if(q[4 * mid + 3] <= p) lo = mid; else hi = mid - 1; }
    const i = 4 * lo, d = q[i + 7] - q[i + 3] || 1, t = (p - q[i + 3]) / d, dx = (q[i + 4] - q[i]) / d, dy = (q[i + 5] - q[i + 1]) / d;
    out.x = q[i] + dx * d * t; out.y = q[i + 1] + dy * d * t; out.z = q[i + 2] + (q[i + 6] - q[i + 2]) * t; out.dx = dx; out.dy = dy;
  }
  const A = { x:0, y:0, z:0, dx:0, dy:0 }, B = { x:0, y:0, z:0, dx:0, dy:0 };
  const aside = (c, back) => { const u = (c.q - back * c.len) / c.span; return u < 1 ? c.lat * (u < 0 ? 1 : 1 - u * u * (3 - 2 * u)) : 0; };       // sliding over from the lane it was in
  // out: its middle, on the ground, and the way it points (a unit vector, uphill or down with the street)
  function place(c, out){
    spot(c, 0.2, A); spot(c, 0.8, B);
    if(c.q - 0.8 * c.len < c.span){
      const ux = A.x - B.x, uy = A.y - B.y, h = dist3(ux, uy, 0) || 1, a = aside(c, 0.2) / h, b = aside(c, 0.8) / h;
      A.x += uy * a; A.y -= ux * a; B.x += uy * b; B.y -= ux * b;
    }
    const dx = A.x - B.x, dy = A.y - B.y, dz = A.z - B.z, l = dist3(dx, dy, dz) || 1;
    out.x = (A.x + B.x) / 2; out.y = (A.y + B.y) / 2; out.z = (A.z + B.z) / 2; out.dx = dx / l; out.dy = dy / l; out.dz = dz / l;
    return out;
  }
  return sim;
}

/* ---------------------------------------------------------------- PARKED CARS */
/* Those standing along edge i's kerbs, always the same ones: where, which way, what. A little out of line, with gaps. */
function lot(e, i, kinds){
  let seed = (i * 7919 + 13) % 2147483647;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, out = [], a = {}, b = {}, total = kinds.reduce((s, k) => s + k.parked, 0);
  rnd(); rnd();
  if(e.cls) for(const side of [0, 1]) for(let j = 0; j < e.kerb[side].length; j += 2){
    const d = e.park[side], way = side || !e.back.length ? 1 : -1, full = e.cls < 4 ? 0.7 : 0.85;
    if(d === null) continue;
    for(let s = e.kerb[side][j] + 0.4 + rnd(); ; ){
      let u = rnd() * total, n = 0;
      while(n < kinds.length - 1 && (u -= kinds[n].parked) > 0) n++;
      const k = kinds[n], paint = rnd(), here = rnd() < full;
      if(s + k.len > e.kerb[side][j + 1]) break;
      if(here){                                               // the wheels by the kerb, however wide it is
        const off = d - Math.sign(d) * (k.wid - 1.85) / 2 + (rnd() - 0.5) * 0.24, skew = (rnd() - 0.5) * 0.05 * k.len * 0.3;
        at(e, s + 0.8 * k.len, off + skew, a); at(e, s + 0.2 * k.len, off - skew, b);
        const dx = (a.x - b.x) * way, dy = (a.y - b.y) * way, dz = (a.z - b.z) * way, l = Math.hypot(dx, dy, dz) || 1;
        out.push({ k, x:(a.x + b.x) / 2, y:(a.y + b.y) / 2, z:(a.z + b.z) / 2, dx:dx / l, dy:dy / l, dz:dz / l, paint, when:rnd() });
      }
      s += k.len + 0.8 + rnd() * 1.1;
    }
  }
  return out;
}

/* ---------------------------------------------------------------- THE DRAWING */
// How long a car must be on screen, in CSS pixels, to be drawn at all (moving, parked), with its shadow, and in its full
// shape with its ink, which has faded out by itself where that starts (0.58 m a pixel: see inkInstanced in city.js)
const SEEN = 2.4, STILL = 5, SHADED = 6, SHAPE = 8.3;

export default kit => {
  const { PHONE, scene, INK } = kit, MOST = PHONE ? 200 : 700, LOTS = PHONE ? 450 : 1150;       // metres from the eye that parked cars are drawn to
  let sim = null, fleet = null, loading = false, job = null, fresh = true, busy = 1;
  const place = { x:0, y:0, z:0, r:0 }, last = { x:0, y:0 }, pose = { x:0, y:0, z:0, dx:1, dy:0, dz:0 };

  function load(){
    loading = true;
    Promise.all([roads(), import('three'), import('./vehicles.js')]).then(([net, T, vehicles]) => {
      const { material, kinds, shadow } = vehicles.default(kit), hue = new T.Color();
      const add = (mesh, order) => { scene.add(Object.assign(mesh, { frustumCulled:false, renderOrder:order, count:0, visible:false })); return mesh; };
      const many = (geometry, mat, n, order, hues) => {          // room for n; the first `still` of them stay put
        const state = new T.InstancedBufferAttribute(new Float32Array(2 * n), 2), mesh = add(new T.InstancedMesh(geometry, mat, n), order), used = [mesh.instanceMatrix, state];
        geometry.setAttribute('aState', state);
        if(hues) used.push(mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3 * n), 3));
        for(const a of used) a.setUsage(T.DynamicDrawUsage);
        return { mesh, pen:null, max:n, n:0, still:0, m:mesh.instanceMatrix.array, c:hues && mesh.instanceColor.array, s:state.array, used, spans:used.map(() => ({ start:0, count:0 })) };
      };
      const share = (k, s) => k[s] / kinds.reduce((t, q) => t + q[s], 0);
      fleet = kinds.map(k => {
        const flat = k.paints.map(([c, w]) => [hue.set(c).toArray(), w]), sum = flat.reduce((s, p) => s + p[1], 0);
        const paint = u => { let i = 0; u *= sum; while(i < flat.length - 1 && (u -= flat[i][1]) > 0) i++; return flat[i][0]; };
        const n = Math.ceil(MOST * Math.min(1, 1.8 * Math.max(share(k, 'avenue'), share(k, 'street'))) + 20), parked = (PHONE ? 500 : 3000) * share(k, 'parked');
        const shape = many(k.shape, material, Math.ceil(n + parked * 0.7), 0, true), far = many(k.far, material, Math.ceil(n + parked), 0, true);
        if(k.ink){ shape.pen = add(new T.InstancedMesh(k.ink, kit.inkInstanced, 1), 1); shape.pen.instanceMatrix = shape.mesh.instanceMatrix; }      // its lines, wherever it is
        return { name:k.name, len:k.len, wid:k.wid, avenue:k.avenue, street:k.street, parked:k.parked, bus:k.name === 'bus', bike:k.name === 'rider', cab:/cab/.test(k.name), paint, shape, far };
      });
      fleet.shade = many(shadow.geometry, shadow.material, MOST + (PHONE ? 400 : 2200), -5, false);
      fleet.all = [...fleet.flatMap(k => [k.shape, k.far]), fleet.shade];
      sim = simulator(net, fleet, { most:MOST });
      sim.net = net; sim.busy = busy;
      kit.redraw();
    }).catch(err => console.warn('traffic', err));
  }

  // One more in a batch: at p, pointing along (dx, dy, dz), stretched sx by sy
  function put(b, p, sx, sy, r, g, bl, brake, on){
    if(b.n >= b.max) return;
    const i = b.n++, m = b.m, j = 16 * i, { dx, dy, dz } = p, h = dist3(dx, dy, 0) || 1, ux = dx / h, uy = dy / h;
    m[j] = dx * sx; m[j + 1] = dy * sx; m[j + 2] = dz * sx; m[j + 4] = -uy * sy; m[j + 5] = ux * sy; m[j + 6] = 0; m[j + 8] = -dz * ux; m[j + 9] = -dz * uy; m[j + 10] = h; m[j + 12] = p.x; m[j + 13] = p.y; m[j + 14] = p.z; m[j + 15] = 1;
    if(b.c){ b.c[3 * i] = r; b.c[3 * i + 1] = g; b.c[3 * i + 2] = bl; }
    b.s[2 * i] = brake; b.s[2 * i + 1] = on;
  }
  // All that a vehicle px pixels long needs
  function draw(k, p, px, r, g, b, brake, on){
    if(px > SHAPE) put(k.shape, p, 1, 1, r, g, b, brake, on); else put(k.far, p, 1, 1, r, g, b, brake, on);
    if(px > SHADED) put(fleet.shade, p, k.len, k.wid, 0, 0, 0, brake, on);
  }

  // The sides of the view, from the clip matrix: is a ball in it?
  const sides = new Float64Array(16), seenAt = new Float64Array(16);
  function lookFrom(e){
    for(let s = 0; s < 4; s++){
      const row = s >> 1, sign = s & 1 ? -1 : 1, a = e[3] + sign * e[row], b = e[7] + sign * e[4 + row], c = e[11] + sign * e[8 + row], d = e[15] + sign * e[12 + row], l = Math.hypot(a, b, c) || 1;
      sides[4 * s] = a / l; sides[4 * s + 1] = b / l; sides[4 * s + 2] = c / l; sides[4 * s + 3] = d / l;
    }
  }
  const inView = (x, y, z, r) => { for(let s = 0; s < 16; s += 4) if(sides[s] * x + sides[s + 1] * y + sides[s + 2] * z + sides[s + 3] < -r) return false; return true; };

  /* The parked: each street's are worked out once, when it first comes near, and those in view are laid out again only when the view changes. */
  const lots = new Map(), about = { x:Infinity, y:0, list:[], next:0 };
  function survey(eye, till){                                // which streets are near, and any of theirs not worked out yet; true when done
    if(eye.z > 4.8 / (STILL * INK.uMpp.value)) return true;    // too high to see any
    if(Math.hypot(eye.x - about.x, eye.y - about.y) > 80){ about.x = eye.x; about.y = eye.y; about.list = sim.net.near(eye.x, eye.y, LOTS); about.next = 0; if(lots.size > 4000) lots.clear(); }
    for(; about.next < about.list.length; about.next++){
      const i = about.list[about.next];
      if(lots.has(i)) continue;
      if(performance.now() > till) return false;
      const e = sim.net.edges[i], cars = lot(e, i, fleet), m = at(e, e.len / 2, 0, {}), paints = new Float32Array(cars.length * 3);
      let r = 0; for(const c of cars) r = Math.max(r, Math.hypot(c.x - m.x, c.y - m.y, c.z - m.z) + 4);
      cars.forEach((c, j) => paints.set(c.k.paint(c.paint), 3 * j));
      lots.set(i, { x:m.x, y:m.y, z:m.z, r, cars, paints });
    }
    return true;
  }
  function park(eye){
    for(const b of fleet.all) b.n = 0;
    const far = 4.8 / (STILL * INK.uMpp.value);                // a car's length is STILL pixels this far off
    for(let q = 0; q < about.list.length; q++){
      const l = lots.get(about.list[q]);
      if(!l || !l.r || dist3(l.x - eye.x, l.y - eye.y, l.z - eye.z) - l.r > far || !inView(l.x, l.y, l.z, l.r)) continue;
      for(let j = 0; j < l.cars.length; j++){
        const c = l.cars[j], px = 4.8 / (INK.uMpp.value * dist3(c.x - eye.x, c.y - eye.y, c.z - eye.z));
        if(px > STILL + 2 * c.when && inView(c.x, c.y, c.z, 4)) draw(c.k, c, px, l.paints[3 * j], l.paints[3 * j + 1], l.paints[3 * j + 2], 0, 0);     // thinning out, not stopping at a line
      }
    }
    for(const b of fleet.all) b.still = b.n;
  }

  let shown = false;
  function hide(){ if(shown) for(const b of fleet.all){ b.mesh.visible = false; if(b.pen) b.pen.visible = false; } shown = false; seenAt[15] = NaN; return false; }

  /* The area with traffic in it lies mostly ahead of the eye. When the view has moved on it's dealt again a little at a
     time; when it has gone somewhere else altogether, afresh, once it settles. */
  function follow(v){
    const { x, y, eye, mpp } = v, l = Math.hypot(x - eye.x, y - eye.y) || 1, r = PHONE ? clamp(260 + 100 * mpp, 260, 400) : clamp(480 + 380 * mpp, 500, 1000), k = 0.35 * r / Math.max(l, 0.35 * r);
    const cx = x + (x - eye.x) * k, cy = y + (y - eye.y) * k, moved = Math.hypot(cx - place.x, cy - place.y), flying = Math.hypot(cx - last.x, cy - last.y) > 0.06 * r;
    last.x = cx; last.y = cy;
    if(moved > 0.8 * r) fresh = true;
    if(fresh ? !flying && (!job || moved > 0.15 * r) : !job && (moved > 0.12 * r || Math.abs(Math.log(r / place.r)) > 0.2)){ place.x = cx; place.y = cy; place.r = r; job = sim.reach(cx, cy, r, fresh); job.fresh = fresh; }
  }

  return {
    light(d){
      const was = busy;
      busy = 0.12 + 0.88 * clamp((d.awake - 0.35) / 0.65, 0, 1);
      if(sim){ sim.busy = busy; if(Math.abs(Math.log(busy / was)) > 0.3){ fresh = true; job = null; } }
    },
    frame(v){
      if(4.8 / v.mpp < SEEN){ return sim ? hide() : false; }
      if(!sim){ loading || load(); return false; }
      const start = performance.now(), { eye } = v, e = v.clip.elements, scale = INK.uMpp.value;
      // the driving, in steps short enough to follow and stop smoothly
      sim.now = v.t;
      follow(v);
      if(!job?.fresh && !fresh){ const n = Math.ceil(v.dt / (v.mpp > 0.8 ? 0.11 : 0.06)); for(let i = 0; i < n; i++) sim.step(v.dt / n); }
      let turned = false;
      for(let i = 0; i < 16; i++) if(seenAt[i] !== e[i]){ turned = true; seenAt[i] = e[i]; }
      // the arranging, a few milliseconds a frame and fewer while the view is moving
      const till = start + (turned ? 2.5 : 5), surveyed = survey(eye, till);
      if(job){ let done = false; while(!done && performance.now() < till) done = job.next().done; if(done){ if(job.fresh) fresh = false; job = null; } }
      if(job || !surveyed) kit.redraw();
      // the drawing
      if(!surveyed || about.drawn !== about.list) turned = true;
      if(turned){ lookFrom(e); park(eye); about.drawn = surveyed ? about.list : null; }
      for(const b of fleet.all) b.n = b.still;
      let moving = false;
      if(!fresh) for(let i = 0; i < sim.cars.length; i++){
        const c = sim.cars[i];
        sim.place(c, pose);
        const px = 4.8 / (scale * dist3(pose.x - eye.x, pose.y - eye.y, pose.z - eye.z));
        if(px < SEEN || !inView(pose.x, pose.y, pose.z, c.len)) continue;
        draw(c.k, pose, px, c.r, c.g, c.b, c.brake, 1);
        moving = true;
      }
      for(const b of fleet.all){
        b.mesh.count = b.n; b.mesh.visible = b.n > 0;
        if(b.pen){ b.pen.count = b.n; b.pen.visible = b.n > 0; }
        const from = turned ? 0 : b.still;
        if(b.n > from) for(let i = 0; i < b.used.length; i++){
          const a = b.used[i], s = b.spans[i];
          s.start = from * a.itemSize; s.count = (b.n - from) * a.itemSize;
          if(!a.updateRanges.length) a.updateRanges.push(s);     // three empties this list when it has sent it
          a.needsUpdate = true;
        }
      }
      shown = true;
      return moving;
    }
  };
};
