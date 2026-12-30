/* Lightning: every so often in a thunderstorm a bolt comes down on the tip of one of the tallest towers.
   It's pen and white paint in the veil, and the city round it catches its light through the washes. If none of their tips is on
   screen the bolt isn't either, but one close by still lights the walls that face it.
   It must stay safe for people whom flashing light can hurt: a strike brightens twice, no more, less than half a second apart, and
   the next is at least 7 seconds off; it's never white from edge to edge. Those who ask for reduced motion get none of it. */
const TOWERS = [                                       // each model's anchor (landmarks/), and its tip in metres from there: east, north, up; and the ground's height, for a plain building with no model
  [-74.0131731, 40.7130094, 0, 0, 541.3],              // One World Trade Center
  [-73.9856578, 40.7484428, 0, 0, 443.2],              // Empire State Building
  [-73.9753285, 40.7516217, 0, 0, 319],                // Chrysler Building
  [-73.97868, 40.75286, 22.6, 16.5, 427],              // One Vanderbilt
  [-73.9808917, 40.7660541, 11.5, 20.7, 472.4],        // Central Park Tower
  [-73.9719273, 40.7619578, 12.3, -57, 425.5],         // 432 Park Avenue
  [-73.9775791, 40.7646491, 18.5, 33.4, 435],          // Steinway Tower
  [-74.00217, 40.75374, 163.9, -21.6, 387],            // 30 Hudson Yards
  [-73.975968, 40.7559763, 8.1, 27.3, 423.2],          // 270 Park Avenue
  [-73.9792, 40.75891, 20, -14.8, 259.5],              // 30 Rockefeller Plaza
  [-73.9767221, 40.7534261, -6.2, 27.6, 246],          // MetLife Building
  [-74.0081908, 40.7123916, 0, 0, 241.4],              // Woolworth Building
  [-74.0062842, 40.717652, 17.6, 1.9, 253],            // 56 Leonard Street
  [-73.9901, 40.75615, 0, 0, 238, 14]];                // New York Times Building: the homepage opens on it, and on none of the others
const HIT = 0.18, AGAIN = 0.54, OVER = 1.5;            // seconds into a strike: the bolt has come down; it strikes again, softer; it has faded
const REDRAW = [HIT, 0.26, 0.38, AGAIN, 0.66, 0.84, 1.1];   // when the city's drawn again, in its light as it is then; the last puts it out
const light = t => t < HIT ? 0 : t < AGAIN ? Math.exp((HIT - t) / 0.13) : 0.5 * Math.exp((AGAIN - t) / 0.2);

const uFlash = { value:[0, 0, 0, 0] };                 // where it comes from (scene metres), and how bright
export const uniforms = { uFlash };
export const wash = {
  head:'uniform vec4 uFlash;',
  // up to the paint's own colour under a violet light, and no further: it fills in the shade and the dark, and what's bright already stays as it is
  glow:/* glsl */`if(uFlash.w > 0.0){
    vec3 to = uFlash.xyz - W; float far2 = max(dot(to, to), 1.0);
    wGlow += max(max(pigment, c) * vec3(0.74, 0.71, 1.0) - c * uTint, 0.0) * uFlash.w * smoothstep(-0.1, 0.7, dot(N, to) * inversesqrt(far2)) / (1.0 + far2 / 4e5);
  }` };

const some = (a, b) => a + (b - a) * Math.random(), STILL = matchMedia('(prefers-reduced-motion: reduce)');
// where a point of the scene is on screen, in CSS pixels, and how many metres a pixel is there (less than nothing behind the eye)
function place({ clip:{ elements:e }, w, h, x, y, mpp }, [X, Y, Z]){
  const d = e[3] * X + e[7] * Y + e[11] * Z + e[15], far = e[3] * x + e[7] * y + e[15];
  return [(1 + (e[0] * X + e[4] * Y + e[8] * Z + e[12]) / d) / 2 * w, (1 - (e[1] * X + e[5] * Y + e[9] * Z + e[13]) / d) / 2 * h, mpp * d / far];
}

/* A bolt, in the scene: strokes of [x, y, z, how wide (0-1), when the leader gets there (0-1)], the first of them its trunk.
   The trunk is walked up from the tip till it's well off the top of the screen, zigzagging across the view in strides some 10-30 pixels
   long as it's seen now, and forks run down and out from it. */
function bolt(v, tip){
  const away = [tip[0] - v.eye.x, tip[1] - v.eye.y], far = Math.hypot(...away) || 1, ax = away[0] / far, ay = away[1] / far, strokes = [];
  const stride = ([x, y, z], up, lean, zig) => {
    const s = Math.max(place(v, [x, y, z])[2], v.mpp * 0.05) * some(10, 30), over = s * (lean + zig * some(0.35, 0.8)), deep = s * some(-0.3, 0.3);
    return [x + ay * over + ax * deep, y - ax * over + ay * deep, z + s * up * some(0.6, 1.1)];
  };
  const trunk = [tip], lean = some(-0.25, 0.25);
  let zig = Math.random() < 0.5 ? 1 : -1, spare = 8;
  while(trunk.length < 160 && spare){
    const p = stride(trunk.at(-1), 1, lean, zig = -zig), [, y, m] = place(v, p);
    if(m < v.mpp * 0.05) break;                        // level with the eye: long gone off the top
    trunk.push(p);
    if(y < 0) spare--;
  }
  const n = trunk.length - 1;
  strokes.push(trunk.map((p, i) => [...p, 0.35 + 0.65 * Math.min(1, i / 12), 1 - i / n]).reverse());
  const fork = (from, wide, more) => {
    const side = Math.random() < 0.5 ? 1 : -1, k = Math.round(some(3, 5 + 5 * wide)), out = [[...from.slice(0, 3), wide, from[4]]];
    for(let i = 1; i <= k; i++) out.push([...stride(out.at(-1), -0.8, side * 0.7, i % 2 ? side : -side), wide * (1 - i / k), from[4] + i / n]);
    strokes.push(out);
    if(more) fork(out[1 + Math.floor(Math.random() * (k - 1))], wide * 0.6, false);
  };
  for(let i = Math.round(some(2, 5)); i < n - 3; i += Math.round(some(3, 8))) fork(strokes[0][i], some(0.45, 0.8), Math.random() < 0.5);
  return strokes;
}

