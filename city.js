/* Buildings and trees drawn by three.js inside a MapLibre map, streamed in map tiles.

   The scene is in metres: x east, y north, z altitude above sea level. With terrain on,
   MapLibre's custom-layer matrix takes absolute altitude, so every object sits on the
   elevation sampled from the same Terrarium tiles MapLibre drapes its ground over.

   Tiles come from tiles/ (built by scripts/tiles.py), and city-worker.js turns each one into
   GPU-ready arrays off the main thread. Buildings load out to FAR metres from the view's
   centre, trees and their ground shadows to NEAR; the sun's shadow map follows the view. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadLandmarks } from './landmarks/index.js';

const EARTH = 2 * Math.PI * 6371008.8;                    // MapLibre's circumference
export const SUN_AZIMUTH = 215;                          // south-west, mid-afternoon
const SUN = (az => new THREE.Vector3(Math.sin(az) * Math.cos(0.63), Math.cos(az) * Math.cos(0.63), Math.sin(0.63)))
  (SUN_AZIMUTH * Math.PI / 180);                          // unit vector toward the sun, 36° up

const mercator = (lng, lat) => [(lng + 180) / 360,
  (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2];

const PHONE = matchMedia('(pointer: coarse)').matches;   // phones get a nearer horizon and coarser shadows
const NEAR = PHONE ? 1200 : 2000, FAR = PHONE ? 3000 : 5000;

export function cityLayer({ origin, onStatus = () => {} }){
  const [ox, oy] = mercator(...origin);
  const s = 1 / (EARTH * Math.cos(origin[1] * Math.PI / 180));      // mercator units per metre
  const L = new THREE.Matrix4().makeTranslation(ox, oy, 0).scale(new THREE.Vector3(s, -s, s));

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xcfe0f2, 0x8a8378, 1.7));
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(PHONE ? 2048 : 4096);
  const reach = NEAR + 500;
  Object.assign(sun.shadow.camera, { left:-reach, right:reach, top:reach, bottom:-reach, near:100, far:12000 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.8;
  scene.add(sun, sun.target);

  const buildingMaterial = facadeMaterial();
  const foliage = { broadleaf:[broadleafCrown(), ...leafMaterials(false)], conifer:[coniferCrown(), ...leafMaterials(true)] };
  const trunk = wood(), bark = new THREE.MeshStandardMaterial({ color:0x3a3029, roughness:1 });
  const shade = new THREE.ShadowMaterial({ color:0x1b2533, opacity:0.38 });
  const statueShapes = statueModels();
  const metal = new THREE.MeshStandardMaterial({ roughness:0.4, metalness:0.35 });   // tinted per statue
  const stone = new THREE.MeshStandardMaterial({ roughness:0.8 });
  const fountain = {
    stone:new THREE.MeshStandardMaterial({ color:new THREE.Color(0.30, 0.29, 0.28), roughness:0.6, side:THREE.DoubleSide }),
    bronze:new THREE.MeshStandardMaterial({ color:new THREE.Color(0.10, 0.075, 0.05), roughness:0.4, metalness:0.35 }),
    water:new THREE.MeshStandardMaterial({ color:new THREE.Color(0.03, 0.08, 0.09), roughness:0.06, metalness:0.2 }),
    falls:new THREE.MeshStandardMaterial({ color:0xdfeaf0, transparent:true, opacity:0.32, depthWrite:false, side:THREE.DoubleSide })};

  /* ------------------------------------------------------------ streaming */
  const tiles = new Map();          // 'x/y' -> { x, y, d, state, mesh, near, data }
  const workers = Array.from({ length:Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 1)) }, () => {
    const w = new Worker(new URL('./city-worker.js', import.meta.url), { type:'module' });
    w.postMessage({ origin:{ ox, oy, s } });
    w.onmessage = ({ data }) => { idle.push(w); arrived(data); pump(); };
    return w;
  });
  const idle = [...workers];
  let index = null, map = null, renderer = null, lastUpdate = 0, marks = [];
  let sunAt = null, shadowsDirty = true, lastShadows = 0;
  // The workers learn which buildings the landmarks replace before they're sent any tile.
  Promise.all([fetch('tiles/index.json').then(r => r.json()), loadLandmarks()]).then(([j, list]) => {
    const hide = list.flatMap(l => l.hide?.bins || []);
    for(const w of workers) w.postMessage({ hide });
    marks = list.map(l => { const [mx, my] = mercator(l.lng, l.lat); return { ...l, x:(mx - ox) / s, y:(oy - my) / s, group:null }; });
    index = j;
    update();
  });

  // Which tiles to keep: near the view's centre and on screen; drop those well past FAR.
  function update(){
    if(!index || !map) return;
    const N = 2 ** index.z, c = map.getCenter(), [cx, cy] = mercator(c.lng, c.lat);
    const b = map.getBounds(), [bx0, by0] = mercator(b.getWest(), b.getNorth()), [bx1, by1] = mercator(b.getEast(), b.getSouth());
    const metresTo = (x, y) => Math.hypot(Math.max(x / N - cx, 0, cx - (x + 1) / N), Math.max(y / N - cy, 0, cy - (y + 1) / N)) / s;
    for(const [x, y] of index.tiles){
      const k = x + '/' + y, d = metresTo(x, y), t = tiles.get(k);
      if(t){ t.d = d; continue; }
      const onScreen = (x + 1) / N > bx0 && x / N < bx1 && (y + 1) / N > by0 && y / N < by1;
      if(d < FAR && onScreen) tiles.set(k, { x, y, d, state:'queued' });
    }
    for(const [k, t] of tiles){
      if(t.d > FAR + 1500) drop(k, t);
      else if(t.state === 'ready') showNear(t, t.d < NEAR);
    }
    pump();
    placeLandmarks(cx, cy);
    aimSun(cx, cy);
    report();
  }

  /* Hand-built landmarks: built once they're within sight (one per update, so a big one never
     stalls a pan), and stood on the terrain MapLibre is drawing at their anchor. */
  function placeLandmarks(cx, cy){
    const vx = (cx - ox) / s, vy = (oy - cy) / s;
    const next = marks.filter(l => !l.group && Math.hypot(l.x - vx, l.y - vy) < FAR + 1000)
      .sort((a, b) => Math.hypot(a.x - vx, a.y - vy) - Math.hypot(b.x - vx, b.y - vy))[0];
    if(!next) return;
    const z = map.queryTerrainElevation([next.lng, next.lat]);
    if(z == null){ setTimeout(update, 500); return; }           // terrain not in yet
    try{ next.group = next.build(); }
    catch(err){ console.warn('landmark', next.slug, err); next.group = new THREE.Group(); }
    next.group.position.set(next.x, next.y, z);
    next.group.traverse(o => { if(o.isMesh) o.castShadow = o.receiveShadow = true; });
    scene.add(next.group);
    shadowsDirty = true;
    map.triggerRepaint();
    setTimeout(update, 50);                                     // then the next one in sight, if any
  }

  function pump(){
    while(idle.length){
      let next = null;
      for(const t of tiles.values()) if(t.state === 'queued' && (!next || t.d < next.d)) next = t;
      if(!next) return;
      next.state = 'loading';
      idle.pop().postMessage({ id:next.x + '/' + next.y, x:next.x, y:next.y, z:index.z, q:index.q });
    }
  }

  function arrived(data){
    const t = tiles.get(data.id);
    if(!t || t.state !== 'loading') return;                    // dropped while it was being built
    if(data.error){ t.state = 'failed'; console.warn('tile', data.id, data.error); return; }
    t.state = 'ready';
    t.data = data;
    const b = data.buildings;
    if(b.idx.length){
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(b.nor, 3, true));
      g.setAttribute('aFacade', new THREE.BufferAttribute(b.fac, 3));
      g.setAttribute('aInfo', new THREE.BufferAttribute(b.info, 4));
      g.setAttribute('aBay', new THREE.BufferAttribute(b.bay, 4));
      g.setIndex(new THREE.BufferAttribute(b.idx, 1));
      g.computeBoundingSphere();
      t.mesh = new THREE.Mesh(g, buildingMaterial);
      t.mesh.castShadow = t.mesh.receiveShadow = true;
      scene.add(t.mesh);
    }
    showNear(t, t.d < NEAR);
    shadowsDirty = true;
    map?.triggerRepaint();
    report();
  }

  // Trees, statues and the ground that catches their shadows only exist near the view.
  function showNear(t, on){
    if(on === !!t.near) return;
    if(!on){
      for(const m of t.near.children){ if(m.isInstancedMesh) m.dispose(); else if(!m.userData.shared) m.geometry.dispose(); }
      scene.remove(t.near);
      t.near = null;
      shadowsDirty = true;
      return;
    }
    t.near = new THREE.Group();
    for(const [kind, { mat, col }] of Object.entries(t.data.trees)){
      const [crown, leaves, depth] = foliage[kind], n = mat.length / 16;
      const top = new THREE.InstancedMesh(crown, leaves, n), stem = new THREE.InstancedMesh(trunk, bark, n);
      top.instanceMatrix.array.set(mat);
      stem.instanceMatrix.array.set(mat);
      top.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
      top.customDepthMaterial = depth;
      for(const m of [top, stem]){ m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); }
      top.boundingSphere.radius += 15;                       // leaf cards reach past the instance centres
      t.near.add(top, stem);
    }
    for(const [key, { mat, col }] of Object.entries(t.data.statues)){
      const [kind, finish] = key.split(':');
      if(kind === 'bethesda'){
        for(const [part, material] of Object.entries(fountain)){
          const m = new THREE.Mesh(statueShapes.bethesda[part], material);
          m.matrixAutoUpdate = false;
          m.matrix.fromArray(mat);
          m.castShadow = part !== 'falls';
          m.receiveShadow = true;
          m.userData.shared = true;
          t.near.add(m);
        }
        continue;
      }
      const m = new THREE.InstancedMesh(statueShapes[kind], finish === 'metal' ? metal : stone, mat.length / 16);
      m.instanceMatrix.array.set(mat);
      m.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      t.near.add(m);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(t.data.ground.pos, 3));
    g.setIndex(new THREE.BufferAttribute(t.data.ground.idx, 1));
    g.computeBoundingSphere();
    const ground = new THREE.Mesh(g, shade);
    ground.receiveShadow = true;
    t.near.add(ground);
    scene.add(t.near);
    shadowsDirty = true;
  }

  function drop(k, t){
    if(t.near) showNear(t, false);
    if(t.mesh){ scene.remove(t.mesh); t.mesh.geometry.dispose(); }
    tiles.delete(k);
  }

  // Keep the shadow map centred on the view; it is redrawn only when something changed.
  function aimSun(cx, cy){
    const x = (cx - ox) / s, y = (oy - cy) / s;
    if(sunAt && Math.hypot(x - sunAt[0], y - sunAt[1]) < 400) return;
    sunAt = [x, y];
    sun.target.position.set(x, y, 20);
    sun.position.copy(SUN).multiplyScalar(6000).add(sun.target.position);
    sun.target.updateMatrixWorld();
    shadowsDirty = true;
  }

  function report(){
    let ready = 0, waiting = 0, nb = 0, nt = 0, ns = 0;
    for(const t of tiles.values()){
      if(t.state === 'ready'){ ready++; nb += t.data.counts[0]; if(t.near){ nt += t.data.counts[1]; ns += t.data.counts[2]; } }
      else if(t.state !== 'failed') waiting++;
    }
    onStatus({ tiles:ready, waiting, buildings:nb, trees:nt, statues:ns, landmarks:marks.filter(l => l.group).length });
  }

  const camera = new THREE.Camera();
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
  const m = new THREE.Matrix4(), inv = new THREE.Matrix4(), eye = new THREE.Vector4(), p0 = new THREE.Vector3();

  return {
    id:'city', type:'custom', renderingMode:'3d',
    onAdd(mapInstance, gl){
      map = mapInstance;
      renderer = new THREE.WebGLRenderer({ canvas:map.getCanvas(), context:gl });
      renderer.autoClear = false;
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = false;
      map.on('moveend', update);
      map.on('move', () => { const now = performance.now(); if(now - lastUpdate > 300){ lastUpdate = now; update(); } });
      update();
    },
    onRemove(){ workers.forEach(w => w.terminate()); },
    render(gl, args){
      m.fromArray(args.defaultProjectionData.mainMatrix).multiply(L);
      // The camera sits where clip-space w is zero. Giving three.js a real eye position keeps
      // specular highlights and glass reflections right; the view keeps world axes.
      eye.set(0, 0, 1, 0).applyMatrix4(inv.copy(m).invert());
      eye.divideScalar(eye.w);
      // which way is screen-right and screen-up in the scene, for the camera-facing leaf cards
      const c0 = p0.set(0, 0, 0.5).applyMatrix4(inv).clone();
      CAM.right.value.copy(p0.set(1, 0, 0.5).applyMatrix4(inv)).sub(c0).normalize();
      CAM.up.value.copy(p0.set(0, 1, 0.5).applyMatrix4(inv)).sub(c0).normalize();
      camera.matrixWorld.makeTranslation(eye.x, eye.y, eye.z);
      camera.matrixWorldInverse.makeTranslation(-eye.x, -eye.y, -eye.z);
      camera.projectionMatrix.copy(m).multiply(camera.matrixWorld);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      // redraw shadows at most every 300 ms while tiles are streaming in
      const now = performance.now();
      if(shadowsDirty && now - lastShadows > 300){ renderer.shadowMap.needsUpdate = true; shadowsDirty = false; lastShadows = now; }
      else if(shadowsDirty) setTimeout(() => map.triggerRepaint(), 320);
      renderer.resetState();
      renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      renderer.render(scene, camera);
    }
  };
}

