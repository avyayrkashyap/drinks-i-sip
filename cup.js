/* ════════════════════════════════════════════════════════════════════
   The cup, as geometry.

   A vessel is a 2D outline spun around the Y axis. Every profile point
   is (radius, height): walk UP the outside, over the rim, back DOWN the
   inside, then in to the axis to cap the floor. Radius must stay above
   zero, which is why floors end at 0.001 rather than 0.

   Shared by index.html, board.html, vessels.html and hold.html.
   ══════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ── profiles ─────────────────────────────────────────────────────── */

/* Hollow open vessel from any outer-radius curve r(t): t = 0 at the
   floor, 1 at the rim. Covers most drinkware on its own. */
export function hollow({ h, wall, r, rim = 0, steps = 22 }){
  const p = [new THREE.Vector2(0.001, 0)];          // the underside, so a tilted cup isn't open below
  for(let i = 0; i <= steps; i++){                 // outside, floor → rim
    const t = i / steps;
    p.push(new THREE.Vector2(r(t), t * h));
  }
  if(rim){                                          // rolled lip
    p.push(new THREE.Vector2(r(1) + rim, h + rim * 0.6));
    p.push(new THREE.Vector2(r(1) - wall, h - rim * 0.3));
  } else {                                          // a rounded lip: it's what catches the light
    for(const a of [.25, .5, .75]){
      p.push(new THREE.Vector2(r(1) - wall / 2 + wall / 2 * Math.cos(a * Math.PI),
                               h + wall / 2 * Math.sin(a * Math.PI)));
    }
  }
  for(let i = steps; i >= 1; i--){                  // inside, rim → floor
    const t = i / steps;
    p.push(new THREE.Vector2(Math.max(r(t) - wall, 0.02), Math.max(t * h, wall)));
  }
  p.push(new THREE.Vector2(0.001, wall));           // seal the floor
  return p;
}

const lerp = (a, b) => t => a + (b - a) * t;

/* a thick glass floor, domed up in the middle like a real one */
const thickFloor = (p, y) => { p[p.length - 1] = new THREE.Vector2(0.001, y); return p; };

export const VESSELS = {
  'Paper cup': {
    note: 'straight taper, rolled rim', h: 1.24, fill: .86, label: 'wrap', paper: true,
    profile: hollow({ h:1.24, wall:.028, rim:.035, r: lerp(.42, .60) })
  },
  'Tumbler': {
    note: 'constant radius, thick glass floor', h: 1.15, fill: .80, glass: true, label: 'patch',
    profile: thickFloor(hollow({ h:1.15, wall:.05, r: () => .52 }), 0.13)
  },
  'Bell glass': {
    note: 'r(t) is a curve — the classic chocolat chaud', h: 1.2, fill: .72, glass: true, label: 'patch',
    profile: thickFloor(hollow({ h:1.2, wall:.035, r: t => .30 + .34 * Math.sin(t * 2.1) }), 0.1)
  },
  'Mug': {
    note: 'a lathe plus a torus', h: 1.05, fill: .82, handle: true, label: 'wrap',
    profile: hollow({ h:1.05, wall:.06, r: lerp(.50, .54) })
  },
  'Goblet': {
    note: 'bowl, stem and foot in one outline', h: 1.5, fill: .62, glass: true, label: 'none',
    profile: [
      new THREE.Vector2(0.001, 0.02), new THREE.Vector2(0.40, 0.02),
      new THREE.Vector2(0.40, 0.05),  new THREE.Vector2(0.09, 0.13),
      new THREE.Vector2(0.05, 0.30),  new THREE.Vector2(0.05, 0.58),
      new THREE.Vector2(0.16, 0.68),  new THREE.Vector2(0.34, 0.86),
      new THREE.Vector2(0.42, 1.12),  new THREE.Vector2(0.43, 1.50),
      new THREE.Vector2(0.426, 1.511), new THREE.Vector2(0.415, 1.515), new THREE.Vector2(0.404, 1.511),
      new THREE.Vector2(0.40, 1.50),  new THREE.Vector2(0.39, 1.14),
      new THREE.Vector2(0.31, 0.90),  new THREE.Vector2(0.14, 0.72),
      new THREE.Vector2(0.03, 0.62),  new THREE.Vector2(0.001, 0.60)
    ]
  },
  'Cacao cup': {
    note: 'squat handleless matte stoneware, rounded heel — ÓOL', h: .86, fill: .8, label: 'none', shell: 'stoneware',
    profile: hollow({ h:.86, wall:.06, r: t => .44 - .07 * Math.max(1 - t / .12, 0) ** 2 })
  },
  'Cappuccino cup': {
    note: 'Italian bar porcelain: a round bowl on a foot, small handle, saucer in the same outline — Bar Pisellino',
    h: .62, fill: .8, handle: true, handleR: .15, label: 'patch',
    profile: [                                                                    // the saucer, out and back…
      new THREE.Vector2(0.001, 0), new THREE.Vector2(.28, 0),   new THREE.Vector2(.30, .02),
      new THREE.Vector2(.55, .05), new THREE.Vector2(.66, .085), new THREE.Vector2(.68, .095),
      new THREE.Vector2(.665, .10), new THREE.Vector2(.55, .075), new THREE.Vector2(.30, .06),
      ...hollow({ h:.56, wall:.03, r: t => .2 + .28 * (1 - (1 - t) ** 2.2) })      // …then the cup stands in it
        .slice(1).map(p => new THREE.Vector2(p.x, p.y + .06))
    ]
  }
};

