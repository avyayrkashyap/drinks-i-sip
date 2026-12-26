/* Clay: a small kit for sculpting in code. A model is a list of soft solids (cones, ellipsoids, lofts, feathers)
   pressed together or cut away, each blending into the last over a given width; mesh() turns it into triangles.

   Metres, z up, the figure facing +y with its right hand toward +x. A shape is { d(x, y, z) -> distance, lo, hi }
   with its bounding box; a model is a list of [shape, blend, cut]. No dependencies: scripts/sculpt.mjs uses it. */

const { abs, min, max, sin, cos, PI, sqrt, hypot, atan2 } = Math;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => mul(a, 1 / (hypot(...a) || 1)), lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => min(max(x, a), b), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* --------------------------------------------------------------- SHAPES */
const boxOf = (pts, r) => ({ lo:[0, 1, 2].map(i => min(...pts.map(p => p[i])) - r), hi:[0, 1, 2].map(i => max(...pts.map(p => p[i])) + r) });
// degrees about x (nod), y (roll), then z (turn), as three column vectors
export function turn(r = [0, 0, 0]){
  if(Array.isArray(r[0])) return r;                       // a matrix already
  const [rx, ry, rz] = r;
  const [a, b, c] = [rx, ry, rz].map(v => v * PI / 180), [sa, ca, sb, cb, sc, cc] = [sin(a), cos(a), sin(b), cos(b), sin(c), cos(c)];
  return [[cc * cb, sc * cb, -sb], [cc * sb * sa - sc * ca, sc * sb * sa + cc * ca, cb * sa], [cc * sb * ca + sc * sa, sc * sb * ca - cc * sa, cb * ca]];
}
export const apply = (R, p) => add(add(mul(R[0], p[0]), mul(R[1], p[1])), mul(R[2], p[2]));

