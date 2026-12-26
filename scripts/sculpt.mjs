/* Sculpts the city's statues and packs them into statues.bin (see statues.js, which unpacks it).
     node scripts/sculpt.mjs            every model
     node scripts/sculpt.mjs angel      just those named, the rest kept from the last run

   Each is modelled in clay.mjs's soft solids after photographs of the real one: near in pose, dress and proportion,
   not measured. Figures are 1.8 m tall here, facing +y with their right hand toward +x; statues.js's callers scale them. */
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { add, sub, mul, dot, cross, norm, lerp, mix, clamp, smooth, turn, apply, cone, ell, box, strand, any, hang, folds, loft, wrap, feather, beyond, mesh } from './clay.mjs';

const { sin, cos, PI, abs, max, min, hypot } = Math;
const range = (n, f) => Array.from({ length:n }, (_, i) => f(i, n > 1 ? i / (n - 1) : 0));
const flip = ([x, y, z]) => [-x, y, z];

/* --------------------------------------------------------------- ANATOMY */
// A head 0.24 m tall centred on `at`, turned [nod, roll, turn] degrees; hair and hat are functions given the same frame.
function head(at, rot, { hair, hat, neck, beard, s = 1, soft = 0 } = {}){
  const R = turn(rot), w = (x, y, z) => add(at, mul(apply(R, [x, y, z]), s)), e = (c, r) => ell(w(...c), mul(r, s), R), c = (a, b, ra, rb) => cone(w(...a), w(...b), ra * s, (rb ?? ra) * s);
  const M = [
    [e([0, -0.012, 0.028], [0.074, 0.094, 0.088]), 0], [e([0, 0.028, -0.03], [0.058, 0.066, 0.088]), 0.03],                // skull, face
    [e([0, 0.058, -0.094], [0.03, 0.028, 0.024]), 0.035], [c([-0.045, 0.01, -0.07], [0.045, 0.01, -0.07], 0.03), 0.03],    // chin, jaw
    [e([-0.036, 0.062, -0.03], [0.024, 0.024, 0.022]), 0.03], [e([0.036, 0.062, -0.03], [0.024, 0.024, 0.022]), 0.03],     // cheeks
    [c([-0.04, 0.078, 0.02], [0.04, 0.078, 0.02], 0.013), 0.016],                                                            // brow
    [e([-0.029, 0.096, 0.0], [0.02, 0.016, 0.013]), 0.01, 1], [e([0.029, 0.096, 0.0], [0.02, 0.016, 0.013]), 0.01, 1], // eye sockets
    [e([-0.028, 0.076, 0.001], [0.013, 0.013, 0.01]), 0.004], [e([0.028, 0.076, 0.001], [0.013, 0.013, 0.01]), 0.004],     // eyes
    [c([0, 0.088, 0.012], [0, 0.11, -0.03], 0.009, 0.013), 0.012], [e([0, 0.098, -0.034], [0.018, 0.012, 0.009]), 0.008],  // nose
    [e([0, 0.088, -0.056], [0.022, 0.013, 0.007]), 0.006], [e([0, 0.087, -0.068], [0.018, 0.013, 0.007]), 0.006],          // lips
    [c([-0.018, 0.103, -0.062], [0.018, 0.103, -0.062], 0.003), 0.004, 1],
    [e([-0.076, -0.008, -0.01], [0.012, 0.02, 0.03]), 0.008], [e([0.076, -0.008, -0.01], [0.012, 0.02, 0.03]), 0.008]];   // ears
  if(neck) M.push([cone(neck, w(0, -0.022, -0.06), 0.06 * s, 0.05 * s), 0.03]);
  for(const part of [hair, beard, hat]) if(part) M.push(...part({ w, e, c, R, s }));
  M.care = [w(0, 0.02, 0), 0.15 * s, 9];
  return M;
}
const locks = (f, pts, k = 0.008) => [strand(pts.map(([x, y, z, r]) => [...f.w(x, y, z), r * f.s])), k];
const scalp = (x, y, z, lift = 1) => { const k = lift / hypot(x, y, z); return [x * k * 0.081, y * k * 0.099 - 0.018, z * k * 0.093 + 0.034]; };          // a point on the head in that direction
// parted in the middle, waved back over the ears and gathered at the nape
const waved = (long = 0.1) => f => [[f.e([0, -0.028, 0.034], [0.077, 0.09, 0.088]), 0.008],
  ...[-1, 1].flatMap(s => range(8, (i, u) => locks(f, range(9, (_, t) => {
    const a = mix(48, 150, u) * PI / 180, from = [s * 0.08, cos(a), sin(a)], to = norm([s * mix(0.95, 0.3, u * u), mix(-0.55, -0.95, u), mix(-0.75, -0.55, u) - long]), w = sin(t * 17 + i * 1.4);
    const via = norm([s * (1.05 - 0.4 * u), mix(0.5, -0.5, u), mix(0.42, 0.55, u)]), d = t < 0.5 ? lerp(from, via, t * 2) : lerp(via, to, t * 2 - 1);
    return [...scalp(...d, 1.0 + 0.03 * w + 0.02 * sin(t * PI)), 0.0145 + 0.003 * w]; }), 0.004))),
  [f.e([0, -0.105, -0.035], [0.05, 0.04, 0.045]), 0.02], ...range(5, i => [f.e([0.025 * sin(i * 2.4), -0.125 + 0.01 * cos(i * 3), -0.03 + 0.02 * cos(i * 2.4)], [0.026, 0.024, 0.022]), 0.006])];
const curls = (n = 46, r = 0.02) => f => [[f.e([0, -0.018, 0.036], [0.08, 0.099, 0.09]), 0.01], ...range(n, (i, t) => {
  const z = 1 - 1.35 * t, a = i * 2.399, q = Math.sqrt(max(1 - z * z, 0)), x = q * cos(a), y = q * sin(a); return y > 0.45 && z < 0.55 ? null : [f.e([x * 0.082, y * 0.1 - 0.018, z * 0.092 + 0.036], [r, r, r * 0.8]), 0.006]; }).filter(Boolean)];
// short hair combed back off a high forehead, close to the skull, with side whiskers before the ears
const over = (f, dirs, r, lift = 1) => locks(f, dirs.map(d => [...scalp(...d, lift), r]), 0.006);
const swept = f => [[f.e([0, -0.028, 0.034], [0.077, 0.089, 0.087]), 0.008],
  ...range(11, (i, t) => { const u = 2 * t - 1, q = u * u, l = 1 + 0.025 * (i % 2); return over(f, [[u * 0.62, 0.78 - 0.3 * q, 0.85 - 0.25 * q], [u * 0.85, 0.2, 1.05 - 0.55 * q], [u * 0.85, -0.6, 0.6 - 0.3 * q], [u * 0.65, -1, -0.15], [u * 0.45, -0.85, -0.65]], 0.0115, l); }),
  ...[-1, 1].flatMap(s => [over(f, [[s * 0.8, 0.5, 0.42], [s, 0.22, 0.1], [s, 0.24, -0.4], [s * 0.92, 0.34, -0.75]], 0.009, 0.98), over(f, [[s * 0.95, 0.1, 0.5], [s, -0.35, 0.05], [s * 0.8, -0.65, -0.6]], 0.012)])];
// the same grown long: a roll over each ear and a queue tied at the nape
const tied = f => [...swept(f), ...[-1, 1].map(s => [f.c([s * 0.083, 0.012, 0.0], [s * 0.074, -0.066, -0.012], 0.017), 0.004]), [f.c([0, -0.112, -0.03], [0, -0.13, -0.05], 0.024, 0.014), 0.012], locks(f, [[0, -0.13, -0.055, 0.014], [0, -0.138, -0.12, 0.022], [0, -0.125, -0.2, 0.01]])];

/* A hand 0.18 m long from the wrist W along `dir`, its palm facing `palm`; curl 0 flat to 1 a fist; s: which hand (1 right). */
function hand(W, dir, palm, { curl = 0.25, s = 1, size = 1, spread = 0.1 } = {}){
  const f = norm(dir), n = norm(sub(palm, mul(f, dot(palm, f)))), u = mul(cross(f, n), s), at = (a, b, c) => add(W, mul(add(add(mul(f, a), mul(u, b)), mul(n, c)), size));   // u: toward the thumb
  const M = [[any([cone(at(0.01, 0, 0), at(0.075, 0.018, 0), 0.026 * size, 0.022 * size), cone(at(0.01, 0, 0), at(0.075, -0.02, 0), 0.026 * size, 0.02 * size)]), 0.02]];
  range(4, (i, t) => { const b = mix(0.032, -0.032, t), l = [0.036, 0.04, 0.037, 0.03][i], y = mix(spread, -spread, t); let p = [0.082, b, 0], a = curl * 0.5;
    const seg = [p]; for(let j = 0; j < 3; j++){ const q = l * (1 - j * 0.17); p = [p[0] + q * cos(a), p[1] + q * y, p[2] + q * sin(a)]; seg.push(p); a += curl * 1.35; }
    M.push([any(range(3, j => cone(at(...seg[j]), at(...seg[j + 1]), (0.0105 - j * 0.001) * size, (0.0095 - j * 0.001) * size))), 0.006]); });
  M.push([any([cone(at(0.02, 0.022, 0.004), at(0.055, 0.048, 0.014 + 0.02 * curl), 0.014 * size, 0.011 * size), cone(at(0.055, 0.048, 0.014 + 0.02 * curl), at(0.09, 0.05 - 0.03 * curl, 0.022 + 0.03 * curl), 0.011 * size, 0.009 * size)]), 0.01]);
  M.care = [at(0.08, 0, 0), 0.11 * size, 4];
  return M;
}
const bareArm = (S, E, W, r = 1) => [[cone(S, E, 0.052 * r, 0.04 * r), 0.03], [ell(lerp(S, E, 0.15), [0.058 * r, 0.058 * r, 0.075 * r]), 0.03], [cone(E, W, 0.042 * r, 0.026 * r), 0.015], [ell(lerp(E, W, 0.25), mul([0.045, 0.045, 0.05], r)), 0.03]];
const bareLeg = (H, K, A, toe, r = 1) => [[cone(H, K, 0.088 * r, 0.055 * r), 0.04], [ell(add(K, [0, 0.012, 0.01]), mul([0.052, 0.054, 0.058], r)), 0.03], [cone(K, A, 0.05 * r, 0.032 * r), 0.02], [ell(add(lerp(K, A, 0.28), [0, -0.018, 0]), mul([0.052, 0.054, 0.1], r)), 0.04], ...foot(A, toe, r)];
const foot = (A, toe, r = 1) => { const f = norm(toe), B = add(A, mul(f, 0.13 * r)); return [[cone(add(A, mul(f, -0.03 * r)), add(B, [0, 0, -0.03 * r]), 0.036 * r, 0.03 * r), 0.03], [any(range(5, (i, t) => { const s = [f[1], -f[0], 0]; const o = add(B, add(mul(s, mix(-0.034, 0.034, t) * r), [0, 0, -0.038 * r])); return cone(o, add(o, mul(f, 0.042 * r)), 0.015 * r, 0.012 * r); })), 0.012]]; };
const boot = (A, toe, r = 1) => { const f = norm(toe); return [[cone(add(A, mul(f, -0.035 * r)), add(add(A, mul(f, 0.15 * r)), [0, 0, -0.028 * r]), 0.044 * r, 0.036 * r), 0.03], [cone(add(A, add(mul(f, -0.05 * r), [0, 0, -0.045 * r])), add(A, add(mul(f, 0.17 * r), [0, 0, -0.055 * r])), 0.03 * r, 0.03 * r), 0.01]]; };

/* A wing of overlapping feathers. arm: points along its bones, shoulder first, in [out, up]; place(out, up) puts them in space.
   Each row: { n, from, to: how far along the arm it starts and ends, long: [first, last], lie: [first, last] degrees from straight out, wide, thick }. */
function wing(arm, place, rows){
  const L = arm.slice(1).map((p, i) => hypot(p[0] - arm[i][0], p[1] - arm[i][1])), sum = L.reduce((a, b) => a + b);
  const along = t => { let d = t * sum, i = 0; while(i < L.length - 1 && d > L[i]) d -= L[i++]; return lerp(arm[i], arm[i + 1], d / L[i]); };
  const M = [[strand(range(9, (_, t) => [...place(...along(t)), mix(0.05, 0.026, t)])), 0.02]];
  for(const { n, from = 0, to = 1, long, lie, wide, thick = 0.012, ease = 1 } of rows) for(let i = 0; i < n; i++){
    const t = i / (n - 1), [o, u] = along(mix(from, to, t)), e = t ** ease, a = mix(lie[0], lie[1], e) * PI / 180, l = mix(long[0], long[1], e), p = place(o, u), q = place(o + cos(a) * l, u + sin(a) * l);
    const n1 = norm(cross(sub(place(o + 0.05, u), p), sub(place(o, u + 0.05), p)));
    M.push([feather(p, q, n1, wide * 0.7, wide, thick), 0.005]);
  }
  return M;
}