/* A flight: small cups on a scalloped oak board, built as one cup so every page that draws
   cups (and the configurator) takes it with no changes. Its profile is one of the small cups,
   lifted onto the board, for the configurator's Profile line. */
{
  const of = 'Cacao cup', k = .7, board = .09, t = VESSELS[of];
  VESSELS['Cacao flight'] = {
    note: 'three cacao cups on a scalloped oak board — ÓOL', h: t.h * k + board, fill: t.fill, label: 'none',
    flight: { of, n: 3, k, board, shades: [0, -.1, -.19] },   // each drink darker, as ÓOL's 70%, 87% and 90% are
    profile: t.profile.map(p => new THREE.Vector2(p.x * k, p.y * k + board))
  };
}

/* ── marshmallows ─────────────────────────────────────────────────────
   Round ones are lathes. Shaped ones are ExtrudeGeometry with a bevel,
   which is what puffs the edges and makes them read as soft.
   ─────────────────────────────────────────────────────────────────── */

function cylinderMallow(r = .085, hh = .055, fillet = .022){
  const p = [], q = 5;
  p.push(new THREE.Vector2(0.001, -hh));
  p.push(new THREE.Vector2(r - fillet, -hh));
  for(let i = 0; i <= q; i++){
    const a = -Math.PI / 2 + (i / q) * (Math.PI / 2);
    p.push(new THREE.Vector2(r - fillet + Math.cos(a) * fillet, -hh + fillet + Math.sin(a) * fillet));
  }
  for(let i = 0; i <= q; i++){
    const a = (i / q) * (Math.PI / 2);
    p.push(new THREE.Vector2(r - fillet + Math.cos(a) * fillet, hh - fillet + Math.sin(a) * fillet));
  }
  p.push(new THREE.Vector2(0.001, hh));
  return new THREE.LatheGeometry(p, 28);
}

function puff(shape, depth = .05, bevel = .022){
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled:true, bevelSize:bevel, bevelThickness:bevel,
    bevelSegments:4, curveSegments:14
  });
  g.center();
  g.rotateX(-Math.PI / 2);          // lie flat, thickness now vertical
  return g;
}

function heartShape(s = .1){
  const h = new THREE.Shape();
  h.moveTo(0, -1.1 * s);
  h.bezierCurveTo(-1.5 * s, .2 * s, -.9 * s, 1.2 * s, 0, .55 * s);
  h.bezierCurveTo(.9 * s, 1.2 * s, 1.5 * s, .2 * s, 0, -1.1 * s);
  return h;
}

function starShape(points = 5, outer = .11, inner = .05){
  const s = new THREE.Shape();
  for(let i = 0; i < points * 2; i++){
    const rad = i % 2 ? inner : outer;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    i ? s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad)
      : s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  s.closePath();
  return s;
}

function pillowShape(w = .085, r = .03){
  const s = new THREE.Shape();
  s.moveTo(-w + r, -w);
  s.lineTo(w - r, -w);  s.quadraticCurveTo(w, -w, w, -w + r);
  s.lineTo(w, w - r);   s.quadraticCurveTo(w, w, w - r, w);
  s.lineTo(-w + r, w);  s.quadraticCurveTo(-w, w, -w, w - r);
  s.lineTo(-w, -w + r); s.quadraticCurveTo(-w, -w, -w + r, -w);
  return s;
}

export const MALLOWS = {
  Cylinder: () => cylinderMallow(),
  Pillow:   () => puff(pillowShape(), .055, .025),
  Heart:    () => puff(heartShape(), .045, .018),
  Star:     () => puff(starShape(), .04, .016),
  Sphere:   () => new THREE.SphereGeometry(.075, 20, 14),
  None:     () => null
};

/* nominal half-width of each shape at size 1, used to keep marshmallows
   inside the rim however big they are scaled */
const MALLOW_R = { Cylinder:.085, Pillow:.11, Heart:.115, Star:.115, Sphere:.075, None:0 };

/* ── materials ────────────────────────────────────────────────────── */
/* ── the liquid, coloured in OKLCH ────────────────────────────────────
   OKLCH is perceptually uniform: hold L and C, sweep H, and every hue
   keeps the same apparent lightness — which sRGB emphatically does not.
   The conversion runs in the fragment shader so L, C and H are live
   uniforms, and so depth can darken the colour toward the bottom of
   the cup without needing a second material.
   ─────────────────────────────────────────────────────────────────── */
export const DEFAULT_LIQUID = { l: 0.327, c: 0.051, h: 47 };   // #4a2c1d