// a cone with round ends: radius ra at a, rb at b
export function cone(a, b, ra, rb = ra){
  const [ax, ay, az] = a, [bx, by, bz] = sub(b, a), l2 = bx * bx + by * by + bz * bz || 1e-9, rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
  return { ...boxOf([a, b], max(ra, rb)), d(x, y, z){
    const px = x - ax, py = y - ay, pz = z - az, Y = px * bx + py * by + pz * bz, Z = Y - l2;
    const ux = px * l2 - bx * Y, uy = py * l2 - by * Y, uz = pz * l2 - bz * Y, x2 = ux * ux + uy * uy + uz * uz, y2 = Y * Y * l2, z2 = Z * Z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if(Math.sign(Z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - rb;
    if(Math.sign(Y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - ra;
    return (sqrt(x2 * a2 * il2) + Y * rr) * il2 - ra;
  } };
}
export function ell(c, [rx, ry, rz], rot){
  const R = turn(rot), r = max(rx, ry, rz), [cx, cy, cz] = c, [[a, b, e], [f, g, h], [i, j, k]] = R;
  return { ...boxOf([c], r), d(x, y, z){
    x -= cx; y -= cy; z -= cz;
    const u = x * a + y * b + z * e, v = x * f + y * g + z * h, w = x * i + y * j + z * k;
    const k0 = hypot(u / rx, v / ry, w / rz), k1 = hypot(u / (rx * rx), v / (ry * ry), w / (rz * rz));
    return k1 < 1e-9 ? -min(rx, ry, rz) : k0 * (k0 - 1) / k1;
  } };
}
export function box(c, [hx, hy, hz], round = 0.01, rot){
  const [[a, b, e], [f, g, h], [i, j, k]] = turn(rot), [cx, cy, cz] = c;
  return { ...boxOf([c], hypot(hx, hy, hz)), d(x, y, z){
    x -= cx; y -= cy; z -= cz;
    const u = abs(x * a + y * b + z * e) - hx + round, v = abs(x * f + y * g + z * h) - hy + round, w = abs(x * i + y * j + z * k) - hz + round;
    return hypot(max(u, 0), max(v, 0), max(w, 0)) + min(max(u, v, w), 0) - round;
  } };
}
// a smooth curve through [x, y, z, r] points, as a chain of cones
export function strand(pts, steps = 4){
  const at = (i, t) => { const p = j => pts[clamp(j, 0, pts.length - 1)], [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
    return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)); };
  const P = []; for(let i = 0; i < pts.length - 1; i++) for(let s = 0; s < steps; s++) P.push(at(i, s / steps));
  P.push(pts.at(-1));
  return any(P.slice(1).map((p, i) => cone(P[i].slice(0, 3), p.slice(0, 3), max(P[i][3], 0.002), max(p[3], 0.002))));
}
// several shapes as one
export function any(list){
  const n = list.length;
  return { lo:[0, 1, 2].map(i => min(...list.map(s => s.lo[i]))), hi:[0, 1, 2].map(i => max(...list.map(s => s.hi[i]))),
    d(x, y, z){ let d = 1e9; for(let i = 0; i < n; i++){ const s = list[i], l = s.lo, h = s.hi;
      const far = max(l[0] - x, x - h[0], l[1] - y, y - h[1], l[2] - z, z - h[2]); if(far < d){ const e = s.d(x, y, z); if(e < d) d = e; } } return d; } };
}

/* Cloth hangs in round ridges parted by sharp valleys: hang(angle) is one such ridge a turn, -0.64 in the valley to 0.36 on
   the crest. folds([n, size, phase, drift], ...) sums sets of n ridges round a form, drifting sideways as they fall. */
export const hang = u => abs(sin(u / 2)) - 0.64;
export const folds = (...sets) => (a, t) => { let f = 0; for(const [n, size, phase = 0, drift = 0, from = 0, to = 0] of sets) f += (to ? size * smooth(from, to, t) : size) * hang(a * n + phase + drift * t); return f; };

/* A solid lofted through elliptical sections from the bottom up: [z, x, y, rx, ry]. fold(angle, t) swells or sinks its
   surface in metres (angle from the figure's right round to its front, t from 0 at the bottom); hem(angle) lifts its lower edge. */
export function loft(rows, fold, soft = 0.02, hem){
  const n = 96, z0 = rows[0][0], z1 = rows.at(-1)[0], T = [];
  for(let i = 0; i <= n; i++){
    const z = mix(z0, z1, i / n); let j = 0; while(j < rows.length - 2 && z > rows[j + 1][0]) j++;
    const p = k => rows[clamp(k, 0, rows.length - 1)], a = p(j - 1), b = p(j), c = p(j + 1), d = p(j + 2), h = c[0] - b[0], t = (z - b[0]) / h;
    T.push([1, 2, 3, 4].map(k => {                                                      // cubic, with slopes that respect uneven spacing
      const m0 = j ? (c[k] - a[k]) / (c[0] - a[0]) : (c[k] - b[k]) / h, m1 = j < rows.length - 2 ? (d[k] - b[k]) / (d[0] - b[0]) : (c[k] - b[k]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * h * m0 + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * h * m1; }));
  }
  const pad = 0.06, X = T.map(r => [r[0] - r[2], r[0] + r[2]]).flat(), Y = T.map(r => [r[1] - r[3], r[1] + r[3]]).flat();
  return { lo:[min(...X) - pad, min(...Y) - pad, z0], hi:[max(...X) + pad, max(...Y) + pad, z1], d(x, y, z){
    const t = clamp((z - z0) / (z1 - z0)), f = t * n, i = min(f | 0, n - 1), u = f - i, A = T[i], B = T[i + 1];
    const cx = mix(A[0], B[0], u), cy = mix(A[1], B[1], u), rx = max(mix(A[2], B[2], u), 0.002), ry = max(mix(A[3], B[3], u), 0.002);
    const px = x - cx, py = y - cy, k0 = hypot(px / rx, py / ry), k1 = hypot(px / (rx * rx), py / (ry * ry));
    let side = k1 < 1e-9 ? -min(rx, ry) : k0 * (k0 - 1) / k1;
    if(fold && side < 0.15 && side > -0.15) side = (side - fold(atan2(py / ry, px / rx), t)) * 0.8;
    return smax(side, max(z0 + (hem && t < 0.4 ? hem(atan2(py / ry, px / rx)) : 0) - z, z - z1), soft);
  } };
}
/* A sleeve, a trouser leg or a rolled cloth: like a loft, along the line from a to b. radii: [[t, r], ...]; fold(angle, t). */
export function wrap(a, b, radii, fold, flat = 1, across = [0, 0, 1]){
  const D = sub(b, a), L = hypot(...D), w = mul(D, 1 / L), u = norm(cross(w, abs(dot(w, across)) > 0.95 ? [0, 1, 0] : across)), v = cross(w, u), R = max(...radii.map(r => r[1])) + 0.05;
  const rad = t => { let j = 0; while(j < radii.length - 2 && t > radii[j + 1][0]) j++; const [t0, r0] = radii[j], [t1, r1] = radii[j + 1]; return mix(r0, r1, smooth(0, 1, (t - t0) / (t1 - t0))); };
  return { ...boxOf([a, b], R), d(x, y, z){
    x -= a[0]; y -= a[1]; z -= a[2];
    const l = x * w[0] + y * w[1] + z * w[2], p = x * u[0] + y * u[1] + z * u[2], q = (x * v[0] + y * v[1] + z * v[2]) / flat, t = clamp(l / L);
    let side = hypot(p, q) - rad(t); if(fold && abs(side) < 0.12) side = (side - fold(atan2(q, p), t)) * 0.8;
    return smax(side * min(flat, 1), max(-l, l - L), 0.012);
  } };
}
// a feather lying from a to b, w0 wide at the quill and w1 near its round tip, humped along its spine; n: the way it faces
export function feather(a, b, n, w0, w1, thick = 0.012){
  const D = sub(b, a), L = hypot(...D), t = mul(D, 1 / L), s = norm(cross(n, t)), m = cross(t, s), k = (w1 - w0) / L;
  return { ...boxOf([a, b], max(w0, w1) + thick), d(x, y, z){
    x -= a[0]; y -= a[1]; z -= a[2];
    const l = x * t[0] + y * t[1] + z * t[2], q = abs(x * s[0] + y * s[1] + z * s[2]), h = x * m[0] + y * m[1] + z * m[2];
    const lc = clamp(l, 0, L - w1), w = w0 + k * lc, side = hypot(l - lc, q) - w, e = clamp(q / w);
    return smax(side, abs(h) - thick * (1.25 - e * e), 0.004);
  } };
}
// keep only what's on one side of a plane: cut(shape) with everything where dot(p, n) > at
export const beyond = (n, at) => ({ lo:[-9, -9, -9], hi:[9, 9, 9], plane:true, d:(x, y, z) => at - (x * n[0] + y * n[1] + z * n[2]) });

export const smin = (a, b, k) => { if(k <= 0) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k / 4; };
export const smax = (a, b, k) => -smin(-a, -b, k);

/* --------------------------------------------------------------- FROM CLAY TO TRIANGLES */
// a model's distance, from only those of its ops that reach within `reach` of a box
function evaluate(ops, x, y, z){
  let d = 1e3;
  for(let i = 0; i < ops.length; i++){ const o = ops[i], e = o[0].d(x, y, z); d = o[2] ? smax(d, -e, o[1]) : smin(d, e, o[1]); }
  return d;
}
const near = (ops, lo, hi, reach) => ops.filter(([s]) => s.plane || [0, 1, 2].every(i => s.lo[i] - reach < hi[i] && s.hi[i] + reach > lo[i]));

/* mesh(ops, { step, tris, care }): step: metres between samples; tris: how many triangles to keep; care: [[centre, radius, weight], ...],
   parts (faces, hands) to keep finer than their size deserves. Returns { pos, nor, tone, idx }: tone is 0-1, dark in the hollows. */
export function mesh(ops, { step = 0.01, tris = 4000, care = [] }){
  const solid = ops.filter(o => !o[2] && !o[0].plane), lo = [0, 1, 2].map(i => min(...solid.map(o => o[0].lo[i])) - 2 * step), hi = [0, 1, 2].map(i => max(...solid.map(o => o[0].hi[i])) + 2 * step);
  const B = 8, n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / step / B) * B + 1), [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz).fill(1), half = B * step * 0.87;
  for(let k = 0; k < nz; k += B) for(let j = 0; j < ny; j += B) for(let i = 0; i < nx; i += B){
    const b0 = [lo[0] + i * step, lo[1] + j * step, lo[2] + k * step], b1 = b0.map(v => v + B * step), some = near(ops, b0, b1, 0.07);
    if(!some.some(o => !o[2])) continue;
    const mid = evaluate(some, (b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2, (b0[2] + b1[2]) / 2), skip = abs(mid) > half * 2;
    for(let c = k; c < min(k + B, nz); c++) for(let b = j; b < min(j + B, ny); b++) for(let a = i; a < min(i + B, nx); a++)
      F[(c * ny + b) * nx + a] = skip ? mid : evaluate(some, lo[0] + a * step, lo[1] + b * step, lo[2] + c * step);
  }
  // surface nets: one vertex a cell the surface crosses, a square across each edge it crosses
  const id = new Int32Array(F.length).fill(-1), P = [], Q = [], O = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for(let k = 0; k < nz - 1; k++) for(let j = 0; j < ny - 1; j++) for(let i = 0; i < nx - 1; i++){
    const o = (k * ny + j) * nx + i; let m = 0; for(let c = 0; c < 8; c++) if(F[o + O[c]] < 0) m |= 1 << c;
    if(m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, c = 0;
    for(const [a, b] of E){ const fa = F[o + O[a]], fb = F[o + O[b]]; if(fa < 0 === fb < 0) continue; const t = fa / (fa - fb);
      x += mix(a & 1, b & 1, t); y += mix(a >> 1 & 1, b >> 1 & 1, t); z += mix(a >> 2, b >> 2, t); c++; }
    id[o] = P.length / 3; P.push(lo[0] + (i + x / c) * step, lo[1] + (j + y / c) * step, lo[2] + (k + z / c) * step);
  }
  const stride = [1, nx, nx * ny];
  for(let k = 1; k < nz - 1; k++) for(let j = 1; j < ny - 1; j++) for(let i = 1; i < nx - 1; i++){
    const o = (k * ny + j) * nx + i;
    for(let a = 0; a < 3; a++){ const s = F[o] < 0; if(s === F[o + stride[a]] < 0) continue; const u = stride[(a + 1) % 3], v = stride[(a + 2) % 3], q = [id[o - u - v], id[o - v], id[o], id[o - u]];
      if(q.includes(-1)) continue; s ? Q.push(q[0], q[1], q[2], q[0], q[2], q[3]) : Q.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  }
  const [pos, idx] = simplify(biggest(P, Q), tris, care), N = pos.length / 3, nor = new Float32Array(N * 3), tone = new Float32Array(N), size = hi[2] - lo[2];
  const flat = new Float32Array(N * 3); for(let t = 0; t < idx.length; t += 3){ const c = [idx[t], idx[t + 1], idx[t + 2]], w = c.map(i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]), m = cross(sub(w[1], w[0]), sub(w[2], w[0])); for(const i of c) for(let a = 0; a < 3; a++) flat[i * 3 + a] += m[a]; }
  for(let v = 0; v < N; v++){
    let [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]; const R = 0.16, some = near(ops, [x - R, y - R, z - R], [x + R, y + R, z + R], 0.02), h = step * 0.6, f = (a, b, c) => evaluate(some, a, b, c);
    const g = norm([f(x + h, y, z) - f(x - h, y, z), f(x, y + h, z) - f(x, y - h, z), f(x, y, z + h) - f(x, y, z - h)]);
    const m = norm([flat[v * 3], flat[v * 3 + 1], flat[v * 3 + 2]]), agree = dot(g, m);
    if(agree > 0.6){ const off = clamp(f(x, y, z), -step, step) * 0.6; x -= g[0] * off; y -= g[1] * off; z -= g[2] * off; pos.set([x, y, z], v * 3); }
    nor.set(agree > 0.6 ? g : norm(add(mul(m, 0.8), mul(g, 0.2))), v * 3);
    let dark = 0; for(const [r, w] of [[0.012, 0.5], [0.03, 0.5], [0.07, 0.45], [0.14, 0.35]]) dark += w * clamp(1 - f(x + g[0] * r, y + g[1] * r, z + g[2] * r) / r);
    tone[v] = clamp(1.06 - dark * 0.95);
  }
  return { pos, nor, tone, idx, size };
}

// drops crumbs: keeps every piece with at least a fiftieth of the triangles of the largest
function biggest(P, Q){
  const up = Int32Array.from({ length:P.length / 3 }, (_, i) => i), root = i => { while(up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for(let t = 0; t < Q.length; t += 3){ const a = root(Q[t]); up[root(Q[t + 1])] = a; up[root(Q[t + 2])] = a; }
  const count = new Map(); for(let t = 0; t < Q.length; t += 3){ const r = root(Q[t]); count.set(r, (count.get(r) || 0) + 1); }
  const least = max(...count.values()) / 50, keep = []; for(let t = 0; t < Q.length; t += 3) if(count.get(root(Q[t])) >= least) keep.push(Q[t], Q[t + 1], Q[t + 2]);
  return [P, keep];
}

/* Garland and Heckbert's quadric simplification: collapse, cheapest first, the edge whose merged vertex strays least from
   the planes of the faces it replaces, unless that would flip one. */
function simplify([P, Q], target, care){
  const nv = P.length / 3, pos = Float64Array.from(P), T = Int32Array.from(Q), nt = T.length / 3, dead = new Uint8Array(nt), A = new Float64Array(nv * 10), faces = Array.from({ length:nv }, () => []), age = new Int32Array(nv), gone = new Uint8Array(nv);
  const p = i => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
  const weight = c => care.reduce((w, [m, r, k]) => max(w, 1 + (k - 1) * (1 - smooth(r * 0.8, r * 1.2, hypot(...sub(c, m))))), 1);
  for(let t = 0; t < nt; t++){
    const [a, b, c] = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], pa = p(a), n = cross(sub(p(b), pa), sub(p(c), pa)), area = hypot(...n);
    faces[a].push(t); faces[b].push(t); faces[c].push(t); if(area < 1e-14) continue;
    const [x, y, z] = mul(n, 1 / area), d = -(x * pa[0] + y * pa[1] + z * pa[2]), w = area * weight(pa) ** 2, q = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
    for(const v of [a, b, c]) for(let i = 0; i < 10; i++) A[v * 10 + i] += q[i] * w;
  }
  const cost = (q, x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9], q = new Float64Array(10);
  function best(a, b){
    for(let i = 0; i < 10; i++) q[i] = A[a * 10 + i] + A[b * 10 + i];
    const pa = p(a), pb = p(b), m = lerp(pa, pb, 0.5), tryAt = [m, pa, pb];
    const c00 = q[4] * q[7] - q[5] * q[5], c01 = q[2] * q[5] - q[1] * q[7], c02 = q[1] * q[5] - q[2] * q[4], det = q[0] * c00 + q[1] * c01 + q[2] * c02, tr = q[0] + q[4] + q[7];
    if(det > 1e-4 * tr * tr * tr){
      const c11 = q[0] * q[7] - q[2] * q[2], c12 = q[1] * q[2] - q[0] * q[5], c22 = q[0] * q[4] - q[1] * q[1];
      const o = [-(c00 * q[3] + c01 * q[6] + c02 * q[8]) / det, -(c01 * q[3] + c11 * q[6] + c12 * q[8]) / det, -(c02 * q[3] + c12 * q[6] + c22 * q[8]) / det];
      if(hypot(...sub(o, m)) < 2 * hypot(...sub(pa, pb))) tryAt.unshift(o);
    }
    let at = null, least = Infinity; for(const t of tryAt){ const e = cost(q, ...t); if(e < least){ least = e; at = t; } }
    return [least + 1e-9 * dot(sub(pa, pb), sub(pa, pb)), at];                        // on the flat, the shortest first
  }
  const H = [], push = e => { let i = H.push(e) - 1; while(i){ const u = (i - 1) >> 1; if(H[u][0] <= e[0]) break; H[i] = H[u]; i = u; } H[i] = e; };
  const pop = () => { const top = H[0], e = H.pop(); if(H.length){ let i = 0; for(;;){ let c = 2 * i + 1; if(c >= H.length) break; if(c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if(H[c][0] >= e[0]) break; H[i] = H[c]; i = c; } H[i] = e; } return top; };
  const queue = (a, b) => { const [e, at] = best(a, b); push([e, a, b, age[a], age[b], at]); };
  for(let t = 0; t < nt; t++) for(let j = 0; j < 3; j++){ const a = T[t * 3 + j], b = T[t * 3 + (j + 1) % 3]; if(a < b) queue(a, b); }
  let left = nt;
  while(left > target && H.length){
    const [, a, b, ta, tb, at] = pop(); if(gone[a] || gone[b] || age[a] !== ta || age[b] !== tb) continue;
    const flips = v => faces[v].some(t => { if(dead[t]) return false; const c = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]]; if(c.includes(a) && c.includes(b)) return false;
      const w = c.map(p), was = cross(sub(w[1], w[0]), sub(w[2], w[0])), i = c.indexOf(v); w[i] = at; const is = cross(sub(w[1], w[0]), sub(w[2], w[0])); return dot(was, is) < 0.25 * hypot(...was) * hypot(...is) || hypot(...is) < 1e-13; });
    const ring = v => new Set(faces[v].filter(t => !dead[t]).flatMap(t => [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]])), ra = ring(a), rb = ring(b);
    if([...ra].filter(v => rb.has(v)).length > 4 || flips(a) || flips(b)) continue;                 // a, b and the two across from them: any more would pinch
    for(const t of faces[b]){ if(dead[t]) continue; const i = [0, 1, 2].find(j => T[t * 3 + j] === b); if([0, 1, 2].some(j => T[t * 3 + j] === a)){ dead[t] = 1; left--; } else { T[t * 3 + i] = a; faces[a].push(t); } }
    faces[a] = faces[a].filter(t => !dead[t]); gone[b] = 1; age[a]++; pos.set(at, a * 3); for(let i = 0; i < 10; i++) A[a * 10 + i] += A[b * 10 + i];
    const seen = new Set(); for(const t of faces[a]) for(let j = 0; j < 3; j++){ const v = T[t * 3 + j]; if(v !== a && !seen.has(v)){ seen.add(v); queue(min(a, v), max(a, v)); } }
  }
  // number what's left in the order the triangles use it, so neighbours sit together in the file
  const map = new Int32Array(nv).fill(-1), out = [], idx = [];
  const todo = [], done = Uint8Array.from(dead); for(let s = 0; s < nt; s++){ if(done[s]) continue; todo.push(s); done[s] = 1;
    while(todo.length){ const t = todo.shift(); for(let j = 0; j < 3; j++){ const v = T[t * 3 + j]; if(map[v] < 0){ map[v] = out.length / 3; out.push(...p(v)); } idx.push(map[v]); for(const u of faces[v]) if(!done[u]){ done[u] = 1; todo.push(u); } } } }
  return [Float32Array.from(out), idx];
}