/* --------------------------------------------------------------- MODELS */
const MODELS = {};

/* The Angel of the Waters (Emma Stebbins, 1873): striding forward off her rock, wind in her skirts, head bowed, wings spread wide and
   level; the right hand held out over the water, lilies in the left; a high belt, a band crossed over the breast. */
MODELS.angel = () => {
  const M = [], H = head([-0.012, 0.125, 1.655], [-24, 4, 12], { hair:waved(0.06), neck:[0, 0.06, 1.49] });
  // the skirt, clinging to the leading leg and flying behind and to the sides
  M.push([loft([[0.06, 0.02, -0.13, 0.34, 0.37], [0.2, 0.015, -0.11, 0.325, 0.345], [0.45, 0, -0.05, 0.262, 0.265], [0.75, 0, 0.0, 0.198, 0.19], [0.98, 0, 0.012, 0.166, 0.145], [1.18, 0, 0.03, 0.13, 0.105]],
    (a, t) => { const b = a + 0.5 * sin(t * 4.5 + 0.6) * (1 - t); return folds([11, 0.085, 1.1, -1.5], [19, 0.03, 0.4, 5], [5, 0.035, 2, 1.5])(b, t) * mix(1, 0.2, smooth(0, 0.8, t)); }, 0.015, a => 0.045 * hang(a * 11 + 1.1) + 0.03 * sin(a * 3 + 1)), 0]);
  M.push([cone([-0.085, 0.04, 0.93], [-0.075, 0.235, 0.5], 0.095, 0.072), 0.05], [cone([-0.075, 0.235, 0.5], [-0.05, 0.17, 0.1], 0.068, 0.042), 0.04]);
  M.push(...range(4, i => [strand([[0.1 - i * 0.045, 0.085, 1.04, 0.012], [0.11 - i * 0.07, 0.2, 0.74, 0.02], [0.1 - i * 0.045, 0.245 - 0.02 * i, 0.45, 0.022], [0.17 + i * 0.03, 0.2, 0.15, 0.028]]), 0.03]));                  // folds pulled across from the knee
  M.push(...range(7, i => { const a = -0.1 - i * 0.43, x = cos(a), y = sin(a); return [strand([[x * 0.12, y * 0.1, 0.98, 0.016], [x * 0.235, y * 0.25 - 0.02, 0.6, 0.028], [x * 0.33 + 0.02 * sin(i * 4), y * 0.38 - 0.08, 0.28, 0.034], [x * (0.44 + 0.04 * sin(i * 3)), y * 0.47 - 0.1, 0.1 + 0.05 * cos(i * 5), 0.032]]), 0.04]; }));
  M.push(...range(5, i => [strand([[-0.1, 0.04 - i * 0.03, 1.04, 0.014], [-0.25 - i * 0.01, 0.07 - i * 0.05, 0.72, 0.022], [-0.3 - i * 0.02, 0.05 - i * 0.05, 0.44, 0.028], [-0.42 - 0.04 * sin(i * 2), 0.02 - i * 0.07, 0.2 + 0.03 * cos(i * 3), 0.03]]), 0.02]));     // the side the wind has caught
  M.push([ell([0.02, -0.08, 0.03], [0.31, 0.35, 0.12]), 0.02, 1]);                                                                // open under the hem
  M.push(...bareLeg([-0.085, 0.05, 0.9], [-0.075, 0.185, 0.5], [-0.05, 0.16, 0.1], [0.12, 1, -0.1], 0.95).map(([s, k]) => [s, k]));
  M.push(...bareLeg([0.085, 0, 0.9], [0.09, 0.0, 0.48], [0.07, -0.12, 0.12], [-0.1, 1, -0.35], 0.95));
  // the bodice, belted high, its band crossed over the breast
  M.push([loft([[1.14, 0, 0.03, 0.138, 0.11], [1.22, 0, 0.038, 0.142, 0.112], [1.32, 0, 0.045, 0.165, 0.12], [1.42, 0, 0.045, 0.17, 0.095], [1.5, 0, 0.05, 0.085, 0.065], [1.54, 0, 0.055, 0.05, 0.05]], folds([15, 0.014, 0, 3], [9, 0.012, 1, -4])), 0.02]);
  for(const s of [-1, 1]) M.push([ell([s * 0.066, 0.125, 1.315], [0.062, 0.05, 0.058]), 0.05]);
  M.push([loft([[1.155, 0, 0.032, 0.158, 0.13], [1.205, 0, 0.036, 0.158, 0.13]], null, 0.012), 0.004]);
  for(const s of [-1, 1]) M.push([strand([[s * 0.12, 0.085, 1.455, 0.016], [s * 0.06, 0.165, 1.37, 0.018], [0, 0.166, 1.305, 0.018], [-s * 0.1, 0.138, 1.21, 0.016]]), 0.004]);
  // sleeves gathered at the elbow, bare forearms
  const S = [0.175, 0.03, 1.42], E = [0.262, 0.05, 1.17], W = [0.235, 0.29, 1.115], S2 = flip(S), E2 = [-0.262, -0.02, 1.16], W2 = [-0.262, 0.115, 0.945];
  const puff = (a, b) => [[wrap(a, add(b, mul(norm(sub(b, a)), 0.035)), [[0, 0.07], [0.35, 0.078], [0.8, 0.094], [1, 0.07]], (u, t) => 0.02 * hang(t * 26 + 1.6 * sin(u + 1)) + 0.016 * hang(u * 6 + t * 5)), 0.035], [ell(a, [0.074, 0.068, 0.07]), 0.04]];
  M.push(...puff(S, E), ...puff(S2, E2), ...bareArm(S, E, W, 0.92), ...bareArm(S2, E2, W2, 0.92));
  const h1 = hand(W, [0.1, 1, -0.32], [-0.1, -0.25, -1], { curl:0.22, s:1 }), h2 = hand(W2, [0.05, 0.6, -0.75], [1, 0.1, 0.1], { curl:1, s:-1 });
  M.push(...h1, ...h2);
  // the lilies
  for(const [x, y, z, k] of [[-0.3, 0.21, 1.36, 0], [-0.355, 0.17, 1.25, 1], [-0.25, 0.25, 1.24, 2]]){
    M.push([strand([[-0.245, 0.17, 0.82, 0.008], [-0.25, 0.165, 0.95, 0.008], [mix(-0.26, x, 0.5), mix(0.17, y, 0.5), 1.12, 0.008], [x, y, z - 0.05, 0.009]]), 0.004]);
    M.push(...range(6, i => { const a = i / 6 * 2 * PI + k, d = [cos(a) * 0.055, sin(a) * 0.055, 0.045]; return [feather([x, y, z - 0.04], add([x, y, z], d), norm([-d[0], -d[1], 0.09]), 0.012, 0.015, 0.006), 0.004]; }));
  }
  M.push(...range(6, i => { const z = 0.9 + i * 0.055, a = i * 2.2; return [feather([-0.25, 0.165, z], [-0.255 + 0.09 * cos(a), 0.17 + 0.08 * sin(a), z + 0.09], [sin(a), -cos(a), 0.3], 0.008, 0.014, 0.006), 0.004]; }));
  // wings spread wide, the tips a little raised
  for(const s of [-1, 1]) M.push(...wing([[0.07, 1.34], [0.17, 1.53], [0.31, 1.66], [0.5, 1.7], [0.74, 1.695]], (o, u) => [s * o, -0.085 - 0.22 * smooth(0, 0.7, o) + 0.1 * smooth(0.7, 1.6, o) + (u - 1.6) * 0.12, u],
    [{ n:17, from:0.12, long:[0.34, 0.78], lie:[-76, 9], wide:0.05, thick:0.013, ease:0.75 }, { n:14, from:0.08, long:[0.2, 0.46], lie:[-72, 7], wide:0.044, thick:0.026, ease:0.75 }, { n:12, from:0.06, long:[0.11, 0.24], lie:[-68, 5], wide:0.038, thick:0.039, ease:0.75 }, { n:10, from:0.05, long:[0.055, 0.11], lie:[-60, 0], wide:0.034, thick:0.05 }]));
  // the rock she steps from
  M.push([ell([0, 0, -0.05], [0.34, 0.36, 0.11]), 0.03], ...range(9, i => { const a = i * 2.4, r = 0.2 + 0.03 * sin(i * 5); return [ell([r * cos(a), r * sin(a), -0.03 + 0.02 * sin(i * 3)], [0.13, 0.11, 0.075], [20 * sin(i), 15 * cos(i * 2), i * 40]), 0.02]; }), [ell([0.05, -0.1, 0.0], [0.13, 0.13, 0.07]), 0.03], [beyond([0, 0, -1], 0.1), 0, 1]);
  M.push(...H);
  return { ops:M, step:0.007, tris:9000, care:[H.care, h1.care, h2.care] };
};

// The same solids pressed flat against a wall behind them (y = 0), as a carver cuts a relief: `deep` is how much of their depth is left.
const relief = (M, deep) => [...M.map(([s, k, cut]) => s.plane ? [s, k, cut] : [{ lo:[s.lo[0], s.lo[1] * deep, s.lo[2]], hi:[s.hi[0], s.hi[1] * deep, s.hi[2]], d:(x, y, z) => s.d(x, y / deep, z) * deep }, k * deep ** 0.5, cut]), [beyond([0, -1, 0], 0.0), 0, 1]];
const leaf = (at, dir, face, long = 0.09, wide = 0.02, thick = 0.009) => [feather(at, add(at, mul(norm(dir), long)), norm(face), wide * 0.5, wide, thick), 0.004];
// a spray of laurel along a line of points
const spray = (pts, face, n = 9, long = 0.09, wide = 0.026) => { const M = [[strand(pts.map(p => [...p, 0.009])), 0.006]], at = t => { const f = t * (pts.length - 1), i = min(f | 0, pts.length - 2); return lerp(pts[i], pts[i + 1], f - i); };
  for(let i = 0; i < n; i++){ const t = (i + 0.5) / n, p = at(t), d = norm(sub(at(min(t + 0.05, 1)), at(max(t - 0.05, 0)))), s = norm(cross(d, face)); for(const q of [-1, 1]) M.push(leaf(p, add(d, mul(s, q * 0.62)), add(face, mul(s, q * 0.35)), long, wide)); } M.push(leaf(pts.at(-1), sub(pts.at(-1), pts.at(-2)), face, long, wide)); return M; };
// a wreath in the x-z plane, its leaves chasing round it
const wreath = (c, r, n = 22, long = 0.1, wide = 0.026) => [[any(range(24, i => { const p = j => add(c, [r * cos(j / 24 * 2 * PI), 0, r * sin(j / 24 * 2 * PI)]); return cone(p(i), p(i + 1), 0.022); })), 0.01],
  ...range(n, i => { const a = (i + 0.5) / n * 2 * PI, s = cos(a) > 0 ? 1 : -1, p = add(c, [r * cos(a), 0.012, r * sin(a)]), d = [-sin(a) * s, 0, cos(a) * s], o = [cos(a), 0, sin(a)]; return [-1, 0, 1].map(q => leaf(add(p, [0, q ? 0 : 0.015, 0]), add(d, mul(o, q * 0.75)), [0.3 * q * o[0], 1, 0.3 * q * o[2]], long, wide)); }).flat()];