const OKLCH_GLSL = `
uniform vec3  uOklch;    // L, C, H in degrees
uniform float uDepth;    // how much darker the bottom sits, 0–1
varying float vSurfT;    // 0 at the base of the liquid, 1 at the surface

vec3 oklchToLinear(float L, float C, float Hdeg){
  float h = radians(Hdeg);
  float a = C * cos(h);
  float b = C * sin(h);
  float l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  float m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  float s_ = L - 0.0894841775 * a - 1.2914855480 * b;
  vec3 lms = vec3(l_ * l_ * l_, m_ * m_ * m_, s_ * s_ * s_);
  return vec3(
     4.0767416621 * lms.x - 3.3077115913 * lms.y + 0.2309699292 * lms.z,
    -1.2684380046 * lms.x + 2.6097574011 * lms.y - 0.3413193965 * lms.z,
    -0.0041960863 * lms.x - 0.7034186147 * lms.y + 1.7076147010 * lms.z
  );
}

vec3 cocoaAt(float t){
  float L = uOklch.x * mix(1.0 - uDepth, 1.0, t);
  return max(oklchToLinear(L, uOklch.y, uOklch.z), vec3(0.0));
}
`;

/* ── the surface, moving ──────────────────────────────────────────────
   The liquid is one lathe: up the inside of the cup from the floor, then
   in across the top in rings. The vertex shader lifts every vertex by
   the surface's height over its (x, z) — a tilt (set each frame by
   sloshCup), a faint ripple, and a meniscus where it meets the wall —
   fading to nothing a band's depth (uSpan) below the fill line, so the
   sides stretch rather than tear. Anything moved up or down a curved
   wall takes the wall's radius there, from a table (uRad) sampled over
   that band: that's what keeps a tilted surface inside a bell or a
   goblet.
   ─────────────────────────────────────────────────────────────────── */
const LIQUID_VERT = `
uniform float uFill, uDepthH, uSpan, uR, uTime, uWave, uMen;
uniform float uRad[17];
uniform vec2  uTilt;
varying float vSurfT;

float cavityR(float y){
  float f = clamp((y - uFill + uSpan) / (2.0 * uSpan), 0.0, 1.0) * 16.0;
  int i = int(min(floor(f), 15.0));
  return mix(uRad[i], uRad[i + 1], f - float(i));
}
`;

const LIQUID_NORMAL = `
  vec2  lq = position.xz;
  float lr = max(length(lq), 1e-4);
  float lw = clamp((position.y - uFill + uSpan) / uSpan, 0.0, 1.0);   // 1 at the top, 0 a band below
  vec2  k1 = vec2(21.0, 8.0), k2 = vec2(-9.0, 17.0);
  float p1 = dot(lq, k1) - uTime * 2.3, p2 = dot(lq, k2) - uTime * 1.9;
  float men = uMen * exp((lr - uR) / 0.025);
  float lift = (dot(uTilt, lq) + uWave * (sin(p1) + sin(p2)) + men) * lw;
  if(normal.y > 0.5){                       // the top: face the way the surface now does
    vec2 g = uTilt + uWave * (cos(p1) * k1 + cos(p2) * k2) + men / 0.025 * lq / lr;
    objectNormal = normalize(vec3(-g.x, 1.0, -g.y));
  }
`;

const LIQUID_MOVE = `
  vSurfT = clamp((position.y - uFill + uDepthH) / max(uDepthH, 1e-4), 0.0, 1.0);
  transformed.xz *= cavityR(position.y + lift) / max(cavityR(position.y), 1e-4);
  transformed.y += lift;
`;

/* The room should show in a glossy surface, not wash it out: the lights
   already light these, so keep the room's reflections and drop most of
   its fill. Without this the cocoa went pink-grey and the glaze chalky. */
const ROOM_FILL = '#include <lights_fragment_maps>\n  iblIrradiance *= 0.15;';
const reflectOnly = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', ROOM_FILL); };

/* wet: a milky body under a clear, glossy skin (clearcoat), which is
   what reads as liquid rather than paint. The map's tiny cups skip it. */
export function makeLiquid(wet = false){
  const m = wet
    ? new THREE.MeshPhysicalMaterial({ roughness:.5, specularIntensity:.4, clearcoat:1, clearcoatRoughness:.03,
                                     envMapIntensity:.5 })
    : new THREE.MeshStandardMaterial({ roughness:.34, metalness:.05 });

  const u = m.userData;
  u.uOklch  = { value: new THREE.Vector3(DEFAULT_LIQUID.l, DEFAULT_LIQUID.c, DEFAULT_LIQUID.h) };
  u.uDepth  = { value: 0.32 };
  u.uFill   = { value: 1 };   u.uDepthH = { value: .5 };
  u.uSpan   = { value: .1 };  u.uR      = { value: .5 };  u.uRad = { value: new Array(17).fill(.5) };
  u.uTilt   = { value: new THREE.Vector2() };
  u.uTime   = { value: 0 };   u.uWave = { value: 0 };   u.uMen    = { value: 0 };

  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = LIQUID_VERT + shader.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + LIQUID_NORMAL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + LIQUID_MOVE);
    shader.fragmentShader =
      OKLCH_GLSL + shader.fragmentShader.replace('#include <color_fragment>',
        '#include <color_fragment>\n  diffuseColor.rgb = cocoaAt(vSurfT);');
    reflectOnly(shader);
  };
  return m;
}

