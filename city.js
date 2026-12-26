/* Buildings and trees drawn by three.js inside a MapLibre map, streamed in map tiles.

   The scene is in metres: x east, y north, z altitude above sea level. With terrain on,
   MapLibre's custom-layer matrix takes absolute altitude, so every object sits on the
   elevation sampled from the same Terrarium tiles MapLibre drapes its ground over.

   Tiles come from tiles/ (built by scripts/tiles.py), and city-worker.js turns each one into
   GPU-ready arrays off the main thread, a quarter of a tile at a time (~465 m a side). Only the
   quarters the camera sees within FAR metres are kept, with the ring round them; trees in full and their
   ground shadows only within NEAR, simpler ones out to WOODS; the sun's shadow map follows the view.
   Everything is drawn as an ink-and-watercolour illustration: see DRAWN LOOK. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadLandmarks } from './landmarks/index.js';
import { roads, lamps, LAMP } from './roads.js';
import { glow } from './glow.js';

/* Street life: traffic, signals and work zones, and the subway where it runs in the open. Each module exports
   default kit => ({ frame(v), light?(d) }): frame runs before each draw and returns true while it has something moving
   on screen; see the kit in cityLayer. One that's missing or fails is skipped, as landmarks are. */
const LIFE = ['traffic', 'furniture', 'subway'];

const EARTH = 2 * Math.PI * 6371008.8;                    // MapLibre's circumference
const SUN = new THREE.Vector3(-0.464, -0.663, 0.588);     // unit vector toward the sun, or the moon: see light()

const mercator = (lng, lat) => [(lng + 180) / 360,
  (1 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / Math.PI) / 2];

const PHONE = matchMedia('(pointer: coarse)').matches;   // phones get a nearer horizon and coarser shadows
const NEAR = PHONE ? 1200 : 2000, WOODS = 2 * NEAR;
export const FAR = PHONE ? 3000 : 5000;

/* onFrame({ scene, clip, toScene, map }) runs before each draw, for callers adding their own objects:
   clip maps scene metres to clip space (screen position = clip · p / w), toScene(lng, lat) gives [x, y].
   focus: draw only this area in full, the rest as a ghosted underdrawing (see FOCUS).
   resting(): true while the page has something over the city, so nothing need move. */
// Metres east and north of origin on the Mercator plane, and back.
export function sceneOf([lng0, lat0]){
  const [ox, oy] = mercator(lng0, lat0), s = 1 / (EARTH * Math.cos(lat0 * Math.PI / 180));   // mercator units per metre
  return { ox, oy, s,
    toScene:(lng, lat) => { const [mx, my] = mercator(lng, lat); return [(mx - ox) / s, (oy - my) / s]; },
    toLngLat:(x, y) => [(ox + x * s) * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * (oy - y * s)))) * 180 / Math.PI] };
}