/* A gown to the ground, belted at the waist: `lean` pushes a knee forward under it (-1 her left, 1 her right). */
function gown({ hem = 0.03, wide = 0.25, deep = 0.2, lean = -1, seed = 1, belt = 1.17 } = {}){
  const M = [[loft([[hem, 0, -0.02, wide, deep], [0.3, 0, -0.01, wide * 0.94, deep * 0.95], [0.65, 0, 0, wide * 0.8, deep * 0.86], [0.95, 0, 0, 0.168, 0.135], [belt, 0, 0.01, 0.128, 0.1]],
    (a, t) => folds([10, 0.055, seed, -1.2], [17, 0.02, seed * 2, 3])(a + 0.25 * sin(t * 5 + seed), t) * mix(1, 0.22, smooth(0, 0.9, t)), 0.02, a => 0.02 * hang(a * 10 + seed)), 0]];
  M.push([cone([lean * 0.08, 0.03, 0.92], [lean * 0.085, 0.15, 0.5], 0.09, 0.066), 0.05], [cone([lean * 0.085, 0.15, 0.5], [lean * 0.08, 0.1, 0.1], 0.06, 0.045), 0.05]);
  M.push(...range(4, i => [strand([[lean * (0.1 - i * 0.05), 0.09, 1.06, 0.012], [lean * (0.06 - i * 0.06), 0.14, 0.75, 0.018], [lean * (0.0 - i * 0.05), 0.16, 0.4, 0.022], [lean * (0.02 - i * 0.06), 0.17, 0.08, 0.026]]), 0.03]));
  M.push([loft([[belt - 0.04, 0, 0.0, 0.132, 0.106], [1.24, 0, 0.012, 0.14, 0.11], [1.33, 0, 0.018, 0.162, 0.118], [1.42, 0, 0.012, 0.168, 0.092], [1.5, 0, 0.01, 0.08, 0.062], [1.53, 0, 0.01, 0.05, 0.05]], folds([14, 0.016, seed, 4], [9, 0.012, 1, -4])), 0.02]);
  for(const s of [-1, 1]) M.push([ell([s * 0.066, 0.1, 1.32], [0.06, 0.05, 0.056]), 0.045]);
  M.push([loft([[belt - 0.02, 0, 0.004, 0.142, 0.116], [belt + 0.02, 0, 0.007, 0.142, 0.116]], null, 0.01), 0.004]);
  for(const s of [-1, 1]) M.push([cone([s * 0.08, 0.1, hem + 0.03], [s * 0.085, 0.2 + (s === lean) * 0.05, hem + 0.01], 0.035, 0.026), 0.01]);
  return M;
}
// a cloak hung from the shoulders down the back
const cloak = ({ to = 0.1, wide = 0.27, deep = 0.17, seed = 0, open = 0.12 } = {}) => [[loft([[to, 0, -0.08, wide, deep], [0.6, 0, -0.065, wide * 0.92, deep * 0.95], [1.1, 0, -0.045, wide * 0.84, deep * 0.86], [1.38, 0, -0.025, 0.225, 0.125], [1.5, 0, -0.015, 0.11, 0.09]],
  (a, t) => folds([9, 0.06, seed, 1.5], [15, 0.022, seed + 1, -3])(a + 0.2 * sin(t * 6 + seed), t) * mix(1, 0.25, smooth(0.1, 0.95, t)), 0.02, a => 0.03 * sin(a * 3 + seed)), 0], [box([0, deep + open, 0.74], [wide * 1.3, deep + 0.03, 0.78], 0.04), 0.03, 1]];

/* A man in a coat to his knees over waistcoat and breeches. R and L: { S, E, W, dir, palm, curl } for each arm; legs: [hip, knee, ankle, toe] right and left. */
const REST = { S:[0.195, -0.005, 1.425], E:[0.255, -0.03, 1.13], W:[0.25, 0.08, 0.89], dir:[0, 0.35, -1], palm:[-1, 0.2, 0], curl:0.35 }, other = a => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Array.isArray(v) ? flip(v) : v]));
function man({ face = [-4, 0, 0], hair = swept, hat, beard, R = REST, L = other(REST), legs = [[[0.085, 0, 0.92], [0.095, 0.02, 0.5], [0.09, -0.02, 0.08], [0.25, 1, 0]], [[-0.085, 0.01, 0.92], [-0.105, 0.1, 0.51], [-0.12, 0.12, 0.08], [-0.35, 1, 0]]],
  hem = 0.5, coat = true, boots = false, buttons = true, collar = true, girth = 1, seed = 0, epaulettes = false } = {}){
  const M = [], hs = [];
  if(coat) M.push([loft([[hem, 0, -0.035, 0.215, 0.155], [0.78, 0, -0.02, 0.192 * girth, 0.143], [1.0, 0, 0, 0.17 * girth, 0.134], [1.1, 0, 0, 0.158 * girth, 0.127], [1.3, 0, 0, 0.192, 0.138], [1.43, 0, -0.008, 0.196, 0.108], [1.5, 0, -0.012, 0.1, 0.08], [1.525, 0, -0.012, 0.07, 0.07]],
      (a, t) => folds([8, 0.045, seed, 1], [13, 0.016, seed + 2, -4])(a, t) * mix(1, 0.15, smooth(0, 0.55, t)), 0.02), 0],
    [cone([0, 0.19, hem - 0.1], [0, 0.2, 0.95], 0.15, 0.1), 0.02, 1], [cone([0, 0.2, 0.95], [0, 0.17, 1.44], 0.1, 0.095), 0.02, 1]);
  for(const [H, K, A, toe] of legs){
    M.push([wrap(H, K, [[0, 0.098], [0.7, 0.07], [1, 0.062]], (a, t) => 0.007 * hang(t * 22 + 2 * sin(a))), 0.03], [ell(add(K, [0, 0.01, 0]), [0.056, 0.058, 0.06]), 0.03],
      [wrap(K, A, boots ? [[0, 0.07], [0.35, 0.068], [1, 0.05]] : [[0, 0.054], [0.3, 0.058], [1, 0.036]]), 0.02], ...boot(A, toe));
    if(boots) M.push([wrap(lerp(K, A, 0.05), lerp(K, A, 0.17), [[0, 0.078], [1, 0.074]]), 0.004]);
  }
  M.push([loft([[0.86, 0, 0, 0.15 * girth, 0.115], [0.98, 0, 0.004, 0.152 * girth, 0.12 * girth], [1.12, 0, 0.006, 0.143 * girth, 0.116 * girth], [1.3, 0, 0.004, 0.175, 0.126], [1.43, 0, -0.006, 0.182, 0.1], [1.5, 0, -0.005, 0.082, 0.07], [1.54, 0, 0, 0.056, 0.056]], folds([7, 0.006, 1, 9])), 0.012]);
  if(buttons) M.push(...range(6, i => [ell([0, 0.121 + (i < 3 ? 0.004 : 0) - (i > 4 ? 0.008 : 0), 0.99 + i * 0.07], [0.009, 0.009, 0.009]), 0.002]));
  if(coat) for(const s of [-1, 1]) M.push([strand([[s * 0.05, 0.075, 1.5, 0.016], [s * 0.1, 0.112, 1.34, 0.015], [s * 0.088, 0.13, 1.14, 0.014], [s * 0.1, 0.128, 0.92, 0.015], [s * 0.125, 0.128, 0.7, 0.017], [s * 0.15, 0.115, hem + 0.02, 0.02]]), 0.012],
    [feather([s * 0.095, 0.128, 1.16], [s * 0.102, 0.108, 1.44], [s * 0.55, 1, 0.15], 0.012, 0.045, 0.013), 0.004]);
  if(collar) M.push([loft([[1.475, 0, -0.012, 0.082, 0.078], [1.55, 0, -0.012, 0.071, 0.071]], null, 0.012), 0.008], [ell([-0.026, 0.066, 1.495], [0.03, 0.016, 0.017], [0, 14, 0]), 0.006], [ell([0.026, 0.066, 1.495], [0.03, 0.016, 0.017], [0, -14, 0]), 0.006], [cone([0, 0.07, 1.49], [0, 0.108, 1.38], 0.014, 0.022), 0.008]);
  for(const [A, s] of [[R, 1], [L, -1]]){ if(!A) continue; const { S, E, W, dir, palm, curl = 0.35 } = A;
    M.push([ell(S, [0.074, 0.07, 0.072]), 0.045], [wrap(S, E, [[0, 0.069], [0.6, 0.061], [1, 0.056]], (a, t) => 0.013 * hang(t * 20 + 2.2 * sin(a))), 0.03], [ell(E, [0.057, 0.057, 0.057]), 0.02], [wrap(E, W, [[0, 0.056], [0.75, 0.049], [1, 0.047]], (a, t) => 0.011 * hang(t * 18 + 2 * cos(a))), 0.02], [wrap(lerp(E, W, 0.74), lerp(E, W, 0.98), [[0, 0.055], [1, 0.058]]), 0.004]);
    if(epaulettes) M.push([ell(add(S, [s * 0.015, 0, 0.05]), [0.075, 0.055, 0.022], [0, s * 15, 0]), 0.004], ...range(6, i => [cone(add(S, [s * 0.07, 0.05 - i * 0.02, 0.04]), add(S, [s * 0.082, 0.05 - i * 0.02, -0.005]), 0.009), 0.003]));
    const h = hand(W, dir, palm, { curl, s }); M.push(...h); hs.push(h.care); }
  const H = head([0, 0.03, 1.665], face, { hair, hat, beard, neck:[0, -0.005, 1.48] }); M.push(...H);
  return Object.assign(M, { care:[H.care, ...hs] });
}
const sword = (hilt, tip, round = 0.013) => { const d = norm(sub(tip, hilt)), s = norm(cross(d, [0.2, 1, 0.1])); return [[cone(hilt, tip, round, round * 0.7), 0.004], [cone(add(hilt, mul(s, 0.055)), sub(hilt, mul(s, 0.055)), 0.011), 0.004], [cone(hilt, sub(hilt, mul(d, 0.13)), 0.012, 0.014), 0.004], [ell(sub(hilt, mul(d, 0.14)), [0.02, 0.02, 0.02]), 0.004]]; };
const moustache = f => [locks(f, [[-0.034, 0.088, -0.056, 0.006], [0, 0.104, -0.046, 0.011], [0.034, 0.088, -0.056, 0.006]])];
const bearded = f => [...moustache(f), ...range(7, (i, t) => locks(f, [[mix(-0.062, 0.062, t), 0.045 + 0.03 * sin(t * PI), -0.05, 0.018], [mix(-0.045, 0.045, t), 0.055 + 0.03 * sin(t * PI), -0.1, 0.02], [mix(-0.022, 0.022, t), 0.06 + 0.02 * sin(t * PI), -0.14, 0.014]], 0.012))];
// a hat cocked up on three sides
const tricorne = f => [[f.e([0, -0.01, 0.1], [0.088, 0.1, 0.052]), 0.01], [f.e([0, 0, 0.082], [0.17, 0.135, 0.02]), 0.012], [f.e([0, 0.085, 0.112], [0.15, 0.018, 0.045], [18, 0, 0]), 0.015], ...[-1, 1].map(s => [f.c([s * 0.175, 0.03, 0.1], [s * 0.05, -0.13, 0.13], 0.02, 0.026), 0.03])];

/* Bethesda's four putti (Temperance, Purity, Health and Peace), two poses set twice round the shaft: plump children with a wrap at the hip, one lifting a cup. */
const putto = up => () => {
  const M = [], c = up ? 1 : -1, H = head([0.014 * c, 0.035, 0.955], [-8, 7 * c, 24 * c], { hair:curls(60, 0.02), s:1.2 }), hands = [];
  M.push([ell([0, 0.035, 0.52], [0.128, 0.118, 0.112]), 0], [ell([0, 0.012, 0.67], [0.122, 0.094, 0.1]), 0.07], [ell([-0.055, -0.06, 0.44], [0.078, 0.076, 0.074]), 0.04], [ell([0.055, -0.06, 0.44], [0.078, 0.076, 0.074]), 0.04], [ell([0, 0.151, 0.51], [0.01, 0.014, 0.01]), 0.012, 1], [cone([0, 0.0, 0.74], [0.006 * c, 0.015, 0.84], 0.062, 0.056), 0.04],
    [ell([-0.05, 0.088, 0.685], [0.05, 0.03, 0.04]), 0.03], [ell([0.05, 0.088, 0.685], [0.05, 0.03, 0.04]), 0.03]);
  for(const [H1, K, A, toe] of [[[0.066, 0, 0.41], [0.08 + 0.02 * c, 0.035, 0.235], [0.075, 0, 0.05], [0.3, 1, 0]], [[-0.066, 0, 0.41], [-0.09, 0.085, 0.24], [-0.095, 0.04, 0.05], [-0.4, 1, 0]]])
    M.push([cone(H1, K, 0.094, 0.062), 0.04], [cone(K, A, 0.058, 0.036), 0.012], [ell(add(lerp(K, A, 0.36), [0, -0.014, 0]), [0.06, 0.06, 0.07]), 0.025], ...foot(A, toe, 0.8));
  for(const s of [-1, 1]){ const lift = up && s === 1, S = [s * 0.13, 0, 0.735], E = lift ? [0.225, 0.02, 0.85] : up ? [-0.195, 0.04, 0.6] : [s * 0.205, 0.045, 0.605], W = lift ? [0.215, 0.085, 1.0] : up ? [-0.1, 0.16, 0.54] : [s * 0.075, 0.17, 0.6 + s * 0.03];
    M.push([cone(S, E, 0.056, 0.046), 0.035], [cone(E, W, 0.046, 0.03), 0.01], [ell(lerp(E, W, 0.35), [0.051, 0.051, 0.048]), 0.02]); const h = hand(W, lift ? [-0.2, 0.3, 1] : [-s * 0.8, 0.3, -0.1], lift ? [-0.4, 1, 0] : [0, -1, 0.2], { curl:0.55, s, size:0.72 }); hands.push(h.care); M.push(...h);
    if(lift) M.push([cone([0.18, 0.125, 1.06], [0.172, 0.13, 1.15], 0.022, 0.046), 0.004], [ell([0.17, 0.132, 1.178], [0.032, 0.032, 0.022]), 0.006, 1]); }
  if(!up) M.push(...spray([[0.05, 0.195, 0.36], [0.02, 0.205, 0.6], [-0.09, 0.19, 0.84]], [0, 1, 0], 6, 0.085, 0.024));
  M.push([loft([[0.36, -0.012, -0.012, 0.146, 0.138], [0.42, 0, -0.005, 0.146, 0.136], [0.475, 0.006, 0.004, 0.136, 0.13]], (a, t) => 0.02 * hang(a * 9 + t * 5), 0.02, a => 0.05 * sin(a * 1 + 0.5) + 0.02 * hang(a * 9)), 0.012],
    ...range(4, i => [strand([[-0.12 - i * 0.006, 0.07 - i * 0.045, 0.44, 0.024], [-0.15 - i * 0.006, 0.05 - i * 0.05, 0.28, 0.028], [-0.155 - 0.02 * sin(i * 2), 0.04 - i * 0.055, 0.07 + 0.02 * (i % 2), 0.026]]), 0.02]));
  M.push([ell([0, 0.01, -0.01], [0.21, 0.18, 0.035]), 0.01], [beyond([0, 0, -1], 0.02), 0, 1], ...H);
  return { ops:M, step:0.0055, tris:3400, care:[[H.care[0], 0.17, 8], ...hands], tall:1.1 };
};
MODELS.putto = putto(true); MODELS.puttoB = putto(false);

