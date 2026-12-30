/* What's in the air between the eye and the city, drawn on a canvas of its own over the map. So rain can fall 60 times a second
   while the city under it, which takes far longer to draw, is only drawn again when something there has moved. */
import * as THREE from 'three';

/* sims: weather modules with a veil(v), each called with
     v = { g, w, h, t, dt, clip, inv, eye, x, y, mpp }   g: a 2D context in CSS pixels, cleared; w, h: its size; the rest as frame(v) in city.js, inv: clip's inverse
   view(): the same for the city's last drawn frame, or null; resting(): true while something covers the city.
   Returns blow(on), which starts and stops it. It never starts for visitors who ask for reduced motion. */
export function veil(under, sims, view, resting){
  const el = document.createElement('canvas'), g = el.getContext('2d'), inv = new THREE.Matrix4(), STILL = matchMedia('(prefers-reduced-motion: reduce)');
  Object.assign(el, { width:0, height:0 });
  Object.assign(el.style, { position:'absolute', inset:'0', width:'100%', height:'100%', pointerEvents:'none' });
  under.after(el);
  let on = false, last = 0, t = 0;
  function tick(now){
    if(!on) return;
    if(resting()) return void setTimeout(() => requestAnimationFrame(tick), 400);
    requestAnimationFrame(tick);
    const at = view(), w = under.clientWidth, h = under.clientHeight, k = Math.min(devicePixelRatio, 2), dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if(!at) return;
    if(el.width !== Math.round(w * k) || el.height !== Math.round(h * k)) Object.assign(el, { width:Math.round(w * k), height:Math.round(h * k) });
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, w, h);
    t += dt; inv.copy(at.clip).invert();
    for(const s of sims){ g.save(); s.veil({ ...at, g, w, h, dt, t, inv }); g.restore(); }
  }
  return want => {
    want &&= !STILL.matches;
    if(want && !on) requestAnimationFrame(tick);
    if(!want) el.width = el.height = 0;                    // and hands its memory back
    on = want;
  };
}

/* n points spread evenly over the screen and through the air in front of the city, each somewhere in the scene: move them as they
   fall, and they pass by as the camera moves, the near ones faster. One that leaves the screen comes in again at the other side,
   and after `life` seconds or so each starts again somewhere else: falling away from a camera that looks down they slow, and would
   gather at the foot of the screen.
   air(n, life)(v, velocity, draw, count = n): velocity(p, i) gives each its [x, y, z] in metres a second; draw(x, y, p, i, vx, vy): where
   it is on screen and how fast it crosses it, in CSS pixels and pixels a second. p = { u, v, t, d, m, a }: u and v are its own random
   0-1; t how much of its life is gone; d how far off it is, as a share of the way to the view's centre (0.2-0.65); m metres a pixel there, for sizing velocities to
   the view; a 0-1, fading it in and out at either end of its life. */
export function air(n, life = 5){
  const P = Array.from({ length:n }, () => ({ x:0, y:0, z:0, u:Math.random(), v:Math.random(), d:0.2 + 0.45 * Math.random(), m:1, a:0, t:Math.random(), set:false }));
  const EDGE = 1.12, q = new THREE.Vector4(), wrap = (a, r) => ((a + r) % (2 * r) + 2 * r) % (2 * r) - r;
  return (v, velocity, draw, count = n) => {
    const e = v.clip.elements, far = e[3] * v.x + e[7] * v.y + e[15];                      // the view's centre's depth, on the ground: w is depth in clip space
    const w = (x, y, z) => e[3] * x + e[7] * y + e[11] * z + e[15];
    for(let i = 0; i < count; i++){
      const p = P[i];
      p.t += v.dt / life / (0.7 + 0.6 * p.u);
      if(p.t > 1){ p.t %= 1; p.set = false; }
      p.a = Math.min(1, p.t * 8, (1 - p.t) * 8);
      if(p.set){
        p.m = v.mpp * p.d;
        const [vx, vy, vz] = velocity(p, i);
        p.x += vx * v.dt; p.y += vy * v.dt; p.z += vz * v.dt;
      }
      let W = w(p.x, p.y, p.z), a = (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) / W, b = (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) / W, d = W / far;
      if(!p.set || !(Math.abs(a) < EDGE && Math.abs(b) < EDGE && d > 0.18 && d < 0.67)){
        const fresh = !p.set || !(d > 0 && d < 1.5 && Math.abs(a) < 3 * EDGE && Math.abs(b) < 3 * EDGE);      // new, or left far behind by a jump: anywhere
        a = fresh ? (Math.random() * 2 - 1) * EDGE : wrap(a, EDGE); b = fresh ? (Math.random() * 2 - 1) * EDGE : wrap(b, EDGE);
        d = p.d = p.set && d > 0.18 && d < 0.67 ? d : 0.2 + 0.45 * Math.random();
        q.set(a, b, 0.5, 1).applyMatrix4(v.inv).divideScalar(q.w);
        const k = d * far / w(q.x, q.y, q.z);                                              // along the ray from the eye, where depth is 0
        p.x = v.eye.x + (q.x - v.eye.x) * k; p.y = v.eye.y + (q.y - v.eye.y) * k; p.z = v.eye.z + (q.z - v.eye.z) * k;
        W = d * far; p.set = true;
      }
      p.d = d; p.m = v.mpp * d;
      const [vx, vy, vz] = velocity(p, i), dw = e[3] * vx + e[7] * vy + e[11] * vz;
      const da = (e[0] * vx + e[4] * vy + e[8] * vz - a * dw) / W, db = (e[1] * vx + e[5] * vy + e[9] * vz - b * dw) / W;
      draw((a + 1) / 2 * v.w, (1 - b) / 2 * v.h, p, i, da / 2 * v.w, -db / 2 * v.h);
    }
  };
}