/* ---------------------------------------------------------------- BUILDINGS */
// Geometry comes from city-worker.js; buildings() there describes aFacade, aInfo and aBay.
function facadeMaterial(){
  const mat = new THREE.MeshStandardMaterial({ roughness:0.85, metalness:0 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uSun = { value:SUN };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aFacade; attribute vec4 aInfo, aBay; varying vec3 vFacade; varying vec4 vInfo, vBay;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFacade = aFacade; vInfo = aInfo; vBay = aBay;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FACADE_GLSL)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        Facade fa = facade(normalize(vNormal)); diffuseColor.rgb = fa.color; roughnessFactor = fa.rough;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = fa.n;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += fa.emit;')
      // the shadow map is far too coarse for the shadows of sills, cornices and fire escapes; facade() draws those
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );', '$& directLight.color *= fa.sun;'));
  };
  return mat;
}

/* Facades in metres, colours linear. Styles (city-worker.js): 1 row house, 2 tenement, 3 pre-war
   apartment house, 4 loft or pre-war commercial, 5 post-war, 6 office, 7 curtain wall. Windows are
   recessed openings: the line of sight meets a jamb, the sill or the head, or the glass, which
   mirrors the sky and city by Fresnel and shows a room behind it (interior mapping). Past a few
   pixels a window, the grid averages to its mean tone instead of shimmering. */