/* Glass is a thin wall you see through twice, so thickness is about the
   wall, not the cup — at 0.4 it smeared whatever was behind (the label,
   the drink) into a grey ghost. The faint green is soda-lime glass.
   Ceramic is the white finish on anything that isn't the paper cup: a
   glaze over it, rather than the paper's matte, is what stops a white
   bell glass or mug reading as plastic. Paper and sugar are matte, so
   the room stays out of them and they look as before. */
const ceramic = new THREE.MeshPhysicalMaterial({ color:0xefede8, roughness:.55, clearcoat:1, clearcoatRoughness:.06,
                                                 side:THREE.DoubleSide });
ceramic.onBeforeCompile = reflectOnly;

export const MATERIALS = {
  paper:   new THREE.MeshStandardMaterial({ color:0xf2f2f2, roughness:.92, side:THREE.DoubleSide }),
  ceramic,
  stoneware: new THREE.MeshStandardMaterial({ color:0x5e5852, roughness:.6, side:THREE.DoubleSide }),   // charcoal, light enough to show its shape
  wood:    new THREE.MeshStandardMaterial({ color:0xc99c6e, roughness:.75 }),   // pale oak
  glass:  new THREE.MeshPhysicalMaterial({ color:0xffffff, roughness:.02, transmission:1, thickness:.05, ior:1.5,
                                            attenuationColor:0xdcefe6, attenuationDistance:.8,
                                            envMapIntensity:.6, transparent:true, side:THREE.DoubleSide }),
  cocoa:   makeLiquid(true),
  mallow:  new THREE.MeshStandardMaterial({ color:0xfbf7f2, roughness:.95 })
};

/* The room the glass reflects. With nothing around it, glass has only
   the two lights to show and reads as grey plastic. Built once, from
   three's own studio room, so nothing is downloaded. Given to the
   glossy materials only, not as scene.environment, which would light
   everything and override each material's envMapIntensity. The glass's
   extra render pass (what it refracts) runs at half size: it looks the
   same (mean pixel difference 0.14/255) at half the GPU time, which
   matters most on a phone sharing the GPU with hand tracking. */
export function studio(renderer){
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, .04).texture;
  for(const m of [MATERIALS.glass, MATERIALS.ceramic, MATERIALS.cocoa]) m.envMap = env;
  room.dispose();
  pmrem.dispose();
  renderer.transmissionResolutionScale = .5;
}

/* live — no rebuild, no recompile. Pass a material to colour one cup
   on its own; omit it and you set the shared one. */
export function setLiquid({ l, c, h, depth }, mat = MATERIALS.cocoa){
  const u = mat.userData;
  if(l !== undefined) u.uOklch.value.x = l;
  if(c !== undefined) u.uOklch.value.y = c;
  if(h !== undefined) u.uOklch.value.z = h;
  if(depth !== undefined) u.uDepth.value = depth;
}

/* Map cups are ~30px tall: too small for a label, but big enough to
   read as a colour. One opaque material per distinct tint — and never
   transmission at this size, which is expensive and reads grey anyway. */
const tintCache = new Map();
export function tintedShell(hex){
  if(!tintCache.has(hex)){
    tintCache.set(hex, new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex), roughness: .9, side: THREE.DoubleSide
    }));
  }
  return tintCache.get(hex);
}

/* the same maths on the CPU, for swatches and any non-shader use */
export function oklchToHex(l, c, hDeg){
  const h = hDeg * Math.PI / 180;
  const a = c * Math.cos(h), b = c * Math.sin(h);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.2914855480 * b;
  const L = l_ ** 3, M = m_ ** 3, S = s_ ** 3;
  const lin = [
     4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.7076147010 * S
  ];
  const enc = v => {
    v = Math.max(0, Math.min(1, v));
    const srgb = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(srgb * 255).toString(16).padStart(2, '0');
  };
  return '#' + lin.map(enc).join('');
}

/* ── reading the profile ──────────────────────────────────────────────
   Slice the outline at height y. A hollow vessel gives two crossings —
   the outside wall and the inside one — so the widest is the outside
   and the narrowest is the cavity. Don't split the loop by index: the
   goblet's outer wall is 10 points and its inner only 6.
   ─────────────────────────────────────────────────────────────────── */
function crossings(profile, y){
  const rs = [];
  for(let i = 0; i < profile.length - 1; i++){
    const a = profile[i], b = profile[i + 1];
    if((a.y - y) * (b.y - y) <= 0 && a.y !== b.y){
      rs.push(a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y)));
    }
  }
  return rs;
}

export function innerRadiusAt(profile, y){
  const rs = crossings(profile, y);
  return Math.max((rs.length ? Math.min(...rs) : .2) - .012, .04);
}

export function outerRadiusAt(profile, y){
  const rs = crossings(profile, y);
  return rs.length ? Math.max(...rs) : .5;
}