// the rocks the Angel has alighted on, heaped in the upper basin
MODELS.rock = () => ({ ops:[[cone([0, 0, 0.05], [0, 0, 0.5], 0.72, 0.42), 0], ...range(26, (i, t) => { const a = i * 2.4, z = 0.08 + 0.78 * t, r = 0.8 * (1 - z * 0.62); return [box([r * cos(a), r * sin(a), z], [0.2, 0.15, 0.13], 0.05, [30 * sin(i * 2), 30 * cos(i * 3), i * 77]), 0.05]; }), [beyond([0, 0, -1], 0), 0, 1], [beyond([0, 0, 1], 0.92), 0.02, 1]], step:0.03, tris:1000, tall:0.92 });

/* Washington at War, accompanied by Fame and Valor (Hermon MacNeil, 1916): cocked hat, a great caped cloak hanging open over his coat, both hands on the hilt of the sword planted before him. */
MODELS.war = () => {
  const at = s => ({ S:[s * 0.19, 0, 1.42], E:[s * 0.255, 0.05, 1.15], W:[s * 0.075, 0.215, 1.1], dir:[-s * 0.8, 0.55, -0.1], palm:[0, -0.5, -1], curl:0.55 });
  const M = [[loft([[0.2, 0, -0.03, 0.285, 0.21], [0.55, 0, -0.025, 0.275, 0.2], [0.95, 0, -0.02, 0.262, 0.185], [1.25, 0, -0.01, 0.26, 0.165], [1.42, 0, -0.005, 0.215, 0.125], [1.5, 0, 0, 0.12, 0.095]], (a, t) => folds([9, 0.07, 0.6, 1.2], [16, 0.022, 2, -4])(a + 0.2 * sin(t * 7), t) * mix(1, 0.2, smooth(0.05, 0.95, t)), 0.02, a => 0.04 * sin(a * 2 + 1)), 0],
    [cone([0.02, 0.22, 0.1], [0, 0.2, 1.2], 0.15, 0.085), 0.03, 1], [ell([0, 0.2, 1.13], [0.15, 0.14, 0.14]), 0.03, 1], [ell([0, -0.02, 0.15], [0.24, 0.17, 0.12]), 0.02, 1]];
  const m = man({ face:[-3, 0, -4], hair:tied, hat:tricorne, R:at(1), L:at(-1), boots:true, hem:0.42, seed:1, legs:[[[0.085, 0, 0.92], [0.1, 0.05, 0.5], [0.115, 0.06, 0.08], [0.35, 1, 0]], [[-0.085, 0, 0.92], [-0.1, 0.03, 0.5], [-0.115, 0.0, 0.08], [-0.35, 1, 0]]] });
  M.push(...m, [loft([[1.2, 0, 0, 0.29, 0.175], [1.36, 0, 0, 0.255, 0.15], [1.5, 0, 0, 0.115, 0.095], [1.55, 0, -0.01, 0.085, 0.08]], (a, t) => folds([11, 0.035, 0, 2])(a, t) * (1 - 0.7 * t), 0.012, a => 0.02 * hang(a * 11)), 0.006], [cone([0, 0.21, 1.16], [0, 0.12, 1.56], 0.085, 0.045), 0.02, 1]);
  const head2 = M.length; M.push(...m.slice(-34), ...sword([0, 0.265, 1.09], [0.0, 0.25, 0.03], 0.017));
  for(const s of [-1, 1]) M.push([strand([[s * 0.05, 0.1, 1.5, 0.02], [s * 0.115, 0.155, 1.3, 0.024], [s * 0.15, 0.17, 1.0, 0.024], [s * 0.17, 0.17, 0.6, 0.026], [s * 0.16, 0.16, 0.24, 0.03]]), 0.03]);              // the cloak's edges
  M.push([box([0, 0, -0.03], [0.33, 0.24, 0.035], 0.01), 0.004]);
  return { ops:M, step:0.0075, tris:7000, care:m.care, tall:1.86 };
};

/* Washington at Peace, accompanied by Wisdom and Justice (A. Stirling Calder, 1918): bareheaded in an open coat and embroidered waistcoat, his weight on the right leg, a hand resting on a great book on its stand. */
MODELS.peace = () => {
  const m = man({ face:[-2, 0, 8], hair:tied, hem:0.46, seed:2, R:{ S:[0.2, -0.01, 1.42], E:[0.27, -0.03, 1.13], W:[0.275, 0.075, 0.9], dir:[0, 0.3, -1], palm:[-1, 0.3, 0], curl:0.3 }, L:{ S:[-0.19, 0, 1.42], E:[-0.29, -0.03, 1.17], W:[-0.3, 0.13, 1.0], dir:[0, 1, -0.35], palm:[0, -0.3, -1], curl:0.35 },
    legs:[[[0.085, 0, 0.92], [0.09, 0.02, 0.5], [0.075, -0.03, 0.08], [0.35, 1, 0]], [[-0.085, 0.02, 0.92], [-0.11, 0.15, 0.52], [-0.15, 0.17, 0.08], [-0.4, 1, 0]]] });
  const M = [...cloak({ to:0.02, wide:0.3, deep:0.12, seed:2, open:0.06 }), ...m];
  M.push([box([-0.33, 0.14, 0.36], [0.09, 0.085, 0.36], 0.02), 0.004], ...range(5, i => [cone([-0.4 + i * 0.034, 0.23, 0.06], [-0.4 + i * 0.034, 0.23, 0.66], 0.009), 0.006]), [box([-0.33, 0.14, 0.73], [0.115, 0.105, 0.022], 0.008), 0.004], [box([-0.33, 0.14, 0.03], [0.115, 0.105, 0.03], 0.008), 0.004]);
  M.push([box([-0.335, 0.14, 0.86], [0.1, 0.046, 0.115], 0.01, [0, 0, 20]), 0.003], [box([-0.36, 0.215, 0.86], [0.12, 0.05, 0.1], 0.004, [0, 0, 20]), 0.003, 1], [box([-0.335, 0.155, 0.86], [0.09, 0.03, 0.104], 0.004, [0, 0, 20]), 0.002]);          // the book, standing on its end
  M.push([box([0, 0.02, -0.03], [0.42, 0.24, 0.035], 0.01), 0.004]);
  return { ops:M, step:0.0075, tris:7000, care:m.care, tall:1.86 };
};

/* The reliefs behind them, their heads and shoulders showing over his: Fame with her branches and Valor in his helmet; Wisdom, and Justice with sword and scales. */
const muses = war => () => {
  const M = [], care = [];
  for(const s of [-1, 1]){
    const g = gown({ wide:0.2, deep:0.2, lean:-s, seed:s + 2 }), o = [s * 0.33, 0.07, 0.04], H = head([0, 0.05, 1.66], [-2, 0, s * 62], { hair:war && s > 0 ? undefined : waved(0.05), neck:[0, 0.01, 1.49], hat:war === (s > 0) ? f => [[f.e([0, -0.015, 0.05], [0.09, 0.108, 0.092]), 0.006], [f.c([0, 0.09, 0.05], [0, 0.12, 0.03], 0.03, 0.012), 0.02], locks(f, [[0, 0.085, 0.13, 0.016], [0, 0.02, 0.178, 0.022], [0, -0.09, 0.15, 0.022], [0, -0.15, 0.04, 0.014]])] : undefined });
    const S = [s * 0.17, 0.02, 1.42], E = [s * 0.23, 0.08, 1.16], W = [s * 0.13, 0.2, 1.3 + (s > 0) * 0.05], h = hand(W, [-s * 0.5, 0.2, 0.8], [0, -1, 0.1], { curl:0.8, s }), S2 = [-s * 0.17, 0.02, 1.42], E2 = [-s * 0.22, 0.1, 1.2], W2 = [-s * 0.05, 0.2, 1.18];
    const part = [...g, ...bareArm(S, E, W), ...bareArm(S2, E2, W2), ...h, ...H];
    if(war) part.push(...spray([[s * 0.13, 0.22, 1.1], [s * 0.18, 0.2, 1.5], [s * 0.12, 0.16, 1.85]], [0, 1, 0], 9, 0.12, 0.028)); else if(s < 0) part.push(...sword([-0.13, 0.23, 1.24], [-0.16, 0.2, 1.86], 0.02)); else part.push([strand([[0.13, 0.22, 1.0, 0.012], [0.2, 0.2, 1.75, 0.012]]), 0.004], [ell([0.2, 0.2, 1.8], [0.05, 0.03, 0.06]), 0.01]);
    M.push(...part.map(([q, k, cut]) => [{ lo:add(q.lo, o), hi:add(q.hi, o), d:(x, y, z) => q.d(x - o[0], y - o[1], z - o[2]) }, k, cut])); care.push([add(H.care[0], o), 0.16, 8]);
  }
  return { ops:relief(M, 0.5), step:0.008, tris:3500, care, tall:1.86 };
};
MODELS.fame = muses(true); MODELS.wisdom = muses(false);

/* A Victory of the spandrels (Frederick MacMonnies, 1895), flying in along the arch toward the keystone, for the side with x > 0: x and z in metres / 2.2 from the
   Arch's middle and 12 m up, her wing filling the outer corner, skirts streaming down the curve. */