const FACADE_GLSL = /* glsl */`
uniform vec3 uSun;
varying vec3 vFacade; varying vec4 vInfo, vBay;
struct Facade { vec3 color; float rough; vec3 emit; vec3 n; float sun; };
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float band(float f, float a, float b, float w){ return smoothstep(a - w, a + w, f) - smoothstep(b - w, b + w, f); }
float box(vec2 p, vec2 a, vec2 b, vec2 w){ return band(p.x, a.x, b.x, w.x) * band(p.y, a.y, b.y, w.y); }
float fresnel(float f0, vec3 n, vec3 v){ return f0 + (1.0 - f0) * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0); }

// What glass mirrors: the sky over a hazy skyline that steps along the horizon; looking down,
// the city below in ~30 m patches of roof, street and facade; and the neighbours across the street
// (25-65 m off, on 35 m lots of hashed heights). P: world x, y and height above grade, so a tower's
// crown mirrors sky while its lower floors mirror the buildings facing them. k varies it per building.
vec3 env(vec3 r, vec3 P, float k){
  float az = atan(r.y, r.x) * 5.0 + k, hr = max(length(r.xy), 0.05), dist = 25.0 + 40.0 * fract(k * 1.7);
  float top = 0.03 + 0.12 * h21(vec2(floor(az), 1.0)) * h21(vec2(floor(az * 3.0), 2.0)) + 0.04 * h21(vec2(floor(az * 3.0), 7.0));
  vec3 c = mix(vec3(0.80, 0.84, 0.88), vec3(0.30, 0.47, 0.72), sqrt(clamp(r.z, 0.0, 1.0)));
  c = mix(mix(vec3(0.30, 0.31, 0.33), vec3(0.62, 0.66, 0.71), h21(vec2(floor(az * 2.0), 3.0))), c, smoothstep(top - 0.01, top + 0.01, r.z));
  if(r.z < 0.0){
    float t = (P.z + 2.0) / -r.z;                                      // to the ground
    vec3 below = mix(vec3(0.06, 0.065, 0.07), vec3(0.34, 0.31, 0.27), h21(floor((P.xy + r.xy * t) / 30.0) + k));
    c = mix(below, c, smoothstep(150.0, 700.0, t * hr));
  }
  vec2 lot = floor((P.xy + r.xy / hr * dist) / 35.0);
  float z = P.z + r.z * dist / hr;                                     // the ray's height when it gets across the street
  vec3 near = mix(vec3(0.10, 0.105, 0.11), vec3(0.36, 0.33, 0.29), h21(lot.yx + k));   // a facade in shade or sun
  return mix(c, near, smoothstep(1.0, -1.0, z - 12.0 - 140.0 * pow(h21(lot + k), 3.0)) * step(0.0, z));
}

// A room behind the glass, by interior mapping. g: point on the glass (x from the window's centre,
// y up from the room's floor); s: the line of sight's sideways and upward drift per metre into the
// building; w: half the room's width; ceil: its height. Daylit from the window, dimmer deeper in.
vec3 room(vec2 g, vec2 s, float w, float ceil, float id, float lamps){
  float depth = 3.0 + 5.0 * fract(id * 7.31);
  vec2 t2 = vec2(w - sign(s.x) * g.x, s.y > 0.0 ? ceil - g.y : g.y) / max(abs(s), vec2(1e-4));
  float t = min(depth, min(t2.x, t2.y));
  vec3 hit = vec3(g + s * t, t);
  vec3 paint = mix(vec3(0.62, 0.58, 0.52), vec3(0.48, 0.53, 0.57), fract(id * 3.7)) * (0.8 + 0.2 * fract(id * 11.3));
  vec3 c;
  if(t == depth){                                      // back wall, with a sofa, desk or shelves against it
    float f = fract(id * 5.1);
    c = paint * (1.0 - 0.7 * step(hit.y, 0.5 + f) * step(abs(hit.x - (f - 0.5) * w), 0.4 + 0.5 * w * fract(id * 2.3)));
  }
  else if(t == t2.x) c = paint;
  else if(s.y > 0.0) c = vec3(0.6) * (1.0 + lamps * 5.0 * step(0.8, fract(hit.z / 1.8)) * step(0.5, fract(hit.x / 1.2 + 0.25)));
  else c = mix(vec3(0.16, 0.10, 0.06), vec3(0.19, 0.19, 0.20), step(0.5, fract(id * 13.7)));   // wood or carpet
  return c * (0.02 + 0.15 * exp(-0.45 * hit.z) + 0.06 * lamps);   // daylight outside: rooms read dim
}

Facade facade(vec3 N){
  Facade o;
  o.n = N; o.sun = 1.0; o.emit = vec3(0.0); o.rough = 0.85;
  float type = vInfo.x, seed = vInfo.y / 255.0, part = floor(vInfo.w + 0.5), H = vFacade.z;
  if(part == 1.0){                                     // roof: tar and gravel
    float g = 0.10 + 0.07 * seed + 0.02 * h21(floor(vFacade.xy * 0.7));
    o.color = vec3(g, g * 0.97, g * 0.93); o.rough = 0.95;
    return o;
  }
  vec3 wall;
  if(type < 0.5)      wall = mix(vec3(0.24, 0.07, 0.04), vec3(0.34, 0.12, 0.07), seed);   // red brick
  else if(type < 1.5) wall = mix(vec3(0.12, 0.055, 0.035), vec3(0.17, 0.085, 0.055), seed); // brownstone
  else if(type < 2.5) wall = mix(vec3(0.48, 0.41, 0.30), vec3(0.60, 0.54, 0.42), seed);   // limestone
  else if(type < 3.5) wall = mix(vec3(0.45, 0.43, 0.38), vec3(0.58, 0.56, 0.51), seed);   // buff, tan and white brick
  else if(type < 4.5) wall = mix(vec3(0.16, 0.18, 0.20), vec3(0.28, 0.30, 0.32), seed);   // curtain-wall metal
  else if(type < 5.5) wall = mix(vec3(0.60, 0.56, 0.47), vec3(0.70, 0.66, 0.58), seed);   // stucco
  else if(type < 6.5) wall = mix(vec3(0.26, 0.25, 0.24), vec3(0.36, 0.35, 0.33), seed);   // granite
  else if(type < 7.5) wall = mix(vec3(0.40, 0.39, 0.37), vec3(0.50, 0.49, 0.46), seed);   // concrete
  else                wall = mix(vec3(0.62, 0.54, 0.40), vec3(0.72, 0.65, 0.52), seed);   // glazed terracotta
  bool glass = abs(type - 4.0) < 0.5;
  // sills, lintels, bases and cornices: limestone or brownstone on brick, the wall's own stone otherwise
  vec3 trim = type < 0.5 || abs(type - 3.0) < 0.5 ? (fract(seed * 3.1) < 0.7 ? vec3(0.50, 0.45, 0.36) : vec3(0.15, 0.08, 0.05)) : wall * 1.12;
  float style = floor(vBay.z + 0.5), n = floor(vBay.x + 0.5), bw = max(vBay.y / 10.0, 0.1), bits = floor(vBay.w + 0.5);
  float code = mod(bits, 4.0);
  bool shops = mod(bits, 8.0) > 3.5, cornice = bits > 7.5, street = code > 2.5;
  vec2 cor = style < 1.5 ? vec2(0.45, 0.6) : style < 2.5 ? vec2(0.75, 0.9) : style < 3.5 ? vec2(0.9, 1.2) : vec2(0.6, 0.9);
  vec3 V = normalize(vViewPosition), T = vec3(-N.y, N.x, 0.0), Z = vec3(0.0, 0.0, 1.0);
  vec3 P = vec3(cameraPosition.xy - vViewPosition.xy, vFacade.y);       // for reflections
  vec3 st = vec3(dot(uSun, T), uSun.z, dot(uSun, N));
  vec2 drop = st.z > 0.05 ? min(abs(st.xy / st.z), 3.0) * sign(st.xy) : vec2(0.0);   // a ledge's shadow, per metre it sticks out
  vec2 p = vec2(vFacade.x * bw, vFacade.y);            // metres along the facade and up from grade (stoops, cornices: x is metres)
  if(part > 1.5) p.x = vFacade.x;
  vec2 aa = max(fwidth(p), vec2(1e-4));
  float det = 1.0 - smoothstep(0.03, 0.1, max(aa.x, aa.y));   // sash bars, reveals and mouldings fade out past ~5 cm a pixel
  float grime = mix(0.62, 1.0, smoothstep(0.0, 7.0, p.y));

  if(part == 2.0){                                     // cornice: brackets under a crown, pressed metal on row houses and tenements
    vec3 c = style < 2.5 ? mix(vec3(0.05, 0.045, 0.04), vec3(0.42, 0.40, 0.35), step(0.55, seed)) : trim;
    float z = (p.y - H + cor.y) / cor.y;
    if(N.z > 0.5) c *= 0.55;
    else if(N.z < -0.5) c *= 0.8;
    else c *= mix(1.0, (z > 0.8 ? 1.1 : z > 0.62 ? 0.75 + 0.35 * step(0.5, fract(p.x / 0.16)) : 0.7 + 0.4 * step(0.6, fract(p.x / 0.7))), det);
    o.color = c; o.rough = 0.7;
    return o;
  }
  if(part == 3.0){                                     // stoop: treads lit from above, risers facing the street
    o.color = (type < 1.5 && type > 0.5 ? wall : vec3(0.15, 0.08, 0.05)) * 1.1;
    if(N.z > 0.2 && fract(p.y / 0.19) < 0.4 && det > 0.5) o.n = normalize(vec3(N.xy, 0.0));
    else if(N.z > 0.2) o.n = Z;
    return o;
  }
  if(n < 0.5){                                         // blank: a party wall, plain common brick often parged grey, or a bulkhead
    vec3 c = code == 1.0 ? (glass ? vec3(0.40, 0.39, 0.37) : mix(vec3(0.20, 0.085, 0.055), vec3(0.32, 0.31, 0.29), step(0.65, seed)))
                         : glass ? vec3(0.30, 0.30, 0.31) : wall;
    o.color = c * (0.9 + 0.1 * h21(vec2(floor(p.x / 2.3), seed))) * grime;
    return o;
  }

  // storeys: a row house's raised basement, the ground (or parlour) floor, then PLUTO's storey height
  float fh = max(vInfo.z / 10.0, 2.5), b0 = style == 1.0 ? 1.5 : 0.0, g1 = b0 + (H > 9.0 ? 1.3 : 1.0) * fh;
  float j, ly, hs;
  if(p.y < b0){ j = -1.0; ly = p.y; hs = b0; }
  else if(p.y < g1){ j = 0.0; ly = p.y - b0; hs = g1 - b0; }
  else { float q = (p.y - g1) / fh; j = 1.0 + floor(q); ly = fract(q) * fh; hs = fh; }
  float k = floor(vFacade.x), fx = (fract(vFacade.x) - 0.5) * bw;     // bay, and metres from its centre
  float far = smoothstep(0.25, 0.6, max(aa.x / bw, aa.y / fh));       // past this the grid averages out
  float roofline = H - (cornice ? cor.y + 0.25 : glass ? 0.4 : 0.6);   // nothing in the parapet or the cornice's frieze
  vec3 vt = vec3(dot(V, T), V.z, dot(V, N));                          // toward the eye: along, up, out of the wall

  if(style == 7.0){                                    // curtain wall: mullions every bay, a spandrel across each floor slab
    vec3 tint = seed < 0.33 ? vec3(0.55, 0.78, 0.76) : seed < 0.66 ? vec3(0.62, 0.66, 0.70) : vec3(0.80, 0.64, 0.48);
    bool lobby = j < 0.5 && street;
    float dm = abs(fract(vFacade.x + 0.5) - 0.5) * bw;
    float metal = 1.0 - smoothstep(0.035, 0.035 + aa.x, dm);
    float spand = lobby ? 0.0 : 1.0 - band(ly, 0.85, hs - 0.3, aa.y);
    spand = max(spand, step(roofline, p.y));
    if(!lobby) metal = max(metal, band(ly, 0.82, 0.88, aa.y) + band(ly, hs - 0.33, hs - 0.27, aa.y));
    metal = mix(metal, 0.06, far);
    spand = mix(spand, 0.3, far);
    float h1 = h21(vec2(k, j) + seed * 9.0), h2 = h21(vec2(j, k) + seed * 5.0);
    vec3 pn = normalize(N + (T * (h1 - 0.5) + Z * (h2 - 0.5)) * 0.03 * (1.0 - far));   // panels are never quite coplanar
    float F = fresnel(0.1 + 0.15 * fract(seed * 7.3), pn, V);                         // coated glass mirrors more
    vec3 refl = env(reflect(-V, pn), P, seed * 40.0) * mix(vec3(1.0), tint, 0.6) * F;
    // offices span several panels; whole stretches of a floor have their lights on
    float rid = h21(vec2(floor(k / 3.0), j) + seed * 3.0), lit = lobby ? 1.0 : step(0.4, h21(vec2(floor(k / 7.0), j) + seed));
    vec3 inside = far < 1.0 ? room(vec2((mod(k, 3.0) - 1.0) * bw + fx, ly), -vt.xy / max(vt.z, 0.05), 1.5 * bw + 1.0, hs - 0.3, rid, lit) : vec3(0.0);
    inside = mix(inside * (lobby ? 1.0 : 0.45), vec3(0.035), far) * tint;
    o.emit = (refl + (1.0 - F) * mix(inside, vec3(0.012) * tint, spand)) * (1.0 - metal);
    o.color = mix(vec3(0.01), wall, metal);
    o.rough = mix(0.06, 0.5, metal);
    o.n = pn;
    return o;
  }

  // the window in this bay and storey, by style: w wide (twice, gap apart, when paired), from s0 to s1 above the floor, d deep
  float w, s0 = 0.8, s1 = hs - 0.5, gap = 0.0, d = 0.16, kind = 0.0;   // kind: 0 window, 1 shop front, 2 door
  if(style == 1.0){ w = min(1.05, bw - 0.55); d = 0.2;
    if(j < -0.5){ s0 = 0.3; s1 = hs - 0.2; }
    else if(j < 0.5){ s0 = 0.5; s1 = hs - 0.35; if(street && k == (seed < 0.5 ? 0.0 : n - 1.0)){ kind = 2.0; s0 = 0.0; } }
    else s1 = hs - 0.45; }
  else if(style == 2.0){ w = min(0.92, bw - 0.6); s0 = 0.75; s1 = hs - 0.45; }
  else if(style == 3.0){ w = min(0.9, 0.5 * (bw - 0.9)); gap = 0.35; d = 0.24; s1 = hs - 0.6; }
  else if(style == 4.0){ w = bw - 0.8; d = 0.2; s0 = 0.7; s1 = hs - 0.4; }
  else if(style == 5.0){ w = min(2.0, bw - 0.7); d = 0.1; s0 = 0.85; s1 = hs - 0.55; }
  else { w = min(1.3, bw - 0.5); s0 = 0.9; s1 = hs - 0.6; }
  if(j == 0.0 && style != 1.0){
    if(shops && street){ kind = 1.0; gap = 0.0; w = bw - 0.5; s0 = 0.45; s1 = hs - 1.0; d = 0.12; }
    else { s0 += 0.35; if(style == 3.0){ gap = 0.0; w = min(1.0, bw - 0.9); } }      // raised off the sidewalk
    if(street && style == 2.0 && k == floor(n * 0.5)){ kind = 2.0; gap = 0.0; w = min(1.2, bw - 0.4); s0 = 0.0; }   // tenement entrance
  }
  s1 = min(s1, roofline - (p.y - ly));
  bool inBay = k >= 0.0 && k < n && p.y > 0.0;
  vec2 hw = vec2(0.5 * w, 0.5 * (s1 - s0));
  vec2 wc = vec2(gap > 0.0 ? abs(fx) - 0.5 * (w + gap) : fx, ly - 0.5 * (s0 + s1));   // from the window's centre
  float win = inBay && hw.y > 0.35 ? box(wc, -hw, hw, aa) : 0.0;
  float cov = hw.y > 0.35 && p.y > 0.0 ? (gap > 0.0 ? 2.0 : 1.0) * w * (s1 - s0) / (bw * hs) : 0.0;

  // the wall around it
  vec3 c = wall;
  if(style == 3.0 || style == 4.0){                    // rusticated base under a belt course
    if(p.y < g1) c = mix(wall, trim, 0.6) * (1.0 - 0.35 * det * band(fract(p.y / 0.45), 0.0, 0.07, aa.y / 0.45));
    c = mix(c, trim * 1.1, band(p.y, g1, g1 + 0.35, aa.y));
    o.sun *= 1.0 - band(p.y, g1 - 0.15 * drop.y, g1, aa.y);
  }
  if(inBay && hw.y > 0.35 && kind == 0.0 && style < 3.5){   // stone lintel and sill, and the sill's shadow
    float lint = box(wc, vec2(-hw.x - 0.1, hw.y), vec2(hw.x + 0.1, hw.y + 0.28), aa);
    float sill = box(wc, vec2(-hw.x - 0.08, -hw.y - 0.1), vec2(hw.x + 0.08, -hw.y), aa);
    c = mix(c, trim, max(lint, sill));
    o.sun *= 1.0 - box(wc, vec2(-hw.x - 0.08, -hw.y - 0.1 - 0.06 * drop.y), vec2(hw.x + 0.08, -hw.y - 0.1), aa);
  }
  if(cornice) o.sun *= 1.0 - band(p.y, H - cor.y - cor.x * drop.y, H, aa.y);
  if(kind == 1.0 && inBay) c = mix(c, mix(vec3(0.03), vec3(0.25, 0.04, 0.03), step(0.6, h21(vec2(k, seed)))), band(ly, hs - 0.95, hs - 0.3, aa.y));   // shop sign

  // the opening: a reveal, or glass with a room behind it
  vec3 wcol = vec3(0.0), wemit = vec3(0.0), wn = N;
  float wgl = 0.0;
  vec3 frame = style > 4.5 ? vec3(0.33, 0.34, 0.35) : fract(seed * 5.7) < 0.45 ? vec3(0.55, 0.55, 0.52) : fract(seed * 5.7) < 0.7 ? vec3(0.03) :
               fract(seed * 5.7) < 0.85 ? vec3(0.03, 0.07, 0.045) : vec3(0.12, 0.07, 0.04);
  if(win > 0.0 && far < 1.0){
    float id = h21(vec2(k * 2.0 + step(0.0, fx), j + seed * 61.0)), r1 = fract(id * 13.1), r2 = fract(id * 7.7);
    vec2 sl = -vt.xy / max(vt.z, 0.05);                // the line of sight's drift per metre into the wall
    vec2 te = (hw - sign(sl) * wc) / max(abs(sl), vec2(1e-4));
    float dd = d * det, t = min(te.x, te.y);
    bool ac = kind == 0.0 && j > 0.5 && style > 1.5 && style < 5.5 && r1 > 0.86 && abs(wc.x) < min(0.33, hw.x - 0.05) && wc.y < -hw.y + 0.42;
    if(ac){                                            // a window air conditioner in the lower sash
      wcol = vec3(0.42, 0.41, 0.38) * (1.0 - 0.3 * det * step(0.5, fract(wc.y / 0.04)));
    } else if(t < dd){                                 // a jamb, the sill or the head of the recess
      wn = te.x < te.y ? -sign(sl.x) * T : -sign(sl.y) * Z;
      wcol = (dd - t < 0.05 ? frame : mix(trim, wall, 0.5)) * (1.0 - 0.3 * t / dd);
    } else {
      vec2 g = wc + sl * dd, gy = vec2(g.y + hw.y, 2.0 * hw.y);   // on the glass; height from its bottom, and its height
      float fr = 1.0 - box(g, -hw + 0.055, hw - 0.055, aa);
      if(kind == 0.0){
        if(style < 3.5) fr = max(fr, band(g.y, -0.03, 0.03, aa.y));                                  // double-hung meeting rail
        if(style < 2.5 && fract(seed * 7.0) < 0.5) fr = max(fr, band(g.x, -0.02, 0.02, aa.x));       // two-over-two
        if(style == 4.0) fr = max(fr, band(abs(g.x), hw.x / 3.0 - 0.04, hw.x / 3.0 + 0.04, aa.x)); // tripartite
        if(style == 5.0) fr = max(fr, max(band(g.y, 0.4 * hw.y - 0.03, 0.4 * hw.y + 0.03, aa.y), band(g.x, -0.03, 0.03, aa.x) * step(g.y, 0.4 * hw.y)));
        if(style == 6.0) fr = max(fr, band(g.x, -0.03, 0.03, aa.x));
      } else if(kind == 1.0) fr = max(fr, band(abs(fract(g.x / 1.5) - 0.5), 0.47, 0.5, aa.x / 1.5));
      fr = mix(0.12, fr, det);
      vec3 inside;
      if(kind == 2.0 && gy.x < gy.y - 0.55){ fr = 1.0; frame = mix(vec3(0.07, 0.035, 0.02), vec3(0.02, 0.05, 0.03), step(0.7, seed)); }   // the front door, under a transom
      if(kind == 1.0 && r1 > 0.85) inside = vec3(0.16, 0.16, 0.17) * (1.0 - 0.4 * det * step(0.5, fract(g.y / 0.1)));  // a roll-down gate
      else if(kind == 0.0 && r1 < 0.15 && gy.x > gy.y * (0.85 - 0.75 * r2))          // a blind pulled part way down
        inside = mix(vec3(0.75, 0.73, 0.68), vec3(0.55, 0.48, 0.40), step(0.6, r2)) * (0.08 + 0.03 * det * step(0.5, fract(g.y / 0.05)));
      else if(kind == 0.0 && r1 > 0.3 && r1 < 0.45 && abs(g.x) > hw.x * (0.35 + 0.4 * r2))  // curtains drawn to the sides
        inside = mix(vec3(0.7, 0.68, 0.62), vec3(0.45, 0.1, 0.08), step(0.7, r2)) * (0.07 + 0.02 * det * sin(g.x * 40.0));
      else inside = room(vec2(g.x, gy.x + s0), sl, max(hw.x + 0.6, 1.5), hs - 0.3, id, kind == 1.0 || style > 3.5 && r2 < 0.5 ? 1.0 : 0.0);
      vec3 pn = normalize(N + (T * (fract(id * 17.0) - 0.5) + Z * (fract(id * 23.0) - 0.5)) * 0.02);   // old panes are never quite flat
      float F = fresnel(0.04, pn, V);
      wemit = (env(reflect(-V, pn), P, seed * 40.0) * F + (1.0 - F) * inside) * (1.0 - fr);
      wcol = frame * fr;
      wgl = 1.0 - fr;
      wn = fr > 0.5 ? N : pn;
    }
  }

  vec3 col = mix(c, wcol, win), emit = wemit * win;
  float rough = mix(0.85, mix(0.6, 0.08, wgl), win);
  if(far > 0.0){                                       // the average of wall and windows
    vec3 avg = env(reflect(-V, N), P, seed * 40.0) * fresnel(0.04, N, V) + 0.05;
    col = mix(col, mix(c, frame * 0.12, cov), far);
    emit = mix(emit, avg * cov * 0.88, far);
    rough = mix(rough, mix(0.85, 0.3, cov), far);
  }
  if(win > 0.5 && far < 0.5) o.n = wn;

  // fire escapes: black iron across a tenement's middle two bays, a platform and stair at each floor, and their shadows.
  // ponytail: painted on the wall with a shifted shadow; slab geometry if they're ever seen edge-on up close
  if(style == 2.0 && street && n >= 3.0 && j > 0.5 && p.y < roofline + 0.5){
    float x0 = floor(n * 0.5) - 1.0, u = vFacade.x - x0, yp = 0.35;
    float on = band(u, -0.1, 2.1, aa.x / bw);
    float s = mod(j, 2.0) < 0.5 ? u / 2.0 : 1.0 - u / 2.0;
    float iron = max(max(band(ly, yp - 0.06, yp + 0.04, aa.y), band(ly, yp + 0.88, yp + 0.94, aa.y)),
                     max(mix(0.25, step(0.8, fract(p.x / 0.12)), det) * band(ly, yp, yp + 0.9, aa.y),
                         band(ly - yp - (s - 0.15) / 0.7 * (fh - yp), -0.05, 0.05, aa.y + aa.x) * band(s, 0.15, 0.85, aa.x / bw)));
    iron *= on;
    col = mix(col, vec3(0.025), iron); emit *= 1.0 - iron; o.n = mix(o.n, N, iron);
    float up = mod(yp - ly, fh), us = u + drop.x * 0.5 / bw;           // to the platform above; its shadow lands lower and sideways
    float shade = up < drop.y ? 0.85 : up < drop.y + 0.9 ? 0.4 : 0.0;
    o.sun *= 1.0 - shade * band(us, -0.1, 2.1, aa.x / bw) * step(1.0, j + step(yp, ly));
  }

  o.color = col * grime;
  o.emit = emit;
  o.rough = rough;
  return o;
}`;