/* Deliberately the cup the board already renders: configure a place and
   it changes, leave it alone and it looks exactly as it always has. */
export const DEFAULT_CUP = { vessel:'Paper cup', mallow:'None', count:0,
                             size:1, tilt:0, label:'auto', finish:'auto' };

/* 'auto' takes whatever the vessel says; the rest are explicit overrides */
export const LABEL_MODES = ['auto', 'wrap', 'patch', 'none'];

/* 'auto' reads the artwork. Square art is a decal, wide art is a band —
   so dropping a 428x428 file in assets just works, no config needed.
   Glass still never wraps, whatever shape the art is; the goblet still
   carries nothing. aspect is null until the image has loaded, in which
   case fall back to the vessel so nothing flashes the wrong way. */
export function autoLabel(v, aspect){
  if((v.label || 'none') === 'none') return 'none';
  if(v.label === 'patch') return 'patch';
  if(aspect == null) return v.label;
  return aspect >= 1.6 ? 'wrap' : 'patch';
}
export const FINISHES    = ['auto', 'glass', 'solid'];
export const finishFor = (v, cfg) =>
  (cfg && cfg.finish && cfg.finish !== 'auto') ? cfg.finish : (v.glass ? 'glass' : 'solid');
export const labelModeFor = (v, cfg, aspect) =>
  (cfg && cfg.label && cfg.label !== 'auto') ? cfg.label : autoLabel(v, aspect);

/* ── the whole object ─────────────────────────────────────────────── */
/* Keep the first and last point — the first closes the underside, the
   last seals the floor — and count from the outline's real start. */
function decimate(pts, step){
  if(step <= 1) return pts;
  const out = [pts[0]];
  for(let i = 1; i < pts.length; i += step) out.push(pts[i]);
  if(out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  return out;
}

/* A cup 30px tall on a map does not need 6,016 triangles. `rings` are
   the liquid's top, as fractions of its radius: dense at the wall for
   the meniscus. The map's liquid is a flat disc. */
const LOD = {
  full: { seg: 64, step: 1, extras: true,  rings: [.985, .96, .92, .85, .72, .55, .35, .15] },
  map:  { seg: 16, step: 3, extras: false, rings: [] }
};

export function buildCup(cfg = {}){
  const c = { ...DEFAULT_CUP, ...cfg };
  const v = VESSELS[c.vessel] || VESSELS['Paper cup'];
  if(v.flight) return buildFlight(v, cfg);
  const q = LOD[cfg.lod] || LOD.full;
  const group = new THREE.Group();

  const shell = !q.extras
    ? tintedShell(cfg.tint || '#f2f2f2')
    : finishFor(v, c) === 'glass' ? MATERIALS.glass
    : v.shell ? MATERIALS[v.shell]
    : v.paper ? MATERIALS.paper : MATERIALS.ceramic;

  const profile = decimate(v.profile, q.step);
  const body = new THREE.Mesh(new THREE.LatheGeometry(profile, q.seg), shell);
  group.add(body);

  if(v.handle) addHandle(group, v, shell, q);

  const fillY = v.h * v.fill;
  const inner = innerRadiusAt(v.profile, fillY);
  const cocoa = cfg.liquidMaterial || MATERIALS.cocoa;
  const { liquid, maxSlope } = addLiquid(group, profile, v.h, fillY, cocoa, q);

  if(q.extras && cfg.labelTexture) addLabel(group, v, cfg.labelTexture, cfg.facing ?? 0, c);

  const mallows = q.extras ? addMallows(group, c, fillY, inner) : [];

  group.userData = { vessel:v, cfg:c, body, liquid, mallows, fillY, inner };

  /* a new cup arrives with its drink still moving */
  if(q.extras) group.userData.slosh = {
    n: new THREE.Vector3(0, 1, 0), v: new THREE.Vector3(.9, 0, .4),
    vel: new THREE.Vector3(), p: null, q: new THREE.Quaternion(), t: 0, maxSlope, mat: cocoa
  };
  return group;
}

/* The board's outline: a rounded rectangle (a superellipse) whose edge rolls in soft scallops,
   as ÓOL's does. `inset` pulls it in evenly, for the hollow inside the raised lip. */
function scallops(w, d, inset = 0, lobes = 12){
  const N = 240, pts = [], len = [0];
  for(let i = 0; i < N; i++){
    const a = i / N * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    pts.push(new THREE.Vector2(Math.sign(c) * Math.abs(c) ** .3 * w / 2, Math.sign(sn) * Math.abs(sn) ** .3 * d / 2));
    if(i) len.push(len[i - 1] + pts[i].distanceTo(pts[i - 1]));
  }
  const L = len[N - 1] + pts[0].distanceTo(pts[N - 1]);   // lobes spaced by length, so corners don't bunch them
  const s = new THREE.Shape();
  pts.forEach((p, i) => {
    const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N];
    const nx = b.y - a.y, ny = a.x - b.x, nl = Math.hypot(nx, ny);   // outward normal (the loop runs anticlockwise)
    const bump = .018 * Math.cos(len[i] / L * lobes * Math.PI * 2) - inset;
    s[i ? 'lineTo' : 'moveTo'](p.x + nx / nl * bump, p.y + ny / nl * bump);
  });
  return s;
}