MODELS.victory = () => {
  const p = (x, z, y = 0.12) => [x, y, z], M = [], H = head(p(0.97, 1.63, 0.17), [0, 24, 58], { hair:waved(0.05), neck:p(1.09, 1.52, 0.12) });
  const w = wing([[1.2, 1.53], [1.36, 1.68], [1.58, 1.75], [1.85, 1.76]], (o, u) => [o, 0.05 + 0.03 * (o - 1.2), u], [{ n:15, from:0.1, long:[0.36, 0.42], lie:[-52, 2], wide:0.05, thick:0.014 }, { n:12, from:0.05, long:[0.2, 0.26], lie:[-48, 0], wide:0.044, thick:0.028 }, { n:10, from:0.03, long:[0.1, 0.13], lie:[-44, -4], wide:0.038, thick:0.042 }]);
  M.push(...w, [cone(p(1.13, 1.47), p(1.24, 1.38), 0.125, 0.12), 0.02], [cone(p(1.24, 1.38), p(1.36, 1.27), 0.115, 0.1), 0.05], [cone(p(1.36, 1.27), p(1.48, 1.15), 0.115, 0.135), 0.05], [ell(p(1.16, 1.385, 0.2), [0.056, 0.05, 0.056]), 0.04], [ell(p(1.215, 1.47, 0.19), [0.056, 0.05, 0.056]), 0.04]);
  M.push([cone(p(1.46, 1.14, 0.14), p(1.72, 0.93, 0.21), 0.1, 0.07), 0.05], [cone(p(1.72, 0.93, 0.21), p(1.93, 0.6, 0.12), 0.064, 0.042), 0.03], [cone(p(1.5, 1.2, 0.1), p(1.83, 1.03, 0.13), 0.1, 0.07), 0.05], [cone(p(1.83, 1.03, 0.13), p(2.07, 0.72, 0.07), 0.064, 0.042), 0.03]);
  for(const [A, d] of [[p(1.93, 0.6, 0.12), [0.5, 0.1, -1]], [p(2.07, 0.72, 0.07), [0.6, 0.1, -1]]]) M.push([cone(A, add(A, mul(norm(d), 0.15)), 0.034, 0.022), 0.015]);
  M.push([wrap(p(1.34, 1.3, 0.1), p(2.04, 0.56, 0.05), [[0, 0.09], [0.3, 0.16], [0.7, 0.18], [1, 0.21]], (a, t) => folds([11, 0.04, 1, 4], [17, 0.014, 0, -5])(a + 0.4 * sin(t * 6), t) * (0.3 + 0.7 * t), 0.75), 0.03]);
  M.push(...range(6, i => [strand([[1.42 + i * 0.03, 0.1, 1.27 - i * 0.03, 0.016], [1.74 + i * 0.035, 0.12, 1.08 - i * 0.05, 0.022], [2.0 + i * 0.02, 0.09, 0.82 - i * 0.07, 0.024], [2.14 + 0.05 * sin(i * 2), 0.05, 0.6 - i * 0.075, 0.024]]), 0.02]), ...range(4, i => [strand([[1.28 - i * 0.02, 0.1, 1.33 - i * 0.02, 0.014], [1.46 - i * 0.01, 0.13, 1.03 - i * 0.03, 0.02], [1.7 + i * 0.01, 0.1, 0.78 - i * 0.05, 0.022], [1.83 + 0.04 * sin(i * 3), 0.05, 0.5 - i * 0.05, 0.02]]), 0.02]));
  M.push([wrap(p(1.3, 1.39), p(1.36, 1.33), [[0, 0.125], [1, 0.125]]), 0.004]);
  const S = p(1.1, 1.42, 0.2), E = p(0.88, 1.36, 0.25), W = p(0.68, 1.5, 0.2), h = hand(W, [-1, 0.1, 0.6], [0, -1, 0], { curl:0.7, s:1 }), S2 = p(1.16, 1.53, 0.16), E2 = p(1.0, 1.78, 0.14), W2 = p(0.78, 1.84, 0.14);
  M.push(...bareArm(S, E, W), ...bareArm(S2, E2, W2), ...h, ...wreath([0.58, 0.14, 1.6], 0.1, 12, 0.08, 0.022), ...hand(W2, [-1, 0, 0.2], [0, -1, 0], { curl:0.5, s:-1 }), ...H);
  return { ops:relief(M, 0.62), step:0.0085, tris:4200, care:[H.care, h.care], tall:1 };
};

/* The eagle on the Arch's keystones (Philip Martiny): wings thrown wide and high, head turned to its right, gripping its perch. Unit: metres, 1 m to the crown. */
MODELS.eagle = () => {
  const M = [], b = [0, 0.02, 0.5], R = turn([-14, 0, 0]);
  for(const s of [-1, 1]) M.push(...wing([[0.08, 0.68], [0.24, 0.86], [0.46, 0.96], [0.74, 1.0]], (o, u) => [s * o, -0.02 - 0.08 * o + 0.1 * o * o, u], [{ n:15, from:0.08, long:[0.42, 0.66], lie:[-72, 24], wide:0.05, thick:0.013, ease:0.9 }, { n:12, from:0.05, long:[0.25, 0.38], lie:[-68, 20], wide:0.046, thick:0.027 }, { n:10, from:0.04, long:[0.14, 0.2], lie:[-62, 14], wide:0.04, thick:0.04 }, { n:9, long:[0.07, 0.1], lie:[-55, 5], wide:0.036, thick:0.052 }]));
  M.push([ell(b, [0.15, 0.14, 0.27], R), 0.02], [cone([0, 0.06, 0.68], [0.01, 0.1, 0.86], 0.1, 0.068), 0.06]);
  for(let r = 0; r < 8; r++) for(let i = 0; i < 9; i++){ const a = (i + (r % 2) / 2) / 9 * PI, z = 0.76 - r * 0.055, k = Math.sqrt(max(1 - ((z - 0.5) / 0.3) ** 2, 0)); M.push(leaf([0.145 * k * cos(a), 0.03 + (z - 0.5) * 0.24 + 0.135 * k * sin(a), z], [0.2 * cos(a), 0.1, -1], [cos(a), sin(a), 0.35], 0.055, 0.028, 0.011)); }
  M.push(...range(7, i => [feather([(i - 3) * 0.022, -0.06, 0.32], [(i - 3) * 0.06, -0.15, -0.02], [0, -1, -0.4], 0.02, 0.036, 0.014), 0.004]));
  for(const s of [-1, 1]) M.push([cone([s * 0.075, 0.05, 0.36], [s * 0.085, 0.09, 0.16], 0.085, 0.045), 0.03], [cone([s * 0.085, 0.09, 0.16], [s * 0.085, 0.09, 0.05], 0.026, 0.024), 0.01], ...[-0.5, 0, 0.5].map(d => [strand([[s * 0.085, 0.09, 0.05, 0.022], [s * 0.085 + d * 0.1, 0.16, 0.045, 0.02], [s * 0.085 + d * 0.13, 0.2, 0.0, 0.01]]), 0.008]));
  const T = turn([0, 0, -62]), h = p => add([0.015, 0.12, 0.9], apply(T, p));                                       // the head, side on
  M.push([ell(h([0, 0, 0]), [0.062, 0.088, 0.062], T), 0.03], [ell(h([0, 0.05, 0.03]), [0.045, 0.045, 0.014], T), 0.012], [cone(h([0, 0.07, 0.0]), h([0, 0.128, -0.01]), 0.034, 0.02), 0.01], [cone(h([0, 0.128, -0.01]), h([0, 0.135, -0.055]), 0.019, 0.006), 0.008], ...range(12, i => leaf(h([0.05 * cos(i * 2.4), -0.04 - (i % 4) * 0.02, 0.05 * sin(i * 2.4)]), sub(h([0, -0.12, -0.12]), h([0, 0, 0])), sub(h([cos(i * 2.4), 0, sin(i * 2.4)]), h([0, 0, 0])), 0.07, 0.02)));
  M.push([box([0, 0.05, -0.03], [0.2, 0.15, 0.035], 0.012), 0.006]);
  return { ops:M, step:0.0075, tris:3200, care:[[h([0, 0.05, 0]), 0.13, 5]], tall:1 };
};

/* The piers' trophies: a round shield in a wreath over crossed flags and swords, ribbons at its foot. 2 units wide by 2.3, centred. */
MODELS.trophy = () => {
  const M = [], disc = (r, y) => ell([0, 0, 0], [r, y, r]);
  for(const s of [-1, 1]){
    M.push([strand([[s * 0.66, 0.05, -0.92, 0.024], [-s * 0.62, 0.05, 0.98, 0.024]]), 0.006], [cone([-s * 0.62, 0.05, 0.94], [-s * 0.68, 0.05, 1.04], 0.045, 0.006), 0.006], ...range(7, i => [strand([[-s * (0.6 - i * 0.045), 0.05, 0.93 - i * 0.075, 0.04], [-s * (0.72 - i * 0.02), 0.06 + 0.035 * (i % 2), 0.68 - i * 0.085, 0.052], [-s * (0.76 - i * 0.03), 0.04 + 0.03 * (i % 2), 0.33 - i * 0.055, 0.046]]), 0.02]));   // a flag on its staff, furled along it
    M.push(...sword([s * 0.52, 0.06, -0.74], [-s * 0.5, 0.05, 0.2], 0.03), [strand([[0, 0.06, -0.62, 0.03], [s * 0.2, 0.09, -0.74, 0.036], [s * 0.42, 0.06, -0.66, 0.036], [s * 0.6, 0.08, -0.8, 0.034], [s * 0.76, 0.05, -0.68, 0.024]]), 0.01], ...spray([[s * 0.08, 0.06, -0.72], [s * 0.35, 0.06, -0.9], [s * 0.72, 0.05, -0.96]], [0, 1, 0.1], 7, 0.13, 0.034));
  }
  M.push([disc(0.52, 0.12), 0.01], ...wreath([0, 0.09, 0], 0.46, 26, 0.15, 0.05), [disc(0.36, 0.17), 0.01], [{ ...disc(0.31, 0.3), d:(x, y, z) => max(hypot(x, z) - 0.3, 0.125 - y) }, 0.012, 1]);
  M.push([box([0, 0.13, 0.06], [0.14, 0.05, 0.1], 0.02), 0.01], [cone([-0.07, 0.12, -0.02], [0, 0.12, -0.16], 0.07, 0.02), 0.03], [cone([0.07, 0.12, -0.02], [0, 0.12, -0.16], 0.07, 0.02), 0.03], ...range(3, i => [cone([(i - 1) * 0.08, 0.185, 0.13], [(i - 1) * 0.05, 0.185, -0.07], 0.014), 0.004]), [cone([-0.12, 0.19, 0.08], [0.12, 0.19, 0.08], 0.012), 0.004], ...[-1, 1].flatMap(s => spray([[s * 0.03, 0.14, -0.23], [s * 0.2, 0.14, -0.12], [s * 0.22, 0.14, 0.12]], [0, 1, 0], 5, 0.07, 0.018)));
  return { ops:[...M, [beyond([0, -1, 0], 0), 0, 1]], step:0.0125, tris:2600, tall:2.16 };
};

/* A length of the Arch's frieze: a W in a wreath between crossed branches of laurel and a star. 2.7 long, 0.95 high, centred. */
MODELS.frieze = () => {
  const M = [], bar = (a, b) => [box([(a[0] + b[0]) / 2, 0.06, (a[1] + b[1]) / 2], [0.034, 0.05, hypot(b[0] - a[0], b[1] - a[1]) / 2 + 0.02], 0.008, [0, Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / PI, 0]), 0.006];
  M.push(...wreath([0, 0.045, 0], 0.34, 20, 0.15, 0.05), bar([-0.2, 0.15], [-0.1, -0.15]), bar([-0.1, -0.15], [0, 0.1]), bar([0, 0.1], [0.1, -0.15]), bar([0.1, -0.15], [0.2, 0.15]));
  for(const s of [-1, 1]) M.push(...spray([[s * 0.42, 0.04, -0.3], [s * 0.7, 0.05, -0.05], [s * 1.02, 0.04, 0.3]], [0, 1, 0], 6, 0.24, 0.062), ...spray([[s * 0.42, 0.04, 0.3], [s * 0.7, 0.05, 0.05], [s * 1.02, 0.04, -0.3]], [0, 1, 0], 6, 0.24, 0.062), ...range(5, i => { const a = PI / 2 + i * PI * 0.4; return [cone([s * 1.2, 0.03, 0], [s * 1.2 + 0.16 * cos(a), 0.02, 0.16 * sin(a)], 0.055, 0.008), 0.01]; }));
  return { ops:[...M, [beyond([0, -1, 0], 0), 0, 1]], step:0.012, tris:900, tall:0.95 };
};

