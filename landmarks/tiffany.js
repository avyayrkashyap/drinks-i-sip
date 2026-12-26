/* Tiffany & Co., "The Landmark", 727 Fifth Avenue at 57th St (Cross & Cross, 1940; OMA's glass top, 2023). Seven storeys of
   limestone over pink granite, tall window bays in pairs with grey marble spandrels, the Atlas clock over the door, blue
   showcases at street level. On top, set back behind the parapet, a dark glass storey and then a box of slumped glass
   in a curtain of shallow curves, 53.5 m up, which glows after dark.
   Sources: OpenStreetMap building parts (plan and heights), NYC Building Footprints (BIN 1035792), Wikipedia, and
   photographs for the bays. Coordinates: metres on the Manhattan grid from the south-west corner, u along 57th St (east),
   v up Fifth (north). */
import * as THREE from 'three';
import { prism, mesh, facadeMaterial } from './central-park-tower.js';

const ROT = -29 * Math.PI / 180, L = 37.4, D = 26.1;

const GLSL = /* glsl */`
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0); o.rough = 0.7;
  vec3 lit = vec3(0.0);
  float z = f.y, k = f.w;
  const vec3 BLUE = vec3(0.02, 0.45, 0.42);
  if(k < -0.5) o.col = vec3(0.33, 0.31, 0.28);                  // roofs
  else if(k < 0.5){
    float x = f.x - 0.5 * f.z, w = max(fwidth(f.x), fwidth(z)), grid = smoothstep(0.15, 0.5, w);
    bool west = dot(n.xy, vec2(${Math.cos(ROT).toFixed(4)}, ${Math.sin(ROT).toFixed(4)})) < -0.7, north = dot(n.xy, vec2(${(-Math.sin(ROT)).toFixed(4)}, ${Math.cos(ROT).toFixed(4)})) > 0.7;
    vec2 q = vec2(f.x / 1.8 + 0.5 * mod(floor(z / 0.95), 2.0), z / 0.95);
    float joint = 1.0 - band(fract(q.x), 0.012, 0.988, w / 1.8) * band(fract(q.y), 0.025, 0.975, w / 0.95);
    o.col = mix(vec3(0.44, 0.365, 0.315), vec3(0.50, 0.44, 0.35), step(12.1, z)) * (0.94 + 0.1 * h21(floor(q)) * (1.0 - grid)) * (1.0 - 0.3 * joint * (1.0 - grid));
    if(z > 12.1 && z < 13.1) o.col *= mix(0.62 + 0.38 * band(fract((z - 12.1) / 0.25), 0.25, 1.0, w * 4.0), 0.8, grid);     // the ribbed course
    if(z > 38.4) o.col *= mix(0.78 + 0.3 * abs(sin(f.x * 1.8)), 0.95, grid);                                                // the scalloped parapet
    if(west || north){
      float S = west ? 7.35 : 6.9, N = west ? 1.0 : 2.0, i = clamp(floor(x / S + 0.5), -N, N), b = x - i * S, y = abs(b) - 1.45;   // bay, and place in its pair of windows
      float pane = 0.0, bars = 0.0, marble = 0.0, s = mod(z - 13.6, 4.3);
      if(z > 13.6 && z < 35.1){ float in_ = band(y, -1.0, 1.0, w); pane = in_ * band(s, 0.0, 3.0, w); marble = in_ - pane; bars = s / 0.75; }
      else if(z < 12.0){ pane = band(y, -0.88, 0.88, w) * band(z, 9.4, 11.3, w); bars = (z - 9.4) / 0.63; }
      if(pane > 0.0 || marble > 0.0){
        float steel = max(1.0 - band(fract(y / 0.5), 0.07, 0.93, w * 2.0), 1.0 - band(fract(bars), 0.05, 0.95, w / 0.7)) * (1.0 - grid) + 0.15 * grid;
        o.col = mix(o.col, vec3(0.13, 0.145, 0.17) * (0.8 + 0.4 * h21(floor(vec2(x, z) * 1.3))), marble);
        o.col = mix(o.col, mix(vec3(0.05, 0.055, 0.06), vec3(0.38), steel), pane);
        o.emit = pane * (1.0 - steel) * mirror(n, v, 0.16, vec2(h21(vec2(i, floor(z / 4.3))) - 0.5, 0.0) * 0.04);
        o.rough = 0.2;
      }
      if(z < 7.8){
        bool door = i == 0.0;
        float frame = band(b, door ? -2.8 : -1.95, door ? 2.8 : 1.95, w) * band(z, door ? -1.0 : 0.6, door ? 7.6 : 6.0, w);
        float show = band(b, door ? -1.85 : -1.6, door ? 1.85 : 1.6, w) * band(z, door ? -1.0 : 0.9, 5.6, w);
        o.col = mix(o.col, door ? vec3(0.52, 0.45, 0.36) : vec3(0.36, 0.27, 0.23), frame);
        o.col = mix(o.col, door ? vec3(0.09, 0.07, 0.05) : BLUE * (0.55 + 0.45 * z / 5.6), show);
        lit = show * (door ? vec3(0.75, 0.52, 0.28) : vec3(0.12, 0.62, 0.58)) * (0.45 + 0.45 * exp(-abs(z - 3.0)));
      }
    }
  } else if(k < 1.5){ o.col = vec3(0.05, 0.06, 0.07); o.emit = mirror(n, v, 0.2, vec2(0.0)); o.rough = 0.15; }   // the dark storey behind the parapet
  else if(k < 2.5){                                             // slumped glass: shallow curves side by side, over a floor line
    float t = f.x / 1.25, w = fwidth(t), c = mix(abs(fract(t) - 0.5) * 2.0, 0.5, smoothstep(0.3, 0.8, w));
    float rail = max(1.0 - band(z, 44.85, 53.2, 0.05), band(z, 49.0, 49.25, 0.05));
    o.col = mix(mix(vec3(0.70, 0.75, 0.77), vec3(0.30, 0.37, 0.41), c * c), vec3(0.30, 0.32, 0.33), rail) * (0.75 + 0.5 * mirror(n, v, 0.15, vec2(0.6 * (fract(t) - 0.5), 0.0)).b);
    lit = vec3(0.60, 0.72, 0.82) * (0.12 + 0.37 * (1.0 - c) * (1.0 - c)) * (1.0 - 0.7 * rail) * mix(1.0, 0.65, smoothstep(45.0, 53.0, z));
  } else if(k < 3.5) o.col = vec3(0.13, 0.21, 0.17);            // Atlas, in green bronze
  else if(k < 4.5){ o.col = vec3(0.60, 0.46, 0.18); lit = vec3(1.0, 0.78, 0.38) * 0.7; }                          // the clock's face
  else if(k < 5.5){ o.col = BLUE; lit = BLUE * 0.25; }          // flags
  else o.col = vec3(0.34, 0.33, 0.31);                          // poles, soffit, canopy
#ifdef WASHED
  wGlow += lit * uLamps.x;
#endif
  return o;
}`;

