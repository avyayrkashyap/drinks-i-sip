/* Wind, seen in what it moves. Trees lean with it and rock, each in its own time, and gusts roll through them from one end of the
   park to the other. The rivers roughen: dark cat's-paws and white caps. When it's properly blowing, a few of the lines an
   illustrator draws for wind sweep across, some ending in a curl, with leaves and scraps of paper tumbling by. */
import * as THREE from 'three';
import { air } from './veil.js';

const clamp = x => Math.min(1, Math.max(0, x));
const drag = u => Math.min(0.001 * Math.max(u - 3, 0) ** 2, 0.4);    // how far over a wind of u m/s blows a treetop, as a share of the tree's height
const uWindTo = { value:new THREE.Vector4(1, 0, 0, 0) }, uWindAt = { value:new THREE.Vector4(0, 0, 1, 0) };
export const uniforms = { uWindTo, uWindAt };

export const tree = {
  head:`uniform vec4 uWindTo;                              // which way it blows (east, north), and how far over the treetops are in a lull, and in a gust
uniform vec4 uWindAt;                                  // seconds, how many metres the gusts have come, and which way they're going`,
  sway:`if(uWindTo.w > 0.0){
    vec2 foot = instanceMatrix[3].xy, side = vec2(-uWindAt.w, uWindAt.z);
    float along = dot(foot, uWindAt.zw), own = 6.28 * fract(sin(dot(foot, vec2(12.9898, 78.233))) * 43758.5);
    float gust = 0.5 + 0.5 * sin((along - uWindAt.y) * 0.03 + 1.3 * sin(dot(foot, side) * 0.012 + along * 0.004));     // fronts 200 m apart, none of them straight
    gust *= gust;
    float bend = mix(uWindTo.z, uWindTo.w, gust), rock = sin(uWindAt.x * (1.9 + 0.15 * own) + own), leaf = sin(uWindAt.x * 7.0 + own + position.x * 9.0 + position.y * 7.0);
    mvPosition.xy += (uWindTo.xy * (1.0 + 0.35 * rock + 0.12 * leaf) + side * 0.2 * leaf) * bend * position.z * position.z * instanceMatrix[2].z;
    vColor.rgb = mix(vColor.rgb, dot(vColor.rgb, vec3(0.4)) * vec3(1.8, 2.3, 1.1), min(2.5 * bend, 0.6) * gust);     // leaves blown over show their pale undersides
  }` };

