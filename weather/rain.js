/* Rain: fine slanted strokes in the air, as a pen and a loaded brush would put them in, and the wet it leaves. Whatever faces up goes
   a tone darker and cooler, and water stands on it in pools that show the sky, or after dark the city's lamps; they shrink as it
   dries (w.wet). Under a wet street's lamps their light runs down the road toward the eye. While it's raining the rivers are dimpled,
   and near the view each pool has its rings and each road its splashes. */
import * as THREE from 'three';
import { roads, lamps, at, LAMP } from '../roads.js';
import { air } from './veil.js';

const uRain = { value:new THREE.Vector3() }, uRainSky = { value:new THREE.Color() };      // how wet, how hard it's raining, seconds; what the pools show
export const uniforms = { uRain, uRainSky };

export const wash = {
  head:/* glsl */`uniform vec3 uRain, uRainSky;
    float rainPool = 0.0, rainRim = 0.0, rainDeep = 0.0, rainRing = 0.0;`,
  // Leaves (wLamp 0.45) only darken. The pools: noise with a waterline through it, which falls as they dry
  surface:/* glsl */`if(uRain.x > 0.0 && N.z > 0.4){
    a *= mix(vec3(1.0), vec3(0.62, 0.67, 0.75), uRain.x * smoothstep(0.4, 0.95, N.z));
    #ifndef MOVES
    if(N.z > 0.985 && wLamp > 0.5){
      float n = 0.85 * wNoise(vec3(W.xy * 0.085, 40.0)) + 0.15 * wNoise(vec3(W.xy * 0.4, 7.0)), line = 0.88 - 0.33 * uRain.x, soft = 0.012 + d * 2e-5;
      rainPool = smoothstep(line, line + soft, n);
      rainRim = rainPool * (1.0 - smoothstep(line + soft, line + 2.0 * soft + 0.03, n));
      rainDeep = smoothstep(line, line + 0.22, n);
      wLamp *= 1.0 + 1.5 * rainPool;
      if(uRain.y > 0.0 && rainPool > 0.0 && d < 160.0){    // a drop to a square metre or so: where it fell changes with each
        vec2 q = W.xy / 1.3, i = floor(q);
        float t = uRain.z * 1.3 + 9.0 * wHash(vec3(i, 3.0)), k = floor(t), age = t - k;
        vec2 o = vec2(wHash(vec3(i, k)), wHash(vec3(i.yx, k + 0.5))) * 0.4 + 0.3;
        float h = wHash(vec3(k, i)) / (0.1 + 0.6 * uRain.y);
        rainRing = step(h, 1.0) * (1.0 - age) * smoothstep(160.0, 50.0, d) * smoothstep(0.03 + d * 5e-4, 0.0, abs(length(q - i - o) - (0.12 + 0.18 * h) * age));
      }
    }
    #endif
  }`,
  colour:/* glsl */`if(rainPool > 0.0){
    float low = 1.0 - normalize(vViewPosition).z;          // the lower the eye, the more a pool is all sky
    c = mix(c, uRainSky * (0.92 + 0.16 * bloom), rainPool * (0.25 + 0.4 * rainDeep + 0.35 * low * low)) * (1.0 - 0.25 * rainRim);
    c = mix(c, PAPER, 0.6 * rainRing);
    wGlow += LED * uLamps.x * uLamps.x * rainPool * (0.002 + 0.04 * rainRing);
  }` };

/* ---------------------------------------------------------------- THE GROUND
   Patterns keep their size on the screen (see surface() in city-map.js), so there are big pools for down in the street and small ones for further off. */