export function cityLayer({ origin, onStatus = () => {}, onFrame = null, focus = null, resting = () => false }){
  const { ox, oy, s, toScene } = sceneOf(origin);
  const L = new THREE.Matrix4().makeTranslation(ox, oy, 0).scale(new THREE.Vector3(s, -s, s));
  const mask = focus ? focusMask(focusPolygons(focus), toScene) : null;
  FOCUS.uFocus.value = mask ? mask.texture : WHITE;
  FOCUS.uFocusBox.value.set(...(mask ? [mask.x0, mask.y1, 1 / (mask.w * mask.res), 1 / (mask.h * mask.res)] : [0, 0, 0, 0]));

  const scene = new THREE.Scene();
  // Landmarks that move (Times Square's signs) ask for the next frame while they're drawn: ~12 a second, ~8 on a phone.
  let again = 0;
  scene.userData.again = () => { again ||= setTimeout(() => { again = 0; map?.triggerRepaint(); }, PHONE ? 125 : 80); };
  scene.add(new THREE.HemisphereLight(0xcfe0f2, 0x8a8378, 1.7));
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(PHONE ? 1024 : 4096);   // 4 MB rather than 16 on a phone; the drawn look hides the coarser edge
  const reach = NEAR + 500;
  Object.assign(sun.shadow.camera, { left:-reach, right:reach, top:reach, bottom:-reach, near:100, far:12000 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.8;
  scene.add(sun, sun.target);

  const buildingMaterial = facadeMaterial();
  const foliage = { broadleaf:[broadleafCrown(), ...leafMaterials(false), broadleafCrown(6, 1.6)], conifer:[coniferCrown(), ...leafMaterials(true), coniferCrown(8, 1.6)] };
  const trunk = wood(), bark = washed(new THREE.MeshStandardMaterial({ color:0x2a1f19 }));
  const shade = ghosted(new THREE.ShadowMaterial({ color:0x2a2f6a, opacity:0.3, depthWrite:false }));   // cast shadows on the ground: a cool glaze (no depth, or it hides the ink of anything lower than it)
  const statueShapes = statueModels();
  const metal = washed(new THREE.MeshStandardMaterial());                      // tinted per statue
  const stone = washed(new THREE.MeshStandardMaterial());
  const fountain = {
    stone:washed(new THREE.MeshStandardMaterial({ color:new THREE.Color(0.30, 0.29, 0.28), side:THREE.DoubleSide })),
    bronze:washed(new THREE.MeshStandardMaterial({ color:new THREE.Color(0.10, 0.075, 0.05) })),
    water:washed(new THREE.MeshStandardMaterial({ color:new THREE.Color(0.30, 0.45, 0.52) })),
    falls:washed(new THREE.MeshStandardMaterial({ color:0xffffff, transparent:true, opacity:0.5, depthWrite:false, side:THREE.DoubleSide }))};

  /* What the street-life modules draw with (see LIFE).
     washed, lifted: turn a lit three.js material into the city's wash, and one that stands on the ground (see lifted)
     outline(group): its ink, as a landmark's: a Mesh in the group's frame, for things that stay put
     inkShape(group): the same ink as a geometry for an InstancedMesh with inkInstanced, sharing the bodies' instanceMatrix
     HOUR, INK: the shaders' shared uniforms (lamps after dark, metres a pixel) */
  const life = [], kit = { scene, PHONE, washed, lifted, outline:landmarkInk, inkShape, inkInstanced, HOUR, INK, release,
                           redraw:(shadows = false) => { shadowsDirty ||= shadows; map?.triggerRepaint(); } };
  for(const name of LIFE) import(`./${name}.js`).then(m => { const l = m.default(kit); l.name = name; hour && l.light?.(hour); life.push(l); map?.triggerRepaint(); })
    .catch(err => console.warn('street life', name, err));
  let hour = null, lifeAt = 0, moving = 0;

  const bleed = glow(PHONE ? 4 : 5);
  let street = null;
  roads().then(net => { scene.add((street = streetLamps(lamps(net))).heads); map?.triggerRepaint(); }).catch(err => console.warn('no street lamps', err));
  const STILL = matchMedia('(prefers-reduced-motion: reduce)');
  // t: seconds of street time, which stops while nothing's drawn; x, y: the view's centre; mpp: metres a CSS pixel there
  function animate(now, x, y){
    const dt = STILL.matches ? 0 : Math.min((now - lifeAt) / 1000, 0.15);
    lifeAt = now;
    const v = { t:animate.t = (animate.t ?? 1000) + dt, dt, x, y, eye, clip:m, mpp:INK.uMpp.value * VIEW.uCentre.value };
    let busy = false;
    for(const l of life) try{ busy = l.frame(v) || busy; }catch(err){ console.warn('street life', l.name, err); life.splice(life.indexOf(l), 1); break; }
    // The next frame, no sooner than a car has moved a pixel or so: ~30 a second down in the street, 8 or so from where the homepage looks
    if(busy && !STILL.matches) moving ||= setTimeout(onward, Math.min(Math.max(70 * v.mpp, PHONE ? 50 : 33), 120) - 10);   // less the wait for the screen's next refresh
  }
  function onward(){ moving = 0; if(resting()) moving = setTimeout(onward, 400); else map?.triggerRepaint(); }

  const mirrors = [];                                       // unlit landmark materials that should darken with the city: [material, its colour by day]

  /* Light the city for an hour of the day: daylight.js's palette. */
  function light(d){
    const { altitude, azimuth, tint, key, horizon, strength, lamps, awake } = hour = d;
    const al = altitude * Math.PI / 180, az = azimuth * Math.PI / 180, linear = c => new THREE.Color().setRGB(...c, THREE.SRGBColorSpace);
    SUN.set(Math.sin(az) * Math.cos(al), Math.cos(az) * Math.cos(al), Math.sin(al));
    LIGHT.right.value.set(SUN.y, -SUN.x, 0).normalize();
    LIGHT.up.value.crossVectors(LIGHT.right.value, SUN).normalize();
    const t = linear(tint), k = linear(key), h = linear(horizon);
    HOUR.uTint.value.copy(t);
    HOUR.uKey.value.set(k.r, k.g, k.b, strength);
    HOUR.uHaze.value.setRGB(h.r / t.r, h.g / t.g, h.b / t.b);   // tinted with the rest, it comes out the horizon's colour
    HOUR.uLamps.value.set(lamps, awake);
    bulbs.visible = spireLamps.visible = lamps > 0;
    shade.opacity = 0.3 * strength;
    for(const [m, c] of mirrors) m.color.copy(c).multiply(t);
    for(const l of life) l.light?.(d);
    sunAt = null;
    update();
    map?.triggerRepaint();
  }

  /* ------------------------------------------------------------ streaming */
  const tiles = new Map();          // 'x/y' (a quarter tile, one zoom finer than index.z) -> { x, y, d, rank, state, mesh, near, data }
  const workers = Array.from({ length:Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 4) - 1)) }, () => {
    const w = new Worker(new URL('./city-worker.js', import.meta.url), { type:'module' });
    w.postMessage({ origin:{ ox, oy, s }, focus:mask && { data:mask.data, w:mask.w, h:mask.h, x0:mask.x0, y1:mask.y1, res:mask.res } });
    w.onmessage = ({ data }) => { idle.push(w); arrived(data); pump(); };
    return w;
  });
  const idle = [...workers];
  let index = null, map = null, renderer = null, lastUpdate = 0, marks = [];
  let sunAt = null, shadowsDirty = true, lastShadows = 0;
  // The workers learn which buildings the landmarks replace before they're sent any tile.
  Promise.all([fetch('tiles/index.json').then(r => r.json()), loadLandmarks()]).then(([j, list]) => {
    const hide = list.flatMap(l => l.hide?.bins || []);
    const clear = list.flatMap(l => l.hide?.statues ? [[...toScene(l.lng, l.lat), l.hide.statues]] : []);   // statues it carves itself
    for(const w of workers) w.postMessage({ hide, clear });
    marks = list.map(l => { const [mx, my] = mercator(l.lng, l.lat); return { ...l, x:(mx - ox) / s, y:(oy - my) / s, group:null }; });
    j.n = 2 ** (j.z + 1);                                       // quarters of each tile: one zoom finer
    j.chunks = j.tiles.flatMap(([x, y]) => [0, 1, 2, 3].map(p => [2 * x + (p & 1), 2 * y + (p >> 1)]));
    index = j;
    update();
  });

  /* Which quarters to keep. Each is a box from the ground to 350 m, a little wider than the quarter since a
     building can reach past the quarter it's counted in. Loaded: those within FAR of the view's centre that
     the camera sees, then those that might come into view next, inside a view 30% wider all round. Let go:
     those outside a view 60% wider, or 500 m past FAR, so a small move back and forth doesn't reload them.
     On a phone, holding every tile the view had passed through was what used up the memory. Until a frame
     has been drawn the view isn't known, and the quarters within a kilometre stand in for it. */
  const frustum = new THREE.Frustum(), wide = new THREE.Frustum(), wider = new THREE.Frustum(), widen = new THREE.Matrix4();
  const lastClip = new THREE.Matrix4(), box = new THREE.Box3(), b0 = new THREE.Vector3(), b1 = new THREE.Vector3();
  let clipSeen = false;
  function update(){
    if(!index || !map) return;
    const N = index.n, c = map.getCenter(), [cx, cy] = mercator(c.lng, c.lat), PAD = 60;
    const metresTo = (x, y) => Math.hypot(Math.max(x / N - cx, 0, cx - (x + 1) / N), Math.max(y / N - cy, 0, cy - (y + 1) / N)) / s;
    frustum.setFromProjectionMatrix(lastClip);
    wide.setFromProjectionMatrix(widen.makeScale(1 / 1.3, 1 / 1.3, 1).multiply(lastClip));
    wider.setFromProjectionMatrix(widen.makeScale(1 / 1.6, 1 / 1.6, 1).multiply(lastClip));
    const inside = (f, x, y) => clipSeen ? f.intersectsBox(box.set(
      b0.set((x / N - ox) / s - PAD, (oy - (y + 1) / N) / s - PAD, -20), b1.set(((x + 1) / N - ox) / s + PAD, (oy - y / N) / s + PAD, 350)))
      : metresTo(x, y) < 1000;
    for(const [x, y] of index.chunks){
      const k = x + '/' + y, d = metresTo(x, y), t = tiles.get(k);
      if(d > FAR + 500 || !inside(wider, x, y)){ if(t) drop(k, t); continue; }
      const seen = d < FAR && inside(frustum, x, y), soon = seen || d < FAR && inside(wide, x, y);
      if(t?.state === 'queued' && !soon){ tiles.delete(k); continue; }      // not wanted any more before it was built
      if(!t && !soon) continue;
      const rank = seen ? d : d + 5000;                                    // what's on screen first
      if(!t){ tiles.set(k, { x, y, d, rank, state:'queued' }); continue; }
      t.d = d; t.rank = rank;
      if(t.state === 'ready'){ showNear(t, nearness(t.d)); inkOn(t); }
    }
    pump();
    dropLandmarks(cx, cy);
    placeLandmarks(cx, cy);
    aimSun(cx, cy);
    report();
  }

  /* Ink is drawn only where it hasn't faded out (under 3.5 m a pixel, see INK_VERT), and then only the lines
     long enough to reach 5 pixels at their nearest (len: how much each matters, most first, as they're stored). */
  function inkLod(lines, len, dist){
    const mpp = INK.uMpp.value * dist;
    let lo = 0, hi = len.length;
    while(lo < hi){ const mid = (lo + hi) >> 1; if(len[mid] >= 5 * mpp) lo = mid + 1; else hi = mid; }
    lines.geometry.instanceCount = lo;
    lines.visible = mpp < 3.5 && lo > 0;
  }
  function inkOn(t){
    if(!t.ink || !inkAt.z) return;                              // not until the first frame has placed the eye
    const N = index.n, ex = ox + eye.x * s, ey = oy - eye.y * s;
    inkLod(t.ink, t.data.buildings.inkLen, Math.hypot(Math.max(t.x / N - ex, 0, ex - (t.x + 1) / N) / s, Math.max(t.y / N - ey, 0, ey - (t.y + 1) / N) / s, eye.z));
  }
  function landmarkInkOn(l){
    if(!l.ink || !inkAt.z) return;
    const p = l.group.position;
    inkLod(l.ink, l.ink.userData.len, Math.max(0, Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) - l.ink.geometry.boundingSphere.radius));
  }

  /* Landmarks well out of sight are let go (and built again if the view comes back), so travelling the
     island doesn't pile up every landmark's geometry and textures. Disposing only frees GPU memory:
     a shared material or texture another landmark still uses is uploaded again when it's next drawn. */
  function dropLandmarks(cx, cy){
    const vx = (cx - ox) / s, vy = (oy - cy) / s;
    for(const l of marks){
      if(!l.group || Math.hypot(l.x - vx, l.y - vy) < FAR + 2500) continue;
      scene.remove(l.group);
      l.group.traverse(o => {
        if(o.userData.shared){ o.dispose?.(); return; }          // planted trees: the city's own crowns and bark
        o.geometry?.dispose();
        for(const m of [o.material].flat()){
          if(!m || m === inkMaterial || m === keptInk) continue;   // the ink programs every tile shares
          for(const k of ['map', 'alphaMap', 'normalMap', 'roughnessMap', 'emissiveMap', 'bumpMap']) m[k]?.dispose();
          m.dispose();
        }
      });
      l.group = l.ink = null;
      shadowsDirty = true;
    }
  }

  /* Hand-built landmarks: built once they're within sight (one per update, so a big one never
     stalls a pan), and stood on the terrain MapLibre is drawing at their anchor. */
  function placeLandmarks(cx, cy){
    const vx = (cx - ox) / s, vy = (oy - cy) / s;
    const next = marks.filter(l => !l.group && Math.hypot(l.x - vx, l.y - vy) < FAR + 1000)
      .sort((a, b) => Math.hypot(a.x - vx, a.y - vy) - Math.hypot(b.x - vx, b.y - vy))[0];
    if(!next) return;
    const z = next.z ?? map.queryTerrainElevation([next.lng, next.lat]);
    if(z == null){ setTimeout(update, 500); return; }           // terrain not in yet
    try{ next.group = next.build(); }
    catch(err){ console.warn('landmark', next.slug, err); next.group = new THREE.Group(); }
    next.group.position.set(next.x, next.y, z);
    const keep = /bridge|hell-gate/.test(next.slug);           // bridges stay drawn across the rivers, focus or not
    if(keep) next.group.traverse(o => { if(o.material) [o.material].flat().forEach(m => m.userData.keep = KEEP); });
    next.group.traverse(o => { for(const m of [o.material || []].flat()){
      m.userData.flood = m.userData.road ? ROADWAY : keep ? BRIDGE : FLOOD;   // lit after dark
      if(m.isMeshBasicMaterial && m.envMap){ mirrors.push([m, m.color.clone()]); m.color.multiply(HOUR.uTint.value); }
    } });
    if(next.trees) next.group.add(...plant(next.trees));
    next.group.traverse(o => {
      if(o.isMesh){ o.castShadow = !o.userData.noShadow; o.receiveShadow = true; [o.material].flat().forEach(washed); }
      else if(o.isPoints){ o.material = o.userData.halo ? spireLamps : bulbs; o.renderOrder = 1; }                       // strings of lamps, over the ink
      else if(o.isLine){ o.material.color.setRGB(0.03, 0.025, 0.02); ghosted(o.material); }   // cables and hangers: already ink
    });
    try{
      next.ink = landmarkInk(next.group);
      if(next.ink){ if(keep) next.ink.material = keptInk; next.group.add(next.ink); landmarkInkOn(next); }
    }
    catch(err){ console.warn('landmark ink', next.slug, err); }
    // as with the tiles, the GPU's copy is enough once it's there (but not the city's own tree shapes, which planted trees share)
    next.group.traverse(o => { if(o.geometry && !o.userData.shared) for(const a of [...Object.values(o.geometry.attributes), o.geometry.index]) a?.onUpload?.(release); });
    scene.add(next.group);
    shadowsDirty = true;
    map.triggerRepaint();
    setTimeout(update, 50);                                     // then the next one in sight, if any
  }

  // Trees a landmark plants ([x, y, height, crown radius, '#rrggbb', ground z], metres from it), drawn as the city's own.
  function plant(list){
    const n = list.length, mat = new Float32Array(n * 16), col = new Float32Array(n * 3), c = new THREE.Color();
    list.forEach(([x, y, h, r, hex, z = 0], i) => {
      const k = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1, a = k * Math.PI * 2, cs = Math.cos(a) * r, sn = Math.sin(a) * r;
      mat.set([cs, sn, 0, 0, -sn, cs, 0, 0, 0, 0, h, 0, x, y, z - 0.3, 1], i * 16);
      c.set(hex).multiplyScalar(1.8 + 0.3 * ((k * 7) % 1)).toArray(col, i * 3);
    });
    const [crown, leaves, depth] = foliage.broadleaf, top = new THREE.InstancedMesh(crown, leaves, n), stem = new THREE.InstancedMesh(trunk, bark, n);
    top.instanceMatrix.array.set(mat);
    stem.instanceMatrix.array.set(mat);
    top.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
    top.customDepthMaterial = depth;
    for(const m of [top, stem]){ m.userData.shared = true; m.computeBoundingSphere(); }
    top.boundingSphere.radius += 15;
    return [top, stem];
  }

  function pump(){
    while(idle.length){
      let next = null;
      for(const t of tiles.values()) if(t.state === 'queued' && (!next || t.rank < next.rank)) next = t;
      if(!next) return;
      next.state = 'loading';
      idle.pop().postMessage({ id:next.x + '/' + next.y, x:next.x >> 1, y:next.y >> 1, z:index.z, q:index.q, part:(next.x & 1) + 2 * (next.y & 1) });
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
      g.setAttribute('aTint', new THREE.BufferAttribute(b.tint, 4, true));
      g.setIndex(new THREE.BufferAttribute(b.idx, 1));
      g.computeBoundingSphere();
      for(const a of [...Object.values(g.attributes), g.index]) a.onUpload(release);
      t.mesh = new THREE.Mesh(g, buildingMaterial);
      t.mesh.castShadow = t.mesh.receiveShadow = true;
      scene.add(t.mesh);
      if(b.inkA.length){ t.ink = ink(b.inkA, b.inkF, g.boundingSphere); inkOn(t); scene.add(t.ink); }
    }
    t.data = { ...data, buildings:{ inkLen:b.inkLen } };          // the GPU has the rest
    showNear(t, nearness(t.d));
    shadowsDirty = true;
    map?.triggerRepaint();
    report();
  }

  // Trees, statues and the ground that catches their shadows only exist near the view (2). Further out there are
  // only trees (1): a few big leaf cards each, with no trunk or shadow, as they're a few pixels across.
  const nearness = d => d < NEAR ? 2 : d < WOODS ? 1 : 0;
  function showNear(t, level){
    if(level === (t.level || 0)) return;
    t.level = level;
    if(t.near){
      for(const m of t.near.children){ if(m.isInstancedMesh) m.dispose(); else if(!m.userData.shared) m.geometry.dispose(); }
      scene.remove(t.near);
      t.near = null;
      shadowsDirty = true;
    }
    if(!level) return;
    t.near = new THREE.Group();
    for(const [kind, { mat, col }] of Object.entries(t.data.trees)){
      const [crown, leaves, depth, sparse] = foliage[kind], n = mat.length / 16;
      const top = new THREE.InstancedMesh(level === 1 ? sparse : crown, leaves, n), parts = level === 1 ? [top] : [top, new THREE.InstancedMesh(trunk, bark, n)];
      top.instanceColor = new THREE.InstancedBufferAttribute(col, 3);
      top.customDepthMaterial = depth;
      for(const m of parts){ m.instanceMatrix.array.set(mat); m.castShadow = m.receiveShadow = level === 2; m.computeBoundingSphere(); }
      top.boundingSphere.radius += 15;                       // leaf cards reach past the instance centres
      t.near.add(...parts);
    }
    if(level === 1){ scene.add(t.near); return; }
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
    const ground = Object.assign(new THREE.Mesh(g, shade), { renderOrder:-10 });   // first of the transparent things: see landmarks/911-memorial.js
    ground.receiveShadow = true;
    t.near.add(ground);
    scene.add(t.near);
    shadowsDirty = true;
  }

  function drop(k, t){
    showNear(t, 0);
    if(t.mesh){ scene.remove(t.mesh); t.mesh.geometry.dispose(); }
    if(t.ink){ scene.remove(t.ink); t.ink.geometry.dispose(); }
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
      if(t.state === 'ready'){ ready++; nb += t.data.counts[0]; if(t.near) nt += t.data.counts[1]; if(t.level === 2) ns += t.data.counts[2]; }
      else if(t.state !== 'failed') waiting++;
    }
    onStatus({ tiles:ready, waiting, buildings:nb, trees:nt, statues:ns, landmarks:marks.filter(l => l.group).length });
  }

  const camera = new THREE.Camera();
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
  const m = new THREE.Matrix4(), inv = new THREE.Matrix4(), eye = new THREE.Vector4(), p0 = new THREE.Vector3(), inkAt = new THREE.Vector4(0, 0, 0, 1);

  return {
    id:'city', type:'custom', renderingMode:'3d', light,
    onAdd(mapInstance, gl){
      map = mapInstance;
      renderer = new THREE.WebGLRenderer({ canvas:map.getCanvas(), context:gl });
      renderer.autoClear = false;
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = false;
      // MapLibre narrows gl.depthRange for its 3D layers. Inside the shadow pass that pulls every stored depth
      // ~0.5% toward the sun, tens of metres at the light's range, and thin parts (bridge decks) shadow themselves.
      const shadowPass = renderer.shadowMap.render.bind(renderer.shadowMap);
      // Only when there are shadows to draw: asking for the range makes the page wait for the GPU, 15 ms of every frame.
      renderer.shadowMap.render = (...a) => { if(!renderer.shadowMap.needsUpdate) return; const r = gl.getParameter(gl.DEPTH_RANGE); gl.depthRange(0, 1); shadowPass(...a); gl.depthRange(r[0], r[1]); };
      map.on('moveend', () => { map.once('render', update); map.triggerRepaint(); });   // once it's drawn: after a jump, lastClip is still the old view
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
      INK.uRes.value.set(gl.drawingBufferWidth, gl.drawingBufferHeight);
      INK.uPx.value = gl.drawingBufferWidth / Math.max(map.getCanvas().clientWidth, 1);
      // metres per CSS pixel, per metre from the eye: the map's scale at its centre over the centre's distance
      const c = map.getCenter(), [vx, vy] = toScene(c.lng, c.lat);
      VIEW.uCentre.value = Math.hypot(eye.x - vx, eye.y - vy, eye.z);
      INK.uMpp.value = EARTH * Math.cos(c.lat * Math.PI / 180) / (512 * 2 ** map.getZoom()) / VIEW.uCentre.value;
      // when the view has changed scale or moved, choose again how much of each tile's ink to draw
      if(Math.abs(Math.log(INK.uMpp.value / inkAt.w)) > 0.1 || Math.hypot(eye.x - inkAt.x, eye.y - inkAt.y, eye.z - inkAt.z) > 100){
        inkAt.set(eye.x, eye.y, eye.z, INK.uMpp.value);
        for(const t of tiles.values()) if(t.state === 'ready') inkOn(t);
        marks.forEach(landmarkInkOn);
      }
      lastClip.copy(m);
      if(!clipSeen){ clipSeen = true; setTimeout(update); }      // now the view is known, keep what it sees
      animate(now, vx, vy);
      onFrame?.({ scene, clip:m, toScene, map });
      renderer.resetState();
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, dark = HOUR.uLamps.value.x;
      if(street){ street.heads.visible = dark > 0; if(dark > 0) street.shine(renderer, vx, vy); }
      renderer.setRenderTarget(null);
      renderer.setViewport(0, 0, w, h);
      renderer.render(scene, camera);
      if(dark > 0) bleed(renderer, w, h, 0.65 * dark ** 2);
    }
  };
}