// The water's face in a wind. ponytail: a pattern can't turn with the wind, so its crests always lie across New York's usual one, a westerly.
export const images = { 'wind-chop':() => {
  const N = 512, c = document.createElement('canvas'), g = c.getContext('2d');
  let seed = 11;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  c.width = c.height = N; g.lineCap = 'round';
  const wrap = (x, y, turn, draw) => { for(const dx of [-N, 0, N]) for(const dy of [-N, 0, N]){ g.save(); g.translate(x + dx, y + dy); g.rotate(turn); draw(); g.restore(); } };
  const crest = (l, deep) => { g.beginPath(); g.moveTo(0, -l); g.quadraticCurveTo(deep, 0, 0, l); g.quadraticCurveTo(deep * 0.35, 0, 0, -l); };
  for(let i = 0; i < 6; i++){                            // a cat's-paw, and the ripples in it
    const x = rnd() * N, y = rnd() * N, r = 50 + rnd() * 50, s = g.createRadialGradient(0, 0, 0, 0, 0, r);
    s.addColorStop(0, 'rgba(38,68,108,0.22)'); s.addColorStop(0.6, 'rgba(38,68,108,0.13)'); s.addColorStop(1, 'rgba(38,68,108,0)');
    wrap(x, y, 0.2, () => { g.scale(1.3, 0.7); g.fillStyle = s; g.fillRect(-r, -r, 2 * r, 2 * r); });
    for(let k = 0; k < 13; k++){
      const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r, l = 4 + rnd() * 6;
      wrap(x + Math.cos(a) * d * 1.2, y + Math.sin(a) * d * 0.7, 0.2 + (rnd() - 0.5) * 0.6, () => { g.strokeStyle = 'rgba(32,52,84,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -l); g.quadraticCurveTo(l * 0.5, 0, 0, l); g.stroke(); });
    }
  }
  for(let i = 0; i < 28; i++){                           // white caps, inked on the side they're about to fall
    const l = 6 + rnd() * 12;
    wrap(rnd() * N, rnd() * N, 0.2 + (rnd() - 0.5) * 0.7, () => {
      g.fillStyle = 'rgba(255,253,246,0.95)'; crest(l, l * 0.95); g.fill();
      g.strokeStyle = 'rgba(36,54,82,0.6)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(1, -l * 0.8); g.quadraticCurveTo(l * 0.95 + 2, 0, 1, l * 0.8); g.stroke();
    });
  }
  return g.getImageData(0, 0, N, N);
} };
export const ground = {
  layers:[['water-edge', { id:'wind-chop', type:'fill', source:'omt', 'source-layer':'water', layout:{ visibility:'none' }, paint:{ 'fill-pattern':'wind-chop', 'fill-opacity':0 } }]],
  set(map, w){
    const rough = clamp((Math.hypot(...w.wind) + 0.3 * w.gust - 5) / 12);
    map.setLayoutProperty('wind-chop', 'visibility', rough ? 'visible' : 'none');
    map.setPaintProperty('wind-chop', 'fill-opacity', rough);
  } };

// A wind line as the pen goes, a unit long: x, y and heading at each of 64 steps. It wavers, then may wind up in a curl.
const LINE = 64, trail = curl => {
  const p = [];
  for(let i = 0, x = 0, y = 0; i <= LINE; i++){
    const s = i / LINE, a = 0.2 * Math.sin(s * 8) - curl * Math.max(0, (s - 0.66) / 0.34) ** 1.4 * 8.5;
    p.push(x, y, a); x += Math.cos(a) / LINE; y += Math.sin(a) / LINE;
  }
  return p;
};
const TRAILS = [trail(0), trail(1)];

export default kit => {
  const lines = air(kit.PHONE ? 5 : 9, 3.2), scraps = air(kit.PHONE ? 12 : 25, 7), V = [0, 0, 0];
  let x = 1, y = 0, speed = 0, pace = 0, blow = 0, ink = '', white = '', leaves = [];
  const swell = t => 0.5 + 0.5 * Math.sin(t * 0.6 + 1.5 * Math.sin(t * 0.23));

  // The stretch from a to b (0-1) of a line `long` pixels long, pressed hardest in its middle
  function stroke(g, p, a, b, long, wide){
    const from = Math.ceil(a * LINE), to = Math.floor(b * LINE), edge = (i, s) => {
      const k = i * 3, w = s * wide * Math.sin(Math.PI * clamp((i / LINE - a) / (b - a))) ** 0.6 + s * 0.2;
      g.lineTo(p[k] * long - Math.sin(p[k + 2]) * w, p[k + 1] * long + Math.cos(p[k + 2]) * w);
    };
    g.beginPath();
    for(let i = from; i <= to; i++) edge(i, 1);
    for(let i = to; i >= from; i--) edge(i, -1);
    g.fill();
  }

  return {
    set(w, d){
      speed = Math.hypot(...w.wind); pace = (speed + w.gust) / 2;
      if(speed > 0){ x = w.wind[0] / speed; y = w.wind[1] / speed; }
      uWindTo.value.set(x, y, drag(speed), drag(Math.max(speed, w.gust)));
      const way = Math.round(Math.atan2(y, x) / Math.PI * 8) * Math.PI / 8;                  // to the nearest of 16 points: were they to turn with every small shift, the trees would jump each time
      uWindAt.value.z = Math.cos(way); uWindAt.value.w = Math.sin(way);
      blow = clamp((w.gust - 10) / 12);
      const lit = (...c) => `rgb(${c.map((v, i) => Math.round(v * (0.4 + 0.6 * d.tint[i])))})`;
      ink = lit(44, 35, 32); white = lit(255, 253, 246); leaves = [lit(201, 138, 46), white, lit(171, 84, 46), lit(126, 150, 70), white];
      return blow > 0;
    },
    frame(v){
      uWindAt.value.x = v.t; uWindAt.value.y += pace * v.dt;
      return 12 * uWindTo.value.w > 0.8 * v.mpp;           // a tree's top crosses most of a pixel
    },
    veil(v){
      const { g } = v, gust = swell(v.t);
      g.lineJoin = 'round';
      const still = p => { V[0] = x * p.m * 10; V[1] = y * p.m * 10; V[2] = 0; return V; };        // it stays about where it's drawn, and the pen runs along it
      lines(v, still, (sx, sy, p, i, vx, vy) => {
        const b = clamp(p.t * 1.9), a = clamp(p.t * 1.9 - 0.75), long = (kit.PHONE ? 170 : 300) * (0.7 + 0.6 * p.u) * clamp(Math.hypot(vx, vy) / 10 + 0.25), wide = (0.5 + 0.5 * blow) * (0.6 + 0.9 * gust);
        const fade = clamp((0.75 - a) * 4);                // before there's nothing left of it but its curl
        if(!b || !fade) return;
        g.save();
        g.translate(sx, sy); g.rotate(Math.atan2(vy, vx)); g.scale(1, (vx < 0) === (p.v < 0.8) ? -1 : 1);      // most curls go up
        g.globalAlpha = 0.6 * fade; g.fillStyle = ink; stroke(g, TRAILS[i % 2], a, b, long, wide + 0.8);
        g.globalAlpha = fade; g.fillStyle = white; stroke(g, TRAILS[i % 2], a, b, long, wide);
        g.restore();
      }, Math.round((kit.PHONE ? 3 : 4) + (kit.PHONE ? 2 : 5) * blow));
      const fly = (p, i) => {                              // at the wind's own speed, as far as that can be followed by eye, and up and down as it goes
        const s = Math.min(Math.max(speed / p.m, 90), 340) * (0.6 + 0.6 * p.u) * (0.5 + 0.9 * gust) * p.m, k = v.t * (1.5 + p.v) + i * 2.4;
        V[0] = x * s - y * s * 0.3 * Math.sin(k); V[1] = y * s + x * s * 0.3 * Math.sin(k); V[2] = s * 0.45 * Math.sin(k * 1.3 + i); return V;
      };
      g.lineWidth = 0.9; g.strokeStyle = ink;
      scraps(v, fly, (sx, sy, p, i) => {
        const r = (3.4 + 3 * p.v) * (1.35 - p.d), roll = v.t * (3 + 3 * p.u) + i, flat = Math.max(Math.abs(Math.sin(roll)), 0.2) * 0.62;
        g.save();
        g.globalAlpha = p.a; g.translate(sx, sy); g.rotate(roll * 0.6); g.fillStyle = leaves[i % 5];
        g.beginPath();
        if(i % 5 % 3 === 1) g.rect(-r * 0.8, -r * flat, r * 1.6, r * flat * 2);
        else{ g.moveTo(-r * 1.3, 0); g.quadraticCurveTo(0, -r * 2 * flat, r * 1.2, 0); g.quadraticCurveTo(0, r * 2 * flat, -r * 1.3, 0); }
        g.fill(); g.stroke();
        g.restore();
      }, Math.round((kit.PHONE ? 12 : 25) * blow));
    }
  };
};
