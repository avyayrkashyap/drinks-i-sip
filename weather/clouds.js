/* Clouds, felt but never seen: nothing is drawn in the way. Broken cloud slides patches of shade over the city, streets, roofs
   and parks alike, with a wash's darker edge; as the sky closes over they melt into an even grey light with hardly a shadow,
   slate under heavy rain, pale in snow, and by night warm with the city's own glow. */
import * as THREE from 'three';

const FIELD = /* glsl */`
uniform vec3 uCloud;                                   // how dark a patch is, where the noise becomes one, and how far from the view they go
uniform vec4 uCloudAt;                                 // the view's centre, and how far the wind has carried them
float cloudHash(vec2 p){ vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cloudNoise(vec2 x){
  vec2 i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), f.x), mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float cloudShade(vec2 p, float reach){                 // bent and turned, to hide the noise's grid; the small lumps drift a little faster, so the shapes change
  vec2 q = p - uCloudAt.zw; q += 140.0 * sin(q.yx * vec2(0.0041, 0.0037) + vec2(0.0, 2.0));
  vec2 r = q - 0.15 * uCloudAt.zw;
  float k = 0.68 * cloudNoise(vec2(0.8 * q.x - 0.6 * q.y, 0.6 * q.x + 0.8 * q.y) / 680.0) + 0.32 * cloudNoise(vec2(0.34 * r.x + 0.94 * r.y, 0.34 * r.y - 0.94 * r.x) / 250.0) - uCloud.y;
  return uCloud.x * smoothstep(-0.03, 0.03, k) * (1.0 - 0.18 * smoothstep(0.03, 0.11, k)) * smoothstep(reach, 0.6 * reach, distance(p, uCloudAt.xy));
}`;

const uCloud = { value:new THREE.Vector3() }, uCloudAt = { value:new THREE.Vector4() }, uCloudSky = { value:new THREE.Vector4() };
const uCloudLand = { value:new THREE.DataTexture(new Uint8Array(4), 1, 1) }, uCloudBox = { value:new THREE.Vector4() };
export const uniforms = { uCloud, uCloudAt, uCloudSky, uCloudLand, uCloudBox };

export const wash = {
  head:FIELD + `
uniform vec4 uCloudSky;                                // a closed sky's light, and how far it has taken over from the sun's
float wCloud = 0.0;                                    // this point's share of a patch`,
  // what shades a roof is over the ground some way toward the sun from it, so a tower can stand up out of the shade into the light
  light:'if(uCloud.x > 0.0) lit *= 1.0 - (wCloud = cloudShade(W.xy - uWashSun.xy * W.z / max(uWashSun.z, 0.5), 2.0 * uCloud.z));',
  colour:'c *= 1.0 + uKey.a * (0.07 * uCloud.x - 0.3 * wCloud); if(uCloudSky.a > 0.0) c = mix(c, pigment * uCloudSky.rgb * (0.86 + 0.14 * N.z), uCloudSky.a);' };
export const shade = {
  head:FIELD + `
uniform sampler2D uCloudLand;                          // 0 where the ground these are cast on runs out, over the rivers
uniform vec4 uCloudBox;                                // its north-west corner, 1 / width, 1 / height`,
  dark:'if(uCloud.x > 0.0) wDark = max(wDark, cloudShade(vFocusXY, uCloud.z) * smoothstep(0.0, 0.4, texture2D(uCloudLand, (vFocusXY - uCloudBox.xy) * uCloudBox.zw).r));' };

