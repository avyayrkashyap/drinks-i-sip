/* Apple Fifth Avenue, 767 Fifth Ave: the glass cube (Bohlin Cywinski Jackson, 2006; 15 panes since 2011) on the General
   Motors Building's plaza (Foster + Partners, 2019). The cube is 32 ft (9.75 m) each way, three panes to a side, with
   glass fins behind the joints, a mirrored stair drum inside and the lit apple hung over the door on Fifth. Round it, flush
   skylights and 18 mirrored "Skylenses", nine a side, with honey locusts and low fountains at both ends.
   Sources: Wikipedia, OpenStreetMap (cube and plaza outline), photographs. Coordinates: metres on the Manhattan grid from
   the cube's centre, u along 58th St (east), v up the avenue (north). */
import * as THREE from 'three';
import { prism, mesh, facadeMaterial } from './central-park-tower.js';

const ROT = -29 * Math.PI / 180, Z = 0.45, C = 4.875;      // the plaza stands three steps up from Fifth; C: half the cube
const LOGO = `M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701`;

const GLSL = /* glsl */`
Fa facade(vec4 f, vec3 n, vec3 v){
  Fa o; o.metal = 0.0; o.emit = vec3(0.0); o.rough = 0.6;
  vec3 lit = vec3(0.0);                                         // its own light after dark
  float k = floor(f.w + 0.5);
  if(k == 0.0){                                                 // granite paving
    vec2 q = f.xy / vec2(1.5, 0.75), w = fwidth(q); q.x += 0.5 * mod(floor(q.y), 2.0);
    float joint = 1.0 - band(fract(q.x), 0.02, 0.98, w.x) * band(fract(q.y), 0.04, 0.96, w.y);
    o.col = vec3(0.46, 0.455, 0.44) * (0.92 + 0.12 * h21(floor(q))) * (1.0 - 0.35 * joint * (1.0 - smoothstep(0.2, 0.6, w.y)));
  } else if(k == 1.0) o.col = vec3(0.36, 0.355, 0.34);          // benches and basins
  else if(k == 2.0){ o.col = vec3(0.58, 0.62, 0.62); lit = vec3(1.0, 0.93, 0.8) * 0.5; }   // frosted skylights
  else if(k == 3.0 || k == 5.0){                                // mirrored steel: painted, not emitted, or it would count as a window
    float roll = k == 5.0 ? sin(atan(n.y, n.x) * 9.0) * 0.25 : 0.0;
    o.col = mirror(n, v, 0.75, vec2(roll, 0.0)) * 0.9; lit = vec3(1.0, 0.9, 0.75) * 0.07;
  } else if(k == 4.0){ o.col = vec3(0.09, 0.28, 0.25); lit = vec3(0.35, 0.75, 0.65) * 0.3; }   // glass seen edge on
  else if(k == 6.0){ o.col = vec3(0.86); lit = vec3(1.5, 1.5, 1.45); }                         // the apple
  else if(k == 7.0){ o.col = vec3(0.5, 0.49, 0.46); lit = vec3(1.0, 0.92, 0.78) * 0.6; }     // the stairwell, bright from the store below
  else if(k == 8.0) o.col = vec3(0.10, 0.17, 0.19) + 0.4 * mirror(n, v, 0.1, vec2(0.0));      // water
  else {                                                        // the cube's panes
    o.col = vec3(0.50, 0.68, 0.65) + 0.5 * mirror(n, v, 0.1, vec2(0.0));
    lit = vec3(0.75, 0.95, 0.9) * (0.25 + 0.6 * exp(-max(f.y - 0.45, 0.0) / 2.5) * step(abs(n.z), 0.5));
  }
#ifdef WASHED
  wGlow += lit * uLamps.x;
#endif
  return o;
}`;

const TREES = [], [cos, sin] = [Math.cos(ROT), Math.sin(ROT)];
for(const s of [-1, 1]) for(let i = 0; i < 5; i++) for(const v of [23.5, 28]){
  const u = -9.5 + i * 5 + (v > 25 ? 1.2 : -0.6), y = s * v, r = Math.abs(Math.sin(i * 7.1 + y));
  TREES.push([u * cos - y * sin, u * sin + y * cos, 7.5 + 2 * r, 2 + 0.5 * r, i % 2 ? '#8fa04e' : '#7d9446', Z]);
}

