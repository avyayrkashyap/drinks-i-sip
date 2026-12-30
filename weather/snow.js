/* Snow: flakes drifting down in front of the city, and snow lying on it. What lies is the paper left bare, with a cool
   blue-violet shade. It settles in drifts, a few at first and then everywhere, on whatever faces up and a little more on the side
   the wind blows at; on the ground it lies whole on parks, yards and sidewalks, while the roads are ploughed: slush, a bank
   along either kerb, and avenues worn darker than side streets. */
import { air } from './veil.js';

const uSnow = { value:0 }, uSnowWind = { value:[0, 0] };
export const uniforms = { uSnow, uSnowWind };

// ponytail: nothing knows what's overhead, so there's snow under bridges and awnings too; that would take a depth map from above
export const wash = {
  head:`uniform float uSnow;                           // how far it covers what faces up
uniform vec2 uSnowWind;                                // against the wind, and by how much a side facing it counts as facing up
float wSnow = 0.0;                                     // how much of this is snow`,
  colour:`bool leaf = wLamp < 0.5;                         // only leaves take so little lamplight
  if(uSnow > 0.0 && (leaf || N.z > 0.08)){
    float fine = wNoise(W * 1.3 + 3.0), up = N.z + dot(N.xy, uSnowWind), lie = 1.0, t;
    if(leaf){                                          // it lies along the boughs, in shelves, and the ink stays on top
      t = 0.6 * fract(W.z / 2.6 + 1.6 * mot + 0.5 * fine) + 0.45 * up + 0.75 * uSnow - 0.95;
      lie = 1.0 - 0.8 * smoothstep(0.03, 0.0, l);
      c = mix(c, dot(c, vec3(0.3, 0.55, 0.15)) * vec3(0.86, 1.0, 0.94), 0.55 * uSnow);
    }else t = 1.25 * (uSnow - 0.42 * bloom - 0.38 * mot - 0.2 * fine) + 0.12 - 0.9 * (1.0 - smoothstep(0.2, 0.75, up));
    #ifdef MOVES
    lie = 0.55 * uSnow * smoothstep(0.2, 0.75, up); t = 1.0;     // what drives keeps an even dusting: drifts stay where they are, and would crawl over it
    #endif
    if(uFlood < 0.0) lie = 0.4;                        // a bridge's roadway is ploughed
    wSnow = lie * smoothstep(0.0, 0.1, t);
    float edge = 1.0 - smoothstep(0.05, 0.3, t);
    vec3 snow = vec3(0.95, 0.97, 1.0) * mix(mix(vec3(0.81, 0.85, 0.95), vec3(0.49, 0.55, 0.80), uKey.a), uKey.rgb, lit * uKey.a);
    snow *= 1.0 - vec3(0.20, 0.14, 0.04) * max(edge, smoothstep(0.45, 0.8, 0.7 * mot + 0.3 * fine));      // thinner at a drift's edge, and in its hollows
    c = mix(c, snow, wSnow); pigment = mix(pigment, vec3(0.86, 0.88, 0.92), wSnow);
  }`,
  glow:'c *= 1.0 + wSnow * vec3(2.5, 1.95, 1.0) * uLamps.x * uLamps.x;' };      // after dark it gives back what light there is, the city's own on the sky

/* On the ground: sheets with holes in them where the snow hasn't reached, painted when it first snows and again as it deepens. */
const SIZE = 512, blank = () => new ImageData(SIZE, SIZE);
let surface = null, field = null;
export const images = { snow:s => (surface = s, blank()), slush:blank };