/* -------------------------------------------------------------------- TREES
   A crown is a cluster of leaf cards: quads that turn to face the camera, cut out by a
   leaf-cluster texture drawn on a canvas at load. Every card's normal points out from the
   crown's centre, so the cluster shades as one soft volume rather than 30 flat planes, and
   leaves glow a little when the sun is behind them. Shadows use the same cards turned to
   face the sun, which leaves dappled light under the canopy. Each unit tree has crown
   radius 1 and height 1; an instance is scaled to (r, r, h). */
const CAM = { right:{ value:new THREE.Vector3(1, 0, 0) }, up:{ value:new THREE.Vector3(0, 0, 1) } };
const LIGHT = (r => ({ right:{ value:r }, up:{ value:new THREE.Vector3().crossVectors(r, SUN).normalize() } }))
  (new THREE.Vector3(SUN.y, -SUN.x, 0).normalize());

const random = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;

function leafTexture(needles){
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), rnd = random(needles ? 7 : 3);
  g.translate(128, 128);
  for(let i = 0; i < (needles ? 420 : 300); i++){
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 100, v = 170 + rnd() * 85 | 0;
    g.save();
    g.translate(Math.cos(a) * d, Math.sin(a) * d);
    g.rotate(rnd() * Math.PI * 2);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath();
    if(needles) g.rect(-0.8, -8, 1.6, 16);
    else g.ellipse(0, 0, 7 + rnd() * 5, 3 + rnd() * 2, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// n cards; place(rnd) gives each card's centre, normal, half-size and shade (darker inside and underneath)
function crownCards(n, seed, place){
  const rnd = random(seed), pos = [], nor = [], uv = [], corner = [], col = [], idx = [];
  for(let i = 0; i < n; i++){
    const { p, normal, size, shade } = place(rnd);
    const a = rnd() * Math.PI * 2, ca = Math.cos(a) * size, sa = Math.sin(a) * size, k = i * 4;
    for(const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]){
      pos.push(...p); nor.push(...normal); col.push(shade, shade, shade);
      uv.push((x + 1) / 2, (y + 1) / 2);
      corner.push(x * ca - y * sa, x * sa + y * ca);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
  geo.setIndex(idx);
  return geo;
}

const broadleafCrown = () => crownCards(30, 11, rnd => {
  const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  const d = [s * Math.cos(a), s * Math.sin(a), u], k = 0.55 + 0.45 * Math.cbrt(rnd());   // mostly near the skin
  return { p:[d[0] * k * 0.72, d[1] * k * 0.72, 0.6 + d[2] * k * 0.26], normal:d,
           size:0.34 + rnd() * 0.16, shade:(0.7 + 0.3 * k) * (0.85 + 0.15 * (u * 0.5 + 0.5)) };
});

const coniferCrown = () => crownCards(34, 5, rnd => {
  const t = rnd(), a = rnd() * Math.PI * 2, k = 0.6 + 0.4 * rnd(), rad = (1 - t) * 0.8 * k;
  const n = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.7).normalize();
  return { p:[Math.cos(a) * rad, Math.sin(a) * rad, 0.14 + t * 0.8], normal:n.toArray(),
           size:0.12 + 0.24 * (1 - t), shade:(0.7 + 0.3 * k) * (0.85 + 0.15 * t) };
});

// A tapered trunk and three limbs reaching into the crown.
function wood(){
  const parts = [new THREE.CylinderGeometry(0.03, 0.06, 0.62, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.26)];
  for(const az of [0.4, 2.5, 4.5])
    parts.push(new THREE.CylinderGeometry(0.012, 0.026, 0.42, 5, 1, true)
      .translate(0, 0.21, 0).rotateX(Math.PI / 2).rotateY(0.75).rotateZ(az).translate(0, 0, 0.34));
  return mergeGeometries(parts.map(g => g.toNonIndexed()));
}

const BILLBOARD = /* glsl */`
  vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
  mvPosition.xyz += (uRight * aCorner.x + uUp * aCorner.y) * length(instanceMatrix[0].xyz);
  mvPosition = modelViewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;`;
// Mipmapping averages a cutout's alpha away at a distance; push it back up as the texels shrink.
const ALPHA_LOD = /* glsl */`
  diffuseColor.a *= 1.0 + 0.4 * max(log2(max(fwidth(vMapUv).x, fwidth(vMapUv).y) * 256.0), 0.0);
  #include <alphatest_fragment>`;

function cards(sh, basis){
  Object.assign(sh.uniforms, { uRight:basis.right, uUp:basis.up });
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 aCorner; uniform vec3 uRight, uUp;')
    .replace('#include <project_vertex>', BILLBOARD);
  sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', ALPHA_LOD);
}

function leafMaterials(needles){
  const map = leafTexture(needles);
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest:0.5, vertexColors:true, roughness:0.85 });
  mat.shadowSide = THREE.DoubleSide;
  mat.onBeforeCompile = sh => {
    cards(sh, CAM);
    sh.uniforms.uSun = { value:SUN };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSun;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.8 * pow(max(dot(normalize(-vViewPosition), uSun), 0.0), 3.0);`);
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking:THREE.RGBADepthPacking, map, alphaTest:0.5 });
  depth.onBeforeCompile = sh => cards(sh, LIGHT);
  return [mat, depth];
}

/* ------------------------------------------------------------------ STATUES
   Simple sculpted stand-ins, sized to each monument's recorded dimensions (NYC Parks) and
   coloured by its recorded materials: unit-height models, front facing +y, base at 0.
   ponytail: one generic pose per kind; scanned meshes would be the step up for famous ones. */
const solid = g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
const zUp = g => g.rotateX(Math.PI / 2);
// a lathe around the z axis from [radius, height] pairs, squashed front to back
const turned = (pts, depth = 0.8, segs = 12) => zUp(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), segs)).scale(1, depth, 1);
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 12, 8).scale(sx, sy, sz).translate(x, y, z);
// a rod between two points
function rod(r0, r1, [ax, ay, az], [bx, by, bz]){
  const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r1, r0, d.length(), 7, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
  return g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
}
const merged = parts => mergeGeometries(parts.map(solid));      // keeps each part's own smooth normals

// coat or robe, torso, head, arms; one arm forward the way most commemorative statues stand
const figureParts = () => [
  turned([[0, 0], [0.11, 0], [0.1, 0.25], [0.09, 0.45], [0.1, 0.52], [0.085, 0.6], [0.12, 0.75], [0.13, 0.81], [0.06, 0.86], [0, 0.87]]).scale(1.3, 1, 1),
  ball(0.065, 0, 0.005, 0.925, 1, 1.05, 1.15),
  rod(0.032, 0.026, [-0.16, 0, 0.8], [-0.18, 0.02, 0.53]),
  rod(0.032, 0.026, [0.16, 0, 0.8], [0.2, 0.17, 0.66])];

function statueModels(){
  const figure = merged(figureParts());
  const seated = merged([
    new THREE.BoxGeometry(0.5, 0.42, 0.42).translate(0, -0.06, 0.21),                          // the seat
    new THREE.BoxGeometry(0.34, 0.32, 0.12).translate(0, 0.12, 0.48),                          // lap
    new THREE.BoxGeometry(0.3, 0.1, 0.44).translate(0, 0.25, 0.22),                            // shins
    turned([[0.12, 0.45], [0.1, 0.55], [0.13, 0.72], [0.14, 0.78], [0.06, 0.83], [0, 0.84]]).scale(1.3, 1, 1),
    ball(0.07, 0, 0.01, 0.9, 1, 1.05, 1.15),
    rod(0.034, 0.028, [-0.18, 0, 0.77], [-0.17, 0.2, 0.56]), rod(0.034, 0.028, [0.18, 0, 0.77], [0.17, 0.2, 0.56])]);
  const bust = merged([
    new THREE.CylinderGeometry(0.14, 0.18, 0.3, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2).translate(0, 0, 0.15),   // socle
    turned([[0.3, 0.3], [0.32, 0.42], [0.27, 0.56], [0.1, 0.62], [0, 0.63]], 0.55),          // shoulders and chest
    new THREE.CylinderGeometry(0.075, 0.09, 0.12, 10).rotateX(Math.PI / 2).translate(0, 0, 0.66),
    ball(0.16, 0, 0.01, 0.82, 1, 1.05, 1.2)]);
  const horse = [
    ball(1, 0, 0, 0.47, 0.11, 0.3, 0.13),                                                      // barrel
    ...[[-0.07, 0.2], [0.07, 0.2], [-0.07, -0.21], [0.07, -0.21]].map(([x, y], i) =>
      rod(0.028, 0.02, [x, y, 0.42], [x, y + (i < 2 ? 0.05 : -0.02), 0])),                       // legs, front pair stepping
    rod(0.065, 0.05, [0, 0.24, 0.52], [0, 0.36, 0.72]),                                         // neck
    ball(1, 0, 0, 0, 0.05, 0.12, 0.055).rotateX(-0.5).translate(0, 0.44, 0.72),                // head
    rod(0.03, 0.01, [0, -0.3, 0.5], [0, -0.38, 0.28])];                                         // tail
  const equestrian = merged([...horse,
    turned([[0.075, 0.58], [0.07, 0.68], [0.09, 0.8], [0.04, 0.85], [0, 0.86]]).scale(1.3, 1, 1).translate(0, -0.03, 0),
    rod(0.03, 0.025, [-0.09, 0, 0.62], [-0.12, 0.04, 0.42]), rod(0.03, 0.025, [0.09, 0, 0.62], [0.12, 0.04, 0.42]),
    ball(0.05, 0, -0.025, 0.91, 1, 1.05, 1.15),
    rod(0.022, 0.018, [0.1, -0.02, 0.8], [0.14, 0.12, 0.66])]);
  const animal = merged([
    ball(1, 0, 0, 0.55, 0.2, 0.42, 0.24),
    ...[[-0.12, 0.28], [0.12, 0.28], [-0.12, -0.28], [0.12, -0.28]].map(([x, y]) => rod(0.06, 0.05, [x, y, 0.5], [x, y, 0])),
    ball(0.16, 0, 0.46, 0.8), ball(1, 0, 0.6, 0.76, 0.07, 0.1, 0.06)]);
  const obelisk = merged([
    new THREE.CylinderGeometry(0.05, 0.078, 0.9, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2).translate(0, 0, 0.45),
    new THREE.ConeGeometry(0.05, 0.1, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2).translate(0, 0, 0.95)]);
  const flagstaff = merged([
    new THREE.CylinderGeometry(0.004, 0.009, 1, 6).rotateX(Math.PI / 2).translate(0, 0, 0.5),
    ball(0.014, 0, 0, 1.005),
    new THREE.CylinderGeometry(0.03, 0.05, 0.06, 8).rotateX(Math.PI / 2).translate(0, 0, 0.03)]);
  const pedestal = merged([new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5)]);
  obelisk.computeVertexNormals(); pedestal.computeVertexNormals();   // flat faces: crisp stone edges
  return { figure, seated, bust, equestrian, animal, obelisk, flagstaff, pedestal, bethesda:bethesda() };
}

/* Bethesda Fountain (Emma Stebbins, 1873), built to NYC Parks' record: a 96 ft pool of polished
   Westerly granite, a 15 ft bluestone lower basin, four life-size bronze putti between it and
   the upper basin, and the 8 ft Angel of the Waters on top, 25 ft above the pool floor.
   Metres; the pool's centre at 0. Returns parts by material for one mesh each. */
function bethesda(){
  const stone = [
    zUp(new THREE.LatheGeometry([[13.95, -0.3], [13.95, 0.5], [14.05, 0.6], [14.6, 0.6], [14.7, 0.5], [14.7, -0.3]]
      .map(([r, h]) => new THREE.Vector2(r, h)), 72)),                                          // pool wall and coping
    zUp(new THREE.LatheGeometry([[0, 0.6], [3.2, 0.6], [3.2, 0.9], [2.4, 0.9], [2.4, 1.2], [1.0, 1.2], [0.75, 1.5],
      [0.55, 1.9], [0.8, 2.05], [2.29, 2.25], [2.29, 2.45], [2.1, 2.45], [0.4, 2.3], [0.4, 3.5], [0.3, 3.62],
      [1.4, 3.85], [1.4, 3.98], [1.25, 3.98], [0.35, 3.9], [0.5, 4.3], [0.42, 4.85], [0, 4.9]]
      .map(([r, h]) => new THREE.Vector2(r, h)), 48))];                                         // plinth, basins, shaft
  const putti = [0.25, 0.75, 1.25, 1.75].map(t => merged(figureParts()).scale(1.1, 1.1, 1.1)
    .rotateZ(t * Math.PI + Math.PI / 2).translate(Math.cos(t * Math.PI) * 0.85, Math.sin(t * Math.PI) * 0.85, 2.3));
  // tall wings, raised and swept back from the shoulders
  const wing = side => ball(1, 0, 0, 0, 0.2, 0.035, 0.52).translate(0, 0, 0.4).rotateX(-0.35).rotateY(side * 0.5)
    .translate(side * 0.1, -0.08, 0.72);
  const angel = merged([...figureParts().slice(0, 3),
    rod(0.032, 0.026, [0.16, 0, 0.8], [0.32, 0.22, 1.0]),                                        // the raised hand, blessing the water
    wing(-1), wing(1)]).scale(2.44, 2.44, 2.44).translate(0, 0, 4.9);
  const water = [new THREE.CircleGeometry(13.95, 72).translate(0, 0, 0.35)];
  const falls = [new THREE.CylinderGeometry(2.3, 2.35, 1.9, 48, 1, true).rotateX(Math.PI / 2).translate(0, 0, 1.35),
                 new THREE.CylinderGeometry(1.42, 1.5, 1.5, 32, 1, true).rotateX(Math.PI / 2).translate(0, 0, 3.15)];
  return { stone:merged(stone), bronze:mergeGeometries([...putti, angel].map(solid)), water:merged(water), falls:merged(falls) };
}