const mix = (a, b, t) => a + (b - a) * t, clamp = x => Math.min(1, Math.max(0, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// How far the sky has closed over: not until it's more than half cloud, or it's raining or snowing in earnest
const closed = w => smooth(0.5, 1, Math.max(w.cloud, Math.min(1, 1.6 * Math.max(w.rain, w.snow))));

export function dim(d, w){
  const o = closed(w), heavy = o * w.rain, white = o * w.snow, night = d.lamps ** 3;
  if(!o) return d;
  const grey = c => c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15, to = (c, t, k) => c.map((v, i) => mix(v, clamp(t[i]), k));
  // a pale wash the brightness of the clear one: darker and bluer in rain, whiter in snow, and after dark lit from below
  const wash = (c, up) => { const g = mix(grey(c) * (1 - 0.36 * heavy), 1, 0.35 * white * (1 - night)); return to(c, [0.97, 1, 1.03 + 0.07 * heavy].map((k, i) => g * k + night * up * [0.1, 0.08, 0.085][i]), 0.9 * o); };
  return { ...d, sky:wash(d.sky, 1), horizon:wash(d.horizon, 0.8), key:to(d.key, Array(3).fill(grey(d.key)), 0.85 * o), strength:d.strength * (1 - 0.72 * o),
           tint:d.tint.map((v, i) => v * (1 - (1 - night) * ([0.05, 0.04, 0.02][i] * (o - white) + [0.15, 0.12, 0.07][i] * heavy))),
           lamps:mix(d.lamps, 1, 0.27 * smooth(0.45, 1, heavy)) };                          // windows light up in a downpour; any more by day and the street lamps' layers come on too, for nothing
}

export default ({ PHONE, toScene, redraw }) => {
  const drift = [0, 0];
  let speed = 0;                                         // metres a second, while there are patches to see moving
  // The ground is there to be shaded only in the city's own tiles. A texel to each corner between them, white where there's a tile all round it
  fetch('tiles/index.json').then(r => r.json()).then(({ z, tiles }) => {
    const has = new Set(tiles.map(([x, y]) => x + '/' + y)), [x0, x1, y0, y1] = [0, 1].flatMap(i => [Math.min, Math.max].map(f => f(...tiles.map(t => t[i])))), w = x1 - x0 + 2, h = y1 - y0 + 2;
    const data = Uint8Array.from({ length:w * h }, (_, i) => [0, 1, 2, 3].every(k => has.has(`${x0 + i % w - (k & 1)}/${y0 + Math.floor(i / w) - (k >> 1)}`)) * 255);
    const at = (x, y) => toScene(x / 2 ** z * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI), [ax, ay] = at(x0 - 0.5, y0 - 0.5), [bx, by] = at(x1 + 1.5, y1 + 1.5);
    uCloudBox.value.set(ax, ay, 1 / (bx - ax), 1 / (by - ay));
    uCloudLand.value = Object.assign(new THREE.DataTexture(data, w, h, THREE.RedFormat), { magFilter:THREE.LinearFilter, minFilter:THREE.LinearFilter, unpackAlignment:1, needsUpdate:true });
    redraw();
  });
  return {
    set(w, d){
      const o = closed(w), night = smooth(0.5, 1, d.lamps), c = Math.min(0.99, Math.max(0.01, w.cloud)), run = Math.hypot(...w.wind);
      // The cut makes the share of ground in shade w.cloud. The reach is city.js's NEAR, past which the ground has no shade; roofs and trees go on twice as far
      uCloud.value.set(smooth(0, 0.2, w.cloud) * (1 - o) * (1 - night), 0.5 + 0.105 * Math.log((1 - c) / c), PHONE ? 1200 : 2000);
      uCloudSky.value.set(...[[0.91, 0.76], [0.93, 0.71], [0.97, 0.70]].map(([day, dark], i) => mix(day * (1 - [0.16, 0.12, 0.03][i] * o * w.rain), dark, night)), 0.75 * o);
      w.wind.forEach((v, i) => { drift[i] = v * (2 + 10 / Math.max(run, 1)); });    // clouds ride a faster wind than the street's, and here a little faster still, to be seen to move
      speed = uCloud.value.x * d.strength > 0.03 && run > 0.1 ? Math.hypot(...drift) : 0;
    },
    frame(v){
      const at = uCloudAt.value;
      at.set(v.x, v.y, at.z + drift[0] * v.gap, at.w + drift[1] * v.gap);
      return speed && Math.min(Math.max(3000 * v.mpp / speed, 33), 300);      // their edges are soft: three pixels at a time will do, so a phone can rest
    } };
};