// Where it settles first, 0-1: noise that tiles, big drifts broken into smaller ones
function settle(){
  const octave = n => {
    const g = Float32Array.from({ length:n * n }, Math.random), s = x => x * x * (3 - 2 * x);
    return (x, y) => {
      const u = x / SIZE * n, v = y / SIZE * n, i = u | 0, j = v | 0, a = s(u - i), b = s(v - j), at = (i, j) => g[(j % n) * n + i % n];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const a = octave(7), b = octave(19), c = octave(61);
  return Float32Array.from({ length:SIZE * SIZE }, (_, i) => { const x = i % SIZE, y = i / SIZE | 0; return 0.42 * a(x, y) + 0.36 * b(x, y) + 0.22 * c(x, y); });
}
function sheet(img, cover, full){
  const d = img.data;
  field ||= settle();
  for(let i = 0; i < field.length; i++){
    const t = Math.min(1, Math.max(0, (1.25 * cover + 0.12 - 1.25 * field[i]) / 0.1)), edge = 26 * Math.max(0, 1 - Math.abs(t - 0.8) * 2);
    d[4 * i] -= edge; d[4 * i + 1] -= 0.7 * edge; d[4 * i + 3] = 255 * full * t;
  }
  return img;
}

const m = v => ['interpolate',['exponential',2],['zoom'], 0,['*',v,1 / 59270], 24,['*',v,2 ** 24 / 59270]];      // metres on the ground, as in city-map.js
const ST = { source:'streets', 'source-layer':'street' }, OSM = { source:'omt', 'source-layer':'transportation' }, is = (...k) => ['in',['get','kind'],['literal',k]];
const bank = (id, colour) => ({ id, type:'line', ...ST, filter:is('road'), paint:{ 'line-color':colour, 'line-width':m(1.8), 'line-offset':m(0.9), 'line-blur':m(0.5) } });
const layers = [
  ['shade', { id:'snow-land', type:'background', paint:{ 'background-pattern':'snow' } }],                         // under the hillshade, which gives it form
  ['water-edge', { id:'snow-ice', type:'fill', source:'omt', 'source-layer':'water', filter:['in',['get','class'],['literal',['lake','pond']]], paint:{ 'fill-pattern':'snow' } }],
  ['lots', { id:'snow-paths', type:'line', ...OSM, filter:['==',['get','class'],'path'], paint:{ 'line-color':'#e4e9f6', 'line-width':m(['match',['get','subclass'], 'bridleway',4, 'steps',3, 2.7]) } }],
  ['roadbeds', { id:'snow-walks', type:'fill', ...ST, filter:is('lot', 'plaza', 'walk', 'path'), paint:{ 'fill-pattern':'snow' } }],
  ['grates', { id:'snow-slush', type:'fill', ...ST, filter:is('road'), paint:{ 'fill-pattern':'slush' } }],
  ['grates', { id:'snow-avenues', type:'line', ...OSM, filter:['all', ['!',['has','brunnel']], ['in',['get','class'],['literal',['trunk','primary','secondary']]]],
    paint:{ 'line-color':'#8d8a94', 'line-width':m(13), 'line-blur':m(5) } }],
  ['curbs', bank('snow-banks', '#f4f7fd')],
  ['painted-median-edges', { id:'snow-medians', type:'fill', ...ST, filter:is('hatch', 'island', 'verge'), paint:{ 'fill-pattern':'snow' } }],
  // after dark, over the hour's glaze and under the lamps: pale even so, but for the roads
  ['lamplight', { id:'snow-night', type:'background', paint:{ 'background-pattern':'snow' } }],
  ['lamplight', { id:'snow-night-roads', type:'fill', ...ST, filter:is('road'), paint:{ 'fill-color':'#141a30' } }],
  ['lane-lines-lit', bank('snow-night-banks', '#efe8e6')]  // and over them, catching their light: the kerbs, now the crosswalks are buried
];
const spread = lying => lying ** 0.75;                                                     // a little goes a long way
const PAINT = ['lane-lines', 'solid-lines', 'stop-bars', 'arrows', 'bus-only', 'centre-lines', 'painted-median-edges', 'crosswalks', 'crosswalk-sides'], bare = {};
const thin = (o, k) => Array.isArray(o) ? o.map((v, i) => i > 1 && i % 2 === 0 ? v * k : v) : o * k;      // a step's values, not its stops
let lies = 0;
export const ground = { layers, set(map, w, d){
  const lying = Math.ceil(spread(w.lying) * 20) / 20;      // in steps, as each takes 40 ms to paint and Settings' slider sweeps through a day of them
  if(!lying && !lies) return;
  if(lying !== lies){
    lies = lying;
    if(lying){
      map.updateImage('snow', sheet(surface('#f7f9fe', { blotch:0.08, blooms:0, grain:6, pool:'96,120,200' }), lying, 1));
      map.updateImage('slush', sheet(surface('#c3c6cf', { blotch:0.14, blooms:0, grain:14, pool:'80,76,96' }), lying, 0.85));
    }
    for(const [, { id }] of layers) map.setLayoutProperty(id, 'visibility', lying ? 'visible' : 'none');
    map.setPaintProperty('snow-ice', 'fill-opacity', Math.max(0, lying - 0.5) * 1.6);
    map.setPaintProperty('snow-paths', 'line-opacity', Math.min(0.95, 1.1 * lying));
    map.setPaintProperty('snow-avenues', 'line-opacity', 0.5 * lying);
    map.setPaintProperty('snow-banks', 'line-opacity', lying);
  }
  const night = lying * d.lamps ** 3;
  map.setPaintProperty('snow-night', 'background-opacity', 0.15 * night);
  map.setPaintProperty('snow-night-roads', 'fill-opacity', 0.42 * night);
  map.setPaintProperty('snow-night-banks', 'line-opacity', 0.3 * night);
  if(night) map.setPaintProperty('night-water', 'fill-opacity', map.getPaintProperty('night-water', 'fill-opacity') + 0.25 * night);      // the rivers stay dark
  for(const id of PAINT){                                  // the paint on the road shows less; light() has just set the lamplit copy afresh
    const o = id === 'arrows' ? 'fill-opacity' : 'line-opacity', k = 1 - 0.8 * lying;
    map.setPaintProperty(id, o, thin(bare[id] ??= map.getPaintProperty(id, o) ?? 1, k));
    map.setPaintProperty(id + '-lit', o, thin(map.getPaintProperty(id + '-lit', o), k));
  }
} };
for(const [, l] of layers) l.layout = { visibility:'none' };

/* In the air. Each flake is drawn beforehand, white with a cool edge so it shows against a white roof: soft crumbs, and for a
   few of the nearest, six-armed ones. */
function flakes(){
  const R = 32, sprite = draw => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 2 * R; g.translate(R, R); g.lineJoin = g.lineCap = 'round'; draw(g); return c; };
  const inked = (g, w) => { for(const [style, k] of [['rgba(88,104,150,0.8)', w + 7], ['#fff', w]]){ g.strokeStyle = style; g.lineWidth = k; g.stroke(); } };
  const crumb = seed => sprite(g => {
    g.beginPath();
    for(let i = 0; i <= 9; i++){ const a = i / 9 * 2 * Math.PI, r = 21 + 4 * Math.sin(a * 2 + seed) + 3 * Math.sin(a * 3 + 2 * seed); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.fillStyle = '#fff'; inked(g, 5); g.fill();
  });
  const star = (at, l) => sprite(g => {
    g.beginPath();
    for(let i = 0; i < 6; i++){
      const a = i / 6 * 2 * Math.PI, p = (r, b) => [Math.cos(a) * r - Math.sin(a) * b, Math.sin(a) * r + Math.cos(a) * b];
      g.moveTo(0, 0); g.lineTo(...p(25, 0));
      for(const r of at){ g.moveTo(...p(r + l, -l)); g.lineTo(...p(r, 0)); g.lineTo(...p(r + l, l)); }
    }
    inked(g, 4);
  });
  return { crumbs:[1, 2.6, 4.1].map(crumb), stars:[star([14], 7), star([9, 17], 5)] };
}

export default ({ PHONE }) => {
  const N = PHONE ? 200 : 400, fall = air(N, 9), V = [0, 0, 0];
  let snow = 0, wind = [0, 0], gust = 0, dim = 1, art = null, blow = 1, g, t, mpp;
  // Sized to the view, so it drifts as gently seen from a tower's height as from the street, where this is snow's own metre or so a second
  const velocity = (p, i) => {
    const k = 13 * mpp, a = t * (0.7 + p.u) + i;
    V[0] = k * (wind[0] * blow + 0.7 * Math.sin(a)); V[1] = k * (wind[1] * blow + 0.7 * Math.cos(0.8 * a + p.v * 6)); V[2] = -k * (0.75 + 0.5 * p.v);
    return V;
  };
  const draw = (x, y, p, i) => {
    const near = p.d < 0.33 && i % 3 === 0, r = near ? 2.3 / p.d : (0.7 + 0.4 * p.v) / p.d, a = near ? t * (p.u - 0.5) * 1.6 + i : 0;
    g.globalAlpha = p.a * dim;
    if(!near) return g.drawImage(art.crumbs[i % 3], x - r, y - r, 2 * r, 2 * r);
    g.translate(x, y); g.rotate(a);
    g.drawImage(art.stars[i % 2], -r, -r, 2 * r, 2 * r);
    g.rotate(-a); g.translate(-x, -y);
  };
  return {
    set(w, d){
      const speed = Math.hypot(...w.wind), k = 0.35 / Math.max(5, speed);
      uSnow.value = spread(w.lying); uSnowWind.value = w.wind.map(v => -v * k);
      snow = w.snow; wind = w.wind.map(v => 0.3 * v); gust = Math.max(0, w.gust / Math.max(speed, 1) - 1); dim = 1 - 0.3 * d.lamps;
      if(snow) art ||= flakes();
      return snow > 0;
    },
    veil(v){
      ({ g, t, mpp } = v);
      blow = 1 + 0.35 * gust * Math.max(0, Math.sin(0.5 * t) * Math.sin(0.23 * t + 1));     // now and then a gust carries them
      fall(v, velocity, draw, Math.round(N * snow ** 0.7));
    } };
};
