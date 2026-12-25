/* The homepage (index.html). Manhattan lies across the screen, the Bronx on the left and the
   Battery on the right, and every cup hangs in one evenly spaced row across the sky, in the
   order their places come along the island.

   One number drives the page: u, the row's position counted in cups (u = 4 puts the fifth cup
   in the middle). Dragging or scrolling moves u, letting go settles it on a whole cup, and the
   camera follows u along the island at a fixed zoom. Once the row is still, the chosen cup sits
   big in the middle, the map tilts down onto its place and a line drops to the building.

   The cups draw on their own canvas over the map (cup.js), so towers never hide them and the
   glass can be real glass; holding one lifts it off the row and the screen becomes the camera
   (hold.js). The city is city-map.js. */
import * as THREE from 'three';
import { cityMap, MANHATTAN } from './city-map.js';
import { buildCup, VESSELS, DEFAULT_CUP, DEFAULT_LIQUID, MATERIALS, setLiquid, makeLiquid, studio, sloshCup, innerRadiusAt } from './cup.js';
import { holdCup } from './hold.js';
import { loadLandmarks } from './landmarks/index.js';
import { clock, now } from './daylight.js';

const $ = id => document.getElementById(id);
const PHONE = matchMedia('(max-width:640px) and (orientation:portrait)');   // the layout
// The cups and the line draw at no more than 2x, on a phone as on a desktop (a 3x screen at full
// resolution costs more graphics memory than iOS lets a tab keep).
const DPR = Math.min(devicePixelRatio, 2);
const LINE_DPR = Math.min(devicePixelRatio, 2);
const cfgOf = p => ({ ...DEFAULT_CUP, ...DEFAULT_LIQUID, ...(p.cup || {}) });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

/* ── a line down the middle of the island ──────────────────────────── */
const SPINE = [[-73.918,40.872],[-73.937,40.845],[-73.945,40.823],[-73.949,40.808],[-73.958,40.797],
  [-73.968,40.783],[-73.976,40.766],[-73.983,40.753],[-73.990,40.741],[-73.996,40.732],[-74.001,40.724],
  [-74.005,40.717],[-74.009,40.709],[-74.014,40.703]];
const KX = 84330, KY = 111030, LNG0 = -73.97, LAT0 = 40.78;      // metres per degree, here
const toM = ([lng, lat]) => [(lng - LNG0) * KX, (lat - LAT0) * KY];
const toLL = (x, y) => [x / KX + LNG0, y / KY + LAT0];
const SP = SPINE.map(toM), SS = [0];
for(let k = 1; k < SP.length; k++) SS.push(SS[k - 1] + Math.hypot(SP[k][0] - SP[k - 1][0], SP[k][1] - SP[k - 1][1]));
function along(s){                          // the point s metres down the line
  s = clamp(s, 0, SS.at(-1));
  let k = 1;
  while(k < SS.length - 1 && SS[k] < s) k++;
  const f = (s - SS[k - 1]) / (SS[k] - SS[k - 1]);
  return [SP[k - 1][0] + (SP[k][0] - SP[k - 1][0]) * f, SP[k - 1][1] + (SP[k][1] - SP[k - 1][1]) * f];
}
function onSpine([x, y]){                   // how far down the line, and how far east (+) or west of it
  let best = { s:0, off:Infinity };
  for(let k = 1; k < SP.length; k++){
    const [ax, ay] = SP[k - 1], dx = SP[k][0] - ax, dy = SP[k][1] - ay, l2 = dx * dx + dy * dy;
    const f = clamp(((x - ax) * dx + (y - ay) * dy) / l2, 0, 1);
    const d = Math.hypot(x - ax - dx * f, y - ay - dy * f);
    if(d < Math.abs(best.off)) best = { s:SS[k - 1] + Math.sqrt(l2) * f, off:d * (Math.sign(dx * (y - ay) - dy * (x - ax)) || 1) };
  }
  return best;
}

/* ── the places, left to right ─────────────────────────────────────── */
const cups = PLACES.map(p => ({ p, h:(VESSELS[cfgOf(p).vessel] || VESSELS['Paper cup']).h, ...onSpine(toM([p.lng, p.lat])),
  sx:0, sy:0, size:0, hov:0, x:0, y:0, ground:null }))
  .filter(c => Math.abs(c.off) < 2200)      // Manhattan only: further than this from the island's middle is across a river
  .sort((a, b) => a.s - b.s);
cups.forEach((c, k) => c.k = k);
const N = cups.length, last = N - 1;

/* the row, in CSS px: its height on screen, the spacing, and a cup's size at rest and in the middle */
const ROW = () => PHONE.matches ? { y:.155, gap:74, small:44, big:96 } : { y:.17, gap:112, small:60, big:132 };

const MIDTOWN = onSpine(toM([-73.985, 40.757])).s;                 // start on the cup nearest Midtown
let u = cups.reduce((b, c) => Math.abs(c.s - MIDTOWN) < Math.abs(cups[b].s - MIDTOWN) ? c.k : b, 0);
let goal = u, dragging = false, wheelAt = 0, tilt = 0, rot = 0, hover = -1, dealt = -1, held = null;

/* Where the camera is for row position u: between two cups it glides between their places
   (eased, so it rests on each), square across the island at one zoom; tilt 0 looks across
   the skyline, 1 down onto the place. Settled on a cup, rot turns it from square-on round to
   that place's own best angle (see bestView). */
const ZOOM = () => PHONE.matches ? 14.5 : 15.1;
const across = s => { const [x1, y1] = along(s + 300), [x0, y0] = along(s - 300); return Math.atan2(x1 - x0, y1 - y0) * 180 / Math.PI - 90; };
const turnTo = (a, b, t) => a + ((b - a + 540) % 360 - 180) * t;      // the short way round
function viewAt(u, tilt, rot = 0){
  const k = clamp(Math.floor(u), 0, Math.max(N - 2, 0)), f = smooth(u - k), A = cups[k], B = cups[Math.min(k + 1, last)];
  const s = A.s + (B.s - A.s) * f, off = A.off + (B.off - A.off) * f;
  const [x, y] = along(s), [x1, y1] = along(s + 300), [x0, y0] = along(s - 300);
  const tx = x1 - x0, ty = y1 - y0, tl = Math.hypot(tx, ty) || 1;
  const best = cups[Math.round(u)].view || { bearing:across(s), pitch:48, zoom:ZOOM() };
  return { center:toLL(x - ty / tl * off, y + tx / tl * off), zoom:ZOOM() + (best.zoom - ZOOM()) * rot,
           bearing:turnTo(across(s), best.bearing, rot), pitch:66 + (48 + (best.pitch - 48) * rot - 66) * tilt };
}

/* ── each place's best angle ──────────────────────────────────────────
   Worked out from the city's own tiles the first time a cup is settled on: stand the camera
   where it would be on every bearing, every 15°, at two tilts; sight lines run to the front,
   the top and the middle of the place's building, and any neighbour taller than a line where it
   crosses blocks it. A three-quarter view of its street front scores best, then:
     a bridge in the frame beats everything (any of the modelled ones, up to ~3 km off);
     a landmark close by (within ~650 m) in the frame scores well, and better from a step
     closer in (zoomed in, while it still fits).
   Turning far costs a little. Then rot swings the camera round (and in) to it. */
