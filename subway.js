/* The subway where it runs in the open: the 1 over the Manhattan Valley Viaduct at 125th Street and through Inwood on its
   elevated, the B, D, N and Q across the Manhattan Bridge, the J and M across the Williamsburg, and the 4, the 7 and the N and W
   just over the rivers. Where a line goes under, a ramp runs down between concrete walls to a tunnel mouth, and the trains go
   in and out of it.

   Sources: subway.json, traced from OpenStreetMap and the city's elevation by scripts/subway.py, which says how the heights were
   worked out. Published figures: cars 51 ft 4 in by 8 ft 9 in on the numbered lines and 60 ft by 10 ft on the lettered ones,
   in trains of 8 to 11; the viaduct's arch spans 168 ft 6 in over 125th Street. The girders, stations and cars are from photographs.

   The ramps lie below the street, where MapLibre's ground would hide them, so each opening is cut with the stencil buffer as the
   memorial's pools are (landmarks/911-memorial.js): mark where it shows, clear the depth there, then draw the ramp, and the cars
   on it once more, only inside the mark.

   Structures are built in pieces of about half a kilometre as the view comes near and let go when it leaves. The trains are run
   from a timetable worked out once a track, so where every car is depends only on the time. */
import * as THREE from 'three';

export const HEADWAY = 48; const DWELL = 8;                              // seconds; real ones are minutes apart, but nobody would wait to see one
const SHAPE = { A:{ len:15.65, w:2.68, trucks:5.5 }, B:{ len:18.4, w:3.05, trucks:6.7 } };
const CARS = { 7:11, J:8, M:8 };                            // cars in a train, if not 10
const ROUTES = { 1:'#ee352e', 4:'#00933c', 7:'#b933ad', N:'#fccc0a', Q:'#fccc0a', W:'#fccc0a', B:'#ff6319', D:'#ff6319', J:'#996633', M:'#ff6319' };
const INTO = 45;                                            // metres into a tunnel that its mouth can show

/* ---------------------------------------------------------------- the lines */
// subway.json (see scripts/subway.py) as arrays of metres, one value a section.
export function decode({ step, stretches }){
  const sum = a => { let s = 0; return Float32Array.from(a, v => (s += v) / 10); };
  return stretches.map(j => {
    const n = j.kind.length, x = sum(j.xy.filter((_, i) => i % 2 === 0)), y = sum(j.xy.filter((_, i) => i % 2)), z = sum(j.z), g = sum(j.g);
    const nx = new Float32Array(n), ny = new Float32Array(n);                                    // to the right of the way it runs
    for(let i = 0; i < n; i++){ const a = Math.max(i - 1, 0), b = Math.min(i + 1, n - 1), l = Math.hypot(x[b] - x[a], y[b] - y[a]); nx[i] = (y[b] - y[a]) / l; ny[i] = (x[a] - x[b]) / l; }
    const off = j.tracks.map(t => sum(t.o).map(v => v > 90 ? NaN : v)), up = j.tracks.map(t => t.up ? sum(t.up) : new Float32Array(n));
    // the edges of the deck: 2.2 m past its outermost tracks, but for one that has gone up to run over the others
    const edge = (f, d) => Float32Array.from({ length:n }, (_, i) => f(...off.filter((o, k) => o[i] === o[i] && up[k][i] < 0.05).map(o => o[i])) + d);
    const under = new Float32Array(n).fill(Infinity);                                            // metres into a tunnel
    for(let i = 0, d = Infinity; i < n; i++) under[i] = d = j.kind[i] === 'T' ? d + step : 0;
    for(let i = n - 1, d = Infinity; i >= 0; i--) under[i] = Math.min(under[i], d = j.kind[i] === 'T' ? d + step : 0);
    const s = { ...j, step, n, x, y, z, g, nx, ny, off, up, lo:edge(Math.min, -2.2), hi:edge(Math.max, 2.2), under };
    s.runs = j.tracks.flatMap((t, i) => t.d ? [run(s, off[i], up[i], t.d)] : []);
    return s;
  });
}

// A track the way its trains run: points, distance along, and when each train is where.
function run(s, off, up, d){
  const at = [...off.keys()].filter(i => off[i] === off[i]);
  if(d < 0) at.reverse();
  const X = Float32Array.from(at, i => s.x[i] + s.nx[i] * off[i]), Y = Float32Array.from(at, i => s.y[i] + s.ny[i] * off[i]), Z = Float32Array.from(at, i => s.z[i] + up[i]);
  const cum = new Float32Array(at.length);
  for(let i = 1; i < at.length; i++) cum[i] = cum[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1], Z[i] - Z[i - 1]);
  const { len:car } = SHAPE[s.div], n = CARS[s.routes[0]] ?? 10, long = n * car, L = cum.at(-1);
  const stops = s.stations.map(([, m]) => cum[at.indexOf(Math.round(m / s.step))] + long / 2).sort((a, b) => a - b).filter(h => h > long && h < L);
  return { X, Y, Z, cum, L, n, car, long, under:Float32Array.from(at, i => s.under[i]), pit:at.map(i => 'CT'.includes(s.kind[i])),
           dir:d, phase:(s.x[0] * 7 + d * 17) % HEADWAY, times:timetable(L, stops) };
}

/* Where the front of a train is, every QUARTER second from when it comes onto the track: up to `top` m/s, slowing for each stop
   and standing DWELL seconds. Every train keeps the same times, HEADWAY apart, so none can catch the one before. */
const QUARTER = 0.25;
export function timetable(L, stops, top = 12.5, push = 1.1){
  const S = [];
  for(let s = 0, v = top, k = 0, wait = 0; s < L; ){
    S.push(s);
    if(wait > 0){ if((wait -= QUARTER) <= 0) k++; continue; }
    const left = (stops[k] ?? Infinity) - s;
    v = Math.min(v + push * QUARTER, top, Math.sqrt(2 * push * left));
    s += Math.min(v * QUARTER, left);
    if(left - v * QUARTER < 0.05){ s = stops[k]; v = 0; wait = DWELL; }
  }
  return Object.assign(Float32Array.from(S), { top });
}
export function frontAt(times, L, age){                    // past the end of the track the rest of the train still has to follow
  const i = age / QUARTER, k = Math.floor(i);
  return k + 1 < times.length ? times[k] + (times[k + 1] - times[k]) * (i - k) : L + (age - times.length * QUARTER) * times.top;
}