/* The cups are `parts`: sloshCup moves each by its own pose, and hold.js picks them up one at a
   time while the board stays where it is. */
function buildFlight(v, cfg){
  const { of, n, k, board, shades = [] } = v.flight;
  /* set down in two rows, the first cup in front of the rest, as a flight is put on the counter:
     compact enough to stay big where it's drawn small, with fat ink lines (the city, the tray) */
  const pitch = (outerRadiusAt(VESSELS[of].profile, VESSELS[of].h * .5) * 2 + .06) * k;
  const back = n - 1, row = pitch * .8;
  const spot = i => i ? [(i - 1 - (back - 1) / 2) * pitch, -row / 2] : [0, row / 2];
  const w = Math.max(back, 1) * pitch + .22, d = row + pitch + .2, lip = .03;
  const group = new THREE.Group();
  const slab = (shape, depth) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled:true, bevelThickness:.012, bevelSize:.012, bevelSegments:2, curveSegments:4 });
    g.rotateX(-Math.PI / 2);
    return new THREE.Mesh(g, MATERIALS.wood);
  };
  const plank = slab(scallops(w, d), board - lip);
  const rim = scallops(w, d);
  rim.holes.push(new THREE.Path(scallops(w, d, .06).getPoints().reverse()));
  const ring = slab(rim, lip);
  ring.position.y = board - lip;
  group.add(plank, ring);
  const base = cfg.liquidMaterial || MATERIALS.cocoa;
  const parts = Array.from({ length: n }, (_, i) => {
    /* each cup its own drink, so a cup picked up sloshes on its own, and its colour is the
       place's own, shaded darker cup by cup */
    let mat = base;
    if(i && cfg.lod !== 'map'){
      mat = makeLiquid(base.isMeshPhysicalMaterial);
      const o = base.userData.uOklch.value;
      mat.userData.uOklch.value.set(Math.max(o.x + (shades[i] || 0), .08), o.y, o.z);
      mat.userData.uDepth = base.userData.uDepth;
      mat.envMap = base.envMap;
    }
    const cup = buildCup({ ...cfg, vessel: of, liquidMaterial: mat });
    cup.scale.setScalar(k);
    const [x, z] = spot(i);
    cup.position.set(x, board - lip, z);
    cup.userData.home = cup.position.clone();   // hold.js puts it back here
    group.add(cup);
    return cup;
  });
  const u = parts[0].userData;
  group.userData = { vessel:v, cfg:{ ...DEFAULT_CUP, ...cfg }, body:plank, liquid:u.liquid, parts,
                     mallows:parts.flatMap(c => c.userData.mallows), fillY:board + u.fillY * k, inner:u.inner * k };
  return group;
}

/* Where the inside wall is at height y, on a cavity listed floor → rim.
   The LAST crossing going up is the wall; earlier ones can be the domed
   floor of a thick-bottomed glass. */
function wallAt(cavity, y){
  let r = cavity[0].x;
  for(let i = 1; i < cavity.length; i++){
    const a = cavity[i - 1], b = cavity[i];
    if((a.y - y) * (b.y - y) <= 0 && a.y !== b.y) r = a.x + (b.x - a.x) * ((y - a.y) / (b.y - a.y));
  }
  return r;
}

const INSET = .006;   // off the glass, so the two never z-fight

function addLiquid(group, profile, h, fillY, mat, q){
  /* the inside of the outline is everything after the top of the rim */
  let top = 0;
  profile.forEach((p, i) => { if(p.y >= profile[top].y) top = i; });
  const cavity = profile.slice(top).reverse()
    .map(p => new THREE.Vector2(Math.max(p.x - INSET, .001), p.y + INSET));

  const R = wallAt(cavity, fillY);
  const pts = cavity.filter(p => p.y < fillY);
  pts.push(new THREE.Vector2(R, fillY));
  for(const f of q.rings) pts.push(new THREE.Vector2(R * f, fillY));
  pts.push(new THREE.Vector2(.001, fillY));

  const liquid = new THREE.Mesh(new THREE.LatheGeometry(pts, q.extras ? 48 : q.seg), mat);
  group.add(liquid);

  /* how far the edge may rise or fall: short of the rim, above the floor */
  const base = Math.min(...pts.map(p => p.y));
  const rise = Math.max(Math.min(h - fillY - .05, (fillY - base) * .8), .01);
  const span = rise + .02;
  const u = mat.userData;
  u.uFill.value = fillY;
  u.uR.value = R;
  u.uDepthH.value = Math.min(fillY * .55, .55);
  u.uSpan.value = span;
  u.uRad.value = Array.from({ length: 17 }, (_, k) => wallAt(cavity, fillY + (k / 8 - 1) * span));
  u.uMen.value = q.extras ? .006 : 0;
  return { liquid, maxSlope: Math.min(rise / R, .7) };
}