const blank = draw => () => {
  const N = 512, g = Object.assign(document.createElement('canvas'), { width:N, height:N }).getContext('2d');
  draw(g, (x, y, r, shape) => { for(const dx of [-N, 0, N]) for(const dy of [-N, 0, N]) if(x + dx > -2 * r && x + dx < N + 2 * r && y + dy > -2 * r && y + dy < N + 2 * r){ g.save(); g.translate(x + dx, y + dy); shape(); g.restore(); } }, N);
  return g.getImageData(0, 0, N, N);
};
// Pools: where they meet they're one, so all their edges go down before any of their insides; then streaks of a paler sky across them
const pools = (n, small, big) => blank((g, wrap, N) => {
  const all = Array.from({ length:n }, () => {
    const r = small + (big - small) * Math.random() ** 2, p = new Path2D(), pts = Array.from({ length:11 }, (_, k) => { const q = r * (0.75 + 0.25 * Math.random()), t = k / 11 * 2 * Math.PI; return [Math.cos(t) * q * 1.4, Math.sin(t) * q * 0.7]; });
    for(let k = 0; k <= 11; k++){ const [a, b] = pts[k % 11], [c, d] = pts[(k + 1) % 11]; k ? p.quadraticCurveTo(a, b, (a + c) / 2, (b + d) / 2) : p.moveTo((a + c) / 2, (b + d) / 2); }
    return { x:Math.random() * N, y:Math.random() * N, r, turn:Math.random() * 3, p };
  });
  g.strokeStyle = '#3c4766'; g.fillStyle = '#a9bccb'; g.lineWidth = 2 + big / 25;
  for(const what of ['stroke', 'fill']) for(const { x, y, r, turn, p } of all) wrap(x, y, r, () => { g.rotate(turn); g[what](p); });
  g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(238,243,244,0.3)';
  for(let i = 0; i < 90; i++){ const w = big * (0.2 + 0.7 * Math.random()); wrap(Math.random() * N, Math.random() * N, 2 * big, () => { g.rotate(-0.5); g.fillRect(-2 * big, 0, 4 * big, w); }); }
});
export const images = {
  'rain-pools':pools(22, 8, 52), 'rain-specks':pools(130, 3, 9),
  'rain-dimples':blank((g, wrap, N) => {
    g.lineWidth = 1.5;
    for(let i = 0; i < 260; i++){
      const r = 2 + 5 * Math.random() ** 2;
      wrap(Math.random() * N, Math.random() * N, r, () => { g.scale(1, 0.7); g.beginPath(); g.arc(0, 0, r, 0, 7); g.strokeStyle = i % 3 ? 'rgba(250,250,244,0.6)' : 'rgba(40,66,98,0.45)'; g.stroke(); });
    }
  }) };

const PAVED = { source:'streets', 'source-layer':'street', filter:['in',['get','kind'],['literal',['road','lot','plaza','walk','path']]] };
export const ground = {
  layers:[
    ['water', { id:'rain-land', type:'background', paint:{ 'background-color':'#1f3340' } }],
    ['water-edge', { id:'rain-dimples', type:'fill', source:'omt', 'source-layer':'water', paint:{ 'fill-pattern':'rain-dimples' } }],
    ['lane-lines', { id:'rain-wet', type:'fill', ...PAVED, paint:{ 'fill-color':['match',['get','kind'], ['road','lot'],'rgba(40,46,76,0.42)', 'rgba(52,56,82,0.3)'] } }],     // under the paint, which stays bright
    ['lane-lines', { id:'rain-specks', type:'fill', ...PAVED, paint:{ 'fill-pattern':'rain-specks' } }],      // a layer each, as a pattern can't change with the zoom: a tile only has the one for its own
    ['lane-lines', { id:'rain-pools', type:'fill', ...PAVED, paint:{ 'fill-pattern':'rain-pools' } }],
    ['lane-lines-lit', { id:'rain-night', type:'fill', ...PAVED, paint:{ 'fill-color':'#0a1026' } }]],                    // a wet road throws its lamps' light back in streaks (below), and is darker between them
  set(map, w, d){
    const on = (id, prop, v) => { map.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none'); map.setPaintProperty(id, prop, v); };
    on('rain-land', 'background-opacity', 0.13 * w.wet);
    on('rain-dimples', 'fill-opacity', w.rain && 0.35 + 0.65 * w.rain);
    on('rain-wet', 'fill-opacity', w.wet);
    const pools = 0.6 * w.wet ** 1.5;
    on('rain-specks', 'fill-opacity', pools && ['step',['zoom'], pools, 18,0]);
    on('rain-pools', 'fill-opacity', pools && ['step',['zoom'], 0, 18,pools]);
    const dark = 0.32 * w.wet * d.lamps ** 3 * (0.4 + 0.6 * d.awake);
    on('rain-night', 'fill-opacity', dark && ['step',['zoom'], 0, 16,dark / 2, 17,dark]);      // from far off it would only dim the streets
  } };

/* ---------------------------------------------------------------- IN THE AIR, AND WHERE IT LANDS */
// On the road, over its shadows and under all that stands there; nearer the eye than it is, as those things are (LIFT in city.js)
const flat = (uniforms, vertexShader, fragmentShader, blendDst) => new THREE.ShaderMaterial({ uniforms:{ ...uniforms, uRain }, vertexShader:vertexShader.replace('PUT', `vec4 p = viewMatrix * vec4(P, 1.0);
  gl_Position = projectionMatrix * vec4(p.xyz * (1.0 - min(1.0 / length(p.xyz) + 0.002, 0.5)), 1.0);`), fragmentShader,
  depthWrite:false, toneMapped:false, blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst });
const quads = (name, list) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  g.setAttribute(name, new THREE.InstancedBufferAttribute(list, 4)); g.instanceCount = list.length / 4;
  return g;
};
// A lamp in a wet road: where a mirror would show it, drawn out toward the eye and broken up by the road
const streaks = ({ HOUR, INK }) => flat({ ...INK, uLamps:HOUR.uLamps },
  `attribute vec4 aLamp; uniform sampler2D uFocus; uniform vec4 uFocusBox; uniform float uMpp; uniform vec2 uLamps; uniform vec3 uRain; varying vec3 vAt; varying float vLit;
   void main(){
     vec2 to = cameraPosition.xy - aLamp.xy; float D = max(length(to), 1.0), H = max(cameraPosition.z - aLamp.z, 1.0), px = uMpp * length(vec2(D, H)); to /= D;
     float down = min(D * ${LAMP.height} / (H + ${LAMP.height}), 45.0), reach = 4.0 + 0.6 * down, wide = max(0.9, 1.4 * px);
     vLit = sqrt(0.9 / wide) * uRain.x * uLamps.x * uLamps.x * (0.4 + 0.6 * uLamps.y) * min(aLamp.w, 1.5) * texture2D(uFocus, vec2(aLamp.x - uFocusBox.x, uFocusBox.y - aLamp.y) * uFocusBox.zw).r;      // none out of focus: inFocus() in city.js
     vAt = vec3(position.xy, position.y * reach + aLamp.x);
     vec3 P = vec3(aLamp.xy + to * (down - position.y * reach) + vec2(-to.y, to.x) * position.x * wide, aLamp.z);
     PUT
     if(vLit < 0.03) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
   }`,
  `uniform vec3 uRain; varying vec3 vAt; varying float vLit;
   void main(){
     float t = uRain.z * 2.5 * sign(uRain.y), z = vAt.z, wide = 0.62 + 0.2 * sin(z * 1.9 + t + 2.0 * sin(z * 0.8)) + 0.1 * sin(z * 5.3 - t);
     gl_FragColor = vec4(vec3(1.0, 0.72, 0.42) * vLit * (0.55 + 0.45 * wide) * smoothstep(wide, wide * 0.2, abs(vAt.x + 0.1 * sin(z * 3.1 + t))) * smoothstep(1.0, 0.0, abs(vAt.y)), 0.0);
   }`, THREE.OneFactor);