/* ---------------------------------------------------------------- the module */
export default kit => {
  const { PHONE } = kit, NEAR = PHONE ? 1300 : 3200, REACH = PHONE ? 1200 : 2600;   // how far structures and trains are drawn
  const mats = materials(kit), fleet = { A:cars(kit, 'A', PHONE ? 60 : 220), B:cars(kit, 'B', PHONE ? 60 : 220) };
  let lines = [], pieces = [], next = 0;
  fetch(new URL('./subway.json', import.meta.url)).then(r => r.json()).then(j => {
    lines = decode(j);
    for(const s of lines) for(let a = 0; a < s.n - 1; ){                               // a ramp is never split between two pieces
      let b = Math.min(a + 50, s.n - 1);
      while(b < s.n - 1 && 'CT'.includes(s.kind[b])) b++;
      const m = (a + b) >> 1;
      pieces.push({ s, a, b, x:s.x[m], y:s.y[m], r:(b - a) * s.step / 2, group:null });
      a = b;
    }
    kit.redraw();
  });

  // One piece built a turn, the nearest first; the ink of those there thinned to what shows, as city.js does but sooner: from
  // the homepage's height a viaduct is a few pixels wide, and lines along both its edges would be all there was of it.
  function tend(v){
    let best = null, near = NEAR;
    for(const p of pieces){
      const d = Math.hypot(p.x - v.x, p.y - v.y) - p.r;
      if(p.group && d > NEAR + 800){
        kit.scene.remove(p.group);
        p.group.traverse(o => o.geometry?.dispose());
        p.group = p.ink = null;
        kit.redraw(true);
      }
      else if(!p.group && d < near){ near = d; best = p; }
      if(p.ink){
        const mpp = kit.INK.uMpp.value * Math.max(20, Math.hypot(p.x - v.eye.x, p.y - v.eye.y, 20 - v.eye.z) - p.r), len = p.ink.userData.len;
        let k = 0; while(k < len.length && len[k] >= 7 * mpp) k++;                      // ponytail: a walk down a few thousand lengths, four times a second
        p.ink.geometry.instanceCount = k;
        p.ink.visible = mpp < 3.5 && k > 0;
      }
    }
    if(!best) return;
    best.group = build(best.s, best.a, best.b, mats, kit);
    best.ink = best.group.userData.ink;
    kit.scene.add(best.group);
    kit.redraw(true);
  }

  const a = { x:0, y:0, z:0, under:0, pit:false }, b = { ...a };
  function frame(v){
    if(!lines.length) return false;
    const now = performance.now();
    if(now > next){ next = now + 250; tend(v); }
    fleet.A.start(); fleet.B.start();
    if(v.mpp < 2.6) for(const s of lines) for(const r of s.runs) trains(v, s, r, fleet[s.div], a, b, REACH);
    const seen = fleet.A.end(v) + fleet.B.end(v);
    return seen > 0;
  }
  return { frame };
};

// Every car of a track's trains that's in view, placed by its two trucks.
function trains(v, s, r, cars, a, b, reach){
  const { trucks } = SHAPE[s.div], e = v.clip.elements, mx = 10 * Math.hypot(e[0], e[4], e[8]), my = 10 * Math.hypot(e[1], e[5], e[9]);   // half a car, in the clip's units
  const T = r.times.length * QUARTER, now = v.t - r.phase;
  for(let k = Math.floor(now / HEADWAY); ; k--){
    const age = now - k * HEADWAY;
    if(age > T + r.long / r.times.top) return;
    const front = frontAt(r.times, r.L, age), id = ROUTE_IDS[s.routes[((k % s.routes.length) + s.routes.length) % s.routes.length]];
    along(r, Math.min(Math.max(front - r.long / 2, 0), r.L), a);
    if(Math.hypot(a.x - v.x, a.y - v.y) > reach + r.long / 2) continue;
    for(let c = 0; c < r.n; c++){
      const m = front - (c + 0.5) * r.car;
      if(m - trucks < 0 || m + trucks > r.L) continue;
      along(r, m + trucks, a); along(r, m - trucks, b);
      if(Math.min(a.under, b.under) > INTO) continue;
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, z = (a.z + b.z) / 2, w = e[3] * x + e[7] * y + e[11] * z + e[15];
      if(w <= 0 || Math.abs(e[0] * x + e[4] * y + e[8] * z + e[12]) > w + mx || Math.abs(e[1] * x + e[5] * y + e[9] * z + e[13]) > w + my) continue;
      cars.add(a, b, x, y, z, id, c === 0 ? 1 : c === r.n - 1 ? 2 : 0, v);
    }
  }
}
const ROUTE_IDS = Object.fromEntries(Object.keys(ROUTES).map((k, i) => [k, i]));

function along(r, s, out){
  const c = r.cum, n = c.length;
  let i = Math.min(Math.max(Math.floor(s / r.L * (n - 1)), 0), n - 2);
  while(i > 0 && c[i] > s) i--;
  while(i < n - 2 && c[i + 1] < s) i++;
  const f = (s - c[i]) / (c[i + 1] - c[i]);
  out.x = r.X[i] + (r.X[i + 1] - r.X[i]) * f; out.y = r.Y[i] + (r.Y[i + 1] - r.Y[i]) * f; out.z = r.Z[i] + (r.Z[i + 1] - r.Z[i]) * f;
  out.under = r.under[i] + (r.under[i + 1] - r.under[i]) * f;
  out.pit = r.pit[i] || r.pit[i + 1];
}