/* --------------------------------------------------------------------- FOCUS
   With focus (a [lng, lat] ring, or a GeoJSON Polygon, MultiPolygon or Feature of one), the city outside
   it is a ghosted underdrawing: washes fade most of the way to paper and lose most of their colour, and
   there's no ink. A mask in scene metres says how much of each place is in focus: 1 inside and for a few
   tens of metres past the outline (it's grown 100 m, then blurred by ~50 m), falling to 0 some 200 m out,
   so the buildings along the shore look just as they do without focus while bridges fade along their
   length. The shaders sample it as a texture; the workers get the bytes and leave out the ink of buildings
   wholly outside. Without focus the mask is one white texel: everything in focus.
   ponytail: one focus per page (the uniforms are shared); per-layer uniforms if two maps ever differ. */
const WHITE = Object.assign(new THREE.DataTexture(new Uint8Array([255]), 1, 1, THREE.RedFormat), { needsUpdate:true });
const FOCUS = { uFocus:{ value:WHITE }, uFocusBox:{ value:new THREE.Vector4() }, uKeep:{ value:0 } };
// A material whose userData.keep is KEEP stays in focus wherever it is: the bridges, so they still span the rivers.
const KEEP = { value:1 };
const FOCUS_GLSL = /* glsl */`
uniform sampler2D uFocus;
uniform vec4 uFocusBox;                                // west, north (scene metres), 1 / width, 1 / height
uniform float uKeep;                                   // 1: always in focus
const vec3 PAPER = vec3(0.93, 0.88, 0.78);             // linear
float inFocus(vec2 p){ return max(uKeep, texture2D(uFocus, vec2((p.x - uFocusBox.x) * uFocusBox.z, (uFocusBox.y - p.y) * uFocusBox.w)).r); }
vec3 ghost(vec3 c, float f){                           // out of focus: 85% paper over what's left of the colour
  return mix(c, mix(mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), 0.6), PAPER, 0.85), 1.0 - f);
}`;

// The focus as a list of polygons, each [outer ring, ...holes] of [lng, lat].
export function focusPolygons(focus){
  const g = focus.type === 'Feature' ? focus.geometry : focus;
  if(g.type === 'MultiPolygon') return g.coordinates;
  if(g.type === 'Polygon') return [g.coordinates];
  if(Array.isArray(g) && typeof g[0]?.[0] === 'number') return [[g]];
  throw new Error('focus: a [lng, lat] ring, or a GeoJSON Polygon, MultiPolygon or Feature');
}

/* The focus mask, 40 m a pixel: the polygons filled, grown 1.8 km by stroking, then three box blurs. So it's
   whole across the rivers to the neighbouring shores and a block or two in, about 1.1 km, and fades out by
   about 2.5 km. Ghosting the waterfront across the river looked like the city had been bleached there. */
function focusMask(polys, toScene){
  const res = 40, pad = 2600, rings = polys.flat().map(r => r.map(([lng, lat]) => toScene(lng, lat))), pts = rings.flat();
  const x0 = Math.min(...pts.map(p => p[0])) - pad, y1 = Math.max(...pts.map(p => p[1])) + pad;
  const w = Math.ceil((Math.max(...pts.map(p => p[0])) + pad - x0) / res), h = Math.ceil((y1 - Math.min(...pts.map(p => p[1])) + pad) / res);
  const c = Object.assign(document.createElement('canvas'), { width:w, height:h }), g = c.getContext('2d', { willReadFrequently:true });
  g.setTransform(1 / res, 0, 0, -1 / res, -x0 / res, y1 / res);   // scene metres, north up
  g.beginPath();
  for(const r of rings){ r.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); }
  g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 3600; g.lineJoin = 'round';
  g.fill('evenodd'); g.stroke();
  const px = g.getImageData(0, 0, w, h).data, data = new Uint8Array(w * h), t = new Float32Array(w * h), k = 5;
  for(let i = 0; i < data.length; i++) data[i] = px[i * 4];
  for(let pass = 0; pass < 3; pass++){
    for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){ let a = 0; for(let d = -k; d <= k; d++) a += data[y * w + Math.min(w - 1, Math.max(0, x + d))]; t[y * w + x] = a / (2 * k + 1); }
    for(let y = 0; y < h; y++) for(let x = 0; x < w; x++){ let a = 0; for(let d = -k; d <= k; d++) a += t[Math.min(h - 1, Math.max(0, y + d)) * w + x]; data[y * w + x] = Math.round(a / (2 * k + 1)); }
  }
  const texture = Object.assign(new THREE.DataTexture(data, w, h, THREE.RedFormat),
    { magFilter:THREE.LinearFilter, minFilter:THREE.LinearFilter, unpackAlignment:1, needsUpdate:true });
  return { data, w, h, x0, y1, res, texture };
}