// Splashes: aSpot is x, y, z and when. A ring that spreads and is gone, then another near by
const splashes = ({ HOUR, INK }) => flat({ uLamps:HOUR.uLamps, uTint:HOUR.uTint, uMpp:INK.uMpp },
  `attribute vec4 aSpot; uniform float uMpp; uniform vec3 uRain; varying vec2 vAt; varying float vAge;
   void main(){
     float t = uRain.z * 1.8 + aSpot.w * 50.0, k = floor(t), r = max(0.55, 6.0 * uMpp * distance(cameraPosition, aSpot.xyz));
     vAge = t - k; vAt = position.xy;
     vec3 P = aSpot.xyz + vec3(2.0 * sin(k * 2.4 + aSpot.w * 40.0) + position.x * r, 2.0 * cos(k * 1.7 + aSpot.w * 70.0) + position.y * r, 0.0);
     PUT
     if(fract(aSpot.w * 91.0) > uRain.y) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
   }`,
  `uniform vec3 uTint; uniform vec2 uLamps; varying vec2 vAt; varying float vAge;
   void main(){
     float r = length(vAt), a = max(smoothstep(0.2, 0.0, abs(r - 0.1 - 0.7 * vAge)) * (1.0 - vAge), smoothstep(0.3, 0.1, r + vAge)) * 0.9;
     gl_FragColor = vec4((vec3(0.96, 0.96, 0.93) * uTint + vec3(0.3, 0.23, 0.15) * uLamps.x) * a, a);
   }`, THREE.OneMinusSrcAlphaFactor);