/* ---------------------------------------------------------------- the cars */
/* One division's cars: the bodies and their ink wherever they are, and the bodies once more inside the ramps' openings. */
function cars(kit, div, max){
  const shape = carShape(div), paint = carPaint(kit, div), group = new THREE.Group().add(new THREE.Mesh(shape.body, paint));
  const lines = kit.inkShape(group), len = lines.userData.len, small = PIT_CARS;
  // the shared ink is drawn as near as things on the ground are; these ride above it, behind their girders
  const ink = Object.assign(kit.inkInstanced.clone(), { uniforms:kit.INK });
  ink.vertexShader = ink.vertexShader.replace('0.3 + LIFT', '0.3');
  const cut = carPaint(kit, div);
  Object.assign(cut, INSIDE);
  const many = (geom, mat, n, order) => Object.assign(new THREE.InstancedMesh(geom, mat, n), { frustumCulled:false, renderOrder:order, count:0 });
  const set = n => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const main = shape.all.clone(), pit = shape.all.clone();
  main.setAttribute('aCar', set(max)); pit.setAttribute('aCar', set(small));
  const body = many(main, paint, max, 0), edges = many(lines, ink, max, 1), under = many(pit, cut, small, -1);
  edges.instanceMatrix = body.instanceMatrix;
  for(const m of [body, under]) m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  kit.scene.add(body, edges, under);
  const ranges = new Map([body.instanceMatrix, main.attributes.aCar, under.instanceMatrix, pit.attributes.aCar].map(a => [a, { start:0, count:0 }]));
  const send = (attr, n) => { if(!n) return; const r = ranges.get(attr); r.count = n * attr.itemSize; if(!attr.updateRanges.length) attr.updateRanges.push(r); attr.needsUpdate = true; };
  const put = (mesh, i, a, b, x, y, z, id, end, dark) => {
    let fx = a.x - b.x, fy = a.y - b.y, fz = a.z - b.z;
    const l = Math.hypot(fx, fy, fz), h = Math.hypot(fx, fy);
    const lx = -fy / h, ly = fx / h;                                                    // to its left, level
    fx /= l; fy /= l; fz /= l;
    const m = mesh.instanceMatrix.array, o = i * 16;
    m[o] = fx; m[o + 1] = fy; m[o + 2] = fz; m[o + 4] = lx; m[o + 5] = ly;
    m[o + 8] = -fz * ly; m[o + 9] = fz * lx; m[o + 10] = fx * ly - fy * lx;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    const c = mesh.geometry.attributes.aCar.array, q = i * 4;
    c[q] = id; c[q + 1] = end; c[q + 2] = dark; c[q + 3] = (x * 0.37 + y * 0.71) % 1;
  };
  let n = 0, k = 0, near = Infinity;
  return {
    start(){ n = k = 0; near = Infinity; },
    add(a, b, x, y, z, id, end, v){
      const deep = Math.min(a.under, b.under) > 0, dark = Math.min((a.under + b.under) / 30, 1);
      if((a.pit || b.pit) && k < small) put(under, k++, a, b, x, y, z, id, end, dark);
      if(deep || n >= max) return;
      put(body, n++, a, b, x, y, z, id, end, dark);
      near = Math.min(near, Math.hypot(x - v.eye.x, y - v.eye.y, z - v.eye.z));
    },
    end(){
      body.count = edges.count = n; under.count = k;
      body.visible = n > 0; under.visible = k > 0;
      const mpp = kit.INK.uMpp.value * near;
      let j = 0; while(j < len.length && len[j] >= 5 * mpp) j++;
      lines.setDrawRange(0, 6 * j);
      edges.visible = n > 0 && j > 0 && mpp < 0.9;                                     // smaller, a car is a pale stroke, not two black ones
      send(body.instanceMatrix, n); send(main.attributes.aCar, n); send(under.instanceMatrix, k); send(pit.attributes.aCar, k);
      return n + k;
    }
  };
}
const PIT_CARS = 64;

/* A car, x the way it runs, z up from the rails: a body with a rounded roof, whose bends are too gentle to ink, over two trucks
   and the gear between them. body is what's inked, all of it is what's drawn. */
function carShape(div){
  const { len, w, trucks } = SHAPE[div], h = w / 2, x = len / 2 - 0.22;
  const ring = [[h, 1.0], [h, 2.8], [h - 0.12, 3.14], [h - 0.45, 3.42], [0, 3.56], [0.45 - h, 3.42], [0.12 - h, 3.14], [-h, 2.8], [-h, 1.0]];
  const body = soup();
  for(let i = 0; i < ring.length; i++){
    const [y0, z0] = ring[i], [y1, z1] = ring[(i + 1) % ring.length];
    body.quad([-x, y0, z0], [-x, y1, z1], [x, y1, z1], [x, y0, z0]);
    if(i && i < ring.length - 1){ body.tri([x, ring[0][0], 1.0], [x, y0, z0], [x, y1, z1]); body.tri([-x, ring[0][0], 1.0], [-x, y1, z1], [-x, y0, z0]); }
  }
  const all = body.copy();
  for(const s of [-1, 1]) all.box(s * trucks, 0, 0.05, 2.6, w - 0.7, 0.9);
  all.box(0, 0, 0.4, 2 * trucks - 3.6, w - 0.5, 0.6);
  return { body:body.geometry(), all:all.geometry() };
}

/* Stainless steel with fluted sides, a dark band of windows and the doors in it, and at the two ends of a train a black face
   with a red or blue stripe, its route in a bullet and its lamps. Lit inside after dark, and in the tunnel. */