export default {
  name: 'Apple Fifth Avenue',
  lng: -73.9729645, lat: 40.7638429,
  hide: { bins: [] },                                            // the city's footprints leave the cube out
  trees: TREES,
  build(){
    const o = { p:[], n:[], f:[] }, fine = { p:[], n:[], f:[] }, glass = { p:[], n:[], f:[] };     // fine: no ink, or the cube turns to iron
    const rect = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]], round = (u, v, r, n = 20) => Array.from({ length:n }, (_, i) => [u + r * Math.cos(i / n * 2 * Math.PI), v + r * Math.sin(i / n * 2 * Math.PI)]);
    // prism, but its top is the same stuff as its sides
    const solid = (ring, z0, z1, part, to = o) => { const i = to.f.length; prism(to, ring, z0, z1, part); for(let k = i + 3; k < to.f.length; k += 4) to.f[k] = part; };
    const add = (g, part, o = fine) => {
      g = g.index ? g.toNonIndexed() : g;
      const p = g.attributes.position.array, m = g.attributes.normal.array;
      for(let i = 0; i < p.length; i += 3){ o.p.push(p[i], p[i + 1], p[i + 2]); o.n.push(m[i], m[i + 1], m[i + 2]); o.f.push(p[i], p[i + 2], 1, part); }
    };

    // the plaza and its steps down to Fifth
    solid(rect(-11.4, -30.8, 16.5, 30.2), -3, Z, 0);
    for(const i of [0, 1]) solid(rect(-12.4 + i * 0.5, -22, -11.4, 22), -3, 0.15 * (i + 1), 0);

    // ponytail: skylights and Skylenses are laid out to the counts and the look of photographs, not from a survey
    const lens = [];
    for(const s of [-1, 1]) for(let i = 0; i < 3; i++) for(let j = 0; j < 3; j++) lens.push([-5.2 + i * 5.2, s * (8.2 + j * 4.2)]);
    for(const [u, v] of lens){
      const g = new THREE.LatheGeometry([[1.4, 0], [1.42, 0.2], [1.25, 0.42], [0.95, 0.46], [0.7, 0.36]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
      add(g.rotateX(Math.PI / 2).translate(u, v, Z), 3, o);
      solid(round(u, v, 0.72), Z, Z + 0.36, 2);
    }
    for(let i = 0; i < 6; i++) for(let j = -7; j <= 7; j++){
      const u = -8.6 + i * 4.6, v = j * 2.95 + (i % 2 ? 0.7 : -0.7);
      if(Math.max(Math.abs(u), Math.abs(v)) > C + 1.3 && Math.abs(v) < 20.5 && lens.every(([a, b]) => Math.hypot(a - u, b - v) > 2.3)) solid(round(u, v, 0.75), Z, Z + 0.03, 2);
    }
    for(const s of [-1, 1]){                                     // a fountain and benches at each end
      const y = s * 21;
      solid(rect(-9, y - 0.9, 11, y + 0.9), Z, Z + 0.35, 1); solid(rect(-8.7, y - 0.6, 10.7, y + 0.6), Z, Z + 0.37, 8);
      for(let i = 0; i < 4; i++) solid(rect(-9 + i * 5.4, s * 25.75 - 0.3, -5.6 + i * 5.4, s * 25.75 + 0.3), Z, Z + 0.5, 1);
    }

    // the cube: panes, the fins behind their joints, the edges
    const t = 0.05, top = Z + 2 * C, bar = (a, b, c, d, z0, z1, to = glass) => solid(rect(a, b, c, d), z0, z1, 4, to);
    solid(rect(-C, -C, C, C), Z, top, 9, glass);
    for(const s of [-1, 1]){
      for(const e of [-1, 1]) bar(s * C - t, e * C - t, s * C + t, e * C + t, Z, top + t, fine);
      for(const k of [-1, 1]){
        const x = k * C / 3, a = s > 0 ? C - 0.45 : -C, b = a + 0.45;
        bar(x - 0.03, a, x + 0.03, b, Z, top); bar(a, x - 0.03, b, x + 0.03, Z, top);
      }
      bar(-C, s * C - t, C, s * C + t, top - t, top + t, fine); bar(s * C - t, -C, s * C + t, C, top - t, top + t, fine);
    }
    for(const k of [-1, 1]){ const x = k * C / 3; bar(-C, x - 0.03, C, x + 0.03, top - 0.4, top); bar(x - 0.03, -C, x + 0.03, C, top - 0.4, top); }
    bar(-C - 1.4, -C / 3, -C + 0.6, C / 3, Z + 3.2, Z + 3.26);     // the canopy over the door
    solid(round(0, 0, 3.4, 32), Z, Z + 0.05, 7, fine);
    solid(round(0, 0, 1.25, 32), Z, Z + 2.3, 5, fine);

    // the apple, 1.85 m tall, from its outline: an SVG path of one M and relative c's a piece
    const shapes = LOGO.split('M').slice(1).map(d => {
      const n = d.match(/-?\d*\.?\d+/g).map(Number), s = new THREE.Shape().moveTo(n[0], -n[1]);
      for(let i = 2, x = n[0], y = n[1]; i + 5 < n.length; i += 6){
        s.bezierCurveTo(x + n[i], -y - n[i + 1], x + n[i + 2], -y - n[i + 3], x + n[i + 4], -y - n[i + 5]); x += n[i + 4]; y += n[i + 5];
      }
      return s;
    });
    const logo = new THREE.ExtrudeGeometry(shapes, { depth:2, bevelEnabled:false, curveSegments:6 }), k = 1.85 / 24;
    add(logo.translate(-12, 12, -1).scale(k, k, k).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).translate(-C + 0.25, 0, Z + 5.3), 6);

    const clear = facadeMaterial('apple-fifth-avenue', GLSL);
    Object.assign(clear, { transparent:true, opacity:0.24, depthWrite:false, side:THREE.DoubleSide });
    const g = new THREE.Group();
    g.add(mesh(o, facadeMaterial('apple-fifth-avenue', GLSL)), Object.assign(mesh(fine, facadeMaterial('apple-fifth-avenue', GLSL)), { userData:{ noInk:true } }), Object.assign(mesh(glass, clear), { userData:{ noShadow:true } }));
    g.rotation.z = ROT;
    return new THREE.Group().add(g);
  }
};