/* The same mask as paper for the flat map: paper where the focus fades out, clear where it's whole. For a
   MapLibre image source: a PNG and its corners [lng, lat], clockwise from the top left. */
export function focusPaper(focus, origin, [r, g, b] = [243, 237, 225], opacity = 0.85){
  const { toScene, toLngLat } = sceneOf(origin), m = focusMask(focusPolygons(focus), toScene);
  const c = Object.assign(document.createElement('canvas'), { width:m.w, height:m.h }), x = c.getContext('2d'), img = x.createImageData(m.w, m.h);
  for(let i = 0; i < m.data.length; i++) img.data.set([r, g, b, Math.round(opacity * (255 - m.data[i]))], i * 4);
  x.putImageData(img, 0, 0);
  const x1 = m.x0 + m.w * m.res, y0 = m.y1 - m.h * m.res;
  return { url:c.toDataURL(), coordinates:[toLngLat(m.x0, m.y1), toLngLat(x1, m.y1), toLngLat(x1, y0), toLngLat(m.x0, y0)] };
}

// Ghost an unlit material out of focus too: ground shadows thin out, ink lines on landmarks fade to paper.
function ghosted(mat){
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, FOCUS, mat.userData.keep ? { uKeep:mat.userData.keep } : {});
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFocusXY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFocusXY = (modelMatrix * vec4(transformed, 1.0)).xy;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFocusXY;\n' + FOCUS_GLSL)
      .replace('gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );', '$& gl_FragColor.a *= mix(0.15, 1.0, inFocus(vFocusXY));')
      .replace('#include <opaque_fragment>', 'outgoingLight = ghost(outgoingLight, inFocus(vFocusXY));\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'ghosted';
  return mat;
}

/* ---------------------------------------------------------------- DRAWN LOOK
   The city is drawn as an ink-and-watercolour illustration. Every lit material keeps three.js's
   sun and shadow map but swaps the realistic lighting for washes: wash() lays the surface's colour
   over warm paper as a transparent pigment that pools and thins in blotches, glazes faces turned from
   the sun or in cast shadow with a cool blue-violet, settles grain into the paper's tooth and fades
   into the paper well beyond the view's centre.
   Outlines are real edges (see ink()), and city-map.js lays a sheet of paper over the whole map. */
const VIEW = { uCentre:{ value:2000 } };               // metres from the eye to the map's centre
/* The hour (see light() and daylight.js), shared by every wash: the glaze over the whole city, the light on faces
   turned to the sun (rgb, strength), the far haze, and the lamps: how far they've come on, and how many are still up. */
const HOUR = { uTint:{ value:new THREE.Color(1, 1, 1) }, uKey:{ value:new THREE.Vector4(1, 1, 1, 1) },
               uHaze:{ value:new THREE.Color(0.86, 0.84, 0.78) }, uLamps:{ value:new THREE.Vector2(0, 1) }, uFlood:{ value:0 }, uBeam:{ value:new THREE.Vector3(0.42, 0.27, 0.13) } };
// userData.flood on a landmark's materials: how strongly it's floodlit (its glass is lit from inside too), or -1 for a bridge's roadway, whose lamps roads.json hasn't got;
// userData.beam: the floodlights' colour, if it isn't the usual amber (a lit spire)
const FLOOD = { value:1 }, BRIDGE = { value:2.2 }, ROADWAY = { value:-1 };
/* The street lamps' light, as two maps of it from above (see streetLamps): all of it, coarse, and what's round the view, fine.
   Each holds how bright it is there, and that times the height of the ground under the lamps it comes from. */
const STREET = { uStreet:{ value:null }, uStreetAll:{ value:null }, uStreetBox:{ value:new THREE.Vector4() }, uStreetAllBox:{ value:new THREE.Vector4() } };
const STREET_GLSL = /* glsl */`
uniform sampler2D uStreet, uStreetAll;
uniform vec4 uStreetBox, uStreetAllBox;                // middle (scene metres), 1 / width, 1 / height
const vec3 LED = vec3(1.0, 0.72, 0.42);                // the city's warm white
vec3 streetLight(vec3 W, vec3 N){
  vec2 p = (W.xy - uStreetBox.xy) * uStreetBox.zw, s = max(abs(p.x), abs(p.y)) < 0.46 ? texture2D(uStreet, p + 0.5).rg
         : texture2D(uStreetAll, (W.xy - uStreetAllBox.xy) * uStreetAllBox.zw + 0.5).rg;
  if(s.r < 0.004) return vec3(0.0);
  float h = W.z - s.g / s.r;                           // above the street: full up to the lamps, then only what the street throws back
  return LED * (s.r / (1.0 + 0.6 * s.r)) * (N.z > 0.5 ? smoothstep(10.0, 6.0, h) : mix(smoothstep(13.0, 5.0, h), exp(-max(h, 0.0) / 14.0), 0.35));
}`;
const WASH_GLSL = FOCUS_GLSL + STREET_GLSL + /* glsl */`
#define WASHED                                         // so a landmark's own shader can add to wGlow after dark (viewer.html hasn't got it)
uniform vec3 uWashSun, uTint, uHaze, uBeam;
uniform vec4 uKey;
uniform vec2 uLamps;
uniform float uCentre, uFlood;
vec3 wGlow = vec3(0.0);                                // lamplight, which the hour's tint doesn't dim
float wGlass = 0.0;                                    // how much of this is a landmark's window
float wSun = 1.0, wSunMul = 1.0, wLift = 0.0, wLamp = 1.0;          // the shadow map's verdict, a material's own small shadows, a graded wash, how well it takes the street lamps' light
float wHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float wNoise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), f.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), f.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
const vec3 GLAZE = vec3(0.52, 0.55, 0.76);             // the shadow wash: ultramarine with a little rose
/* Lamplight in a grid of windows: which are lit (share of them, 0-1) in cells of whole windows. grain is how many
   windows a pixel covers; past half of one the cells double up, so far off the lights stay a sparkle of dots
   instead of shimmering or averaging out to a dull glow. */
float lampIn(vec3 cell, float on){                      // most rooms are dim, a few bright: 0.75 on average
  float h = wHash(cell + 0.5) / on;
  return h < 1.0 ? 0.35 + 1.6 * h * h * h : 0.0;
}
float lampsAt(vec3 cell, float share, float grain){
  float l = max(log2(max(grain, 1e-4) * 2.5), 0.0), a = exp2(floor(l)), on = share * uLamps.x * uLamps.y;
  if(on <= 0.0) return 0.0;
  return mix(lampIn(floor(cell / a), on), lampIn(floor(cell / a * 0.5), on), fract(l));
}
vec3 lampColour(float h){ return h > 0.88 ? vec3(0.66, 0.80, 1.0) : mix(vec3(1.0, 0.52, 0.18), vec3(1.0, 0.80, 0.50), h); }   // amber to pale, and here and there a screen
vec3 wash(vec3 a, vec3 N, float sun){
  vec3 W = cameraPosition - vViewPosition;             // the view keeps world axes, so this is the world position
  float d = length(vViewPosition), ndl = dot(N, uWashSun);
  float lit = smoothstep(-0.03, 0.12, ndl) * sun;
  float l = dot(a, vec3(0.2126, 0.7152, 0.0722));
  a = max(mix(vec3(l), a, 1.15), 0.0) * vec3(1.07, 1.0, 0.86);   // a little brighter in hue, a little warmer
  float bloom = wNoise(W * 0.035), mot = wNoise(W * 0.25 + 11.0);
  vec3 c = PAPER * pow(clamp(a / PAPER, 0.003, 1.0), vec3(0.72 + 0.4 * bloom + 0.16 * mot));   // pigment pools and thins
  vec3 pigment = c;
  c *= 0.92 + 0.1 * smoothstep(0.3, 0.5, ndl);         // a tone lighter on faces square to the sun
  c *= mix(GLAZE * (0.88 + 0.24 * bloom), uKey.rgb, lit * uKey.a);
  c = mix(c, PAPER, wLift * (0.4 + 0.6 * lit));        // a wash graded lighter toward its top, as a painter lays one
  vec2 q = gl_FragCoord.xy;                            // granulation, in the paper's tooth
  float gr = wNoise(vec3(q * 0.45, 0.0)) * wNoise(vec3(q * 0.09, 3.0));
  c *= 1.0 - 0.35 * gr * (1.0 - min(dot(c, vec3(0.45)), 1.0));
  float haze = 0.65 * smoothstep(1.2, 3.5, d / uCentre) * smoothstep(800.0, 3000.0, d);   // what lies well beyond the view's centre
  float f = inFocus(W.xy);
  if(uFlood < 0.0) wGlow += pigment * LED * 0.7 * uLamps.x * uLamps.x * (0.4 + 0.6 * uLamps.y);
  else if(uLamps.x > 0.0) wGlow += mix(vec3(dot(pigment, vec3(0.3, 0.55, 0.15))), pigment, 0.7) * wLamp * streetLight(W, N) * uLamps.x * uLamps.x * (0.4 + 0.6 * uLamps.y);
  if(uFlood * uLamps.x > 0.0){                         // a landmark after dark
    wGlow += c * uBeam * uFlood * uLamps.x * (N.z > 0.7 ? 0.3 : 1.0);
    vec3 cell = W / vec3(3.3, 3.3, 3.75);
    wGlow += wGlass * lampsAt(cell, 0.14 + 0.24 * wHash(vec3(floor(cell.z / 3.0), uBeam.x, 2.0)), max(length(fwidth(cell.xy)), fwidth(cell.z))) * lampColour(wHash(floor(cell) + 7.5)) * 0.8;
  }
  return ghost(mix(c, uHaze, haze), f) * uTint + wGlow * f * (1.0 - haze);
}`;

// Re-light any lit three.js material as a wash. Its own colour, maps and onBeforeCompile still decide the
// pigment (diffuse, plus half of any emissive glow, which is how the landmarks paint their glass).
const LIT = s => s.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin)
  .replace('directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]',
           'wSun = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]')
  .replace('vDirectionalShadowCoord[ i ] ) : 1.0;', '$& directLight.color *= wSun;')
  .replace('#include <opaque_fragment>', `wGlass = smoothstep(0.002, 0.012, max(totalEmissiveRadiance.r, totalEmissiveRadiance.b));
    outgoingLight = wash(diffuseColor.rgb + totalEmissiveRadiance * 0.5, normal, wSun * wSunMul);
    #include <opaque_fragment>`);