// The keystone: a scrolled bracket with an acanthus leaf down its face, 1.1 wide, 1.9 high, standing 0.8 proud at the top.
MODELS.console = () => {
  const M = [[loft([[0.12, 0, 0.0, 0.42, 0.34], [0.5, 0, 0.0, 0.42, 0.4], [1.1, 0, 0.0, 0.46, 0.58], [1.62, 0, 0.0, 0.5, 0.74]], null, 0.05), 0], [box([0, 0.4, 0.95], [0.46, 0.5, 0.95], 0.03), 0.02, 0]];
  M[0] = [box([0, 0.2, 0.9], [0.44, 0.24, 0.8], 0.03), 0]; M.length = 1;
  M.push([strand([[0, 0.42, 1.6, 0.16], [0, 0.6, 1.3, 0.1], [0, 0.5, 0.9, 0.08], [0, 0.42, 0.45, 0.1]]), 0.05]);
  for(const x of range(9, (_, t) => mix(-0.4, 0.4, t))) M.push([strand([[x, 0.42, 1.68, 0.05], [x, 0.66, 1.5, 0.055], [x, 0.56, 1.15, 0.05], [x, 0.44, 0.75, 0.048], [x, 0.44, 0.35, 0.05]]), 0.015]);
  M.push([cone([-0.47, 0.55, 1.52], [0.47, 0.55, 1.52], 0.17), 0.02], [cone([-0.45, 0.42, 0.25], [0.45, 0.42, 0.25], 0.15), 0.02], ...[-1, 1].flatMap(s => [[ell([s * 0.48, 0.55, 1.52], [0.03, 0.08, 0.08]), 0.01, 0], [ell([s * 0.46, 0.42, 0.25], [0.03, 0.07, 0.07]), 0.01, 0]]));
  M.push(...range(9, (i, t) => { const a = mix(-1.15, 1.15, t); return [feather([0.1 * sin(a), 0.5, 0.36], [0.4 * sin(a), 0.58 + 0.16 * cos(a), 0.42 + 1.0 * cos(a) ** 1.4], [0.3 * sin(a), 1, -0.1], 0.03, 0.075, 0.035), 0.008]; }));
  M.push([box([0, 0.36, 1.8], [0.58, 0.42, 0.1], 0.02), 0.004], [box([0, 0.36, 1.68], [0.54, 0.38, 0.05], 0.02), 0.004], [beyond([0, -1, 0], 0), 0, 1]);
  return { ops:M, step:0.016, tris:1800, tall:1.9 };
};

/* --------------------------------------------------------------- THE CITY'S OTHER STATUES
   One of each sort, for the monuments NYC Parks records (scripts/statues.py says which gets which). */
const plinth = (r = 0.3, d = 0.26) => [box([0, 0, -0.03], [r, d, 0.035], 0.01), 0.004];
const scroll = (a, b, r = 0.022) => [[cone(a, b, r), 0.004], [cone(lerp(a, b, 0.47), lerp(a, b, 0.53), r * 1.2), 0.003]];

// a statesman: frock coat, one hand at his lapel, a rolled speech in the other
MODELS.statesman = () => { const m = man({ face:[-3, 0, 10], R:{ S:[0.195, 0, 1.425], E:[0.275, 0.0, 1.16], W:[0.13, 0.17, 1.24], dir:[-1, 0.1, 0.35], palm:[-0.1, -1, 0], curl:0.5 }, L:{ S:[-0.195, 0, 1.425], E:[-0.26, -0.03, 1.14], W:[-0.27, 0.12, 0.93], dir:[0, 0.6, -0.8], palm:[1, 0.2, 0], curl:0.85 }, hem:0.52 });
  return { ops:[...m, ...scroll([-0.255, 0.05, 0.93], [-0.27, 0.32, 0.84]), plinth()], step:0.0075, tris:3400, care:m.care }; };
// an orator: arm thrown out, a cloak off the shoulder
MODELS.orator = () => { const m = man({ face:[2, 0, -14], hair:swept, R:{ S:[0.2, 0.01, 1.43], E:[0.43, 0.12, 1.4], W:[0.6, 0.28, 1.5], dir:[0.7, 0.7, 0.2], palm:[0.1, 0.2, 1], curl:0.15 }, L:{ S:[-0.195, 0, 1.42], E:[-0.27, 0.02, 1.15], W:[-0.13, 0.19, 1.08], dir:[1, 0.2, 0.05], palm:[0, -1, 0], curl:0.7 }, hem:0.55, seed:3 });
  return { ops:[...cloak({ to:0.12, wide:0.27, deep:0.13, seed:1, open:0.04 }), ...m, [strand([[0.17, 0.05, 1.5, 0.03], [0.05, 0.14, 1.36, 0.032], [-0.12, 0.17, 1.12, 0.036], [-0.24, 0.1, 0.9, 0.04], [-0.27, 0.02, 0.5, 0.045]]), 0.03], plinth(0.32)], step:0.0075, tris:3500, care:m.care }; };
// a poet or a man of learning: a long gown and mantle, a book held to his chest
MODELS.scholar = () => { const M = gown({ wide:0.24, deep:0.19, seed:4, belt:1.1 }).filter(([q]) => !(q.lo[2] > 1.2 && q.hi[2] < 1.42 && q.hi[0] - q.lo[0] < 0.14)), H = head([0, 0.035, 1.665], [-8, 0, -8], { hair:swept, beard:bearded, neck:[0, 0, 1.48], hat:f => [[f.e([0, -0.02, 0.085], [0.088, 0.105, 0.05]), 0.008], [f.c([-0.06, 0.02, 0.075], [0.06, 0.02, 0.075], 0.024), 0.02]] }), hs = [];
  for(const [s, W, dir] of [[1, [0.03, 0.2, 1.2], [-1, 0.1, 0.15]], [-1, [-0.02, 0.19, 1.02], [1, 0.15, 0.3]]]){ const S = [s * 0.185, 0, 1.42], E = [s * 0.265, 0.04, 1.12], h = hand(W, dir, [0, -1, 0], { curl:0.45, s }); hs.push(h.care);
    M.push([ell(S, [0.075, 0.07, 0.075]), 0.045], [wrap(S, E, [[0, 0.07], [1, 0.085]], (a, t) => 0.016 * hang(a * 5 + t * 6)), 0.03], [wrap(E, W, [[0, 0.085], [0.8, 0.07], [1, 0.062]], (a, t) => 0.018 * hang(a * 5 + t * 8)), 0.03], [strand([[...E, 0.05], [s * 0.24, 0.09, 0.95, 0.04], [s * 0.21, 0.1, 0.72, 0.03]]), 0.04], ...h); }
  M.push(...cloak({ to:0.06, wide:0.28, deep:0.13, seed:2, open:0.05 }).slice(0, 2), [box([0.0, 0.165, 1.13], [0.085, 0.028, 0.115], 0.006, [0, 8, 0]), 0.004], ...H, plinth());
  const c = M.findIndex(o => o[2]); M.unshift(...M.splice(c - 1, 2)); return { ops:M, step:0.0075, tris:3400, care:[H.care, ...hs] }; };
// a general: buttoned coat, epaulettes, a hand on his sword
MODELS.general = () => { const m = man({ face:[-1, 0, 16], beard:moustache, boots:true, epaulettes:true, seed:5, hem:0.62, R:{ S:[0.2, 0, 1.43], E:[0.3, -0.06, 1.17], W:[0.2, 0.08, 1.0], dir:[-0.8, 0.2, -0.5], palm:[-0.3, -1, 0], curl:0.6 }, L:{ S:[-0.2, 0, 1.43], E:[-0.29, -0.03, 1.18], W:[-0.24, 0.14, 1.0], dir:[0.1, 0.5, -0.6], palm:[1, 0, -0.3], curl:0.9 } });
  return { ops:[...m, ...sword([-0.23, 0.2, 0.95], [-0.34, -0.1, 0.12], 0.018), [loft([[1.0, 0, 0, 0.176, 0.138], [1.05, 0, 0, 0.172, 0.137]], null, 0.01), 0.004], ...range(6, i => [ell([0.045, 0.136 - 0.006 * (i > 3), 1.1 + i * 0.055], [0.01, 0.01, 0.01]), 0.002]), ...range(6, i => [ell([-0.045, 0.136 - 0.006 * (i > 3), 1.1 + i * 0.055], [0.01, 0.01, 0.01]), 0.002]), plinth()], step:0.0075, tris:3600, care:m.care }; };
// a doughboy: steel helmet, tunic and puttees, rifle grounded at his side
MODELS.soldier = () => { const m = man({ face:[-3, 0, -10], coat:false, buttons:false, collar:false, seed:6, girth:1.06, R:{ S:[0.2, 0, 1.43], E:[0.3, 0.0, 1.17], W:[0.3, 0.17, 1.06], dir:[0, 0.55, 0.7], palm:[0.8, 0.5, 0], curl:0.8 }, L:{ ...other(REST), curl:0.7 }, legs:[[[0.09, 0, 0.92], [0.12, 0.02, 0.5], [0.13, -0.02, 0.08], [0.3, 1, 0]], [[-0.09, 0.01, 0.92], [-0.13, 0.13, 0.52], [-0.16, 0.14, 0.08], [-0.3, 1, 0]]],
    hat:f => [[f.e([0, -0.005, 0.085], [0.1, 0.115, 0.058]), 0.004], [f.e([0, 0, 0.07], [0.155, 0.17, 0.018]), 0.02], [strand([[0.078, 0.01, 0.06, 0.007], [0.05, 0.06, -0.09, 0.007], [0, 0.09, -0.12, 0.007], [-0.05, 0.06, -0.09, 0.007], [-0.078, 0.01, 0.06, 0.007]].map(([x, y, z, r]) => [...f.w(x, y, z), r])), 0.003]] });
  const M = [[loft([[0.74, 0, 0, 0.19, 0.15], [0.98, 0, 0.002, 0.166, 0.132], [1.08, 0, 0.004, 0.158, 0.128], [1.3, 0, 0.004, 0.186, 0.138], [1.43, 0, -0.004, 0.19, 0.106], [1.5, 0, -0.006, 0.088, 0.076], [1.535, 0, -0.004, 0.07, 0.07]], (a, t) => folds([9, 0.02, 1, 3])(a, t)), 0], ...m];
  M.push([loft([[1.0, 0, 0.002, 0.176, 0.142], [1.05, 0, 0.003, 0.174, 0.141]], null, 0.01), 0.003], ...range(6, i => { const a = PI * (0.12 + i * 0.152); return [box([0.17 * cos(a), 0.135 * sin(a) + 0.005, 1.025], [0.022, 0.022, 0.036], 0.006, [0, 0, a * 180 / PI - 90]), 0.003]; }), ...[-1, 1].map(s => [box([s * 0.085, 0.128, 1.31], [0.038, 0.014, 0.04], 0.006), 0.004]), ...[-1, 1].map(s => [strand([[s * 0.09, 0.1, 1.44, 0.014], [s * 0.1, 0.137, 1.28, 0.014], [s * 0.1, 0.14, 1.06, 0.014]]), 0.004]));
  for(const [K, A] of [[[0.12, 0.02, 0.5], [0.13, -0.02, 0.08]], [[-0.13, 0.13, 0.52], [-0.16, 0.14, 0.08]]]) M.push([wrap(lerp(K, A, 0.12), A, [[0, 0.06], [0.3, 0.063], [1, 0.044]], (a, t) => 0.009 * hang(t * 44 + a)), 0.008]);
  M.push([cone([0.33, 0.24, 0.02], [0.32, 0.24, 1.32], 0.02, 0.011), 0.004], [box([0.33, 0.235, 0.12], [0.02, 0.045, 0.13], 0.012), 0.012], [box([0.325, 0.24, 0.56], [0.022, 0.03, 0.3], 0.01), 0.008], plinth(0.34)); return { ops:M, step:0.0075, tris:3800, care:m.care }; };
// a draped woman, crowned, a torch held high, the other hand gathering her robe (Liberty, Columbia, Civic Virtue and their sisters)
MODELS.woman = () => { const M = gown({ seed:2, lean:-1 }), H = head([0.01, 0.03, 1.665], [4, -4, -10], { hair:waved(0.06), neck:[0, 0.01, 1.49], hat:f => range(9, (i, t) => { const a = mix(-0.2, PI + 0.2, t); return leaf(f.w(0.075 * cos(a), 0.05 * sin(a) + 0.0, 0.085), apply(f.R, [cos(a) * 0.4, sin(a) * 0.4, 1]), apply(f.R, [cos(a), sin(a), 0]), 0.055, 0.016, 0.008); }) });
  const S = [0.175, 0.01, 1.43], E = [0.29, 0.04, 1.62], W = [0.27, 0.1, 1.86], S2 = [-0.175, 0.01, 1.42], E2 = [-0.26, 0.02, 1.17], W2 = [-0.16, 0.17, 1.05], h = hand(W, [-0.05, 0.1, 1], [0, 1, 0], { curl:0.95, s:1 }), h2 = hand(W2, [0.7, 0.3, -0.5], [0.2, -1, 0], { curl:0.6, s:-1 });
  M.push(...bareArm(S, E, W), ...bareArm(S2, E2, W2), ...h, ...h2, [cone([0.26, 0.14, 1.82], [0.255, 0.15, 2.1], 0.014, 0.032), 0.004], [cone([0.255, 0.15, 2.1], [0.255, 0.15, 2.13], 0.05), 0.006], ...range(4, i => [strand([[0.255 + 0.02 * cos(i * 1.6), 0.15 + 0.02 * sin(i * 1.6), 2.15, 0.03], [0.255 + 0.03 * cos(i * 1.6 + 1), 0.15 + 0.03 * sin(i * 1.6 + 1), 2.22, 0.02], [0.265, 0.14, 2.31 - i * 0.02, 0.005]]), 0.012]));
  M.push([strand([[0.15, -0.02, 1.48, 0.035], [0.06, 0.13, 1.36, 0.034], [-0.09, 0.15, 1.17, 0.038], [-0.17, 0.09, 1.0, 0.045], [-0.2, 0.05, 0.6, 0.05], [-0.22, 0.02, 0.2, 0.045]]), 0.03], ...range(4, i => [strand([[-0.13, 0.13 - i * 0.05, 1.02, 0.02], [-0.21, 0.13 - i * 0.055, 0.75, 0.026], [-0.23 - 0.02 * sin(i * 3), 0.12 - i * 0.06, 0.4 + 0.04 * i, 0.028]]), 0.02]), ...H, plinth());
  return { ops:M, step:0.0075, tris:3800, care:[H.care, h.care, h2.care] }; };