/* ── sloshing ─────────────────────────────────────────────────────────
   The surface's normal is a damped spring in world space, pulled toward
   "up" leaned by however the cup is accelerating (as in a car braking).
   Part of each turn of the cup drags the drink round with it before the
   spring brings it back. Pass the camera and its motion counts too, so
   orbiting the board reads as moving the cup. Then the normal goes into
   the cup's own frame as a slope, capped so the edge can't reach the rim.
   Call once a frame with seconds since the last. Reduced motion: no
   ripple, and the spring settles without wobbling.
   ─────────────────────────────────────────────────────────────────── */
const G = 98;               // gravity, in scene units (a cup is ~1.2 tall, ~12 cm)
const STIFF = 140;          // ~1.9 sloshes a second
const CARRY = .5;           // how much of a turn the drink follows at first
const ORBIT = .2;           // how much the camera's own motion counts
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DAMP = calm ? 24 : 2.4;
const WAVE = calm ? 0 : .0005;

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _a = new THREE.Vector3(), _t = new THREE.Vector3(), _dq = new THREE.Quaternion();
const _none = new THREE.Quaternion();

export function sloshCup(group, dt, camera){
  if(group?.userData.parts){ for(const p of group.userData.parts) sloshCup(p, dt, camera); return; }
  const s = group && group.userData.slosh;
  if(!s || !(dt > 0)) return;
  dt = Math.min(dt, .05);

  group.updateWorldMatrix(true, false);
  group.matrixWorld.decompose(_p, _q, _s);
  if(camera) _p.addScaledVector(camera.position, -ORBIT);

  _a.set(0, 0, 0);
  if(s.p){
    /* velocity smoothed over ~60ms, since hand tracking arrives in steps */
    const k = 1 - Math.exp(-dt / .06);
    _a.copy(s.vel);
    s.vel.lerp(_t.subVectors(_p, s.p).divideScalar(dt), k);
    _a.subVectors(s.vel, _a).divideScalar(dt);
    _a.y = 0;
    if(_a.length() > G * .8) _a.setLength(G * .8);

    _dq.copy(s.q).invert().premultiply(_q);          // this frame's turn
    s.n.applyQuaternion(_dq.slerp(_none, 1 - CARRY));
  }
  s.p = (s.p || new THREE.Vector3()).copy(_p);
  s.q.copy(_q);

  _t.set(0, G, 0).add(_a).normalize();               // where the surface wants to face
  s.v.addScaledVector(_t.sub(s.n), STIFF * dt).multiplyScalar(Math.exp(-DAMP * dt));
  s.n.addScaledVector(s.v, dt).normalize();

  /* into the cup's frame, as a slope */
  _t.copy(s.n).applyQuaternion(_q.invert());
  const u = s.mat.userData, tilt = u.uTilt.value;
  tilt.set(-_t.x, -_t.z).divideScalar(Math.max(_t.y, .05));
  if(tilt.length() > s.maxSlope) tilt.setLength(s.maxSlope);

  s.t += dt;
  u.uTime.value = s.t;
  u.uWave.value = WAVE;

  for(const m of group.userData.mallows){             // they ride the surface
    m.position.y = m.userData.y0 + tilt.x * m.position.x + tilt.y * m.position.z;
  }
}

/* ── labels ───────────────────────────────────────────────────────────
   'wrap'  — a full band round a cylindrical-ish vessel, sized to the
             artwork's aspect so the lettering never stretches.
   'patch' — a square-ish decal on ONE side of a glass. Built as a
             partial cylinder rather than a flat plane so it hugs the
             curve instead of slicing through it.
   'none'  — the goblet carries nothing.
   ─────────────────────────────────────────────────────────────────── */
/* Follow the wall instead of chording across it. A cone drawn between
   two points on a convex profile dips inside the surface in the middle
   — on the bell glass that buried the label by 0.011 — so sample the
   real outer curve and spin THAT through the arc. */
function skin(v, bot, top, gap, steps = 28){
  const pts = [];
  for(let i = 0; i <= steps; i++){
    const y = bot + (top - bot) * (i / steps);
    pts.push(new THREE.Vector2(outerRadiusAt(v.profile, y) + gap, y));
  }
  return pts;
}