export default kit => {
  const { PHONE, scene } = kit, MOST = PHONE ? 200 : 400, drops = air(MOST, 0.7), V = [0, 0, 0], NEAR = 0.3;   // metres a pixel, below which rings and splashes show
  let net = null, streak = null, splash = null, fetching = null, rain = 0, wind = [0, 0], gust = 0, paint = [], at0 = { x:Infinity, y:0, r:1 };
  const add = (g, m, renderOrder) => { const mesh = Object.assign(new THREE.Mesh(g, m), { frustumCulled:false, renderOrder }); scene.add(mesh); return mesh; };

  // The lamps round the view, and where splashes can land: spread over its roads. Chosen again once it has moved a good way
  function gather(v){
    const r = Math.max(60, 1000 * v.mpp);
    if(Math.hypot(v.x - at0.x, v.y - at0.y) < r * 0.25 && Math.abs(Math.log(r / at0.r)) < 0.3) return;
    at0 = { x:v.x, y:v.y, r };
    const all = lamps(net), lit = [];
    for(let i = 0; i < all.length; i += 4) if(Math.hypot(all[i] - v.x, all[i + 1] - v.y) < Math.min(2 * r, 2500)) lit.push(all[i], all[i + 1], all[i + 2], all[i + 3]);
    streak.geometry.dispose(); streak.geometry = quads('aLamp', new Float32Array(lit));
    if(v.mpp > NEAR * 1.4) return;
    const out = [], p = {};
    for(const i of net.near(v.x, v.y, r)) for(let e = net.edges[i], step = r * r / MOST / (e.L + e.R), s = Math.random() * step; s < e.len; s += step){ at(e, s, -e.L + (e.L + e.R) * Math.random(), p); if(Math.hypot(p.x - v.x, p.y - v.y) < r) out.push(p.x, p.y, p.z, Math.random()); }
    splash.geometry.dispose(); splash.geometry = quads('aSpot', new Float32Array(out));
  }

  return {
    set(w, d){
      ({ rain, wind, gust } = w);
      uRain.value.set(w.wet, rain, uRain.value.z);
      const lin = c => new THREE.Color().setRGB(...c, THREE.SRGBColorSpace), t = lin(d.tint), s = lin(d.sky).lerp(lin(d.horizon), 0.25 * (1 - d.lamps));
      uRainSky.value.setRGB(s.r / t.r, s.g / t.g, s.b / t.b).multiplyScalar(Math.max(1, 0.3 * t.g / s.g));     // the hour's tint goes over it with the rest; after dark, the city lights its sky
      paint = d.lamps > 0.5 ? ['rgba(206,216,240,0.7)', 'rgba(16,22,48,0.6)'] : ['rgba(252,252,248,0.85)', 'rgba(46,60,96,0.75)'];
      if(w.wet && !fetching) fetching = roads().then(n => { net = n; streak = add(new THREE.InstancedBufferGeometry(), streaks(kit), -7); splash = add(new THREE.InstancedBufferGeometry(), splashes(kit), -6); kit.redraw(); }).catch(err => console.warn('wet streets', err));
      return rain > 0;
    },
    frame(v){
      uRain.value.z = v.t;
      const near = rain > 0 && v.mpp < NEAR;
      if(net){
        streak.visible = uRain.value.x > 0 && kit.HOUR.uLamps.value.x > 0; splash.visible = near;
        if(streak.visible || near) gather(v);
      }
      return near;
    },
    // each stroke a sliver, from nothing to its full width; pale and dark, near and far, are a path each
    veil(v){
      const { g } = v, blow = Math.hypot(...wind) || 1, swing = 1 + Math.min(gust / blow - 1, 2) * 0.22 * (Math.sin(v.t * 0.9) + 0.6 * Math.sin(v.t * 2.3 + 1)), paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
      const fast = 750 + 650 * rain, long = 0.024 + 0.018 * rain;
      drops(v, p => { const s = fast * (0.85 + 0.3 * p.u) * (1.25 - 0.8 * p.d) * p.m, k = s * swing * 0.085; V[0] = wind[0] * k; V[1] = wind[1] * k; V[2] = -s; return V; }, (x, y, p, i, vx, vy) => {
        const l = Math.hypot(vx, vy) || 1, k = long * p.a, half = (p.d < 0.38 ? 0.9 : 0.65) * p.a / l, path = paths[(i % 5 < 2) + 2 * (p.d < 0.38)];
        path.moveTo(x - vx * k, y - vy * k); path.lineTo(x - vy * half, y + vx * half); path.lineTo(x + vy * half, y - vx * half); path.closePath();
      }, Math.round(MOST * (0.15 + 0.85 * rain)));
      paths.forEach((path, i) => { g.fillStyle = paint[i % 2]; g.fill(path); });
    } };
};