// seated in an armchair, a book in his lap
MODELS.seated = () => { const M = [], z = -0.44, down = a => add(a, [0, 0, z]), m = man({ face:[-6, 0, -8], hem:0.86, seed:3, legs:[[[0.095, 0, 0.93], [0.13, 0.42, 0.95], [0.125, 0.4, 0.52], [0.2, 1, 0]], [[-0.095, 0, 0.93], [-0.14, 0.44, 0.95], [-0.16, 0.52, 0.52], [-0.2, 1, 0]]],
    R:{ S:[0.195, 0, 1.425], E:[0.28, 0.02, 1.16], W:[0.23, 0.26, 1.13], dir:[-0.2, 1, -0.15], palm:[0, -0.1, -1], curl:0.4 }, L:{ S:[-0.195, 0, 1.425], E:[-0.27, 0.05, 1.15], W:[-0.12, 0.24, 1.09], dir:[0.7, 0.7, 0], palm:[0, -0.2, -1], curl:0.35 } });
  M.push([box([0, -0.02, 0.62], [0.3, 0.27, 0.22], 0.02), 0], [box([0, -0.27, 0.98], [0.29, 0.05, 0.36], 0.04), 0.01], ...[-1, 1].flatMap(s => [[box([s * 0.3, 0.0, 1.05], [0.045, 0.28, 0.035], 0.02), 0.01], [box([s * 0.3, 0.24, 0.8], [0.035, 0.035, 0.25], 0.012), 0.01], [ell([s * 0.3, 0.29, 1.05], [0.05, 0.04, 0.045]), 0.01]]), ...m.map(o => o), [box([-0.04, 0.3, 1.055], [0.12, 0.085, 0.022], 0.006, [6, 0, 12]), 0.004]);
  for(const s of [-1, 1]) M.push(...range(4, i => [strand([[s * (0.17 + 0.012 * i), 0.09 - i * 0.03, 0.98, 0.025], [s * (0.2 + 0.012 * i), 0.24 - i * 0.05, 0.88, 0.03], [s * (0.2 + 0.015 * i), 0.27 - i * 0.05, 0.62 + 0.03 * i, 0.028]]), 0.025]));
  M.push([box([0, 0.12, 0.42], [0.36, 0.5, 0.035], 0.01), 0.004]); return { ops:M.map(([q, k, cut]) => [{ ...q, lo:q.plane ? q.lo : down(q.lo), hi:q.plane ? q.hi : down(q.hi), d:(x, y, zz) => q.d(x, y, zz - z) }, k, cut]), step:0.0075, tris:4000, care:m.care.map(([c, r, w]) => [down(c), r, w]), tall:1.36 }; };
// a portrait bust on its socle: 0.8 m
MODELS.bust = () => { const H = head([0, 0.02, 0.62], [-3, 0, 6], { hair:swept, beard:moustache, neck:[0, -0.01, 0.42], s:1.35 }), M = [[loft([[0.12, 0, 0.02, 0.1, 0.09], [0.18, 0, 0.01, 0.19, 0.125], [0.28, 0, 0, 0.262, 0.14], [0.37, 0, -0.012, 0.268, 0.112], [0.42, 0, -0.016, 0.17, 0.095], [0.47, 0, -0.018, 0.095, 0.085]], (a, t) => folds([7, 0.018, 1, 6])(a, t), 0.02), 0]];
  for(const s of [-1, 1]) M.push([feather([s * 0.03, 0.135, 0.2], [s * 0.115, 0.085, 0.43], [s * 0.45, 1, 0.25], 0.02, 0.075, 0.012), 0.004], [strand([[s * 0.012, 0.142, 0.17, 0.007], [s * 0.05, 0.13, 0.32, 0.008], [s * 0.07, 0.085, 0.45, 0.012]]), 0.006], [ell([s * 0.035, 0.1, 0.455], [0.04, 0.022, 0.022], [0, -s * 14, 0]), 0.005]);
  M.push([loft([[0, 0, 0, 0.13, 0.13], [0.035, 0, 0, 0.13, 0.13], [0.05, 0, 0, 0.09, 0.09], [0.1, 0, 0.01, 0.075, 0.075], [0.14, 0, 0.015, 0.1, 0.09]], null, 0.006), 0.01], ...H);
  return { ops:M, step:0.006, tris:2600, care:[[H.care[0], 0.24, 5]], tall:0.8 }; };

/* A four-legged beast from its landmarks: legs from shoulder or hip down through the joints, a barrel, neck and head. All [x, y, z, r]. */
const horse = ({ raise = 1, seed = 0 } = {}) => {
  const M = [[ell([0, 0.02, 1.22], [0.275, 0.62, 0.3]), 0], [ell([0, 0.5, 1.26], [0.23, 0.27, 0.31]), 0.12], [ell([0, -0.52, 1.3], [0.265, 0.32, 0.29]), 0.12], [ell([0, 0.36, 1.5], [0.1, 0.26, 0.12]), 0.1]];
  M.push([strand([[0, 0.55, 1.38, 0.23], [0, 0.78, 1.68, 0.165], [0, 0.88, 1.95, 0.125], [0, 0.95, 2.1, 0.1]]), 0.1]);                               // neck, arched
  M.push([strand([[0, 0.94, 2.12, 0.105], [0, 1.09, 2.03, 0.098], [0, 1.24, 1.84, 0.07], [0, 1.32, 1.7, 0.062]]), 0.05], [ell([0, 1.02, 1.98], [0.07, 0.11, 0.12]), 0.05], ...[-1, 1].flatMap(s => [[cone([s * 0.05, 0.9, 2.18], [s * 0.065, 0.91, 2.31], 0.032, 0.008), 0.012], [ell([s * 0.085, 1.09, 2.06], [0.018, 0.026, 0.02]), 0.01], [ell([s * 0.045, 1.345, 1.71], [0.015, 0.018, 0.022]), 0.008, 1]]), [cone([-0.05, 1.345, 1.665], [0.05, 1.345, 1.665], 0.008), 0.006, 1]);
  M.push(...range(11, (i, t) => { const y = mix(0.98, 0.5, t), z = mix(2.24, 1.66, t); return [strand([[0, y, z, 0.03], [0.06, y - 0.03, z - 0.06, 0.036], [0.13 + 0.02 * t, y - 0.02 + 0.03 * sin(i * 2), z - 0.2, 0.03], [0.14 + 0.05 * t, y - 0.05, z - 0.32 - 0.03 * (i % 2), 0.014]]), 0.012]; }));          // the mane, falling to one side
  const leg = pts => { M.push([strand(pts), 0.05]); const [x, y, z, r] = pts.at(-1), [px, py, pz] = pts.at(-2), d = norm(sub([x, y, z], [px, py, pz])); M.push([cone(add([x, y, z], mul(d, 0.0)), add([x, y, z], add(mul(d, 0.055), [0, 0.015, 0])), r * 1.05, r * 1.45), 0.012]); const k = pts[2]; M.push([ell(k.slice(0, 3), [0.066, 0.072, 0.075]), 0.03]); };
  leg([[-0.15, 0.55, 1.2, 0.15], [-0.15, 0.52, 0.92, 0.09], [-0.15, 0.55, 0.6, 0.058], [-0.15, 0.54, 0.24, 0.042], [-0.15, 0.6, 0.075, 0.044]]);                               // near fore, planted
  if(raise) leg([[0.15, 0.6, 1.2, 0.15], [0.16, 0.76, 1.02, 0.092], [0.16, 0.98, 0.92, 0.06], [0.16, 0.95, 0.66, 0.042], [0.16, 0.86, 0.55, 0.044]]); else leg([[0.15, 0.55, 1.2, 0.15], [0.15, 0.58, 0.92, 0.09], [0.15, 0.68, 0.6, 0.058], [0.15, 0.72, 0.24, 0.042], [0.15, 0.79, 0.075, 0.044]]);
  leg([[-0.16, -0.5, 1.2, 0.2], [-0.17, -0.42, 0.88, 0.12], [-0.17, -0.72, 0.6, 0.06], [-0.17, -0.68, 0.24, 0.045], [-0.17, -0.61, 0.075, 0.046]]); leg([[0.16, -0.5, 1.2, 0.2], [0.17, -0.3, 0.9, 0.12], [0.17, -0.5, 0.58, 0.06], [0.17, -0.4, 0.24, 0.045], [0.17, -0.32, 0.075, 0.046]]);
  M.push(...range(6, i => [strand([[0.012 * (i - 2.5), -0.82, 1.42, 0.03], [0.02 * (i - 2.5), -1.0, 1.36, 0.042], [0.03 * (i - 2.5), -1.1 - 0.02 * (i % 2), 0.98, 0.046], [0.035 * (i - 2.5), -1.06 - 0.04 * sin(i * 2), 0.6 + 0.04 * (i % 3), 0.02]]), 0.02]));
  M.push([wrap([0, 0.1, 1.24], [0, -0.32, 1.26], [[0, 0.302], [1, 0.302]], null, 1), 0.006], ...[-1, 1].flatMap(s => [[strand([[s * 0.06, 1.28, 1.76, 0.012], [s * 0.1, 1.0, 1.72, 0.01], [s * 0.1, 0.5, 1.78, 0.01], [s * 0.05, 0.22, 1.82, 0.01]]), 0.003]]), [strand([[-0.1, 0.99, 2.16, 0.012], [0, 1.08, 2.13, 0.012], [0.1, 0.99, 2.16, 0.012]]), 0.003]);
  M.care = [[0, 1.12, 1.95], 0.36, 2.2]; return M;
};
// a rider for it, his seat at z 1.5: the man above with his legs astride
const rider = (o = {}) => { const up = [0, -0.12, 0.62], m = man({ hem:0.8, boots:true, legs:[1, -1].map(s => [[s * 0.1, 0, 0.93], [s * 0.34, 0.24, 0.78], [s * 0.36, 0.12, 0.34], [s * 0.15, 1, 0.05]]), R:{ S:[0.195, 0, 1.425], E:[0.27, 0.03, 1.17], W:[0.1, 0.27, 1.13], dir:[-0.4, 1, 0], palm:[-0.5, 0, -1], curl:0.9 }, L:{ S:[-0.195, 0, 1.425], E:[-0.28, 0.0, 1.17], W:[-0.07, 0.29, 1.12], dir:[0.4, 1, 0], palm:[0.5, 0, -1], curl:0.9 }, ...o });
  const all = [...(o.cape ? cloak({ to:0.72, wide:0.3, deep:0.2, seed:1, open:0.02 }) : []), ...m]; return Object.assign(all.map(([q, k, cut]) => [q.plane ? q : { lo:add(q.lo, up), hi:add(q.hi, up), d:(x, y, z) => q.d(x, y - up[1], z - up[2]) }, k, cut]), { care:m.care.map(([c, r, w]) => [add(c, up), r, w]) }); };
const slab = (w, l, y = 0) => [box([0, y, -0.05], [w, l, 0.06], 0.015), 0.006];
const mounted = o => () => { const h = horse(), r = rider(o), C = r.findIndex(q => q[2]); return { ops:[...r, ...h, ...(o.sword ? sword([-0.3, 0.05, 1.5], [-0.42, -0.62, 1.05], 0.02) : []), slab(0.34, 1.0)], step:0.0125, tris:5500, care:[h.care, r.care[0]], tall:2.42 }; };
MODELS.rider = mounted({ epaulettes:true, sword:true, beard:moustache, seed:4, face:[-2, 0, 12] });
// Washington at Union Square (Henry Kirke Brown, 1856): his arm held out over the city
MODELS.washington = mounted({ epaulettes:true, sword:true, hair:tied, seed:4, face:[0, 0, -10], R:{ S:[0.2, 0.02, 1.43], E:[0.38, 0.22, 1.38], W:[0.47, 0.46, 1.42], dir:[0.25, 1, 0.05], palm:[0, 0.1, -1], curl:0.12 } });