function washed(mat){
  if(!mat || mat.userData.washed || !(mat.isMeshStandardMaterial || mat.isMeshLambertMaterial || mat.isMeshPhongMaterial)) return mat;
  mat.userData.washed = true;
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = function(sh, r){
    prev.call(this, sh, r);
    Object.assign(sh.uniforms, FOCUS, VIEW, HOUR, STREET, { uWashSun:{ value:SUN } }, mat.userData.keep ? { uKeep:mat.userData.keep } : {},
                  mat.userData.flood ? { uFlood:mat.userData.flood } : {}, mat.userData.beam ? { uBeam:mat.userData.beam } : {});
    sh.fragmentShader = LIT(sh.fragmentShader.replace('#include <common>', '#include <common>\n' + WASH_GLSL));
  };
  mat.customProgramCacheKey = () => key + '|wash';
  mat.toneMapped = false;
  return mat;
}

/* Things that stand on the ground are drawn LIFT metres nearer the eye than they are, in the same place on screen, so
   MapLibre's ground, coarser than the heights they stand at, doesn't bury their wheels. */
const LIFT = 1.2;
function lifted(mat){
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = function(sh, r){
    prev.call(this, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min(${LIFT} / length(mvPosition.xyz) + 0.002, 0.5)), 1.0);`);
  };
  mat.customProgramCacheKey = () => key + '|lift';
  return mat;
}

/* Ink. Lines are edges with the two faces that meet there (each face's normal, and which side of the
   line it lies on), one instance per edge, expanded on screen to a few pixels. An edge is inked when it's on the
   silhouette (one face toward the eye, one away), thickest there, or when it's a sharp crease, thinner;
   never when both faces turn away. The stroke wobbles and swells along its length, overshoots its
   corners, and thins and fades with distance; up close the wash pools darker along it on the side of
   each visible face. Drawn multiplied into what's below, like ink on a wash, after the opaque pass. */
const INK = { uRes:{ value:new THREE.Vector2(1, 1) }, uPx:{ value:1 }, uMpp:{ value:0.001 }, ...FOCUS };
const INK_VERT = FOCUS_GLSL + `\n#define LIFT ${LIFT.toFixed(2)}` + /* glsl */`
attribute vec3 aA, aB;
attribute vec4 aN1, aN2;                               // each face's normal, and w: its side of the line (see city-worker.js)
uniform vec2 uRes;
uniform float uPx, uMpp;
varying vec4 vLine, vInk;                              // packed: see the end of main()
vec4 clip(vec3 w){ return projectionMatrix * (viewMatrix * vec4(w, 1.0)); }
vec2 px(vec4 c){ return c.xy / c.w * 0.5 * uRes / uPx; }  // CSS pixels from the centre
void main(){
#ifdef USE_INSTANCING
  mat4 X = modelMatrix * instanceMatrix;               // a shape's ink, once per car: see inkShape
  const float NEARER = 0.3 + LIFT, FINE = 6.0;         // and with a finer pen: a car is a sixth the size of a house
#else
  mat4 X = modelMatrix;
  const float NEARER = 0.3, FINE = 1.0;
#endif
  vec3 A = (X * vec4(aA, 1.0)).xyz, B = (X * vec4(aB, 1.0)).xyz, M = 0.5 * (A + B), E = cameraPosition - M;
  mat3 R = mat3(X);
  vec3 n1 = R * aN1.xyz, n2 = R * aN2.xyz;
  float dist = length(E), mpp = uMpp * dist * FINE;    // metres per CSS pixel here
  bool v1 = dot(n1, E) > 0.0, v2 = dot(n2, E) > 0.0, sil = v1 != v2;
  bool sharp = abs(aN1.w) > 0.75 || dot(n1, n2) < 0.8 * length(n1) * length(n2);
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);              // off screen: not drawn
  vLine = vInk = vec4(0.0);
  float focus = inFocus(M.xy);                         // no ink out of focus
  if(!(v1 || v2) || !(sil || sharp) || mpp > 3.5 || focus < 0.02) return;
  // both ends pulled toward the eye, so the line wins the depth test against the faces it lies on
  vec3 eA = cameraPosition - A, eB = cameraPosition - B;
  vec4 a = clip(A + eA * (NEARER / length(eA) + 0.0025)), b = clip(B + eB * (NEARER / length(eB) + 0.0025));
  if(a.w < 0.01 && b.w < 0.01) return;
  if(a.w < 0.01) a = mix(a, b, (0.01 - a.w) / (b.w - a.w));
  if(b.w < 0.01) b = mix(b, a, (0.01 - b.w) / (a.w - b.w));
  vec2 sa = px(a), sb = px(b), d = sb - sa;
  float len = length(d);
  float alpha = (1.0 - smoothstep(1.2, 3.5, mpp)) * smoothstep(1.5, 6.0, len) * focus;
  if(alpha < 0.01) return;
  vec2 dir = len > 1e-3 ? d / len : vec2(1.0, 0.0), nrm = vec2(-dir.y, dir.x);
  float far = smoothstep(0.3, 3.0, mpp);               // strokes thin out past ~0.3 m a pixel
  float hw = (sil ? 0.9 : 0.5) * mix(1.0, FINE > 1.0 ? 0.45 : 0.65, far);
  // which side of the line each visible face lies on, for the pooled wash
  float halo = 5.0 * (1.0 - smoothstep(0.12, 0.6, mpp));
  vec2 lr = vec2(0.0);
  if(halo > 0.0){
    vec2 sm = px(clip(M));
    float k = 0.5 + 0.01 * dist;
    vec3 e = B - A;
    if(v1) lr += dot(px(clip(M + sign(aN1.w) * normalize(cross(n1, e)) * k)) - sm, nrm) < 0.0 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    if(v2) lr += dot(px(clip(M + sign(aN2.w) * normalize(cross(n2, e)) * k)) - sm, nrm) < 0.0 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  }
  float hl = min(lr.x, 1.0) + 2.0 * min(lr.y, 1.0);    // bits: a face on the left, on the right
  float seed = fract(sin(dot(M.xy, vec2(12.9898, 78.233)) + M.z * 0.37) * 43758.5453);
  float ov = (1.0 + 2.5 * seed) * mix(1.0, 0.4, far) * (FINE > 1.0 ? min(len / 80.0, 1.0) : 1.0);   // overshoot past the corner
  float ext = hw + 1.4 - far + halo, end = position.x, sd = position.y;
  vec4 c = end < 0.5 ? a : b;
  vec2 s = (end < 0.5 ? sa - dir * ov : sb + dir * ov) + nrm * sd * ext;
  gl_Position = vec4(s * uPx / (0.5 * uRes) * c.w, c.z, c.w);
  // across and along (CSS px) are sent times w and divided back, so they interpolate evenly on screen;
  // the rest is the same at all four corners: half width, overshoot, then seed + alpha and halo sides + scale
  vLine = vec4(sd * ext * c.w, (end < 0.5 ? -ov : len + ov) * c.w, c.w, len);
  vInk = vec4(hw, ov, floor(seed * 255.0) + 0.25 + 0.5 * alpha, 16.0 * hl + 4.0 + mpp);
}`;
const INK_FRAG = /* glsl */`
varying vec4 vLine, vInk;
float n1(float x){ float i = floor(x), f = fract(x);
  return mix(fract(sin(i * 78.233) * 43758.5453), fract(sin((i + 1.0) * 78.233) * 43758.5453), f * f * (3.0 - 2.0 * f)); }