const MARKS = loadLandmarks().then(list => list.map(l => ({ name:l.name, at:toM([l.lng, l.lat]), bridge:/bridge|hell-gate/.test(l.slug) })));
const TAN_V = Math.tan(36.87 / 2 * Math.PI / 180);                 // MapLibre's field of view, half of it
// is world point q in the frame of a camera at eye, facing bearing b (radians) tilted p (radians) from straight down?
function inFrame(eye, b, p, q){
  const f = [Math.sin(b) * Math.sin(p), Math.cos(b) * Math.sin(p), -Math.cos(p)], r = [Math.cos(b), -Math.sin(b), 0];
  const up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const v = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]], z = v[0] * f[0] + v[1] * f[1] + v[2] * f[2];
  if(z <= 0) return false;
  const el = $('map'), x = (v[0] * r[0] + v[1] * r[1]) / z, y = (v[0] * up[0] + v[1] * up[1] + v[2] * up[2]) / z;
  return Math.abs(x) < TAN_V * el.clientWidth / el.clientHeight * .8 && y < TAN_V * 1.05 && y > -TAN_V * .7;   // the padded centre sits low
}
const Z = 15, TILE = 2 ** Z;
const tileOf = (lng, lat) => [Math.floor((lng + 180) / 360 * TILE),
  Math.floor((1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2 * TILE)];
const unmerc = (mx, my) => [mx * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180 / Math.PI];

async function buildingsNear(lng, lat){
  const [tx, ty] = tileOf(lng, lat), list = [];
  await Promise.all([-1, 0, 1].flatMap(dx => [-1, 0, 1].map(async dy => {
    try{
      const t = await (await fetch(`tiles/${Z}/${tx + dx}/${ty + dy}.json`)).json();
      for(const [, , , , levels, bin] of t.b) for(const [h, r, codes = ''] of levels){
        if(h < 0) continue;                 // a courtyard
        const ring = [];
        for(let i = 0; i < r.length; i += 2) ring.push(toM(unmerc((tx + dx + r[i] / 8192) / TILE, (ty + dy + r[i + 1] / 8192) / TILE)));
        const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
        list.push({ h, bin, ring, codes, box:[Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
      }
    }catch{ /* no tile there */ }
  })));
  return list;
}
const inside = ([x, y], r) => { let o = false; for(let i = 0, j = r.length - 1; i < r.length; j = i++)
  if((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) o = !o; return o; };

// does anything taller than the line from a to b stand across it?
function blocked(a, b, near, skip){
  const [ax, ay, az] = a, dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az;
  const lo = [Math.min(ax, b[0]), Math.min(ay, b[1])], hi = [Math.max(ax, b[0]), Math.max(ay, b[1])];
  for(const B of near){
    if(B.bin === skip || B.box[2] < lo[0] || B.box[0] > hi[0] || B.box[3] < lo[1] || B.box[1] > hi[1]) continue;
    const r = B.ring;
    for(let i = 0, j = r.length - 1; i < r.length; j = i++){
      const ex = r[i][0] - r[j][0], ey = r[i][1] - r[j][1], den = dx * ey - dy * ex;
      if(Math.abs(den) < 1e-9) continue;
      const wx = r[j][0] - ax, wy = r[j][1] - ay, t = (wx * ey - wy * ex) / den, e = (wx * dy - wy * dx) / den;
      if(t > 0 && t < .98 && e >= 0 && e <= 1 && az + dz * t < B.h) return true;
    }
  }
  return false;
}

// the buildings within 900 m of a place, and which one is its own: fetched once, the first time they're needed
function surroundings(c){
  return c.around ??= buildingsNear(c.p.lng, c.p.lat).then(all => {
    const P = toM([c.p.lng, c.p.lat]);
    c.near = all.filter(B => Math.hypot((B.box[0] + B.box[2]) / 2 - P[0], (B.box[1] + B.box[3]) / 2 - P[1]) < 900);
    c.bin = c.near.find(B => inside(P, B.ring))?.bin;
    wake();
    return c.near;
  });
}

function bestView(c){
  if(c.view !== undefined) return;
  c.view = null;                            // working on it
  Promise.all([surroundings(c), MARKS]).then(([near, marks]) => {
    const P = toM([c.p.lng, c.p.lat]);
    const sights = marks.map(m => ({ ...m, d:Math.hypot(m.at[0] - P[0], m.at[1] - P[1]) }))
      .filter(m => m.d < (m.bridge ? 3200 : 650))
      .map(m => ({ ...m, q:[...m.at, m.bridge ? 45 : 90] }));     // aim at a bridge's deck, a tower's middle
    const home = near.find(B => inside(P, B.ring));
    const bin = c.bin, hT = Math.max(12, ...near.filter(B => B.bin === bin && bin).map(B => B.h));
    // its street fronts (the tiles mark each wall: 3 is a street front), each with its outward normal
    const fronts = [];
    if(home){
      const r = home.ring, n = r.length;
      for(let i = 0; i < n; i++){
        const a = r[i], b = r[(i + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if(len < 3 || (home.codes.length === n && home.codes[i] !== '3')) continue;
        let nx = (b[1] - a[1]) / len, ny = -(b[0] - a[0]) / len;
        const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if(inside([mid[0] + nx, mid[1] + ny], r)){ nx = -nx; ny = -ny; }
        fronts.push({ mid:[mid[0] + nx, mid[1] + ny], nx, ny, len });
      }
    }
    const longest = Math.max(1, ...fronts.map(f => f.len));
    const square = across(c.s), zooms = sights.some(m => !m.bridge) ? [ZOOM(), ZOOM() + .8] : [ZOOM()];
    let best = { bearing:square, pitch:48, zoom:ZOOM(), score:-1 };
    for(const zoom of zooms) for(let b = 0; b < 360; b += 15) for(const pitch of [54, 44]){
      const dist = 1.5 * $('map').clientHeight * 59298 / 2 ** zoom;   // MapLibre's eye-to-centre distance, in metres
      const br = b * Math.PI / 180, fx = Math.sin(br), fy = Math.cos(br), pr = pitch * Math.PI / 180;
      const eye = [P[0] - fx * dist * Math.sin(pr), P[1] - fy * dist * Math.sin(pr), dist * Math.cos(pr)];
      // the shopfront this camera sees best: a three-quarter view (about 30° off square) reads best
      let face = 0, at = [P[0] - fx * 8, P[1] - fy * 8];
      for(const f of fronts){
        const off = Math.acos(clamp(-(fx * f.nx + fy * f.ny), -1, 1));
        const s = clamp(1 - Math.abs(off - .5) / 1.1, 0, 1) * (.4 + .6 * f.len / longest);
        if(s > face){ face = s; at = f.mid; }
      }
      const seen = [[...at, Math.min(hT * .3, 8)], [...at, hT * .7], [...P, hT + .5]].filter(s => !blocked(eye, s, near, bin)).length / 3;
      const bridge = sights.some(m => m.bridge && inFrame(eye, br, pr, m.q));
      const mark = sights.some(m => !m.bridge && inFrame(eye, br, pr, m.q));
      const score = seen + .8 * face - .15 * Math.abs((b - square + 540) % 360 - 180) / 180 + (pitch === 54 ? .05 : 0)
                  + (bridge ? 3 : 0) + (mark ? .8 + (zoom > ZOOM() ? .3 : 0) : 0);
      if(score > best.score) best = { bearing:b, pitch, zoom, score, bridge, mark };
    }
    c.view = best;
    wake();
  }).catch(() => { c.view = { bearing:across(c.s), pitch:48, zoom:ZOOM() }; });
}
// the place lands in the middle of the panel, below the row (and above the card's sheet on a phone)
// (the map fills the window under the paper; the panel is the window cut in it, as in index.html's --pt/--ps/--pb)
const padding = () => {
  const H = innerHeight, [top, side] = PHONE.matches ? [H * .155, 8] : [H * .17, 18], h = H - top - side;
  return PHONE.matches ? { top:top + h * .06, bottom:side + h * .52, left:side, right:side }
                       : { top:top + h * .16, bottom:side, left:side, right:side };
};

/* ── the map ──────────────────────────────────────────────────────── */
const loading = $('loading');
let clip = null, eye = null;
const invClip = new THREE.Matrix4();
const map = cityMap('map', {
  focus:MANHATTAN,                          // the rest of the city fades to an underdrawing
  resting:() => held || trayOpen || brewing,   // the traffic waits while something's over the city
  view:{ ...viewAt(u, 0), dragPan:false, scrollZoom:false, boxZoom:false, dragRotate:false, keyboard:false,
         doubleClickZoom:false, touchZoomRotate:false, touchPitch:false },
  onFrame:({ clip:m, toScene }) => {
    clip = m;
    eye = new THREE.Vector4(0, 0, 1, 0).applyMatrix4(invClip.copy(m).invert());   // where clip-space w is zero, in scene metres
    eye.divideScalar(eye.w);
    if(!cups[0].x) for(const c of cups) [c.x, c.y] = toScene(c.p.lng, c.p.lat);
  },
  onStatus:({ tiles, waiting, buildings }) => {
    brewStatus(tiles, waiting);
    loading.textContent = `Drawing the city · ${buildings.toLocaleString()} buildings`;
    loading.classList.toggle('done', !waiting);
  }
});
map.setPadding(padding());
// The map's credits are required (OpenStreetMap, OpenFreeMap) but needn't be open: MapLibre shows them in full
// until the map is first touched, so fold them straight away into the little (i).
map.once('load', () => document.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
map.on('render', drawThread);

/* Roof heights from NYC Open Data, so the line ends on top of the building. One at a time:
   all at once and the API turns some away. */
(async () => {
  for(const { p } of cups){
    try{
      const r = await fetch(`https://data.cityofnewyork.us/resource/5zhs-2jue.json?$select=height_roof&$where=${encodeURIComponent(`intersects(the_geom,'POINT(${p.lng} ${p.lat})')`)}`);
      const ft = parseFloat((await r.json())[0]?.height_roof);
      if(ft > 0) p.height = ft * .3048;
    }catch{ /* stays at the default */ }
  }
})();

/* ── the cups' own canvas ─────────────────────────────────────────── */
const cr = new THREE.WebGLRenderer({ canvas:$('cups'), antialias:false, alpha:true });   // it only ever gets the ink pass's flat quad: the cups are smoothed in rtColor
cr.setPixelRatio(DPR);
studio(cr);
/* If the browser takes this context back and returns it, three.js rebuilds its own state, but the
   reflections studio() rendered are gone: render them again, and hand them back to every drink. */
$('cups').addEventListener('webglcontextrestored', () => {
  studio(cr);
  for(const m of [...cups.map(c => c.mat), brewMat]) if(m) m.envMap = MATERIALS.cocoa.envMap;
  wake();
});
const rowScene = new THREE.Scene(), holdScene = new THREE.Scene();
for(const sc of [rowScene, holdScene]){
  sc.add(new THREE.HemisphereLight(0xffffff, 0xdedede, 2.5));
  const key = new THREE.DirectionalLight(0xffffff, 1.4);
  key.position.set(2.5, 4, 3);
  sc.add(key);
}
/* The row's camera looks straight at a plane where one unit is UNIT pixels, so a screen
   position maps straight onto it; the cups lean back a little to show their drink. */
const UNIT = 60, WIDEST = 1.35, FOV = 20, LEAN = .3, ROLL = new THREE.Quaternion(), FRONT = new THREE.Vector3(0, 0, 1);
const rowCam = new THREE.PerspectiveCamera(FOV, 1, .1, 2000);
const holdCam = new THREE.PerspectiveCamera(38, 1, .1, 100);
const DIR = new THREE.Vector3(0, .5, .87).normalize();   // the hold camera sits in front of and above the cup

/* ── drawn cups ───────────────────────────────────────────────────────
   Every cup material is cel shaded: three flat tones (shade, body, highlight) with a cool tint
   in the shade, instead of smooth lighting. Glass is a pale wash, not real refraction. Then the
   frame goes through an ink pass: outlines where the silhouette or a crease is, and halftone
   dots in the shade, like a printed comic. */
const CEL = /* glsl */`{
  float body = max(dot(diffuseColor.rgb, vec3(.2126, .7152, .0722)), .03);
  float lit = dot(outgoingLight, vec3(.2126, .7152, .0722)) / body;      // how lit, whatever the colour
  float lo = smoothstep(.5, .56, lit), hi = smoothstep(1.06, 1.12, lit);
  outgoingLight = diffuseColor.rgb * mix(mix(.66, .97, lo), 1.12, hi) * mix(vec3(.8, .83, 1.0), vec3(1.0), lo);
}`;
function cel(mat){
  if(!mat || mat.userData.cel) return;
  mat.userData.cel = true;
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = function(sh, r){
    prev.call(this, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', CEL + '\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => key + '|cel';
  mat.needsUpdate = true;
}
const GLASS = new THREE.MeshStandardMaterial({ color:0xe4f3f0, roughness:.15, transparent:true, opacity:.3,
                                               depthWrite:false, side:THREE.DoubleSide });
const comic = cup => cup.traverse(o => {
  if(!o.material) return;
  if(o.material === MATERIALS.glass) o.material = GLASS;
  cel(o.material);
});

const rtColor = new THREE.WebGLRenderTarget(1, 1, { samples:4 }), rtNormal = new THREE.WebGLRenderTarget(1, 1);
const normals = new THREE.MeshNormalMaterial({ side:THREE.DoubleSide });
const INK = new THREE.ShaderMaterial({
  uniforms:{ tColor:{ value:rtColor.texture }, tNormal:{ value:rtNormal.texture }, uTexel:{ value:new THREE.Vector2(1, 1) }, uPx:{ value:1 } },
  vertexShader:'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader:/* glsl */`
    uniform sampler2D tColor, tNormal; uniform vec2 uTexel; uniform float uPx; varying vec2 vUv;
    vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    void main(){
      vec4 c = texture2D(tColor, vUv);
      vec3 n = texture2D(tNormal, vUv).rgb * 2.0 - 1.0;
      float edge = 0.0;
      for(int i = 0; i < 8; i++){                  // look around at the line's width
        float a = float(i) * 0.7853982;
        vec2 o = vec2(cos(a), sin(a)) * uTexel * 1.9 * uPx;
        float a2 = texture2D(tColor, vUv + o).a;
        edge = max(edge, smoothstep(0.08, 0.3, abs(a2 - c.a)));                  // the outline, and drink seen through glass
        vec3 n2 = texture2D(tNormal, vUv + o).rgb * 2.0 - 1.0;
        if(c.a > 0.5 && a2 > 0.5) edge = max(edge, smoothstep(0.35, 0.65, 1.0 - dot(n, n2)));   // creases: the rim, the drink's edge
      }
      vec3 rgb = c.a > 0.001 ? srgb(c.rgb / c.a) : vec3(0.0);
      // halftone dots in the shade, on a 45° screen, bigger where it's darker
      vec2 p = mat2(0.7071, -0.7071, 0.7071, 0.7071) * gl_FragCoord.xy / (5.5 * uPx);
      float r = 0.48 * smoothstep(0.62, 0.18, dot(rgb, vec3(0.2126, 0.7152, 0.0722)));
      rgb *= 1.0 - 0.38 * (1.0 - smoothstep(r - 0.07, r + 0.07, length(fract(p) - 0.5))) * step(0.9, c.a);
      gl_FragColor = mix(vec4(rgb * c.a, c.a), vec4(0.102, 0.078, 0.063, 1.0), edge);
    }`,
  blending:THREE.NoBlending, depthTest:false, depthWrite:false
});
const inkScene = new THREE.Scene(), inkCam = new THREE.Camera();
inkScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), INK));
// draw scenes into the two buffers (normals, then colour), then ink them onto the canvas
function draw(...pairs){
  cr.setClearColor(0x000000, 0);
  cr.autoClear = false;
  for(const [rt, over] of [[rtNormal, normals], [rtColor, null]]){
    cr.setRenderTarget(rt);
    cr.clear();
    for(const [scene, cam] of pairs){ scene.overrideMaterial = over; cr.render(scene, cam); scene.overrideMaterial = null; }
    if(chocoOn){ chocoQuad.material = over ? CHOCO_N : CHOCO; cr.render(chocoScene, chocoCam); }   // over everything
  }
  cr.setRenderTarget(null);
  cr.clear();
  // cups landed on the tray stay inside it as it scrolls; the brewing cup's stream starts at the panel's top
  const clipTo = trayT === 1 ? board : B.phase === 'fill' || B.phase === 'pour' ? brewEl : null, r = clipTo?.getBoundingClientRect();   // (draining, the cups come in above it)
  if(r){ cr.setScissorTest(true); cr.setScissor(r.left + 4, innerHeight - r.bottom + 4, r.width - 8, r.height - 8); }
  cr.render(inkScene, inkCam);
  cr.setScissorTest(false);
  cr.autoClear = true;
}

/* Each cup goes up plain at once, and is built again with its sleeve once the art has loaded:
   cup.js reads the art's shape to choose a wrap or a patch, so it needs the image first. */
function dress(c, label = null){
  if(c.cup && held === c) return;           // not out of someone's hand
  const cfg = cfgOf(c.p);
  if(!c.mat){
    c.mat = makeLiquid(true);               // each its own drink, so each sloshes on its own
    setLiquid(cfg, c.mat);
    c.mat.envMap = MATERIALS.cocoa.envMap;
  }
  const cup = buildCup({ ...cfg, labelTexture:label, liquidMaterial:c.mat });   // its base at its origin, label facing +z
  comic(cup);
  /* its width over its height; a wide one (a flight on its board, a cup on a saucer) is drawn smaller,
     c.fit times, so it's never wider than WIDEST cups are tall and keeps to its slot and its neighbours */
  const wr = new THREE.Box3().setFromObject(cup).getSize(new THREE.Vector3()).x / c.h;
  c.fit = Math.max(1, wr / WIDEST);
  c.wr = wr / c.fit;
  cup.position.y = -c.h * c.fit / 2;       // its base where a full-size cup's would be, on the coaster
  if(c.cup){ c.g.remove(c.cup); c.cup.traverse(o => o.geometry?.dispose()); }
  c.cup = cup;
  c.g.add(cup);
  if(label) wake();                         // (the first, plain build runs before the loop exists)
}
const texLoader = new THREE.TextureLoader();
for(const c of cups){
  c.g = new THREE.Group();                  // hung from its middle
  c.g.rotation.order = 'YXZ';
  rowScene.add(c.g);
  dress(c);
  if(c.p.sleeve) texLoader.load(`assets/hot-chocolates/${c.p.sleeve}.png`, t => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    dress(c, t);
  });
}

function fit(){
  const w = innerWidth, h = innerHeight;
  cr.setSize(w, h);
  $('thread').width = w * LINE_DPR;
  $('thread').height = h * LINE_DPR;
  rowCam.aspect = holdCam.aspect = w / h;
  rowCam.position.set(0, 0, h / (2 * Math.tan(FOV * Math.PI / 360) * UNIT));
  const px = cr.getDrawingBufferSize(new THREE.Vector2());
  rtColor.setSize(px.x, px.y);
  rtNormal.setSize(px.x, px.y);
  INK.uniforms.uTexel.value.set(1 / px.x, 1 / px.y);
  INK.uniforms.uPx.value = cr.getPixelRatio();
  rowCam.updateProjectionMatrix();
  holdCam.updateProjectionMatrix();
  map.setPadding(padding());
  map.jumpTo(viewAt(u, tilt, rot));
  wake();
}

/* Lay the row out for the current u: evenly spaced, the middle cup grown and pushed a little
   apart from its neighbours so nothing overlaps, everything offscreen hidden. */
function layout(dt){
  const L = ROW(), W = innerWidth, H = innerHeight, D = rowCam.position.z;
  for(const c of cups){
    if(c === held) continue;
    const d = c.k - u, mid = smooth(1 - Math.abs(d));
    c.hov += ((c.k === hover ? 1 : 0) - c.hov) * (1 - Math.exp(-12 * dt));
    c.size = L.small + (L.big - L.small) * mid + 8 * c.hov;
    c.sx = W / 2 + d * L.gap + Math.sign(d) * Math.min(Math.abs(d), 1) * (L.big - L.small) / 2;
    c.sy = L.y * H + (c.size - L.small) * .35 - 5 * c.hov;
    if(trayT > 0){                          // on its way to (or sitting in) its place on the tray, one after another
      const r = slots[c.k].getBoundingClientRect(), e = ease(clamp(trayT * (1 + N * .03) - c.k * .03, 0, 1));
      if(slots[c.k].parentNode.hidden) c.size *= 1 - e;   // filtered out: shrinks away where it stood
      else {
        c.sx += (r.left + r.width / 2 - c.sx) * e;
        c.sy += (r.top + r.height * .5 - c.sy) * e;
        c.size += (r.height * .74 + 8 * c.hov - c.size) * e;
      }
    }
    if(exploreT > 0){                       // up and away off the top, the middle one last
      const e = ease(clamp(exploreT * (1 + .08 * 6) - .08 * Math.max(0, 6 - Math.abs(d)), 0, 1));
      c.sy -= (c.sy + c.size + 30) * e;
    }
    c.dz = 0; c.tilt = LEAN; c.roll = 0;
    if(skyT > 0){                           // or hanging over its own place, as big as the distance makes it
      const p = project(c, roof(c) + SKY), e = ease(skyT);
      if(p){
        const size = clamp(CUP_M * map.getCanvas().clientHeight / (2 * TAN_V * p.d), 22, 150);
        c.sx += (p.x - c.sx) * e; c.sy += (p.y - c.sy) * e; c.size += (size - c.size) * e;
        c.dz = e * Math.min(p.d / 1500, 4); // nearer cups in front of further ones
        c.dist = p.d;
        // upright in the city: seen from as far above as the eye is, and leaning the way the city's verticals do there
        const z = (c.ground ?? 0) + roof(c) + SKY, up = project(c, roof(c) + SKY + 30);
        c.tilt += (Math.asin(clamp((eye.z - z) / p.d, -1, 1)) - LEAN) * e;
        if(up) c.roll = -Math.atan2(up.x - p.x, p.y - up.y) * e;
      } else if(e > .5) c.sy = -1e4;        // behind the camera
    }
  }
  if(skyT > 0) apart(ease(skyT));
  for(const c of cups){
    if(c === held) continue;
    const dz = c.dz;
    c.g.visible = c.size > .5 && c.sx > -c.size && c.sx < W + c.size && c.sy > -c.size && c.sy < H + c.size;
    const k = (D + dz) / D, x = (c.sx - W / 2) / UNIT, y = (H / 2 - c.sy) / UNIT;   // pushed back, and grown to look the same
    c.g.position.set(x * k, y * k, -dz);
    c.g.scale.setScalar(c.size / UNIT / (c.h * c.fit) * k);
    c.g.rotation.set(c.tilt, Math.atan2(-x, D), 0);   // label toward the camera, top tipped to it
    if(c.roll) c.g.quaternion.premultiply(ROLL.setFromAxisAngle(FRONT, c.roll));   // turned in the screen's plane
  }
}

/* Cups in the sky that would overlap on screen are pushed apart, each a box as wide and tall as it
   looks, along whichever way frees them soonest (two at the very same place end up side by side).
   Worked out afresh from where they hang every frame, so it settles without drifting; their
   lines still drop to their own places. */
function apart(e){
  const up = cups.filter(c => c !== held && c.size > .5 && c.sy > -1e3);
  for(let n = 0; n < 10; n++) for(let i = 0; i < up.length; i++) for(let j = i + 1; j < up.length; j++){
    const a = up[i], b = up[j], dx = b.sx - a.sx, dy = b.sy - a.sy;
    const ox = (a.size * a.wr + b.size * b.wr) / 2 + 6 - Math.abs(dx), oy = (a.size + b.size) / 2 + 6 - Math.abs(dy);
    if(ox <= 0 || oy <= 0) continue;
    if(ox < oy){ const m = (dx < 0 ? -1 : 1) * ox / 2 * e; a.sx -= m; b.sx += m; }
    else { const m = (dy < 0 ? -1 : 1) * oy / 2 * e; a.sy -= m; b.sy += m; }
  }
}

/* ── the line from the middle cup down to its building ─────────────── */
const tctx = $('thread').getContext('2d');
const roof = c => c.p.height ?? 20;
// where on screen a point z metres over a place lands, and how far it is from the eye (null if behind it)
function project(c, z){
  if(!clip || !c.x) return null;
  c.ground ??= map.queryTerrainElevation([c.p.lng, c.p.lat]);
  z += c.ground ?? 0;
  const v = new THREE.Vector4(c.x, c.y, z, 1).applyMatrix4(clip);
  if(v.w <= 0) return null;
  const r = map.getCanvas().getBoundingClientRect();     // the map is a panel inset in the page
  return { x:r.left + (v.x / v.w * .5 + .5) * r.width, y:r.top + (.5 - v.y / v.w * .5) * r.height,
           d:Math.hypot(eye.x - c.x, eye.y - c.y, eye.z - z) };
}
function drawThread(){
  const W = innerWidth, H = innerHeight, dpr = LINE_DPR;
  tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  tctx.clearRect(0, 0, W, H);
  if(held) return;
  if(exploring){                            // a pin dropped in front of the place in sight, from its cup if it's up
    const c = spotted, t = c && project(c, 1);
    const f = c && (skyT > .99 && c.g.visible ? { x:c.sx, y:c.sy + c.size / 2 + 4 } : project(c, roof(c) + SKY));
    if(t && f) pin(f.x, f.y, t.x, t.y, 1, ease(clamp((performance.now() - spotT0) / 700, 0, 1)));   // drawing itself out
    return;
  }
  const c = cups[Math.round(u)], a = smooth(tilt * 1.4 - .2), t = a > 0 && project(c, roof(c));
  if(t) pin(c.sx, c.sy + c.size / 2 + 4, t.x, t.y, a, 1 - (1 - a) ** 3);   // it draws itself down
}
// a line from (fx, fy) k of the way to (tx, ty), landing in a ring once it's there
function pin(fx, fy, tx, ty, a, k){
  const len = Math.hypot(tx - fx, ty - fy), ex = fx + (tx - fx) * k, ey = fy + (ty - fy) * k;
  tctx.globalAlpha = a;
  tctx.lineCap = 'round';
  for(const [w, col] of [[8, '#fffaf0'], [3.2, '#1a1410']]){
    tctx.beginPath();
    tctx.moveTo(fx, fy);
    tctx.quadraticCurveTo(fx + (ex - fx) * .1, fy + (ey - fy) * .6, ex, ey);
    tctx.lineWidth = w;
    tctx.strokeStyle = col;
    tctx.stroke();
  }
  if(k > .98 && len > 4){                   // and lands in a ring on the roof
    for(const [w, col] of [[8, '#fffaf0'], [3.2, '#1a1410']]){
      tctx.beginPath(); tctx.arc(tx, ty, 10, 0, Math.PI * 2); tctx.lineWidth = w; tctx.strokeStyle = col; tctx.stroke();
    }
    tctx.beginPath(); tctx.arc(tx, ty, 4, 0, Math.PI * 2); tctx.fillStyle = '#1a1410'; tctx.fill();
  }
  tctx.globalAlpha = 1;
}

/* ── one loop: the row, the camera, the cups ──────────────────────── */
let running = false, lastT = 0, awakeUntil = 0, lastView = '';
function wake(ms = 3000){
  awakeUntil = Math.max(awakeUntil, performance.now() + ms);   // long enough for a slosh to die down
  if(!running){ running = true; lastT = performance.now(); requestAnimationFrame(tick); }
}
function tick(t){
  const dt = clamp((t - lastT) / 1000, 0, .05);
  lastT = t;
  if(!dragging && performance.now() - wheelAt > 140) goal = Math.round(goal);   // settle on a whole cup
  goal = clamp(goal, 0, last);
  u += (goal - u) * (1 - Math.exp(-(dragging ? 28 : 8) * dt));
  const still = !dragging && goal === Math.round(goal) && Math.abs(goal - u) < .003;
  if(still) u = goal;
  tilt += ((still ? 1 : 0) - tilt) * (1 - Math.exp(-(still ? 2.2 : 6) * dt));
  trayT = clamp(trayT + (trayOpen ? dt : -dt) / 1.1, 0, 1);
  exploreT = clamp(exploreT + (exploring || brewing ? dt : -dt) / .9, 0, 1);
  skyT = clamp(skyT + (exploring && sky ? dt : -dt) / .8, 0, 1);
  if(t - spotAt > 200){ spotAt = t; setSpot(exploring && sky ? inSight() : null); }   // no cups up, no line and no name

  const mid = cups[Math.round(u)];
  // only once settled does the camera swing round to the place's best angle; any move swings it straight back
  if(still) bestView(mid);
  const turned = still && mid.view ? 1 : 0;
  rot += (turned - rot) * (1 - Math.exp(-(turned ? 1.3 : 7) * dt));
  if(mid.k !== shown) fillCard(mid);
  if(still && dealt !== mid.k){ dealt = mid.k; card.classList.remove('deal'); void card.offsetWidth; card.classList.add('deal'); }

  if(!held){
    const v = viewAt(u, tilt, rot), key = `${v.center[0].toFixed(7)},${v.center[1].toFixed(7)},${v.pitch.toFixed(3)},${v.bearing.toFixed(3)}`;
    if(key !== lastView && !exploring && !returning){ lastView = key; map.jumpTo(v); }   // the map redraws, and drawThread with it
    layout(dt);
    for(const c of cups) if(c.g.visible) sloshCup(c.cup, dt, rowCam);
    draw([rowScene, rowCam], ...(brewCup && (B.phase === 'fill' || B.phase === 'pour') ? [[brewScene, brewCam]] : []));
    drawThread();
  } else holdFrame(dt);
  placeBurst(mid, still && !held);

  placeTip();
  const busy = held || dragging || B.phase === 'fill' || B.phase === 'pour' || chocoOn || !still || (trayT > 0 && trayT < 1) || (exploreT > 0 && exploreT < 1) || (skyT > 0 && skyT < 1) || Math.abs(tilt - 1) > .002 || Math.abs(rot - turned) > .002 || performance.now() < awakeUntil;
  if(busy) requestAnimationFrame(tick); else running = false;
}

/* ── moving the row: drag, flick or scroll ───────────────────────── */
const box = map.getCanvasContainer();
let lastX = 0, lastMove = 0, flick = 0;
box.addEventListener('pointerdown', e => {
  if(e.button || held || exploring) return;
  dragging = true; flick = 0; lastX = e.clientX; lastMove = performance.now();
  wake();
});
addEventListener('pointermove', e => {
  if(!dragging) return;
  const now = performance.now(), du = -(e.clientX - lastX) / ROW().gap;   // the row follows the finger
  goal += du;
  flick = flick * .5 + du / Math.max((now - lastMove) / 1000, .008) * .5;
  lastX = e.clientX; lastMove = now;
  wake();
});
addEventListener('pointerup', () => {
  if(!dragging) return;
  dragging = false;
  if(performance.now() - lastMove < 80) goal += clamp(flick * .18, -6, 6);   // a flick carries on a few cups
  goal = Math.round(clamp(goal, 0, last));
  wake();
});
box.addEventListener('wheel', e => {
  if(exploring) return;                     // zooms the map instead
  e.preventDefault();
  if(held) return;
  const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
  goal += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * k / ROW().gap * .5;
  wheelAt = performance.now();
  wake();
}, { passive:false });
const step = d => { goal = clamp(Math.round(goal) + d, 0, last); wake(); };

/* ── pointing at cups ─────────────────────────────────────────────── */
// A cup's target is the whole box it's drawn in, and never less than 44 × 44 px however small it looks
// (WCAG 2.5.5); where targets overlap, the cup whose middle is nearest wins.
function pick(pt){
  let best = null, bestD = Infinity;
  for(const c of cups){
    if(!c.g.visible || c === held) continue;
    const dx = Math.abs(pt.x - c.sx), dy = Math.abs(pt.y - c.sy), d = Math.hypot(dx, dy);
    if(dx <= Math.max(c.size * c.wr / 2 + 4, 22) && dy <= Math.max(c.size / 2 + 4, 22) && d < bestD){ best = c; bestD = d; }
  }
  return best;
}
const tip = $('tip');
function placeTip(){
  const c = cups[hover];
  if(!c || c.k === Math.round(u) || held){ tip.hidden = true; return; }
  tip.hidden = false;
  tip.textContent = c.p.place;
  tip.style.left = c.sx + 'px';
  tip.style.top = (c.sy + c.size / 2 + 10) + 'px';
}
const at = e => ({ x:e.originalEvent.clientX, y:e.originalEvent.clientY });
map.on('mousemove', e => {
  const c = pick(at(e)), k = c ? c.k : -1;
  box.style.cursor = c ? 'pointer' : '';
  if(k !== hover){ hover = k; wake(); }
});
map.on('mouseout', () => { hover = -1; wake(); });
map.on('click', e => {
  if(exploring){                            // a tapped cup in the sky is chosen, and keeps its line while it's in view
    const c = skyT > .5 && pick(at(e));
    if(c){ picked = c; setSpot(c); }
    return;
  }
  const c = pick(at(e));
  if(!c) return;
  if(c.k === Math.round(u) && tilt > .5) pickUp();
  else { goal = c.k; wake(); }
});

/* ── the card, and the rating as a burst ─────────────────────────────── */
const card = $('card'), burst = $('burst');
let shown = -1;
const fmtScore = s => Number.isInteger(s) ? s.toFixed(1) : s.toFixed(2);
const chip = t => `<li>${t}</li>`;
const say = s => s >= 9 ? 'Wow!' : s >= 8 ? 'Yum!' : s >= 7 ? 'Nice!' : s >= 5 ? 'Okay…' : s >= 3 ? 'Meh.' : 'Bleh!';
const paint = s => s >= 9 ? '#ff6b35' : s >= 7 ? '#ffd23f' : s >= 5 ? '#9ad0ec' : '#cfc6b8';

// a hand-cut star: spikes alternating long and short, none quite the same
$('burst-shape').setAttribute('points', Array.from({ length:26 }, (_, i) => {
  const a = i / 26 * Math.PI * 2, r = i % 2 ? 44 + 5 * Math.sin(i * 2.3) : 66 + 7 * Math.cos(i * 1.7);
  return `${(Math.cos(a) * r * 1.08).toFixed(1)},${(Math.sin(a) * r * .9).toFixed(1)}`;
}).join(' '));

const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const facts = p => chip(`${p.visits} visit${p.visits > 1 ? 's' : ''}`) + (p.price ? chip(`$${p.price.toFixed(2)}`) : '') +
  chip(`in a ${cfgOf(p).vessel.toLowerCase()}`) +
  (p.flight || []).map(([n, s]) => chip(`${n} · ${fmtScore(s)}`)).join('');

function fillCard(c){
  shown = c.k;
  const p = c.p;
  card.style.setProperty('--accent', p.tint || '#c0392b');
  $('stamp').hidden = !p.closed;
  $('caption').textContent = p.address;
  $('name').textContent = p.place;
  $('addr').textContent = `Stop ${c.k + 1} of ${N} along the island`;
  const art = p.card || p.sleeve;           // a card of its own when the sleeve doesn't carry the name
  $('sleeve').style.backgroundImage = art ? `url("assets/hot-chocolates/${art}.png")` : '';
  $('rating').textContent = `Rated ${fmtScore(p.score)} out of 10`;
  $('facts').innerHTML = facts(p);
  $('pow').textContent = say(p.score);
  $('num').innerHTML = `${fmtScore(p.score)}<small>/10</small>`;
  $('burst-shape').setAttribute('fill', paint(p.score));
}

/* ── the tray ─────────────────────────────────────────────────────────
   Every cup, in the row's order, set out on a wooden tray with its card beside it. Opening it
   flies each cup off the row onto its spot, one after another; closing flies them back. A cup
   on the tray sits over an empty slot in the page, so the page can lay the tray out and scroll it,
   and each frame the cup goes wherever its slot is. Clicking one goes back to it in the city. */
const tray = $('tray'), board = $('tray-board'), grid = $('tray-grid');
grid.innerHTML = cups.map(c => `<li class="item" data-k="${c.k}"><div class="slot"></div>
  <article class="mini" style="--accent:${c.p.tint || '#c0392b'}">
    <span class="no">N° ${String(c.k + 1).padStart(2, '0')}</span>
    <h3>${esc(c.p.place)}</h3><p class="where">${esc(c.p.address)}</p>
    <p class="score" style="background:${paint(c.p.score)}"><b>${fmtScore(c.p.score)}</b><small>/10</small><i>${say(c.p.score)}</i></p>
    <ul class="facts">${facts(c.p)}</ul>
  </article></li>`).join('');
const slots = [...grid.querySelectorAll('.slot')], filters = $('filters');

/* The filters: where it is and how it rated. Each is a button with a popover under it, so the browser
   closes it on a click outside or Escape and hands focus back to the button. */
const want = { hood:'', lo:0, hi:10 };
const fits = (c, hood = want.hood) => (!hood || c.p.hood === hood) && c.p.score >= want.lo && c.p.score <= want.hi;
const count = hood => cups.filter(c => fits(c, hood)).length;
// a popover that opens under its button (and keeps there as the tray scrolls), focusing what focus() picks
function place(panel){
  const r = filters.querySelector(`[popovertarget="${panel.id}"]`).getBoundingClientRect();
  const right = r.left > innerWidth / 2;    // past the middle, it hangs from the button's right edge so it stays on screen
  panel.style.left = right ? 'auto' : `${r.left}px`;
  panel.style.right = right ? `${innerWidth - r.right}px` : 'auto';
  panel.style.top = `${r.bottom + 6}px`;
}
function pop(btn, panel, focus){
  btn.type = 'button'; btn.setAttribute('popovertarget', panel.id); btn.setAttribute('aria-expanded', false);
  panel.popover = 'auto';
  panel.addEventListener('beforetoggle', e => {
    place(panel);
    btn.setAttribute('aria-expanded', e.newState === 'open');
  });
  panel.addEventListener('toggle', e => { if(e.newState === 'open') focus().focus(); });
  btn.addEventListener('keydown', e => { if(e.key === 'ArrowDown'){ e.preventDefault(); panel.showPopover(); } });
}

// where: every neighborhood with a cup in it, and how many of them the rating lets through
const hoodBtn = document.createElement('button'), hoodList = document.createElement('ul');
hoodList.id = 'pick-hood'; hoodList.setAttribute('role', 'listbox'); hoodList.setAttribute('aria-label', 'Neighborhood');
hoodBtn.setAttribute('aria-haspopup', 'listbox'); hoodBtn.setAttribute('aria-label', 'Neighborhood');
const hoodWrap = document.createElement('div'); hoodWrap.className = 'pick'; hoodWrap.append(hoodBtn, hoodList);
filters.prepend(hoodWrap);
pop(hoodBtn, hoodList, () => hoodList.querySelector('[aria-selected="true"]'));
const choose = li => { want.hood = li.dataset.v; hoodList.hidePopover(); filter(); };
hoodList.onclick = e => { const li = e.target.closest('li'); if(li) choose(li); };
hoodList.onkeydown = e => {
  const li = document.activeElement;
  if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); (e.key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling)?.focus(); }
  else if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); choose(li); }
};
function drawHoods(){
  const o = ['', ...HOODS.filter(h => cups.some(c => c.p.hood === h))].map(h => [h, `${h || 'All neighborhoods'} · ${count(h)}`]);
  hoodList.innerHTML = o.map(([v, t]) => `<li role="option" tabindex="-1" data-v="${esc(v)}" aria-selected="${v === want.hood}">${esc(t)}</li>`).join('');
  hoodBtn.textContent = o.find(([v]) => v === want.hood)[1];
}

// how it rated: two knobs on one track, whole numbers, neither passing the other
const lo = $('rate-lo'), hi = $('rate-hi'), range = lo.parentNode;
pop($('rate-btn'), $('rate-pop'), () => lo);
lo.oninput = () => { lo.value = Math.min(+lo.value, +hi.value); want.lo = +lo.value; filter(); };
hi.oninput = () => { hi.value = Math.max(+hi.value, +lo.value); want.hi = +hi.value; filter(); };

// a tap outside an open filter only closes it: the browser shuts the popover, and the click that
// tap would have made (back to the city, off a card) is swallowed here before anything hears it
let shutting = false;
addEventListener('pointerdown', e => { shutting = !!document.querySelector(':popover-open') && !e.target.closest('.pick'); }, true);
addEventListener('click', e => { if(shutting){ shutting = false; e.stopPropagation(); e.preventDefault(); } }, true);

function filter(){
  let n = 0;
  for(const c of cups){ const off = !fits(c); slots[c.k].parentNode.hidden = off; n += !off; }
  $('none').hidden = n > 0;
  drawHoods();
  const { lo:a, hi:b } = want;
  $('rate-btn').textContent = `${a === 0 && b === 10 ? 'Any rating' : a === b ? `Rated ${a}` : `Rated ${a}–${b}`} · ${n}`;
  range.style.setProperty('--lo', a); range.style.setProperty('--hi', b);
  lo.style.zIndex = a === b && a > 5 ? 2 : '';   // knobs stacked: the one that can still move goes on top
  board.scrollTop = 0;
  wake();
}
filter();
// a button's words, or the back arrow with the words kept for screen readers
const BACK = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M19,19V15q0-1.25-0.88-2.13T16,12H6.83l3.6,3.6L9,17L3,11L9,5l1.43,1.4L6.83,10H16q2.07,0 3.54,1.46Q21,12.93 21,15v4H19Z"/></svg>';
function label(btn, text, back){
  if(back){ btn.innerHTML = BACK; btn.setAttribute('aria-label', text); btn.title = text; }
  else { btn.textContent = text; btn.removeAttribute('aria-label'); btn.removeAttribute('title'); }
}
let trayOpen = false, trayT = 0;
function openTray(on){
  if(held || exploring || on === trayOpen) return;
  trayOpen = on;
  document.body.classList.toggle('tray-open', on);
  label($('tray-open'), on ? 'Back to the city' : 'View Tray', on);
  $('tray-open').setAttribute('aria-expanded', on);
  if(on) board.scrollTop = 0;
  hover = -1;
  wake();
}
$('tray-open').onclick = () => openTray(!trayOpen);
grid.addEventListener('click', e => {
  const it = e.target.closest('.item');
  if(it){ goal = +it.dataset.k; openTray(false); }
});
grid.addEventListener('mouseover', e => { const it = e.target.closest('.item'), k = it ? +it.dataset.k : -1; if(k !== hover){ hover = k; wake(); } });
grid.addEventListener('mouseleave', () => { hover = -1; wake(); });
board.addEventListener('scroll', () => { const p = filters.querySelector(':popover-open'); if(p) place(p); wake(); }, { passive:true });

/* ── exploring ─────────────────────────────────────────────────────────
   Explore City hands the map over: the cups fly up out of the way, the paper slides off the
   edges and the map is yours to drag, zoom and turn, from exactly where it was. Coming back
   drops the cups in again, settled on the one nearest wherever you got to (if any is close),
   and the camera eases back to it. */
let exploring = false, exploreT = 1, returning = false, brewing = true;   // the cups start away, until the city has brewed
const HANDLERS = ['dragPan', 'scrollZoom', 'boxZoom', 'dragRotate', 'keyboard', 'doubleClickZoom', 'touchZoomRotate', 'touchPitch'];
const nav = new maplibregl.NavigationControl({ visualizePitch:true });
function explore(on){
  if(held || trayT > 0 || on === exploring) return;
  exploring = on;
  document.body.classList.toggle('exploring', on);
  label($('explore'), on ? 'Back to the cups' : 'Explore City', on);
  $('explore').setAttribute('aria-pressed', on);
  for(const h of HANDLERS) map[h][on ? 'enable' : 'disable']();
  hover = -1;
  picked = null;
  setSpot(on && sky ? cups[Math.round(u)] : null);   // the cup you came from keeps its line, to start with
  if(on) map.addControl(nav, 'bottom-right');
  else {
    map.removeControl(nav);
    const at = toM(map.getCenter().toArray());
    const near = cups.reduce((b, c) => { const d = Math.hypot(toM([c.p.lng, c.p.lat])[0] - at[0], toM([c.p.lng, c.p.lat])[1] - at[1]); return d < b.d ? { c, d } : b; }, { c:null, d:Infinity });
    if(near.c && near.d < 1500) u = goal = near.c.k;
    tilt = 1; rot = 0;
    returning = true;
    map.easeTo({ ...viewAt(u, 1, 0), padding:padding(), duration:1400 }, { cupsBack:true });
  }
  wake();
}
map.on('moveend', e => { if(e.cupsBack){ returning = false; lastView = ''; wake(); } });
map.on('move', () => { if(exploring) wake(600); });    // the cups in the sky, and what's in sight, follow the map
$('explore').onclick = () => explore(!exploring);

/* See Cups puts the cups in the sky: each hangs SKY m over its own roof, CUP_M m tall, so it shrinks into the distance.
   One place at a time is named along the bottom, with a line drawn out from its cup down to it:
   the one you came from, until you look at another (a cup within AIM of the middle of the screen,
   the nearest if there are several); if its cup goes out of sight, the nearest cup still in sight;
   and nothing once there's no cup in sight at all. A cup you tap beats all of these while it's in view. */
const SKY = 70, CUP_M = 55, AIM = .18;     // m, m, and how far off the middle (in screen widths) counts as looking at it
let sky = true, skyT = 0, spotted = null, picked = null, spotAt = 0, spotT0 = 0;
$('sky').onclick = () => { sky = !sky; $('sky').setAttribute('aria-pressed', sky); picked = null; setSpot(sky ? cups[Math.round(u)] : null); };
// where a place's cup is on screen, and how far off: the cup itself if it's up, else where it would hang
function where(c){
  if(skyT > .5) return c.g.visible ? { x:c.sx, y:c.sy, d:c.dist } : null;
  const p = project(c, roof(c) + SKY);
  return p && p.x > 0 && p.x < innerWidth && p.y > 0 && p.y < innerHeight ? p : null;
}
function inSight(){
  if(picked && where(picked)) return picked;   // one you tapped, until it's out of view
  picked = null;
  let look = null, near = null, keep = false, still = false;
  for(const c of cups){
    const p = where(c);
    if(!p) continue;
    const at = Math.hypot(p.x - innerWidth / 2, p.y - innerHeight / 2) < AIM * innerWidth;
    if(c === spotted){ keep = true; still = at; }
    if(!near || p.d < near.d) near = { c, d:p.d };
    if(at && (!look || p.d < look.d)) look = { c, d:p.d };
  }
  return still ? spotted : look?.c ?? (keep ? spotted : near?.c ?? null);
}
const spotEl = $('spot');
function setSpot(c){
  if(c === spotted) return;
  spotted = c;
  spotT0 = performance.now();
  spotEl.classList.toggle('on', !!c);
  if(c) spotEl.innerHTML = `<b>${esc(c.p.place)}</b><i style="background:${paint(c.p.score)}">${fmtScore(c.p.score)}<small>/10</small></i>`;
  wake();
}

/* ── about and settings ── */
const about = $('about');
$('about-open').onclick = () => { showTime(); about.showModal(); };
for(const tab of about.querySelectorAll('[role=tab]')) tab.onclick = () => {
  for(const t of about.querySelectorAll('[role=tab]')){ t.setAttribute('aria-selected', t === tab); $(t.getAttribute('aria-controls')).hidden = t !== tab; }
};
// winds the city back up to a day, relit as the knob moves; a reload is back to the present
const back = $('back');
function showTime(){
  const t = now(), m = clock.back, clockTime = t.toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
  const ago = m ? [m >= 60 && `${Math.floor(m / 60)} hr`, m % 60 && `${m % 60} min`].filter(Boolean).join(' ') + ' ago' : 'right now';
  const day = t.toDateString() === new Date().toDateString() ? 'today' : 'yesterday';
  $('back-time').textContent = clockTime;
  $('back-ago').textContent = m ? `${day}, ${ago}` : ago;
  back.setAttribute('aria-valuetext', m ? `${clockTime} ${day}, ${ago}` : `${clockTime}, ${ago}`);
  back.parentNode.style.setProperty('--lo', 10 - m / 144);
}
back.value = 0;                             // browsers put a slider back where it was on a reload
back.oninput = () => { clock.back = -back.value; showTime(); map.relight?.(); clearTimeout(settling); about.classList.add('sliding'); };
// see-through until it's let go (change, for the arrow keys; it doesn't fire for a drag that ends where it began)
let settling = 0;
const settle = () => { clearTimeout(settling); settling = setTimeout(() => about.classList.remove('sliding'), 400); };
back.addEventListener('change', settle);
for(const e of ['pointerup', 'pointercancel']) addEventListener(e, settle);
$('about-close').onclick = () => about.close();
about.addEventListener('click', e => { if(e.target === about) about.close(); });   // a click on the backdrop

// the burst pops beside the line once the row settles, and ducks away while it moves
function placeBurst(c, on){
  burst.style.left = Math.min(c.sx + c.size * .45 + (PHONE.matches ? 48 : 78), innerWidth - 70) + 'px';
  burst.style.top = (c.sy + c.size * (PHONE.matches ? .9 : .8)) + 'px';
  burst.classList.toggle('on', on && tilt > .6);
}

$('prev').onclick = () => step(-1);
$('next').onclick = () => step(1);
$('hold-btn').onclick = () => pickUp();
addEventListener('keydown', e => {
  if(about.open || brewing || document.querySelector(':popover-open')) return;   // an open list takes its own Escape
  if(e.key === 'Escape') held ? putBack() : exploring ? explore(false) : openTray(false);
  else if(exploring) return;                // the arrows pan the map
  else if(!held && !trayOpen && e.key === 'ArrowRight') step(1);
  else if(!held && !trayOpen && e.key === 'ArrowLeft') step(-1);
});
// a sideways swipe on the card turns to the next place
let swipeX = null;
card.addEventListener('pointerdown', e => { swipeX = e.clientX; });
card.addEventListener('pointerup', e => {
  if(swipeX != null && Math.abs(e.clientX - swipeX) > 50) step(e.clientX < swipeX ? 1 : -1);
  swipeX = null;
});

/* ── holding it ───────────────────────────────────────────────────────
   The middle cup leaves the row for a scene of its own, starting exactly where and as big as it
   was. It comes up to the middle of the screen while the city blurs away and the camera fades in
   behind it, and hold.js takes over. Putting it back flies it home to its place in the row. */
const camEl = $('hold-cam'), bar = $('hold-bar'), msg = $('hold-msg');
let anim = null, session = null;

function fitHold(h){
  const vFov = holdCam.fov * Math.PI / 180, hFov = 2 * Math.atan(Math.tan(vFov / 2) * holdCam.aspect);
  const target = new THREE.Vector3(0, h * .5, 0);
  holdCam.position.copy(target).addScaledVector(DIR, Math.max(h * .62, .8) / Math.tan(Math.min(vFov, hFov) / 2) * 1.6);
  holdCam.lookAt(target);
  holdCam.updateMatrixWorld();
}

/* where the cup's base must be, for the hold camera, to look `px` tall with its middle at (sx, sy) */
function poseAt(sx, sy, px, h){
  const look = holdCam.getWorldDirection(new THREE.Vector3()), ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(sx / innerWidth * 2 - 1, 1 - sy / innerHeight * 2), holdCam);
  const depth = h * innerHeight / (2 * Math.tan(holdCam.fov * Math.PI / 360) * Math.max(px, 4));
  return ray.ray.origin.clone().addScaledVector(ray.ray.direction, depth / ray.ray.direction.dot(look)).add(new THREE.Vector3(0, -h / 2, 0));
}

const ease = k => k < .5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
const fly = (from, to, dur, lift, done) => { anim = { t0:performance.now(), from, to, dur, lift, done }; };

function holdFrame(dt){
  const g = held.cup;
  if(anim){
    const k = Math.min((performance.now() - anim.t0) / anim.dur, 1);
    g.position.lerpVectors(anim.from, anim.to, ease(k));
    g.position.y += Math.sin(k * Math.PI) * anim.lift;
    g.quaternion.slerp(new THREE.Quaternion(), .12);
    if(k === 1){ const done = anim.done; anim = null; done?.(); }
  } else session?.update();
  if(held && !document.body.classList.contains('live') && camEl.querySelector('video')?.readyState >= 2) document.body.classList.add('live');
  sloshCup(g, dt, holdCam);
  if(document.body.classList.contains('holding')) return draw([holdScene, holdCam]);
  layout(dt);                               // on its way back: the row is there to land in
  draw([rowScene, rowCam], [holdScene, holdCam]);
}

function pickUp(){
  const c = cups[Math.round(u)];
  if(held || anim || !c || trayT > 0) return;
  held = c;
  fitHold(c.h);
  holdScene.add(c.cup);                     // out of the row
  c.cup.scale.setScalar(1);
  c.cup.quaternion.identity();
  c.cup.position.copy(poseAt(c.sx, c.sy + c.size * (1 - 1 / c.fit) / 2, c.size / c.fit, c.h));
  fly(c.cup.position.clone(), new THREE.Vector3(), 1200, .25, null);
  document.body.classList.add('holding');
  bar.hidden = false;
  msg.textContent = 'Starting the camera…';
  wake();
  holdCup({ camera:holdCam, cup:() => ({ group:c.cup, h:c.h }), preview:camEl })
    .then(s => {
      if(held !== c){ s.stop(); return; }
      session = s;
      msg.textContent = 'Take it by its sides, thumb on one and finger on the other';
    })
    .catch(() => { if(held === c) msg.textContent = 'No camera, so it stays in the air'; });
}

function putBack(){
  if(!held || anim?.done) return;
  const c = held, at = c.cup.position.clone(), turn = c.cup.quaternion.clone();
  session?.stop();                          // also snaps the cup home, so put it back where it was
  session = null;
  c.cup.position.copy(at); c.cup.quaternion.copy(turn);
  document.body.classList.remove('live', 'holding');
  bar.hidden = true;
  fly(at, poseAt(c.sx, c.sy + c.size * (1 - 1 / c.fit) / 2, c.size / c.fit, c.h), 1000, .15, () => {
    c.cup.position.set(0, -c.h * c.fit / 2, 0);
    c.cup.quaternion.identity();
    c.g.add(c.cup);                         // back in the row
    held = null;
    camEl.replaceChildren();
    wake();
  });
}
$('put-back').onclick = putBack;

/* ── brewing ──────────────────────────────────────────────────────────
   While the city's tiles stream in, hot chocolate pours into a cup, as full as the city is
   loaded. Once it's all in (and the cup has had a moment), the pour floods down over the whole
   panel, drips first; then the sheet slides off the bottom with strings of chocolate trailing
   behind it, and the cups drop into the row as the city comes out from under it. */
const brewEl = $('brew'), pct = $('brew-pct');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const B = { t0:performance.now(), progress:0, loaded:false, level:0, phase:'fill', at:0 };

/* The cup is a real one from cup.js, drawn through the same ink as the row: a paper cup in a sleeve
   that says so, a stream of chocolate falling into it from above the panel, the drink rising inside
   as the city loads (the drink cup.js gives it, lifted from the floor and widened with the walls). */
const brewScene = new THREE.Scene(), brewCam = new THREE.PerspectiveCamera(30, 1, .1, 100);
brewScene.add(new THREE.HemisphereLight(0xffffff, 0xdedede, 2.5));
const brewKey = new THREE.DirectionalLight(0xffffff, 1.4);
brewKey.position.set(2.5, 4, 3);
brewScene.add(brewKey);
let brewCup = null, brewDrink = null, brewMat = null;
const brewStream = new THREE.Mesh(new THREE.CylinderGeometry(.055, .05, 1, 14, 1, true),
  new THREE.MeshStandardMaterial({ color:0x6b3e28, roughness:.3, side:THREE.DoubleSide }));
cel(brewStream.material);
brewScene.add(brewStream);
const PAPER_CUP = VESSELS['Paper cup'], FULL = PAPER_CUP.h * PAPER_CUP.fill;
document.fonts.load('100px Bangers').catch(() => {}).then(() => {
  const cv = Object.assign(document.createElement('canvas'), { width:1400, height:428 }), g = cv.getContext('2d');
  g.fillStyle = '#c0392b'; g.fillRect(0, 0, 1400, 428);
  g.fillStyle = 'rgba(26,20,16,.16)';
  for(let y = 6; y < 428; y += 14) for(let x = (y / 14 % 2) * 7; x < 1400; x += 14){ g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
  g.font = '170px Bangers, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  for(const x of [0, 700, 1400]){              // the middle of the band faces front; the ends meet round the back
    g.lineWidth = 16; g.strokeStyle = '#1a1410'; g.strokeText('SIP!', x + 8, 222);
    g.fillStyle = '#1a1410'; g.fillText('SIP!', x + 8, 222);
    g.strokeText('SIP!', x, 214); g.fillStyle = '#fff'; g.fillText('SIP!', x, 214);
  }
  const label = new THREE.CanvasTexture(cv);
  label.colorSpace = THREE.SRGBColorSpace;
  const mat = brewMat = makeLiquid(true);
  setLiquid(DEFAULT_LIQUID, mat);
  mat.envMap = MATERIALS.cocoa.envMap;
  brewCup = buildCup({ vessel:'Paper cup', labelTexture:label, liquidMaterial:mat, facing:0 });
  comic(brewCup);
  brewDrink = brewCup.userData.liquid;
  brewScene.add(brewCup);
  wake();
});
// stand the cup in the middle of the panel, a little high (the words go under it), seen from a little above
function aimBrew(){
  const H = innerHeight, top = H * (PHONE.matches ? .155 : .17), bottom = PHONE.matches ? 8 : 18;
  brewCam.aspect = innerWidth / H;
  // far enough back to stand about a third of the panel tall, and no more than ~40% of it wide on a narrow screen
  const y = top + (H - top - bottom) * .4, d = Math.max(8.2, .62 / (.42 * Math.tan(15 * Math.PI / 180) * brewCam.aspect));
  brewCam.position.set(0, PAPER_CUP.h * .5 + d * .36, d * .93);
  brewCam.lookAt(0, PAPER_CUP.h * .5, 0);
  brewCam.setViewOffset(innerWidth, H, 0, -(y - H / 2), innerWidth, H);
  brewCam.updateProjectionMatrix();
}
function brewFill(now){
  if(!brewCup) return;
  const yl = Math.max(.04, B.level * FULL), r = innerRadiusAt(PAPER_CUP.profile, yl) / innerRadiusAt(PAPER_CUP.profile, FULL);
  brewDrink.scale.set(r, yl / FULL, r);
  const wob = 1 + .18 * Math.sin(now / 45) + .1 * Math.sin(now / 17);   // the stream wavers as it falls
  brewStream.scale.set(wob, 9 - yl, wob);
  brewStream.position.y = yl + (9 - yl) / 2;
  brewStream.visible = B.phase === 'fill' || B.phase === 'pour';
  brewCup.rotation.y = Math.sin(now / 1400) * .25;                       // and the cup turns a little, to show it's 3D
  sloshCup(brewCup, 1 / 60, brewCam);                                     // the drink ripples where the stream lands
}

function brewStatus(ready, waiting){
  if(ready + waiting) B.progress = Math.max(B.progress, ready / (ready + waiting));
  if(ready > 0 && waiting === 0) B.loaded = true;
}
/* The chocolate that floods the panel is drawn by a shader over the whole canvas, cut to the panel: a
   distance field of a sheet with drips, the drips melted into it (smooth minimum) and fat at the tip,
   rounded over at the edge so it catches the light like a thick glossy goo, with ripples running down
   it. Cel tones and a hard highlight; the ink pass outlines it and dots its shade like the cups.
   Pouring, the sheet comes down from the top, drips first; draining, it slides away off the bottom,
   thin strings of it trailing up behind. */
const DRIPS = Array.from({ length:15 }, (_, i) => new THREE.Vector4((i + .2 + Math.random() * .6) / 15,
  9 + Math.random() * 14, 50 + Math.random() * 150, 90 + Math.random() * 260));    // where (0–1), how fat, lead, trail (px)
const CHOCO = new THREE.ShaderMaterial({
  uniforms:{ uRect:{ value:new THREE.Vector4() }, uScreenH:{ value:1 }, uPx:{ value:1 }, uMode:{ value:0 },
             uBase:{ value:-100 }, uGrow:{ value:0 }, uTime:{ value:0 }, uDrips:{ value:DRIPS } },
  vertexShader:'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader:/* glsl */`
    uniform vec4 uRect;                    // the panel: left, top, width, height, in CSS px
    uniform float uScreenH, uPx, uMode, uBase, uGrow, uTime;
    uniform vec4 uDrips[15];
    float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
    float capsule(vec2 p, vec2 a, vec2 b, float r){ vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r; }
    // how far p is from the chocolate's edge, in px: negative inside
    float field(vec2 p){
      float d = uMode < 0.5 ? p.y - uBase : uBase - p.y;
      for(int i = 0; i < 15; i++){
        vec4 q = uDrips[i];
        float x = q.x * uRect.z + 2.0 * sin(uTime * 1.3 + float(i)), r = q.y * (1.0 + 0.1 * sin(uTime * 3.0 + float(i) * 1.7));
        if(uMode < 0.5){                   // leading drips, a bead at each tip
          float L = q.z * uGrow;
          d = smin(d, capsule(p, vec2(x, uBase - 30.0), vec2(x, uBase + L), r * 0.75), 16.0);
          d = smin(d, length(p - vec2(x, uBase + L)) - r * 1.15, 10.0);
        } else {                           // strings left behind, thinning
          float L = q.w * uGrow;
          d = smin(d, capsule(p, vec2(x, uBase + 30.0), vec2(x, uBase - L), r * 0.42), 14.0);
          d = smin(d, length(p - vec2(x, uBase - L)) - r * 0.55, 8.0);
        }
      }
      return d;
    }
    void main(){
      vec2 css = gl_FragCoord.xy / uPx;
      vec2 p = vec2(css.x - uRect.x, uScreenH - css.y - uRect.y);
      if(p.x < 0.0 || p.y < 0.0 || p.x > uRect.z || p.y > uRect.w) discard;
      float d = field(p), a = 1.0 - smoothstep(-0.8, 0.8, d);
      if(a <= 0.0) discard;
      #ifdef NORMALS
        if(a < 0.5) discard;
        gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0);   // flat, for the ink pass: it hides the creases of whatever is under it
        return;
      #endif
      // a bead's profile over 26 px from the edge, and ripples flowing down it
      float t = clamp(-d / 26.0, 0.0, 1.0), h = sqrt(1.0 - (1.0 - t) * (1.0 - t)) * 26.0;
      h += 2.2 * t * sin(p.x * 0.05 + p.y * 0.018 - uTime * 2.0) * sin(p.y * 0.07 - uTime * 6.0);
      vec3 n = normalize(vec3(-dFdx(h) * uPx, -dFdy(h) * uPx, 1.0));
      vec3 L = normalize(vec3(-0.45, 0.6, 0.66));
      float dif = max(dot(n, L), 0.0), spec = pow(max(reflect(-L, n).z, 0.0), 36.0);
      vec3 col = vec3(0.105, 0.036, 0.017) * mix(mix(0.6, 1.0, smoothstep(0.42, 0.48, dif)), 1.55, smoothstep(0.86, 0.9, dif));
      col = mix(col, vec3(0.92, 0.8, 0.68), smoothstep(0.5, 0.56, spec));      // the hard white glint
      gl_FragColor = vec4(col, a);
    }`,
  transparent:true, depthTest:false, depthWrite:false
});
const CHOCO_N = Object.assign(CHOCO.clone(), { uniforms:CHOCO.uniforms, defines:{ NORMALS:'' }, transparent:false, blending:THREE.NoBlending });
const chocoScene = new THREE.Scene(), chocoCam = new THREE.Camera();
const chocoQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), CHOCO);
chocoQuad.frustumCulled = false;
chocoScene.add(chocoQuad);
let chocoOn = false;
// the panel's window, as index.html cuts it (--pt, --ps, --pb), inside its 4 px edge
function panelRect(){
  const W = innerWidth, H = innerHeight, [top, side] = PHONE.matches ? [H * .155, 8] : [H * .17, 18], ink = 4;
  return [side + ink, top + ink, W - 2 * (side + ink), H - top - side - 2 * ink];
}

function brewFrame(now){
  brewFill(now);
  const [x, y, W, H] = panelRect(), u = CHOCO.uniforms;
  u.uRect.value.set(x, y, W, H);
  u.uScreenH.value = innerHeight;
  u.uPx.value = cr.getPixelRatio();
  u.uTime.value = now / 1000;
  if(B.phase === 'fill'){
    B.level += ((B.loaded ? 1 : Math.min(B.progress, .94)) - B.level) * .05;
    pct.textContent = `${Math.round(B.level * 100)}%`;
    if((B.loaded && B.level > .985 && now - B.t0 > 1800) || now - B.t0 > 30000){
      B.phase = calm ? 'drain' : 'pour';
      B.at = now;
      chocoOn = true;
      wake();
    }
  }
  if(B.phase === 'pour'){
    const k = ease(Math.min((now - B.at) / 1100, 1));
    u.uMode.value = 0;
    u.uBase.value = -80 + k * (H + 110);
    u.uGrow.value = .25 + .75 * k;
    if(k === 1){ B.phase = 'drain'; B.at = now; }
  }
  if(B.phase === 'drain'){
    if(brewing){ brewing = false; brewEl.hidden = true; wake(); }     // under the chocolate now: the cups can come in
    const k = Math.min((now - B.at) / (calm ? 1 : 1800), 1), e = k * k * (3 - 2 * k);
    u.uMode.value = 1;
    u.uBase.value = e * (H + 380);
    u.uGrow.value = 1 - .45 * e;
    if(k === 1){ B.phase = 'done'; chocoOn = false; document.body.classList.remove('brewing'); wake(); return; }
  }
  requestAnimationFrame(brewFrame);
}
requestAnimationFrame(brewFrame);

let resizing = 0;
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { fit(); aimBrew(); }, 150); });
aimBrew();
fillCard(cups[Math.round(u)]);
fit();