/* Sherman at Grand Army Plaza (Augustus Saint-Gaudens, 1903): the general bareheaded, his cloak blown back, his horse led by a winged Victory with a palm. */
MODELS.sherman = () => {
  const h = horse(), r = rider({ cape:true, beard:bearded, face:[-2, 0, 0], seed:2 }), M = [...r, ...h], o = [0.62, 1.05, 0], g = gown({ seed:5, wide:0.27, deep:0.26 }), H = head([0, 0.06, 1.665], [4, 0, 0], { hair:waved(0.05), neck:[0, 0.02, 1.49], hat:f => range(9, (i, t) => { const a = mix(-0.2, PI + 0.2, t); return leaf(f.w(0.075 * cos(a), 0.06 * sin(a), 0.075), [0.3 * cos(a), 0.2, 1], [cos(a), sin(a), 0], 0.05, 0.016); }) });
  M.push(...range(5, i => [strand([[-0.12 + i * 0.06, -0.28, 2.05, 0.03], [-0.14 + i * 0.07, -0.58, 1.86, 0.045], [-0.2 + i * 0.09, -0.9, 1.72 + 0.04 * (i % 2), 0.045], [-0.24 + i * 0.1, -1.12, 1.6 + 0.05 * (i % 2), 0.02]]), 0.04]));
  const S = [0.175, 0.03, 1.43], E = [0.3, 0.17, 1.5], W = [0.32, 0.4, 1.62], S2 = [-0.175, 0.02, 1.42], E2 = [-0.26, 0.0, 1.16], W2 = [-0.23, 0.18, 1.08], a = hand(W, [0.1, 0.8, 0.5], [0, 0.3, -1], { curl:0.2, s:1 }), b = hand(W2, [0.2, 0.8, 0.3], [1, 0, 0], { curl:0.95, s:-1 });
  const v = [...g, ...bareArm(S, E, W), ...bareArm(S2, E2, W2), ...a, ...b, ...H, ...spray([[-0.22, 0.27, 0.95], [-0.24, 0.25, 1.4], [-0.3, 0.16, 1.8]], [0.6, 1, 0], 10, 0.15, 0.022),
    ...range(6, i => [strand([[-0.1 + i * 0.04, -0.1, 0.95, 0.02], [-0.14 + i * 0.06, -0.26, 0.6, 0.032], [-0.2 + i * 0.08, -0.46, 0.2 + 0.03 * (i % 2), 0.032]]), 0.03]),
    ...[-1, 1].flatMap(s => wing([[0.05, 1.36], [0.14, 1.6], [0.2, 1.82], [0.24, 1.95]], (p, u) => [s * p, -0.1 - 0.26 * p - 0.18 * (u - 1.3), u], [{ n:15, long:[0.5, 0.62], lie:[-86, -8], wide:0.062, thick:0.024 }, { n:11, long:[0.3, 0.36], lie:[-84, -4], wide:0.06, thick:0.042 }, { n:8, long:[0.14, 0.18], lie:[-80, 4], wide:0.055, thick:0.06 }]))];
  M.push(...v.map(([q, k, cut]) => [{ lo:add(q.lo, o), hi:add(q.hi, o), d:(x, y, z) => q.d(x - o[0], y - o[1], z) }, k, cut]), [box([0.2, 0.15, -0.05], [0.72, 1.3, 0.06], 0.02), 0.006]);
  return { ops:M, step:0.0125, tris:10000, care:[h.care, r.care[0], [add(H.care[0], o), 0.16, 6]], tall:2.42 };
};

// Balto (Frederick Roth, 1925): a husky standing on his rock, harness on, tongue out, tail over his back
MODELS.dog = () => {
  const M = [[ell([0, -0.02, 0.6], [0.135, 0.34, 0.165]), 0], [ell([0, 0.22, 0.62], [0.15, 0.17, 0.2]), 0.08], [ell([0, -0.27, 0.6], [0.13, 0.16, 0.16]), 0.08], [strand([[0, 0.28, 0.7, 0.145], [0, 0.4, 0.86, 0.11], [0, 0.45, 0.94, 0.09]]), 0.06]];
  M.push([ell([0, 0.49, 0.95], [0.092, 0.1, 0.088]), 0.03], [cone([0, 0.54, 0.93], [0, 0.69, 0.895], 0.055, 0.036), 0.03], [cone([0, 0.55, 0.885], [0, 0.66, 0.845], 0.034, 0.022), 0.006], [ell([0, 0.71, 0.91], [0.02, 0.016, 0.015]), 0.006], ...[-1, 1].flatMap(s => [[cone([s * 0.058, 0.45, 1.02], [s * 0.068, 0.45, 1.115], 0.034, 0.007), 0.012], [ell([s * 0.04, 0.565, 0.965], [0.012, 0.014, 0.01]), 0.008, 1]]));
  const leg = p => M.push([strand(p), 0.03], [cone(p.at(-1).slice(0, 3), add(p.at(-1).slice(0, 3), [0, 0.06, -0.005]), 0.036, 0.03), 0.015]);
  for(const s of [-1, 1]){ leg([[s * 0.09, 0.24, 0.58, 0.085], [s * 0.095, 0.22, 0.36, 0.05], [s * 0.095, 0.24, 0.05, 0.034]]); leg([[s * 0.09, -0.28, 0.58, 0.105], [s * 0.1, -0.22, 0.38, 0.06], [s * 0.1, -0.37, 0.22, 0.034], [s * 0.1, -0.33, 0.045, 0.032]]); }
  M.push([strand([[0, -0.4, 0.68, 0.05], [0, -0.5, 0.8, 0.066], [0.02, -0.46, 0.94, 0.07], [0.04, -0.33, 0.96, 0.05], [0.05, -0.25, 0.9, 0.02]]), 0.03], ...range(26, i => { const a = i * 2.4, y = 0.34 - (i % 7) * 0.075; return leaf([0.14 * cos(a), y, 0.62 + 0.16 * sin(a)], [0.1 * cos(a), -1, -0.2], [cos(a), 0, sin(a)], 0.07, 0.026, 0.012); }), [wrap([0, 0.33, 0.72], [0, 0.29, 0.69], [[0, 0.185], [1, 0.185]]), 0.004], [wrap([0, 0.02, 0.61], [0, -0.02, 0.61], [[0, 0.178], [1, 0.178]]), 0.004]);
  M.push([ell([0, 0, -0.09], [0.36, 0.56, 0.12]), 0.01], ...range(8, i => [ell([0.24 * cos(i * 0.8), 0.4 * sin(i * 0.8), -0.09], [0.14, 0.17, 0.095], [12 * sin(i * 3), 14 * cos(i), i * 35]), 0.02]), [beyond([0, 0, -1], 0.16), 0, 1]);
  return { ops:M, step:0.008, tris:3200, care:[[[0, 0.53, 0.94], 0.2, 4]], tall:1.12 };
};
// a bear on his haunches (Paul Manship's group at 79th Street, and the zoo's)
MODELS.bear = () => {
  const M = [[ell([0, -0.08, 0.34], [0.32, 0.33, 0.33]), 0], [ell([0, -0.02, 0.7], [0.26, 0.24, 0.3]), 0.12], [ell([0, 0.08, 1.04], [0.165, 0.17, 0.155]), 0.09], [cone([0, 0.19, 1.02], [0, 0.32, 0.985], 0.078, 0.052), 0.03], [ell([0, 0.375, 1.0], [0.03, 0.02, 0.022]), 0.008], [cone([-0.03, 0.35, 0.955], [0.03, 0.35, 0.955], 0.006), 0.006, 1]];
  for(const s of [-1, 1]) M.push([ell([s * 0.115, 0.06, 1.17], [0.05, 0.03, 0.05]), 0.015], [ell([s * 0.115, 0.088, 1.17], [0.028, 0.014, 0.028]), 0.008, 1], [ell([s * 0.062, 0.23, 1.07], [0.015, 0.016, 0.014]), 0.01, 1], [strand([[s * 0.2, 0.04, 0.82, 0.12], [s * 0.26, 0.15, 0.6, 0.085], [s * 0.2, 0.28, 0.45, 0.07]]), 0.05], [ell([s * 0.19, 0.31, 0.42], [0.07, 0.07, 0.055]), 0.02], [ell([s * 0.24, 0.12, 0.2], [0.15, 0.24, 0.17]), 0.06], [cone([s * 0.24, 0.3, 0.09], [s * 0.27, 0.43, 0.12], 0.085, 0.07), 0.03], ...[-1, 0, 1].flatMap(c => [[cone([s * 0.27 + c * 0.04, 0.46, 0.15], [s * 0.27 + c * 0.045, 0.52, 0.12], 0.018, 0.006), 0.008]]));
  M.push([box([0, 0.05, -0.02], [0.4, 0.5, 0.035], 0.02), 0.01]); return { ops:M, step:0.01, tris:2200, care:[[[0, 0.2, 1.05], 0.24, 3]], tall:1.24 };
};

/* --------------------------------------------------------------- PACKING
   Gzipped: a 4-byte length, a JSON index { name: { v, t, scale, from: [x, y, z] } }, then each model's vertices in order:
   x, y, z as int16 steps of `scale` from `from`, each less the one before; normals the same way as int8; tone as uint8; and
   its triangles as uint16, each counted back from the newest vertex yet seen. Neighbours come together, so it all packs small. */
function pack(name){
  const t0 = performance.now(), m = MODELS[name](), { pos, nor, tone, idx } = mesh(m.ops, m), v = tone.length, from = [0, 1, 2].map(i => { let a = Infinity; for(let j = i; j < pos.length; j += 3) a = min(a, pos[j]); return a; });
  let far = 0; for(let j = 0; j < pos.length; j++) far = max(far, pos[j] - from[j % 3]); const scale = far / 4095;
  const P = Buffer.alloc(v * 6), N = Buffer.alloc(v * 3), T = Buffer.alloc(v), I = Buffer.alloc(idx.length * 2), was = [0, 0, 0], wasN = [0, 0, 0];
  for(const axis of [0, 1, 2]) for(let j = 0; j < v; j++){
    const q = Math.round((pos[j * 3 + axis] - from[axis]) / scale), n = Math.round(nor[j * 3 + axis] * 127); P.writeInt16LE(q - was[axis], (axis * v + j) * 2); was[axis] = q; N.writeUInt8((n - wasN[axis]) & 255, axis * v + j); wasN[axis] = n; }
  tone.forEach((x, j) => T.writeUInt8(Math.round(x * 255), j));
  let high = 0; idx.forEach((i, j) => { I.writeUInt16LE(high - i, j * 2); if(i === high) high++; });
  console.log(`${name}: ${idx.length / 3} triangles, ${v} vertices, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
  return [{ v, t:idx.length / 3, tall:m.tall ?? 1.8, scale:+scale.toPrecision(6), from:from.map(x => +x.toFixed(4)) }, Buffer.concat([P, N, T, I])];
}
if(!isMainThread){ parentPort.on('message', name => name ? parentPort.postMessage([name, ...pack(name)]) : process.exit()); parentPort.postMessage([]); }
else {
  const FILE = new URL('../statues.bin', import.meta.url), only = process.argv.slice(2), done = {};
  if(only.length && existsSync(FILE)){ const b = gunzipSync(readFileSync(FILE)), n = b.readUInt32LE(0), index = JSON.parse(b.subarray(4, 4 + n)); let o = 4 + n; for(const [k, m] of Object.entries(index)){ const size = m.v * 10 + m.t * 6; done[k] = [m, b.subarray(o, o + size)]; o += size; } }
  const todo = Object.keys(MODELS).filter(k => !only.length || only.includes(k) || !done[k]);
  await Promise.all(range(min(todo.length, max(availableParallelism() - 3, 1)), () => new Promise((end, fail) => {       // a few at a time, each on its own core
    const w = new Worker(new URL(import.meta.url)).on('error', fail).on('exit', end);
    w.on('message', ([name, m, bytes]) => { if(name) done[name] = [m, Buffer.from(bytes)]; w.postMessage(todo.shift()); }); })));
  const all = Object.keys(MODELS), head4 = Buffer.alloc(4), json = Buffer.from(JSON.stringify(Object.fromEntries(all.map(k => [k, done[k][0]])))); head4.writeUInt32LE(json.length);
  const out = gzipSync(Buffer.concat([head4, json, ...all.map(k => done[k][1])]), { level:9 });
  writeFileSync(FILE, out); console.log(`statues.bin: ${all.length} models, ${(out.length / 1024).toFixed(0)} KB`);
}