void main(){
  float across = vLine.x / vLine.z, along = vLine.y / vLine.z, len = vLine.w;
  float sd = floor(vInk.z) / 5.1, alpha = (fract(vInk.z) - 0.25) * 2.0;
  float hl = floor(vInk.w / 16.0), mpp = mod(vInk.w, 16.0) - 4.0;
  float s = across - (n1(along * 0.02 + sd) - 0.5) * 1.5 * (1.0 - smoothstep(0.3, 3.0, mpp))
                   - (n1(along * 0.15 + sd * 3.0) - 0.5) * 0.4;                        // the hand's drift and tremor
  float taper = smoothstep(-vInk.y, 1.5, min(along, len - along));
  float hw = vInk.x * (0.65 + 0.7 * n1(along * 0.04 + sd * 7.0)) * taper;           // pressure
  float core = (1.0 - smoothstep(hw - 0.5, hw + 0.5, abs(s))) * alpha;
  float side = s < 0.0 ? mod(hl, 2.0) : step(1.5, hl);
  float halo = 5.0 * (1.0 - smoothstep(0.12, 0.6, mpp));
  float pool = side * alpha * taper * 0.24 * (1.0 - smoothstep(0.0, max(halo, 0.01), abs(s) - hw));
  gl_FragColor = vec4(mix(vec3(1.0), vec3(0.09, 0.075, 0.07), core) * mix(vec3(1.0), vec3(0.6, 0.58, 0.68), pool), 1.0);
}`;
const inkMaterial = new THREE.ShaderMaterial({ uniforms:INK, vertexShader:INK_VERT, fragmentShader:INK_FRAG,
  transparent:true, depthWrite:false, toneMapped:false, blending:THREE.CustomBlending,
  blendSrc:THREE.DstColorFactor, blendDst:THREE.ZeroFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor });

/* The strings of lamps on the bridges' cables and up the lit spires: each a soft dot 3 m across but never under 3 pixels, so far off
   they run together into a line of light. Drawn a little nearer than they are, clear of the cable they stand on.
   HALO: the sprite's width in lamps, for one with a soft glow round it (spireLamps). */
const bulbs = new THREE.ShaderMaterial({ uniforms:{ uLamps:HOUR.uLamps, uPx:INK.uPx, uMpp:INK.uMpp }, transparent:true, depthWrite:false, visible:false,
  defines:{ HALO:'1.0' },
  vertexShader:`uniform float uPx, uMpp; varying float vDim;
    void main(){
      vec4 p = modelViewMatrix * vec4(position, 1.0);
      float d = length(p.xyz), size = 3.0 / (uMpp * d);
      p.xyz *= 1.0 - min(3.0 / d, 0.5);
      gl_Position = projectionMatrix * p;
      gl_PointSize = max(size, 3.0) * uPx * HALO;
      vDim = clamp(size / 2.0, 0.6, 1.0);
    }`,
  fragmentShader:`uniform vec2 uLamps; varying float vDim;
    void main(){
      float r = length(gl_PointCoord - 0.5) * 2.0 * HALO, halo = HALO > 1.0 ? 0.05 * pow(max(1.0 - r / HALO, 0.0), 2.0) : 0.0;
      gl_FragColor = vec4(mix(vec3(0.80, 0.88, 1.0), vec3(1.0), smoothstep(0.6, 0.0, r)), max(smoothstep(1.0, 0.35, r) * vDim, halo) * uLamps.x * (0.4 + 0.6 * uLamps.y));
    }` });
const spireLamps = Object.assign(bulbs.clone(), { uniforms:bulbs.uniforms, defines:{ HALO:'8.0' } });

/* The street lamps (roads.js: x, y, ground, power each), as one set of points used twice: seen from above, each spreads its light
   over the maps every wash is lit by (STREET); and in the view, each is the glint of its head. */
function streetLamps(list){
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(list, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const pools = new THREE.ShaderMaterial({ uniforms:{ uBox:{ value:null }, uSize:{ value:1 } }, depthTest:false, depthWrite:false, toneMapped:false,
    blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor,
    vertexShader:`attribute vec4 position4; uniform vec4 uBox; uniform float uSize; varying vec2 vLamp;
      void main(){ gl_Position = vec4((position.xy - uBox.xy) * uBox.zw * 2.0, 0.0, 1.0); gl_PointSize = 90.0 * uSize; vLamp = vec2(position4.w, position.z); }`,
    fragmentShader:`varying vec2 vLamp;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0, e = vLamp.x * pow(1.0 + pow(d * 45.0 / ${LAMP.height.toFixed(1)}, 2.0), -1.5) * max(1.0 - d * d * d * d, 0.0); gl_FragColor = vec4(e, e * vLamp.y, 0.0, 1.0); }` });
  g.setAttribute('position4', g.attributes.position);
  const above = new THREE.Scene().add(Object.assign(new THREE.Points(g, pools), { frustumCulled:false })), camera = new THREE.Camera();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for(let i = 0; i < list.length; i += 4){ x0 = Math.min(x0, list[i]); x1 = Math.max(x1, list[i]); y0 = Math.min(y0, list[i + 1]); y1 = Math.max(y1, list[i + 1]); }
  const map = (w, h) => new THREE.WebGLRenderTarget(w, h, { type:THREE.HalfFloatType, format:THREE.RGFormat, depthBuffer:false });
  const COARSE = PHONE ? 16 : 10, SIDE = PHONE ? 1024 : 2048, w = x1 - x0 + 200, h = y1 - y0 + 200;
  const all = map(Math.ceil(w / COARSE), Math.ceil(h / COARSE)), here = map(SIDE, SIDE);
  STREET.uStreetAllBox.value.set((x0 + x1) / 2, (y0 + y1) / 2, 1 / w, 1 / h);
  let drawn = false;
  function draw(renderer, target, box, metresPerPixel){
    pools.uniforms.uBox.value = box; pools.uniforms.uSize.value = 1 / metresPerPixel;
    renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(above, camera);
  }
  const heads = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms:{ uLamps:HOUR.uLamps, uPx:INK.uPx, uMpp:INK.uMpp, ...FOCUS }, transparent:true, depthWrite:false, toneMapped:false,
    blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneFactor,
    vertexShader:FOCUS_GLSL + `uniform float uPx, uMpp; uniform vec2 uLamps; varying float vDim;
      void main(){
        vec4 p = modelViewMatrix * vec4(position.xy, position.z + ${(LAMP.height - 0.1).toFixed(1)}, 1.0);
        float d = length(p.xyz), size = 0.7 / (uMpp * d);
        vDim = clamp(size, 0.0, 1.0) * uLamps.x * uLamps.x * (0.4 + 0.6 * uLamps.y) * inFocus(position.xy);
        gl_Position = vDim < 0.03 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(p.xyz * (1.0 - min(2.6 / d, 0.5)), 1.0);
        gl_PointSize = max(size, 1.5) * 2.0 * uPx;
      }`,
    fragmentShader:`varying float vDim; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.88, 0.66) * smoothstep(1.0, 0.2, r) * vDim, 0.0); }` }));
  heads.frustumCulled = false;
  return { heads, shine(renderer, x, y){
    if(!drawn){ drawn = true; STREET.uStreetAll.value = all.texture; draw(renderer, all, STREET.uStreetAllBox.value, COARSE); }
    // the fine map: as wide as the view needs, and drawn again only once that has changed or moved a good way
    const box = STREET.uStreetBox.value, wide = 2 ** Math.ceil(Math.log2(Math.min(Math.max(VIEW.uCentre.value, 250), 2000))) * 2;
    if(STREET.uStreet.value && box.z === 1 / wide && Math.max(Math.abs(x - box.x), Math.abs(y - box.y)) < wide * 0.12) return;
    box.set(x, y, 1 / wide, 1 / wide);
    STREET.uStreet.value = here.texture;
    draw(renderer, here, box, wide / SIDE);
  } };
}
const inkInstanced = Object.assign(inkMaterial.clone(), { uniforms:INK });
const keptInk = Object.assign(inkMaterial.clone(), { uniforms:{ ...INK, uKeep:KEEP } });   // ink that ignores the focus

// A mesh of ink lines: a: [A, B] per edge (float32 x 6), f: [n1, w1, n2, w2] per edge (int8 x 8, see city-worker.js).
// Once a tile's arrays are on the GPU the page needn't hold them too (a lost context reloads the page: see city-map.js).
function release(){ this.array = null; }
function ink(a, f, sphere){
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  const ia = new THREE.InstancedInterleavedBuffer(a, 6).onUpload(release), fa = new THREE.InstancedInterleavedBuffer(f, 8).onUpload(release);
  g.setAttribute('aA', new THREE.InterleavedBufferAttribute(ia, 3, 0));
  g.setAttribute('aB', new THREE.InterleavedBufferAttribute(ia, 3, 3));
  ['aN1', 'aN2'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(fa, 4, i * 4, true)));
  g.instanceCount = a.length / 6;
  g.boundingSphere = sphere;
  return new THREE.Mesh(g, inkMaterial);
}

/* A hand-built landmark's ink, in the group's own frame: every edge where the surface bends by more
   than ~10°, with its two faces, so creases sharper than ~37° are always inked and gentler bends
   (domes, drums, the Guggenheim's ramps) only where they turn away on the silhouette. Open edges
   count as silhouettes. Cut-out and see-through materials (trusses, skylights) aren't outlined. */
function landmarkInk(group){
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), m = new THREE.Matrix4(), lines = [];
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const q = x => Math.round(x * 50);
  group.traverse(o => {
    if(!o.isMesh || o.isInstancedMesh || o.userData.noInk || [o.material].flat().some(x => x.alphaMap || x.alphaTest > 0 || x.transparent)) return;
    m.multiplyMatrices(inv, o.matrixWorld);
    const pos = o.geometry.attributes.position, index = o.geometry.index, n = index ? index.count : pos.count;
    const ids = new Map(), P = [], edges = new Map();
    const id = p => { const k = q(p.x) + ',' + q(p.y) + ',' + q(p.z); let i = ids.get(k); if(i === undefined){ ids.set(k, i = P.length); P.push(p.clone()); } return i; };
    for(let t = 0; t + 2 < n; t += 3){
      for(let j = 0; j < 3; j++) v[j].fromBufferAttribute(pos, index ? index.getX(t + j) : t + j).applyMatrix4(m);
      const fn = e1.subVectors(v[1], v[0]).clone().cross(e2.subVectors(v[2], v[0]));
      if(fn.lengthSq() < 1e-10) continue;
      fn.normalize();
      const c = v.map(id);
      for(let j = 0; j < 3; j++){
        const a = c[j], b = c[(j + 1) % 3];
        if(a === b) continue;
        const ab = e1.subVectors(P[b], P[a]), into = e2.subVectors(v[(j + 2) % 3], P[a]);
        into.addScaledVector(ab, -into.dot(ab) / ab.lengthSq()).normalize();     // into the face, square to the edge
        const k = a < b ? a * 1e7 + b : b * 1e7 + a, e = edges.get(k);
        if(e) e.push(fn, into.clone()); else edges.set(k, [a, b, fn, into.clone()]);
      }
    }
    for(const [a, b, n1, f1, n2, f2] of edges.values()){
      if(n2 && n1.dot(n2) > 0.985) continue;                                     // flat
      lines.push([P[a], P[b], [n1, f1, n2 || n1.clone().negate(), f2 || f1], P[a].distanceTo(P[b])]);
    }
  });
  if(!lines.length) return null;
  lines.sort((p, q) => q[3] - p[3]);                                             // longest first, for landmarkInkOn
  const a = new Float32Array(lines.flatMap(([p, q]) => [p.x, p.y, p.z, q.x, q.y, q.z]));
  const f = new Int8Array(lines.flatMap(([p, q, [n1, f1, n2, f2]]) => { const e = q.clone().sub(p);
    return [n1, f1, n2, f2].flatMap((x, i) => i % 2 ? [] : [x.x * 127, x.y * 127, x.z * 127, (Math.sign(x.clone().cross(e).dot([n1, f1, n2, f2][i + 1])) || 1) * 64]); }));
  const mesh = ink(a, f, new THREE.Box3().setFromArray(a).getBoundingSphere(new THREE.Sphere()));
  mesh.userData.len = Float32Array.from(lines, l => l[3]);
  return mesh;
}

/* The same ink for a shape drawn many times over (a car, a cone): one geometry holding every line as its own quad, to go
   in an InstancedMesh with inkInstanced beside the bodies, sharing their instanceMatrix. Longest lines first; userData.len
   has their lengths, so setDrawRange(0, 6 * n) keeps just the n that would show. Null if there are none. */
function inkShape(group){
  const mesh = landmarkInk(group);
  if(!mesh) return null;
  const { aA, aB, aN1, aN2 } = mesh.geometry.attributes, n = aA.count, g = new THREE.BufferGeometry();
  const make = (a, size, T) => { const out = new T(n * 4 * size); for(let i = 0; i < n; i++) for(let c = 0; c < size; c++){
    const v = a.data.array[i * a.data.stride + a.offset + c]; for(let k = 0; k < 4; k++) out[(i * 4 + k) * size + c] = v; } return out; };
  const pos = new Float32Array(n * 12), idx = new Uint16Array(n * 6);
  for(let i = 0; i < n; i++){ pos.set([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], i * 12); idx.set([0, 2, 1, 1, 2, 3].map(k => k + i * 4), i * 6); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aA', new THREE.BufferAttribute(make(aA, 3, Float32Array), 3));
  g.setAttribute('aB', new THREE.BufferAttribute(make(aB, 3, Float32Array), 3));
  g.setAttribute('aN1', new THREE.BufferAttribute(make(aN1, 4, Int8Array), 4, true));
  g.setAttribute('aN2', new THREE.BufferAttribute(make(aN2, 4, Int8Array), 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = mesh.geometry.boundingSphere;
  g.userData.len = mesh.userData.len;
  return g;
}

/* ---------------------------------------------------------------- BUILDINGS */
// Geometry comes from city-worker.js; buildings() there describes aFacade, aInfo and aBay.
function facadeMaterial(){
  const mat = new THREE.MeshStandardMaterial({ roughness:1, metalness:0 });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aFacade; attribute vec4 aInfo, aBay, aTint; varying vec3 vFacade, vTint; varying vec4 vInfo, vBay;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFacade = aFacade; vInfo = aInfo; vBay = aBay; vTint = pow(aTint.rgb, vec3(2.2));`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FACADE_GLSL)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        Facade fa = facade(normalize(vNormal)); diffuseColor.rgb = fa.color; wSunMul = fa.sun; wGlow = fa.glow;
        if(vInfo.w < 0.5) wLift = 0.15 * smoothstep(0.4, 1.0, vFacade.y / max(vFacade.z, 1.0));   // walls`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = fa.n;');
  };
  return washed(mat);
}