let bullets = null;
function carPaint(kit, div){
  bullets ||= painted(Object.keys(ROUTES).length, 1, 64, (g, W, H) => Object.entries(ROUTES).forEach(([k, c], i) => {
    g.fillStyle = c; g.fillRect(i * H, 0, H, H);
    g.fillStyle = 'NQW'.includes(k) ? '#111' : '#fff'; g.font = `bold ${H * 0.72}px Helvetica, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(k, (i + 0.5) * H, H * 0.54);
  }));
  const mat = new THREE.MeshStandardMaterial({ roughness:0.5 }), A = div === 'A', { w, len } = SHAPE[div];
  mat.defines.MOVES = '';                                // as with the cars (vehicles.js)
  mat.onBeforeCompile = sh => {
    sh.uniforms.uBullets = { value:bullets };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCar; varying vec3 vCar, vCarN; flat varying vec4 vWho;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position; vCarN = normal; vWho = aCar;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCar, vCarN; flat varying vec4 vWho;
      uniform sampler2D uBullets;
      float cSpan(float x, float a, float b, float w){ return smoothstep(a - w, a + w, x) - smoothstep(b - w, b + w, x); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      {
        vec3 p = vCar, c = vec3(0.56, 0.58, 0.59);
        vec3 aa = max(fwidth(p), vec3(1e-3));
        float lamps = max(uLamps.x, vWho.z), fine = 1.0 - smoothstep(0.02, 0.07, aa.z);
        if(p.z < 0.99) c = vec3(0.045, 0.042, 0.04);
        else if(abs(vCarN.x) > 0.5){
          bool cab = vWho.y > 0.5 && (vWho.y < 1.5) == (vCarN.x > 0.0);
          float y = p.y * sign(vCarN.x);                    // to the viewer's right, facing it
          if(cab){
            float glass = cSpan(p.z, 1.95, 2.85, aa.z) * (1.0 - smoothstep(${(w / 2 - 0.2).toFixed(2)} - aa.y, ${(w / 2 - 0.2).toFixed(2)} + aa.y, abs(y)));
            c = mix(vec3(0.035), vec3(0.07, 0.09, 0.11), glass);
            c = mix(c, ${A ? 'vec3(0.62, 0.03, 0.025)' : 'vec3(0.03, 0.14, 0.50)'}, cSpan(p.z, 1.12, 1.62, aa.z));
            ${A ? '' : 'c = mix(c, vec3(0.75), cSpan(p.z, 1.62, 1.72, aa.z));'}
            vec2 q = (vec2(y, p.z) - vec2(-0.62, 2.40)) / 0.38;
            float r = length(q), ar = max(aa.y, aa.z) / 0.38, disc = 1.0 - smoothstep(1.0 - ar, 1.0 + ar, r);
            vec3 b = texture2D(uBullets, vec2((vWho.x + 0.5 + clamp(q.x, -1.0, 1.0) * 0.48) / ${Object.keys(ROUTES).length}.0, 0.5 + clamp(q.y, -1.0, 1.0) * 0.48)).rgb;
            c = mix(c, b, disc);
            vec2 l = vec2(abs(abs(y) - 0.92), p.z - 1.38);
            float bulb = 1.0 - smoothstep(0.11, 0.11 + max(ar * 0.38, 0.03), length(l));
            vec3 beam = vWho.y < 1.5 ? vec3(1.0, 0.93, 0.76) : vec3(0.95, 0.07, 0.04);
            c = mix(c, beam, bulb);
            wGlow = (b * disc * 0.7 + beam * (1.6 * bulb + 0.35 * exp(-7.0 * length(l)))) * lamps;
          } else c = mix(c * 0.8, vec3(0.06), cSpan(y, -0.4, 0.4, aa.y) * cSpan(p.z, 1.05, 2.95, aa.z));
        }
        else if(vCarN.z > 0.3) c = vec3(0.50, 0.50, 0.49) * (1.0 - 0.25 * step(0.8, fract(p.x / 0.9)) * fine);   // the ribbed roof
        else if(abs(vCarN.y) > 0.8){
          float pitch = ${A ? '4.95' : '4.45'}, x = p.x${A ? '' : ' + 0.5 * pitch'}, d = abs(x - pitch * clamp(floor(x / pitch + 0.5), ${A ? '-1.0, 1.0' : '-1.0, 2.0'}));
          float w0 = aa.x, door = 1.0 - smoothstep(0.66 - w0, 0.66 + w0, d);
          float ends = 1.0 - smoothstep(${(len / 2 - 0.75).toFixed(2)} - w0, ${(len / 2 - 0.75).toFixed(2)} + w0, abs(p.x));
          float glass = cSpan(p.z, 1.92, 2.68, aa.z) * ends * mix(1.0 - 0.85 * cSpan(d, 0.66, 0.95, w0), cSpan(d, 0.1, 0.52, w0), door);
          c *= 1.0 - 0.28 * step(0.6, fract(p.z / 0.11)) * step(p.z, 1.8) * (1.0 - door) * fine;                  // fluting
          c = mix(c, vec3(0.05), 0.7 * (cSpan(d, 0.64, 0.69, w0) + 1.0 - smoothstep(0.012, 0.012 + w0, d)) * (1.0 - smoothstep(0.05, 0.2, w0)) * step(p.z, 2.95));   // the doors' joints
          c = mix(c, vec3(0.055, 0.07, 0.085), glass);
          float seat = 0.75 + 0.25 * fract(sin(floor(p.x / 1.1) * 12.9 + vWho.w * 78.0) * 43758.5);
          c = mix(c, vec3(0.30, 0.31, 0.27), glass * 0.25 * seat);
          wGlow = vec3(0.98, 0.95, 0.76) * glass * seat * lamps * 0.95;
        }
        diffuseColor.rgb = c * mix(1.0, 0.10, vWho.z);      // out of the daylight
      }`);
  };
  mat.customProgramCacheKey = () => 'subway-car-' + div;
  return kit.washed(mat);
}

/* ---------------------------------------------------------------- what they run on */
const STEEL = 0x95a28d, INSIDE = { transparent:true, stencilWrite:true, stencilRef:1, stencilFunc:THREE.EqualStencilFunc };

function painted(w, h, ppm, paint){
  const c = Object.assign(document.createElement('canvas'), { width:Math.round(w * ppm), height:Math.round(h * ppm) });
  paint(c.getContext('2d'), c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function materials({ washed, HOUR }){
  const lit = o => washed(new THREE.MeshStandardMaterial({ roughness:0.9, ...o }));
  // one track, 2.8 m by 2.4: ties on an open deck, two rails and the third rail's cover board
  const track = painted(2.8, 2.4, 40, (g, W, H) => {
    g.fillStyle = '#585146'; g.fillRect(0, 0, W, H);
    for(let i = 0; i < 4; i++){ g.fillStyle = ['#9c8d78', '#8f816c', '#a3937d', '#958772'][i]; g.fillRect(W * 0.04, H * (i + 0.2) / 4, W * 0.92, H * 0.15); }
    for(const x of [1.4 - 0.75, 1.4 + 0.75]){ g.fillStyle = '#4a3a30'; g.fillRect((x - 0.08) * 40, 0, 6, H); g.fillStyle = '#d9d8d2'; g.fillRect((x - 0.04) * 40, 0, 3, H); }
    g.fillStyle = '#b3a37c'; g.fillRect(2.5 * 40, 0, 6, H);
  });
  // plate girders: 3 m by 2.4, stiffeners and flanges
  const plate = painted(3, 2.4, 32, (g, W, H) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#cfcfcf'; for(const x of [0, W / 2]) g.fillRect(x, 0, 4, H);
    g.fillStyle = '#b5b5b5'; g.fillRect(0, 0, W, 5); g.fillRect(0, H - 6, W, 6);
  });
  const platform = lit({ color:0xb9b3a6 });
  const glow = platform.onBeforeCompile;                                                  // lit from under the canopies after dark
  platform.onBeforeCompile = function(sh, r){ glow.call(this, sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nwGlow = vec3(0.62, 0.52, 0.32) * uLamps.x;'); };
  platform.customProgramCacheKey = () => 'subway-platform';
  const m = {
    track:lit({ map:track }), plate:lit({ map:plate, color:STEEL }), steel:lit({ color:STEEL }), walk:lit({ color:0x7d766a }), concrete:lit({ color:0xb8b0a0 }),
    platform, roof:lit({ color:0x5d6b5f }), shed:lit({ color:0x7c8a78 }), stone:lit({ color:0xa89f8f }),
    pitTrack:lit({ map:track, vertexColors:true, ...INSIDE }), pit:lit({ color:0xb8b0a0, vertexColors:true, ...INSIDE }),
    ...opening()
  };
  return Object.assign(m, { brace:m.steel, lip:m.concrete });                             // the same, but without ink
}
const INKED = ['plate', 'steel', 'concrete', 'stone', 'platform', 'roof', 'shed'];
// The two passes that cut an opening in the ground: see landmarks/911-memorial.js.
function opening(){
  const common = { colorWrite:false, transparent:true, alphaTest:0.5, stencilWrite:true, stencilRef:1, side:THREE.DoubleSide };
  const mark = new THREE.MeshBasicMaterial({ ...common, depthWrite:false, stencilFunc:THREE.AlwaysStencilFunc, stencilZPass:THREE.ReplaceStencilOp, stencilZFail:THREE.ZeroStencilOp });
  const clear = new THREE.MeshBasicMaterial({ ...common, depthFunc:THREE.AlwaysDepth, stencilFunc:THREE.EqualStencilFunc });
  clear.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  gl_Position.z = gl_Position.w;'); };
  clear.customProgramCacheKey = () => 'subway-clear';
  return { mark, clear };
}

// Triangles, flat-shaded, gathered one face at a time. A quad runs anticlockwise seen from outside.
function soup(){
  const P = [], U = [], C = [];
  const s = {
    P, U, C,
    tri(a, b, c, uv = [0, 0, 0, 0, 0, 0], col = null){ P.push(...a, ...b, ...c); U.push(...uv); if(col) C.push(...col.flatMap(v => [v, v, v])); },
    quad(a, b, c, d, u = [0, 0, 0, 0, 0, 0, 0, 0], col = null){
      s.tri(a, b, c, u.slice(0, 6), col && [col[0], col[1], col[2]]);
      s.tri(a, c, d, [u[0], u[1], u[4], u[5], u[6], u[7]], col && [col[0], col[2], col[3]]);
    },
    // a bar from p to q, w wide (level) by h deep, or a post w by h if it stands upright
    bar(p, q, w, h, side = null){
      const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(d[0], d[1]);
      const r = side ?? (l > 0.01 ? [d[1] / l, -d[0] / l, 0] : [1, 0, 0]);
      let u = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]]; const m = Math.hypot(...u); u = u.map(v => v / m);
      const at = (o, a, b) => [0, 1, 2].map(i => o[i] + r[i] * a * w / 2 + u[i] * b * h / 2);
      const [a0, a1, a2, a3] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(p, a, b)), [b0, b1, b2, b3] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => at(q, a, b));
      s.quad(a0, a1, b1, b0); s.quad(a1, a2, b2, b1); s.quad(a2, a3, b3, b2); s.quad(a3, a0, b0, b3);
      s.quad(a3, a2, a1, a0); s.quad(b0, b1, b2, b3);
    },
    box(x, y, z, l, w, h){ s.bar([x - l / 2, y, z + h / 2], [x + l / 2, y, z + h / 2], w, h); },
    copy(){ const o = soup(); o.P.push(...P); o.U.push(...U); return o; },
    geometry(){
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      if(C.length) g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      return g;
    }
  };
  return s;
}