// A stroke's outline on screen, as far as the leader has got
function outline(path, v, stroke, got, wide){
  const P = stroke.filter(p => p[4] <= got).map(p => [...place(v, p), p[3]]).filter(p => p[2] > 0), left = [], right = [];
  if(P.length < 2) return;
  P.forEach(([x, y, m, w], i) => {
    const a = P[Math.max(i - 1, 0)], b = P[Math.min(i + 1, P.length - 1)], dx = b[0] - a[0], dy = b[1] - a[1];
    const k = wide * w * Math.min(2.4, Math.max(1, 1.8 / Math.sqrt(m))) / (Math.hypot(dx, dy) || 1);
    left.push([x - dy * k, y + dx * k]); right.unshift([x + dy * k, y - dx * k]);
  });
  [...left, ...right].forEach(([x, y], i) => i ? path.lineTo(x, y) : path.moveTo(x, y));
  path.closePath();
}

export default ({ scene, toScene, redraw }) => {
  let on = false, wait = some(3, 7), now = null;       // seconds to the next strike; the one that's on: { t, tip, foot, strokes, drawn }
  // Which tower: one whose tip is on screen, with sky enough over it; or else one near by, whose light alone is seen
  function choose(v){
    const up = TOWERS.flatMap(([lng, lat, dx, dy, height, ground]) => {
      const [x, y] = toScene(lng, lat), near = Math.hypot(x - v.x, y - v.y) < 1500;
      const z = near && ground ? ground : scene.children.find(o => o.isGroup && Math.hypot(o.position.x - x, o.position.y - y) < 1)?.position.z;
      if(z == null) return [];                         // not built, so far from here
      const foot = [x + dx, y + dy, z], tip = [foot[0], foot[1], foot[2] + height], [px, py, m] = place(v, tip);
      return [{ foot, tip, seen:m > 0 && px > v.w * 0.03 && px < v.w * 0.97 && py > v.h * 0.12 && py < v.h * 0.97, near }];
    });
    const seen = up.filter(s => s.seen), from = seen.length ? seen : up.filter(s => s.near);
    return from[Math.floor(Math.random() * from.length)];
  }
  function end(){ now = null; uFlash.value[3] = 0; }

  return {
    set(w){
      on = w.thunder > 0 && !STILL.matches;
      if(!on) end();                                   // the wait goes on from where it was, so turning a storm off and on can't bring strikes closer together
      return on;
    },
    // returns true in the middle of a strike
    veil(v){
      if(!on) return false;
      if((wait -= v.dt) < 0){
        const s = choose(v);
        wait = s ? some(7, 18) : 1;
        if(s) now = { ...s, t:0, drawn:0, strokes:s.seen ? bolt(v, s.tip) : [] };
      }
      if(!now) return false;
      const { g } = v, t = now.t += v.dt, shine = light(t);
      if(t > OVER){ end(); return false; }
      if(t >= REDRAW[now.drawn]){
        while(t >= REDRAW[now.drawn]) now.drawn++;
        uFlash.value = [now.tip[0], now.tip[1], now.tip[2] + 60, now.drawn < REDRAW.length ? shine : 0];
        redraw();
      }
      if(!now.strokes.length) return true;
      // the streets, which the city's washes don't reach, lit softly round its foot
      const [x, y, m] = place(v, now.foot), r = 650 / m, flat = Math.min(1, (v.eye.z - now.foot[2]) / Math.hypot(v.eye.x - now.foot[0], v.eye.y - now.foot[1], v.eye.z));
      if(shine > 0.02 && m > 0){
        const pool = g.createRadialGradient(0, 0, 0, 0, 0, r);
        for(let i = 0; i <= 4; i++) pool.addColorStop(i / 4, `rgba(205, 200, 255, ${0.13 * shine * (1 - i / 4) ** 2})`);
        g.save(); g.translate(x, y); g.scale(1, flat); g.fillStyle = pool; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
      }
      const path = new Path2D(), down = t < HIT;
      for(const s of t < AGAIN ? now.strokes : now.strokes.slice(0, 1)) outline(path, v, s, down ? t / HIT : 1, down ? 0.55 : 1);
      const fade = down ? 0.7 : t < AGAIN ? 0.3 + 0.7 * light(t) : 0.85 * Math.min(1, Math.exp((AGAIN + 0.1 - t) / 0.25));
      g.lineJoin = 'round';
      for(const [style, width, a] of [['#a9a2ff', 13, 0.1], ['#a9a2ff', 6, 0.16], ['#3b2f96', 2.2, 0.9]]){ g.strokeStyle = style; g.lineWidth = width; g.globalAlpha = a * fade; g.stroke(path); }
      g.globalAlpha = fade; g.fillStyle = '#fdfbff'; g.fill(path);
      return true;
    }
  };
};