/* Facades in metres, colours linear, drawn rather than rendered. Styles (city-worker.js): 1 row house,
   2 tenement, 3 pre-war apartment house, 4 loft or pre-war commercial, 5 post-war, 6 office, 7 curtain
   wall. A window is an inked cell: a dark wash in an inked frame, a few panes catching the sky and one
   in four with a stroke of bare paper for a glint. Sills and lintels are bands of trim, and their
   shadows (and the cornice's, and a fire escape's) are handed to the wash as wSunMul. Past a few
   pixels a window, the grid averages to its mean tone instead of shimmering. */
const FACADE_GLSL = /* glsl */`
varying vec3 vFacade, vTint; varying vec4 vInfo, vBay;
struct Facade { vec3 color; vec3 n; float sun; vec3 glow; };
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float band(float f, float a, float b, float w){ return smoothstep(a - w, a + w, f) - smoothstep(b - w, b + w, f); }
float box(vec2 p, vec2 a, vec2 b, vec2 w){ return band(p.x, a.x, b.x, w.x) * band(p.y, a.y, b.y, w.y); }
const vec3 INK = vec3(0.02, 0.018, 0.016);
const vec3 AWNING[5] = vec3[5](vec3(0.05, 0.20, 0.09), vec3(0.45, 0.05, 0.035), vec3(0.04, 0.11, 0.30), vec3(0.55, 0.32, 0.04), vec3(0.03, 0.03, 0.03));

// How much of an office floor is lit: some are at work or being cleaned, most have gone home. Far off, where a pixel holds floors, their average.
float floorShare(float j, float seed, float grain){
  float h = h21(vec2(j, seed * 77.0)), base = 0.7 + 0.6 * fract(seed * 5.3);
  return base * mix(h > 0.72 ? 0.85 : h > 0.4 ? 0.22 : 0.05, 0.33, smoothstep(0.2, 0.6, grain));
}

Facade facade(vec3 N){
  Facade o;
  o.n = N; o.sun = 1.0; o.glow = vec3(0.0);
  float type = vInfo.x, seed = vInfo.y / 255.0, part = floor(vInfo.w + 0.5), H = vFacade.z;
  if(part == 1.0){ o.color = mix(vTint, vec3(0.74, 0.68, 0.57), 0.5); return o; }   // roof: one light wash over tar, gravel or coating
  vec3 wall = vTint;                                   // per building, from city-worker.js paint()
  bool glass = abs(type - 4.0) < 0.5;
  // sills, lintels, bases and cornices: limestone or brownstone on brick, the wall's own stone otherwise
  vec3 trim = type < 0.5 || abs(type - 3.0) < 0.5 ? (fract(seed * 3.1) < 0.7 ? vec3(0.55, 0.50, 0.40) : vec3(0.15, 0.08, 0.05)) : wall * 1.15;
  float style = floor(vBay.z + 0.5), n = floor(vBay.x + 0.5), bw = max(vBay.y / 10.0, 0.1), bits = floor(vBay.w + 0.5);
  float code = mod(bits, 4.0);
  bool shops = mod(bits, 8.0) > 3.5, cornice = bits > 7.5, street = code > 2.5;
  vec2 cor = style < 1.5 ? vec2(0.45, 0.6) : style < 2.5 ? vec2(0.75, 0.9) : style < 3.5 ? vec2(0.9, 1.2) : vec2(0.6, 0.9);
  vec3 T = vec3(-N.y, N.x, 0.0);
  vec3 st = vec3(dot(uWashSun, T), uWashSun.z, dot(uWashSun, N));
  vec2 drop = st.z > 0.05 ? min(abs(st.xy / st.z), 3.0) * sign(st.xy) : vec2(0.0);   // a ledge's shadow, per metre it sticks out
  vec2 p = vec2(vFacade.x * bw, vFacade.y);            // metres along the facade and up from grade (stoops, cornices: x is metres)
  if(part > 1.5) p.x = vFacade.x;
  vec2 aa = max(fwidth(p), vec2(1e-4));
  float det = 1.0 - smoothstep(0.03, 0.1, max(aa.x, aa.y));   // sash bars and brackets fade out past ~5 cm a pixel
  float grime = mix(0.8, 1.0, smoothstep(0.0, 7.0, p.y));

  if(part == 2.0){                                     // cornice: pressed metal or stone, its brackets inked under the crown
    vec3 c = style < 2.5 ? mix(vec3(0.07, 0.065, 0.06), vec3(0.42, 0.40, 0.35), step(0.55, seed)) : trim;
    float z = (p.y - H + cor.y) / cor.y;
    if(N.z < -0.5) c *= 0.6;
    else if(N.z < 0.5) c = mix(c, INK, det * max(band(z, 0.6, 0.66, aa.y / cor.y), z < 0.6 ? 0.85 * step(0.8, fract(p.x / 0.7)) : 0.0));
    o.color = c;
    return o;
  }
  if(part == 3.0){                                     // stoop
    o.color = (type < 1.5 && type > 0.5 ? wall : vec3(0.15, 0.08, 0.05)) * 1.1;
    if(N.z > 0.2 && fract(p.y / 0.19) < 0.4 && det > 0.5) o.n = normalize(vec3(N.xy, 0.0));
    else if(N.z > 0.2) o.n = vec3(0.0, 0.0, 1.0);
    return o;
  }
  if(n < 0.5){                                         // blank: a party wall, plain common brick often parged grey, or a bulkhead
    vec3 c = code == 1.0 ? (glass ? vec3(0.40, 0.39, 0.37) : mix(vec3(0.20, 0.085, 0.055), vec3(0.32, 0.31, 0.29), step(0.65, seed)))
                         : glass ? vec3(0.30, 0.30, 0.31) : wall;
    o.color = c * grime;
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

  if(style == 7.0){                                    // curtain wall: sky washed into the glass, mullions inked, streaks of bare paper
    vec3 tint = seed < 0.33 ? vec3(0.42, 0.62, 0.66) : seed < 0.66 ? vec3(0.50, 0.57, 0.68) : vec3(0.62, 0.52, 0.42);
    bool lobby = j < 0.5 && street;
    float near = 1.0 - far;
    float up = clamp(p.y / max(H, 1.0), 0.0, 1.0);
    vec3 g = tint * mix(0.38, 0.95, up);               // brighter toward the sky it mirrors
    float u = (p.x * 0.8 + p.y * (fract(seed * 7.0) < 0.5 ? 0.55 : -0.55)) / 55.0 + seed * 9.0, fu = fwidth(u);   // now and then a streak of bare paper
    g = mix(g, vec3(0.90, 0.92, 0.93), 0.65 * step(0.4, fract(seed * 13.7)) * max(band(fract(u), 0.05, 0.11, fu), 0.7 * band(fract(u), 0.15, 0.17, fu)));
    g *= mix(1.0, 0.82 + 0.3 * h21(vec2(floor(k / 3.0), j) + seed * 9.0), near);   // whole offices a shade darker
    float spand = lobby ? 0.0 : max(1.0 - band(ly, 0.85, hs - 0.3, aa.y), step(roofline, p.y));
    float dm = abs(fract(vFacade.x + 0.5) - 0.5) * bw;
    float mull = 1.0 - smoothstep(0.03, 0.03 + aa.x * 1.3, dm);
    vec3 c = mix(g, wall * 1.2, spand * mix(0.3, 0.8, near));
    c = mix(c, INK, max(mull * 0.75, lobby ? 0.0 : 0.6 * band(ly, 0.8, 0.86, aa.y)) * near);
    o.color = c;
    float on = lobby ? uLamps.x : lampsAt(vec3(k / 3.0, j, seed * 255.0), floorShare(j, seed, aa.y / fh), max(aa.x / bw / 3.0, aa.y / fh));   // whole offices at a time
    vec3 white = mix(vec3(1.0, 0.72, 0.42), vec3(0.82, 0.92, 1.0), smoothstep(0.5, 0.8, fract(seed * 3.7 + 0.35 * near * (h21(vec2(floor(k / 9.0), j)) - 0.5))));   // warm or cool, by the tenant
    o.glow = white * on * 0.7 * mix(0.75, 0.3 + 0.95 * smoothstep(0.15, 0.95, ly / hs), near) * (1.0 - spand) * (1.0 - mull * near);   // brightest up by the ceiling's lights
    return o;
  }

  // the window in this bay and storey, by style: w wide (twice, gap apart, when paired), from s0 to s1 above the floor
  float w, s0 = 0.8, s1 = hs - 0.5, gap = 0.0, kind = 0.0;   // kind: 0 window, 1 shop front, 2 door
  if(style == 1.0){ w = min(1.05, bw - 0.55);
    if(j < -0.5){ s0 = 0.3; s1 = hs - 0.2; }
    else if(j < 0.5){ s0 = 0.5; s1 = hs - 0.35; if(street && k == (seed < 0.5 ? 0.0 : n - 1.0)){ kind = 2.0; s0 = 0.0; } }
    else s1 = hs - 0.45; }
  else if(style == 2.0){ w = min(0.92, bw - 0.6); s0 = 0.75; s1 = hs - 0.45; }
  else if(style == 3.0){ w = min(0.9, 0.5 * (bw - 0.9)); gap = 0.35; s1 = hs - 0.6; }
  else if(style == 4.0){ w = bw - 0.8; s0 = 0.7; s1 = hs - 0.4; }
  else if(style == 5.0){ w = min(2.0, bw - 0.7); s0 = 0.85; s1 = hs - 0.55; }
  else { w = min(1.3, bw - 0.5); s0 = 0.9; s1 = hs - 0.6; }
  if(j == 0.0 && style != 1.0){
    if(shops && street){ kind = 1.0; gap = 0.0; w = bw - 0.5; s0 = 0.45; s1 = hs - 1.0; }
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
  vec3 signs = vec3(0.0);
  if(kind == 1.0 && inBay)                             // a shop's sign or awning, in a sign painter's colours
  {
    float sign = band(ly, hs - 0.95, hs - 0.3, aa.y);
    vec3 hue = AWNING[int(h21(vec2(floor(k / 2.0), seed)) * 4.99)];
    c = mix(c, hue, sign);
    signs = sign * uLamps.x * (hue * 1.2 + 0.03) * step(0.3, h21(vec2(floor(k / 2.0), seed + 3.0)));   // most of them lit
  }

  // after dark: some windows lit, more in some buildings than others, the shops nearly all, and the street lamps on the lowest storeys
  float grain = max(aa.x / bw, aa.y / fh), share = kind == 1.0 ? 0.9 : kind == 2.0 ? 0.0 : style > 5.5 ? floorShare(j, seed, aa.y / fh) : 0.14 + 0.3 * fract(seed * 5.3), tone = h21(vec2(k, j + seed * 31.0));
  vec3 lamp = uLamps.x > 0.0 && inBay ? lampsAt(vec3(k, j, seed * 255.0), share, grain) * (style > 5.5 ? mix(vec3(1.0, 0.74, 0.44), vec3(0.84, 0.93, 1.0), step(0.65, fract(seed * 3.7))) : lampColour(tone)) : vec3(0.0);
  if(kind == 1.0) lamp = lamp * 0.6 + vec3(1.0, 0.80, 0.55) * 0.5 * step(0.001, lamp.r);      // shops are lit to be seen
  o.glow = lamp * cov * far * 1.3 + signs;

  // the opening: a dark wash in an inked frame
  vec3 col = c;
  if(win > 0.0 && far < 1.0){
    float id = h21(vec2(k * 2.0 + step(0.0, fx), j + seed * 61.0));
    vec3 g = mix(vec3(0.045, 0.05, 0.075), vec3(0.20, 0.27, 0.36), smoothstep(0.55, 1.0, id));   // a few panes catch the sky
    if(kind == 2.0) g = mix(vec3(0.10, 0.045, 0.025), vec3(0.025, 0.07, 0.04), step(0.7, seed));     // the front door
    float gu = (wc.x + wc.y) / (hw.x + hw.y);
    g = mix(g, vec3(0.88, 0.9, 0.9), 0.85 * step(0.75, fract(id * 7.3)) * band(gu, 0.3, 0.48, fwidth(gu)) * det);   // a glint
    float bars = 0.0;
    if(kind == 0.0){
      if(style < 3.5) bars = band(wc.y, -0.03, 0.03, aa.y);                                                   // meeting rail
      if(style == 4.0) bars = max(bars, band(abs(wc.x), hw.x / 3.0 - 0.04, hw.x / 3.0 + 0.04, aa.x));          // tripartite
      if(style > 4.5) bars = max(bars, band(wc.x, -0.03, 0.03, aa.x));
      if(fract(id * 13.1) > 0.88 && j > 0.5 && style > 1.5 && style < 5.5 && abs(wc.x) < 0.33 && wc.y < -hw.y + 0.42) g = vec3(0.5, 0.48, 0.45);   // an air conditioner
    } else if(kind == 1.0) bars = band(abs(fract(wc.x / 1.5) - 0.5), 0.47, 0.5, aa.x / 1.5);
    vec2 r = aa * 1.4;                                  // the frame: an inked rim ~1.4 px wide
    float frame = 1.0 - box(wc, -hw + r, hw - r, aa);
    col = mix(c, mix(g, INK, max(bars * det, frame * 0.85)), win);
    float up = wc.y / hw.y, blind = 1.0 - 1.7 * fract(tone * 17.0);                      // lit from the ceiling, and many with a blind part way down or a curtain drawn in
    vec3 room = lamp * (0.75 + 0.35 * up);
    if(kind == 0.0){
      room *= mix(1.0, 0.5, max(smoothstep(blind - 0.03, blind + 0.03, up), fract(tone * 29.0) < 0.4 ? smoothstep(0.55, 0.62, abs(wc.x) / hw.x) : 0.0) * det);
      room *= 1.0 - 0.45 * det * smoothstep(0.1, -0.5, up) * step(0.45, fract(wc.x * 0.9 + tone * 9.0));   // furniture against the light
    }
    o.glow = mix(o.glow, room * (1.0 - max(bars * det, frame * 0.85)), win * (1.0 - far));
  }
  if(far > 0.0) col = mix(col, mix(c, vec3(0.05, 0.055, 0.075), cov * 0.8), far);

  // fire escapes: black iron across a tenement's middle two bays, a platform and stair at each floor, and their shadows
  if(style == 2.0 && street && n >= 3.0 && j > 0.5 && p.y < roofline + 0.5){
    float x0 = floor(n * 0.5) - 1.0, u = vFacade.x - x0, yp = 0.35;
    float on = band(u, -0.1, 2.1, aa.x / bw);
    float s = mod(j, 2.0) < 0.5 ? u / 2.0 : 1.0 - u / 2.0;
    float iron = max(max(band(ly, yp - 0.06, yp + 0.04, aa.y), band(ly, yp + 0.88, yp + 0.94, aa.y)),
                     max(mix(0.25, step(0.8, fract(p.x / 0.12)), det) * band(ly, yp, yp + 0.9, aa.y),
                         band(ly - yp - (s - 0.15) / 0.7 * (fh - yp), -0.05, 0.05, aa.y + aa.x) * band(s, 0.15, 0.85, aa.x / bw)));
    col = mix(col, INK, iron * on);
    o.glow *= 1.0 - iron * on;
    float up = mod(yp - ly, fh), us = u + drop.x * 0.5 / bw;
    float shade = up < drop.y ? 0.85 : up < drop.y + 0.9 ? 0.4 : 0.0;
    o.sun *= 1.0 - shade * band(us, -0.1, 2.1, aa.x / bw) * step(1.0, j + step(yp, ly));
  }
  o.color = col * grime;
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

/* A drawn clump of foliage: a few round lobes (pointed tufts for needles) washed lighter toward the
   sun's side, inked in broken scallops round their undersides, with a few leaf ticks. Cards stay
   upright, so the ink always falls underneath. */
function leafTexture(needles){
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), rnd = random(needles ? 7 : 3);
  const lobes = Array.from({ length:needles ? 9 : 7 }, () => {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 62;
    return [128 + Math.cos(a) * d, 128 + Math.sin(a) * d * 0.8, 30 + rnd() * 22];
  }).sort((p, q) => p[1] - q[1]);                         // back to front, so lower lobes overlap the ones above
  const outline = (x, y, r) => {
    g.beginPath();
    if(!needles) return g.arc(x, y, r, 0, Math.PI * 2);
    for(let i = 0; i <= 14; i++){ const t = i / 14 * Math.PI * 2, k = i % 2 ? 0.72 : 1.05; g.lineTo(x + Math.cos(t) * r * k, y + Math.sin(t) * r * k); }
  };
  for(const [x, y, r] of lobes){
    const w = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.05);
    w.addColorStop(0, 'rgb(255,255,255)'); w.addColorStop(0.6, 'rgb(222,222,222)'); w.addColorStop(1, 'rgb(170,170,170)');
    g.fillStyle = w; outline(x, y, r); g.fill();
    g.strokeStyle = 'rgb(18,18,18)'; g.lineCap = 'round';
    g.lineWidth = 3 + rnd() * 2.5;
    const a0 = 0.05 + rnd() * 0.5, a1 = Math.PI - 0.05 - rnd() * 0.6;     // the underside, broken in two strokes
    const mid = (a0 + a1) / 2 + (rnd() - 0.5) * 0.4;
    g.beginPath(); g.arc(x, y, r * 0.97, a0, mid - 0.12); g.stroke();
    g.beginPath(); g.arc(x, y, r * 0.97, mid + 0.05, a1); g.stroke();
    g.lineWidth = 2;
    for(let i = 0; i < 3; i++){                           // leaf ticks
      const tx = x + (rnd() - 0.5) * r, ty = y + rnd() * r * 0.6, s = 4 + rnd() * 4;
      g.beginPath(); g.moveTo(tx - s, ty - s * 0.6); g.lineTo(tx, ty); g.lineTo(tx + s * 0.8, ty - s); g.stroke();
    }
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
    const a = (rnd() - 0.5) * 0.5, ca = Math.cos(a) * size, sa = Math.sin(a) * size, k = i * 4;   // near upright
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

const broadleafCrown = (n = 30, big = 1) => crownCards(n, 11, rnd => {
  const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  const d = [s * Math.cos(a), s * Math.sin(a), u], k = 0.55 + 0.45 * Math.cbrt(rnd());   // mostly near the skin
  return { p:[d[0] * k * 0.72, d[1] * k * 0.72, 0.6 + d[2] * k * 0.26], normal:d,
           size:(0.34 + rnd() * 0.16) * big, shade:(0.7 + 0.3 * k) * (0.85 + 0.15 * (u * 0.5 + 0.5)) };
});

const coniferCrown = (n = 34, big = 1) => crownCards(n, 5, rnd => {
  const t = rnd(), a = rnd() * Math.PI * 2, k = 0.6 + 0.4 * rnd(), rad = (1 - t) * 0.8 * k;
  const n = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.7).normalize();
  return { p:[Math.cos(a) * rad, Math.sin(a) * rad, 0.14 + t * 0.8], normal:n.toArray(),
           size:(0.12 + 0.24 * (1 - t)) * big, shade:(0.7 + 0.3 * k) * (0.85 + 0.15 * t) };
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
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest:0.5, vertexColors:true, color:new THREE.Color(1.3, 1.3, 1.0) });   // a sunnier green
  mat.shadowSide = THREE.DoubleSide;
  mat.onBeforeCompile = sh => { cards(sh, CAM); sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n wLamp = 0.45;'); };   // leaves swallow most of it
  washed(mat);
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