function addLabel(group, v, tex, facing, cfg){
  const img = tex.image;
  const aspect = img && img.height ? img.width / img.height : null;

  const mode = labelModeFor(v, cfg, aspect);
  if(mode === 'none') return null;

  /* clone so the two modes can set their own UV transform without
     fighting over one cached texture */
  const map = tex.clone();
  map.needsUpdate = true;

  const mat = new THREE.MeshStandardMaterial({
    map, roughness: .82, side: THREE.DoubleSide
  });

  let mesh;
  if(mode === 'wrap'){
    const midY = v.h * .52;
    const circumference = 2 * Math.PI * (outerRadiusAt(v.profile, midY) + .008);
    const hgt  = Math.min(circumference / (aspect ?? 3.27), v.h * .94);
    const top  = Math.min(midY + hgt / 2, v.h - .03);
    const bot  = Math.max(top - hgt, .02);
    mesh = new THREE.Mesh(new THREE.LatheGeometry(skin(v, bot, top, .008), 96), mat);
    map.wrapS = THREE.RepeatWrapping;
    /* cylinder UVs start at +Z, so the artwork's centre lands on the
       back — turn it round, then point it wherever the camera is */
    mesh.rotation.y = Math.PI + facing;
  } else {
    /* A square decal: the arc it subtends equals its height, so it
       stays on one side however wide the artwork happens to be. */
    /* Sit it on the widest part of the bowl, not blindly at half
       height — on a goblet that would land on the stem. */
    let midY = v.h * .5, wide = 0;
    for(let y = v.h * .25; y <= v.h * .95; y += v.h * .02){
      const r = outerRadiusAt(v.profile, y);
      if(r > wide){ wide = r; midY = y; }
    }
    const rMid = wide + .006;
    const hgt  = Math.min(v.h * .3, rMid * 1.1);   // keeps the arc under ~63°
    const top  = Math.min(midY + hgt / 2, v.h - .02);
    const bot  = Math.max(top - hgt, .02);
    const theta = hgt / rMid;

    mesh = new THREE.Mesh(
      new THREE.LatheGeometry(skin(v, bot, top, .006), 40, -theta / 2, theta), mat);
    mesh.rotation.y = facing;

    /* Fit wide artwork inside the square without distorting it: scale V
       by the aspect so the art occupies a centred band, and clamp so the
       rows above and below repeat the artwork's own background colour
       instead of tiling. */
    map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
    const ar = aspect ?? 1;
    map.repeat.set(1, ar);
    map.offset.set(0, (1 - ar) / 2);
  }

  group.add(mesh);
  return mesh;
}

/* A torus arc is closest to the mug at its two ends, so seat those on
   the wall and the rest of the ring can only curve away from it. The
   arc is rotated by -ARC/2 to point its opening at the mug; without
   that, the near side of the ring sweeps through the inside. */
function addHandle(group, v, shell, q = { seg: 44, extras: true }){
  const ARC = Math.PI * 1.2, R = v.handleR || .22, TUBE = R * .19, EMBED = .008;
  const cy   = v.h * .54;
  const span = R * Math.sin(ARC / 2);

  /* The two ends sit on the wall where they meet it, and the handle leans to match: upright
     on a straight mug, tipped out at the top on a bowl that curves in towards its foot. The
     middle is pushed out too if the wall bulges past the line between the ends. */
  const lo = outerRadiusAt(v.profile, cy - span), hi = outerRadiusAt(v.profile, cy + span);
  const lean = Math.atan2(hi - lo, 2 * span);
  const bulge = Math.max(outerRadiusAt(v.profile, cy) - (lo + hi) / 2, 0);
  const out = new THREE.Vector2(Math.cos(lean), -Math.sin(lean));          // off the wall, square to it
  const mid = new THREE.Vector2((lo + hi) / 2 - EMBED + bulge, cy);

  /* cos(ARC/2) is negative, so this pushes the ring clear of the cup */
  const c = mid.clone().addScaledVector(out, -R * Math.cos(ARC / 2));

  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(R, TUBE, q.extras ? 14 : 6, q.extras ? 44 : 14, ARC), shell);
  handle.position.set(c.x, c.y, 0);
  handle.rotation.z = -ARC / 2 - lean;
  group.add(handle);

  /* caps, so the open ends of the tube never show */
  if(!q.extras) return;
  for(const sign of [-1, 1]){
    const a = sign * ARC / 2 - lean;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(TUBE, 16, 12), shell);
    cap.position.set(c.x + R * Math.cos(a), c.y + R * Math.sin(a), 0);
    group.add(cap);
  }
}

function addMallows(group, c, fillY, inner){
  const make = MALLOWS[c.mallow];
  const geo = make && make();
  if(!geo || c.count < 1) return [];

  const size = c.size ?? 1;
  const reach = Math.max(inner - MALLOW_R[c.mallow] * size, 0);
  const out = [];

  /* One marshmallow is a deliberate placement, not a scatter — centre
     it and let the tilt do the work. */
  if(c.count === 1){
    const m = new THREE.Mesh(geo, MATERIALS.mallow);
    m.scale.setScalar(size);
    m.position.set(0, fillY + .012 * size, 0);
    m.rotation.x = (c.tilt ?? 0) * Math.PI / 180;
    m.userData.y0 = m.position.y;
    group.add(m);
    return [m];
  }

  /* deterministic, so nudging a slider adds rather than reshuffles */
  let seed = (c.mallow.length * 977 + c.count * 31) % 2147483647;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

  for(let i = 0; i < c.count; i++){
    const m = new THREE.Mesh(i ? geo.clone() : geo, MATERIALS.mallow);
    m.scale.setScalar(size);
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * reach;
    m.position.set(Math.cos(a) * d, fillY + .015 * size - rnd() * .02, Math.sin(a) * d);
    m.rotation.y = rnd() * Math.PI * 2;
    m.rotation.x = (rnd() - .5) * .35;
    m.userData.y0 = m.position.y;
    group.add(m);
    out.push(m);
  }
  return out;
}