/* One piece of a line, from section a to section b, in metres from its middle. */
function build(s, a, b, mats, kit){
  const m = (a + b) >> 1, ox = s.x[m], oy = s.y[m], parts = {}, of = k => parts[k] ||= soup();
  const at = (i, off, z) => [s.x[i] + s.nx[i] * off - ox, s.y[i] + s.ny[i] * off - oy, z];
  const mid = (t, off, z) => { const i = Math.min(Math.floor(t), s.n - 2), f = t - i, p = at(i, off, 0), q = at(i + 1, off, 0); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, z]; };   // t: a fraction of a section
  const { lo, hi, z, g, kind } = s, seg = i => { const k = kind[i] + kind[i + 1]; return k.includes('T') ? 'T' : k.includes('C') ? 'C' : k.includes('R') ? 'R' : k.includes('D') ? 'D' : k.includes('B') ? 'B' : k.includes('H') ? 'H' : k.includes('W') ? 'W' : 'V'; };
  /* A face along segment i from one line (offset, height at each end) to another; it looks the way (forward x (from -> to)) does,
     so a top runs right to left, and an outer face on the right bottom to top. */
  const face = (part, i, o0, z0, o1, z1, uv = null, col = null) => {
    const v = f => typeof f === 'function' ? f : () => f, [O0, Z0, O1, Z1] = [o0, z0, o1, z1].map(v), j = i + 1;
    of(part).quad(at(i, O0(i), Z0(i)), at(j, O0(j), Z0(j)), at(j, O1(j), Z1(j)), at(i, O1(i), Z1(i)), uv ?? undefined, col && [col(i, 0), col(j, 0), col(j, 1), col(i, 1)]);
  };
  const L = i => lo[i], R = i => hi[i], floor = i => z[i] - 0.2, wall = i => Math.max(g[i], z[i] - 0.1) + 1;
  const there = (o, i) => o[i] === o[i] && o[i + 1] === o[i + 1], high = (k, i) => s.up[k][i] + s.up[k][i + 1] > 0.05;
  // the ties and rails of each track there is, and planks between, from the left edge to the right
  const deck = (i, inPit = false, dim = null, on = s.off.filter((o, k) => there(o, i) && !high(k, i)), left = L, right = R, fl = floor) => {
    const v0 = (i * s.step / 2.4) % 1, v1 = v0 + s.step / 2.4, plank = inPit ? 'pit' : 'walk', dark = dim && (k => 0.45 * dim(k));
    for(const o of on.sort((p, q) => p[i] - q[i])){
      const l = left, r = k => o[k] - 1.4, r2 = k => o[k] + 1.4;
      if(Math.max(r(i) - l(i), r(i + 1) - l(i + 1)) > 0.05) face(plank, i, r, fl, l, fl, null, dark);
      face(inPit ? 'pitTrack' : 'track', i, r2, fl, r, fl, [1, v0, 1, v1, 0, v1, 0, v0], dim);
      left = r2;
    }
    face(plank, i, right, fl, left, fl, null, dark);
  };
  /* Both edges alike: thick walls or girders from `foot` up to `top`, their inner faces down to the deck. Only the outer faces are
     inked (see INKED): two lines a side, where the rest would run together into black. */
  const sides = (part, i, thick, foot, top, { open = false, left = L, right = R, fl = floor } = {}) => {
    const u0 = (i * s.step / 3) % 1, u1 = u0 + s.step / 3, um = (u0 + u1) / 2;
    const Lo = k => left(k) - thick, Ro = k => right(k) + thick, lip = part === 'plate' ? 'brace' : 'lip';
    // the lower edge is in two halves, so that from further off its ink goes first
    for(const [o, turn] of [[Ro, false], [Lo, true]]){
      const [p, q, r, s] = [at(i, o(i), foot(i)), at(i + 1, o(i + 1), foot(i + 1)), at(i + 1, o(i + 1), top(i + 1)), at(i, o(i), top(i))], m = p.map((v, k) => (v + q[k]) / 2);
      const tri = (a, b, c, ...uv) => turn ? of(part).tri(a, c, b, [uv[0], uv[1], uv[4], uv[5], uv[2], uv[3]]) : of(part).tri(a, b, c, uv);
      tri(p, m, s, u0, 0, um, 0, u0, 1); tri(m, q, r, um, 0, u1, 0, u1, 1); tri(m, r, s, um, 0, u1, 1, u0, 1);
    }
    face(lip, i, Ro, top, right, top); face(lip, i, left, top, Lo, top);
    if(open) return;
    face(lip, i, right, top, right, fl); face(lip, i, left, fl, left, top);
  };

  let lid = null;
  for(let i = a; i < b; i++){
    const k = seg(i);
    if('VHW'.includes(k)){
      const deep = k === 'H' ? 1.1 : 1.9;
      deck(i);
      sides('plate', i, 0.35, j => z[j] - deep, j => z[j] + 0.5);
      face('brace', i, j => lo[j] - 0.35, j => z[j] - deep, j => hi[j] + 0.35, j => z[j] - deep);
      if(k === 'W') truss(i);
    }
    else if(k === 'R' || k === 'D'){
      deck(i);
      sides(k === 'D' ? 'plate' : 'concrete', i, k === 'D' ? 0.25 : 0.5, j => g[j] - (k === 'D' ? 0.3 : 2), k === 'D' ? j => z[j] + 0.9 : wall);
    }
    else if(k === 'C'){
      sides('concrete', i, 0.5, j => g[j] - 2, wall, { open:true });
      const dim = (j, up) => up ? 0.95 : 0.6 - 0.05 * Math.min(Math.max(g[j] - z[j], 0), 5);
      deck(i, true, j => 0.85 - 0.09 * Math.min(Math.max(g[j] - z[j], 0), 5));
      face('pit', i, R, wall, R, floor, null, (j, e) => dim(j, 1 - e)); face('pit', i, L, floor, L, wall, null, dim);
      lid ||= soup();
      lid.quad(at(i, hi[i], wall(i)), at(i + 1, hi[i + 1], wall(i + 1)), at(i + 1, lo[i + 1], wall(i + 1)), at(i, lo[i], wall(i)));
      for(const [j, next] of [[i, i - 1], [i + 1, i + 1]])                                  // and down to the deck where the ramp comes out
        if(next >= 0 && next < s.n - 1 && !'CT'.includes(seg(next))) lid.quad(at(j, lo[j], floor(j)), at(j, hi[j], floor(j)), at(j, hi[j], wall(j)), at(j, lo[j], wall(j)));
    }
    // a track that has gone up over the others, on a deck of its own and posts from theirs
    s.off.forEach((o, q) => {
      if(!there(o, i) || !high(q, i)) return;
      const h = j => z[j] + s.up[q][j], fl = j => h(j) - 0.2, left = j => o[j] - 2.1, right = j => o[j] + 2.1;
      deck(i, false, null, [o], left, right, fl);
      sides('plate', i, 0.3, j => h(j) - 1.3, j => h(j) + 0.5, { left, right, fl });
      face('brace', i, j => left(j) - 0.3, j => h(j) - 1.3, j => right(j) + 0.3, j => h(j) - 1.3);
      if(s.up[q][i] > 1.5) for(const e of [left(i), right(i)]) of('steel').bar(at(i, e, z[i] - 0.3), at(i, e, h(i) - 1.2), 0.4, 0.4, [s.nx[i], s.ny[i], 0]);
    });
    // an abutment where the girders come down onto the walls
    if(i > a && (k === 'V' && 'RC'.includes(seg(i - 1)) || 'RC'.includes(k) && seg(i - 1) === 'V')){
      const e = seg(i - 1) === 'V' ? -1 : 1, c = [at(i, lo[i] - 0.5, g[i] - 2), at(i, hi[i] + 0.5, g[i] - 2), at(i, hi[i] + 0.5, z[i] - 0.3), at(i, lo[i] - 0.5, z[i] - 0.3)];
      of('lip').quad(...(e < 0 ? c : c.reverse()));
    }
    // the tunnel's mouth: a headwall over it, and the first of the tunnel, going dark
    for(const [here, d] of [[k === 'C' && i > 0 && seg(i - 1) === 'T', -1], [k === 'C' && i + 2 < s.n && seg(i + 1) === 'T', 1]]){
      if(!here) continue;
      const e = d < 0 ? i : i + 1, top = Math.max(wall(e), z[e] + 5), roof = z[e] + 4.2, back = e + 0.08 * d;
      const c = [at(e, lo[e], roof), at(e, hi[e], roof), at(e, hi[e], top), at(e, lo[e], top)], turn = q => d < 0 ? [q[1], q[0], q[3], q[2]] : q;
      of('pit').quad(...turn(c), undefined, turn([0.55, 0.55, 1, 1]));
      const o = 0.5, w = [mid(back, lo[e] - o, g[e] - 2), mid(back, hi[e] + o, g[e] - 2), mid(back, hi[e] + o, top), mid(back, lo[e] - o, top)];
      of('concrete').quad(...(d < 0 ? w : [w[1], w[0], w[3], w[2]]));                                  // its back, over the street
      const t = [at(e, lo[e] - o, top), at(e, hi[e] + o, top), w[2], w[3]];
      of('concrete').quad(...(d > 0 ? t : t.reverse()));
      if(top > wall(e) + 0.05){ const f = [at(e, lo[e] - o, wall(e) - 0.5), at(e, hi[e] + o, wall(e) - 0.5), at(e, hi[e] + o, top), at(e, lo[e] - o, top)]; of('concrete').quad(...turn(f)); }
      for(let q = 0; q < 3; q++){
        const j = d < 0 ? e - q - 1 : e + q, shade = k => Math.max(0, 0.16 - 0.08 * Math.abs(k - e)), up = k => z[k] + 4.2;
        if(j < 0 || j + 1 >= s.n) break;
        deck(j, true, shade);
        face('pit', j, R, up, R, floor, null, shade); face('pit', j, L, floor, L, up, null, shade); face('pit', j, L, up, R, up, null, shade);
        if(q === 2){ const f = d < 0 ? j : j + 1; of('pit').quad(...turn([at(f, lo[f], floor(f)), at(f, hi[f], floor(f)), at(f, hi[f], up(f)), at(f, lo[f], up(f))]), undefined, [0, 0, 0, 0]); }
      }
    }
  }

  /* The Broadway Bridge's lift span, simply: a truss under the girders, and at either bank a granite pier with a tower on it.
     ponytail: the subway's own level only; the road's lower deck isn't there, as the map lays that road flat on the water. */
  function truss(i){
    const low = j => z[j] - 7;
    for(const o of [j => lo[j] - 0.1, j => hi[j] + 0.1]){
      of('steel').bar(at(i, o(i), low(i)), at(i + 1, o(i + 1), low(i + 1)), 0.6, 0.7);
      of('brace').bar(at(i, o(i), low(i)), at(i, o(i), z[i] - 1.9), 0.4, 0.4, [s.nx[i], s.ny[i], 0]);
      of('brace').bar(at(i + i % 2, o(i + i % 2), low(i)), at(i + 1 - i % 2, o(i + 1 - i % 2), z[i] - 1.9), 0.4, 0.4);
    }
    of('brace').bar(at(i, lo[i], low(i)), at(i, hi[i], low(i)), 0.4, 0.5);
  }
  function liftTower(i){
    const l = lo[i] - 1.4, r = hi[i] + 1.4, top = z[i] + 26, side = [s.nx[i], s.ny[i], 0], st = of('steel');
    of('stone').bar(mid(i, l - 2, 0), mid(i, r + 2, 0), 11, 9);
    for(const d of [-0.35, 0.35]){
      for(const o of [l, r]) st.bar(mid(i + d, o, 4), mid(i + d, o, top), 0.9, 0.9, side);
      for(const h of [z[i] + 6, z[i] + 16]) of('brace').bar(mid(i + d, l, h), mid(i + d, r, h), 0.5, 0.8);
      of('brace').bar(mid(i + d, l, z[i] + 6), mid(i + d, r, z[i] + 16), 0.35, 0.35); of('brace').bar(mid(i + d, r, z[i] + 6), mid(i + d, l, z[i] + 16), 0.35, 0.35);
    }
    for(const o of [l, r]) for(let h = z[i] - 4; h < top - 5; h += 10) of('brace').bar(mid(i - 0.35, o, h), mid(i + 0.35, o, h + 10), 0.35, 0.35);
    st.bar(mid(i, l - 0.6, top + 1.2), mid(i, r + 0.6, top + 1.2), 8.4, 2.4);
  }
  for(let i = Math.max(a, 1); i < b; i++) if(kind[i] === 'W' && (kind[i - 1] !== 'W' || kind[i + 1] !== 'W')) liftTower(i);

  const arch = s.name === 'Manhattan Valley' ? s.stations[0][1] / s.step : -99;                          // over 125th Street
  for(let q = 0; q < s.bents.length; q += 3){
    const i = s.bents[q];
    if(i >= a && i < b && Math.abs(i - arch) > 3.5) bent(i, s.bents[q + 1] / 10, s.bents[q + 2] / 10);
  }
  function bent(t, l, r){
    const i = Math.round(t), top = z[i] - 1.9, foot = g[i] - 1, st = of('steel'), x = of('brace'), out = [s.nx[i], s.ny[i], 0];
    // the cap beam: inked where it reaches out past the deck, not under it, as from far off that ink would come up through the deck
    const cap = (part, p, q) => q - p > 0.1 && part.bar(mid(t, p, top - 0.55), mid(t, q, top - 0.55), 0.6, 1.1), L = Math.max(l - 0.35, lo[i]), R = Math.min(r + 0.35, hi[i]);
    cap(st, l - 0.35, L); cap(x, L, R); cap(st, R, r + 0.35);
    for(const o of [l, r]) st.bar(mid(t, o, foot), mid(t, o, top - 1.1), 0.6, 0.6, out);
    if(top - g[i] < 9) return;                                                                          // tall ones are braced
    const h = (top + g[i]) / 2 - 0.5;
    x.bar(mid(t, l, h), mid(t, r, h), 0.4, 0.45);
    for(const [p, q] of [[l, r], [r, l]]){ x.bar(mid(t, p, h), mid(t, q, top - 1.1), 0.25, 0.25); x.bar(mid(t, p, g[i] + 0.4), mid(t, q, h), 0.25, 0.25); }
  }
  if(arch >= a && arch < b) valleyArch(arch);
  /* The arch: two steel ribs hinged on granite, 51 m apart, with posts up to the girders and struts between. */
  function valleyArch(t){
    const st = of('steel'), i = Math.round(t), half = 25.7, x = u => t + u * half / s.step, crown = z[i] - 3.3;
    const foot = Math.min(...[-3, 0, 3].map(d => g[i + d])) + 1.6, y = u => crown - (crown - foot) * u * u, N = 14, ribs = [lo[i] + 0.3, hi[i] - 0.3];
    for(const o of ribs) for(let q = 0; q < N; q++){
      const u0 = -1 + 2 * q / N, u1 = u0 + 2 / N, d = 0.55 + 0.35 * (1 - ((u0 + u1) / 2) ** 2);
      const p = (u, e, h) => mid(x(u), o + e * 0.4, y(u) + h * d);
      st.quad(p(u0, 1, -1), p(u1, 1, -1), p(u1, 1, 1), p(u0, 1, 1)); st.quad(p(u0, -1, 1), p(u1, -1, 1), p(u1, -1, -1), p(u0, -1, -1));
      st.quad(p(u0, 1, 1), p(u1, 1, 1), p(u1, -1, 1), p(u0, -1, 1)); st.quad(p(u0, -1, -1), p(u1, -1, -1), p(u1, 1, -1), p(u0, 1, -1));
    }
    for(let q = 1; q < 10; q++){
      const u = -1 + q / 5, top = z[i] - 1.9;
      if(top - y(u) > 1.6) for(const o of ribs) of('brace').bar(mid(x(u), o, y(u)), mid(x(u), o, top), 0.36, 0.36, [s.nx[i], s.ny[i], 0]);
      of('brace').bar(mid(x(u), ribs[0], y(u)), mid(x(u), ribs[1], y(u)), 0.35, 0.4);
    }
    for(const e of [-1, 1]){
      const f = x(e * 1.05), k = Math.round(f);
      of('stone').bar(mid(f, ribs[0] - 1.2, foot - 1.4), mid(f, ribs[1] + 1.2, foot - 1.4), 3.4, 4);
      bent(x(e * 1.1), s.bents[1] / 10 + 0.6, s.bents[2] / 10 - 0.6);
    }
  }

  /* Stations: a platform outside each outer track, or between two that part for one, with a canopy over the middle, a windscreen
     at the back and a stair down to the street. */
  for(const [, metres] of s.stations){
    const c = metres / s.step, half = (CARS[s.routes[0]] ?? 10) * SHAPE[s.div].len / 2 / s.step, edge = SHAPE[s.div].w / 2 + 0.12, i0 = Math.round(c - half), i1 = Math.round(c + half), ci = Math.round(c);
    const o = s.off.filter(t => t[ci] === t[ci]).sort((p, q) => p[ci] - q[ci]), gaps = o.slice(1).map((t, q) => [o[q], t]).filter(([p, q]) => q[ci] - p[ci] > 6);
    // each platform: its edge and its back (or other edge), and which way the back is
    const plats = gaps.length ? gaps.map(([p, q]) => [k => p[k] + edge, k => q[k] - edge, 0])
      : [[k => o[0][k] - edge, k => o[0][k] - edge - 3.6, -1], [k => o.at(-1)[k] + edge, k => o.at(-1)[k] + edge + 3.6, 1]];
    for(const [e, f, side] of plats){
      const l = side < 0 ? f : e, r = side < 0 ? e : f, up = k => z[k] + 1.05, under = k => z[k] + 0.45;
      for(let i = Math.max(a, i0); i < Math.min(b, i1); i++){
        if(!'VR'.includes(seg(i)) || !(e(i) === e(i) && f(i + 1) === f(i + 1)) || r(i) - l(i) < 1.5) continue;
        const covered = Math.abs(i + 0.5 - c) < half * 0.62;
        face('platform', i, r, up, l, up);
        face('brace', i, r, under, r, up); face('brace', i, l, up, l, under); face('brace', i, l, under, r, under);
        for(const [ends, j, turn] of [[i === i0, i, 0], [i === i1 - 1, i + 1, 1]]) if(ends){ const q = [at(j, l(j), under(j)), at(j, r(j), under(j)), at(j, r(j), up(j)), at(j, l(j), up(j))]; of('brace').quad(...(turn ? [q[1], q[0], q[3], q[2]] : q)); }
        if(side){                                                                                       // the windscreen, or beyond the canopy a railing
          const h = covered ? 3.1 : 1.3, b0 = k => f(k) - side * 0.12;
          const part = covered ? 'shed' : 'brace', [p, q] = side > 0 ? [b0, f] : [f, b0];
          face(part, i, q, under, q, k => up(k) + h); face(part, i, p, k => up(k) + h, p, up); face(part, i, q, k => up(k) + h, p, k => up(k) + h);
        }
        if(!covered) continue;
        const rl = k => l(k) + (side > 0 ? 0.5 : -0.25), rr = k => r(k) - (side < 0 ? 0.5 : -0.25), rz = d => k => up(k) + 3.1 + d;
        face('roof', i, rr, rz(0.2), rl, rz(0.2)); face('roof', i, rr, rz(0), rr, rz(0.2)); face('roof', i, rl, rz(0.2), rl, rz(0)); face('roof', i, rl, rz(0), rr, rz(0));
        for(const t of [i, i + 0.5]){ const w = side ? e(i) + side * 1.1 : (l(i) + r(i)) / 2; of('brace').bar(mid(t, w, up(i)), mid(t, w, up(i) + 3.1), 0.22, 0.22, [s.nx[i], s.ny[i], 0]); }
      }
      // the stair: a covered flight along the back, from the platform to the sidewalk
      const t0 = c + 1.2, rise = z[ci] + 1.05 - g[ci], t1 = t0 + rise * 1.7 / s.step;
      if(!side || t0 < a || t1 > b || rise < 4) continue;
      const w0 = k => f(k) + side * 0.05, w1 = k => f(k) + side * 2.05, k0 = Math.round(t0), k1 = Math.round(t1), top = z[k0] + 1.05, low = g[k1] - 0.4;
      const [p, q] = side > 0 ? [w0, w1] : [w1, w0], S = (t, off, h) => mid(t, off(Math.round(t)), h), sh = of('shed'), rf = of('roof');
      const A = S(t0, p, top), B = S(t1, p, low), Cc = S(t1, q, low), D = S(t0, q, top), H = v => [v[0], v[1], v[2] + 2.6];
      sh.quad(D, Cc, H(Cc), H(D)); sh.quad(B, A, H(A), H(B)); sh.quad(A, D, H(D), H(A)); sh.quad(Cc, B, H(B), H(Cc)); sh.quad(B, Cc, D, A);
      rf.quad(H(D), H(Cc), H(B), H(A));
    }
  }

  const group = new THREE.Group(), drawn = new THREE.Group();
  for(const [k, p] of Object.entries(parts)){
    const o = new THREE.Mesh(p.geometry(), mats[k]), hole = k.startsWith('pit');
    o.receiveShadow = !hole; o.castShadow = !hole && k !== 'walk';
    if(hole) o.renderOrder = -1;
    (INKED.includes(k) ? drawn : group).add(o);
  }
  const ink = kit.outline(drawn);
  group.add(drawn);
  if(ink) group.add(group.userData.ink = ink);
  if(lid){ const geom = lid.geometry(); group.add(Object.assign(new THREE.Mesh(geom, mats.mark), { renderOrder:-3 }), Object.assign(new THREE.Mesh(geom, mats.clear), { renderOrder:-2 })); }
  group.position.set(ox, oy, 0);
  group.traverse(o => { if(o.geometry) for(const t of [...Object.values(o.geometry.attributes), o.geometry.index]) t?.onUpload?.(kit.release); });
  return group;
}