export default {
  name: 'Tiffany & Co.',
  lng: -73.9737796, lat: 40.7625939,
  hide: { bins: ['1035792'] },
  build(){
    const o = { p:[], n:[], f:[] }, fine = { p:[], n:[], f:[] }, rect = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]];
    const add = (g, part) => {
      g = g.index ? g.toNonIndexed() : g;
      const p = g.attributes.position.array, m = g.attributes.normal.array;
      for(let i = 0; i < p.length; i += 3){ fine.p.push(p[i], p[i + 1], p[i + 2]); fine.n.push(m[i], m[i + 1], m[i + 2]); fine.f.push(p[i], p[i + 2], 1, part); }
    };
    const box = (u, v, z, U, V, Z, part) => add(new THREE.BoxGeometry(U, V, Z).translate(u, v, z), part);
    prism(o, rect(0, 0, L, D), -3, 39, 0);
    for(const [a, b, c, d] of [[0, 0, 0.6, D], [0.6, D - 0.6, L, D]]) prism(o, rect(a, b, c, d), 39, 40, 0);   // the parapet, to the two streets
    prism(o, rect(-0.15, -0.0, L, D + 0.15), 12, 12.25, 6); prism(o, rect(-0.15, -0.0, L, D + 0.15), 13, 13.2, 6);
    prism(o, rect(4, 0, L, D - 4), 39, 44.6, 1);
    prism(o, rect(2.2, 0, L, D - 2.3), 44.5, 53.5, 2, 3);
    prism(o, rect(9.5, 4.5, 22.5, 13.5), 53.5, 55.7, 6);                           // plant on the roof

    // Atlas and his clock, over the door on Fifth
    const y = D / 2, limb = (a, b, r) => {
      const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A);
      add(new THREE.CylinderGeometry(r * 0.85, r, d.length(), 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate(...A.addScaledVector(d, 0.5)), 3);
    };
    box(-0.35, y, 8.5, 0.8, 1.1, 0.7, 6);
    for(const s of [-1, 1]){
      limb([-0.5, y + s * 0.2, 8.85], [-0.5, y + s * 0.16, 10.2], 0.17);
      limb([-0.5, y + s * 0.34, 11.15], [-0.55, y + s * 0.62, 11.7], 0.1); limb([-0.55, y + s * 0.62, 11.7], [-0.5, y + s * 0.5, 12.2], 0.09);
    }
    limb([-0.5, y, 10.1], [-0.5, y, 11.3], 0.34); add(new THREE.SphereGeometry(0.2, 8, 6).translate(-0.55, y, 11.55), 3);
    add(new THREE.CylinderGeometry(0.78, 0.78, 0.4, 24).rotateZ(Math.PI / 2).translate(-0.45, y, 12.75), 3);
    add(new THREE.CylinderGeometry(0.64, 0.64, 0.44, 24).rotateZ(Math.PI / 2).translate(-0.47, y, 12.75), 4);

    box(-0.8, y, 3.9, 1.6, 4.2, 0.3, 6); box(12.4 + 6.3, D + 0.8, 3.9, 4.2, 1.6, 0.3, 6);      // canopies over the two doors
    for(const v of [y - 7.3, y + 7.3]){ limb([0, v, 7.6], [-2.6, v, 10.2], 0.05); box(-2.1, v, 8.6, 1.3, 0.06, 2.1, 5); }   // flags on Fifth
    for(const u of [L / 2 - 13.8, L / 2 + 13.8]){ limb([u, D, 7.6], [u, D + 2.6, 10.2], 0.05); box(u, D + 2.1, 8.6, 0.06, 1.3, 2.1, 5); }

    const g = new THREE.Group().add(mesh(o, facadeMaterial('tiffany', GLSL)), Object.assign(mesh(fine, facadeMaterial('tiffany', GLSL)), { userData:{ noInk:true } }));   // ink would drown Atlas
    g.position.set(-L / 2, -D / 2, 0);
    const turn = new THREE.Group().add(g);
    turn.rotation.z = ROT;
    return new THREE.Group().add(turn);
  }
};
