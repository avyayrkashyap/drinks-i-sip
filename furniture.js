/* Street furniture: New York's traffic signals, and work zones where the city has a street dug up today.

   Signals stand where OpenStreetMap has them (roads.json), one mast for each stream of traffic that arrives: a slim
   grey pole at the far right corner, an arm guyed from its top reaching back over the lanes, yellow three-lens heads on
   the arm's end and on the pole, and a pedestrian signal lower down. They show what lamp() in roads.js says, as the
   traffic obeys it. Work zones are NYC Open Data's current closures and permits (edge.work): a kerbside strip taken with
   cones, barrels, a sawhorse and a sign, the asphalt open under a steel plate, or, where the permit is for one, the
   striped chimney Con Edison stands over a leaking steam main.

   Everything is instanced, and placed again for what's around the view whenever that has moved 100 m. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roads, at, lamp, lamps, LAMP } from './roads.js';

const LEGIBLE = 0.5;                                   // metres a pixel past which a signal head is under 2 px: draw nothing
const ARMS = [4.6, 6.1, 7.6];                          // the city's mast arms: 15, 20 and 25 ft
const GREY = '#7d8382', YELLOW = '#d99a1b', DARK = '#26221e', ORANGE = '#e0581c', WHITE = '#efe9dc', STEEL = '#6d655c';
const HEAD = 1.07, LENS = 0.33;                        // a signal head's height, and its lenses' spacing
const PUFFS = 8;

/* ---------------------------------------------------------------- MODELS
   In metres, standing on z = 0, facing traffic that comes from -y: y is the way it's going, x is its right. */
const part = (g, hex, smooth) => {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  if(!smooth) g.computeVertexNormals();
  const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for(let i = 0; i < n; i++) c.toArray(col, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(col, 3));
};
const box = (w, d, h, x, y, z, hex) => part(new THREE.BoxGeometry(w, d, h).translate(x, y, z), hex);
// a round bar between two points; one that's inked has 12 sides, for a line down its silhouette and not along every facet
function bar(r0, r1, a, b, hex, sides = 5){
  const p = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(p), g = new THREE.CylinderGeometry(r1, r0, d.length(), sides, 1, sides < 12);
  return part(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
    .translate(p.x + d.x / 2, p.y + d.y / 2, p.z + d.z / 2), hex, sides > 3);
}
// a round upright thing in coloured rings, from [radius, height, colour of the ring above] up
const rings = (list, sides = 7) => list.slice(1).map(([r, z], i) => { const [r0, z0, hex] = list[i];
  return part(new THREE.CylinderGeometry(r, r0, z - z0, sides, 1, true).rotateX(Math.PI / 2).translate(0, 0, (z + z0) / 2), hex, true); });
const face = (g, x, y, z, hex) => part(g.rotateX(Math.PI / 2).translate(x, y, z), hex);      // something flat turned to the traffic

function mast(L){
  const tip = -L + 0.2, heads = [[tip, -0.02, 5.2 + HEAD / 2], [0, -0.3, 4.1]];
  const knee = [-0.4 * L, 0, 6.25], end = [-L, 0, 6.5], top = [0, 0, 7];
  const drawn = [...heads.map(([x, y, z]) => box(0.36, 0.24, HEAD, x, y, z, YELLOW)), box(0.42, 0.18, 0.42, 0, -0.27, 2.8, YELLOW)];
  const fine = [bar(0.2, 0.16, [0, 0, 0], [0, 0, 0.5], GREY), bar(0.115, 0.08, [0, 0, 0.5], [0, 0, 7.1], GREY),   // two lines of ink would leave none of its grey
    bar(0.075, 0.065, [0, 0, 5.7], knee, GREY), bar(0.065, 0.045, knee, end, GREY),
    bar(0.035, 0.035, top, [knee[0] * 1.15, 0, 6.29], GREY, 3), bar(0.035, 0.035, top, [-0.93 * L, 0, 6.48], GREY, 3)];
  // what's lost past ~0.2 m a pixel: the hangers, the dark lenses and the visors over them
  const near = [bar(0.05, 0.05, [tip, 0, 5.2 + HEAD], [tip, 0, 6.5], GREY, 3), face(new THREE.PlaneGeometry(0.36, 0.36), 0, -0.365, 2.8, DARK),
    ...[3.75, 4.45, 2.8].map(z => bar(0.05, 0.05, [0, 0, z], [0, -0.2, z], GREY, 3)),
    ...heads.flatMap(([x, y, z]) => [['#4a1210', 1], ['#4a3408', 0], ['#0f3a26', -1]].flatMap(([hex, k]) => [
      face(new THREE.CircleGeometry(0.14, 7), x, y - 0.125, z + k * LENS, hex), part(new THREE.PlaneGeometry(0.3, 0.22).rotateX(0.25).translate(x, y - 0.22, z + k * LENS + 0.14), DARK)]))];
  return { drawn, fine, near, tall:true, slim:0.36 };
}

// a street lamp: its post behind the kerb, to the right of the traffic, and a cobra-head reaching out over the road
function post(){
  const { height:h, reach:r } = LAMP, drawn = [box(0.7, 0.3, 0.14, 0.3 - r, 0, h, GREY)];
  return { drawn, slim:0.3, tall:true, fine:[bar(0.17, 0.14, [0, 0, 0], [0, 0, 0.9], GREY), bar(0.1, 0.07, [0, 0, 0.9], [0, 0, h - 1], GREY),
    bar(0.05, 0.045, [0, 0, h - 1.1], [-0.5 * r, 0, h - 0.1], GREY, 4), bar(0.045, 0.04, [-0.5 * r, 0, h - 0.1], [0.6 - r, 0, h + 0.03], GREY, 4)] };
}
const cone = () => ({ slim:0.3, drawn:[box(0.38, 0.38, 0.05, 0, 0, 0.025, DARK), bar(0.15, 0.035, [0, 0, 0.05], [0, 0, 0.85], ORANGE, 12)],
  body:[box(0.38, 0.38, 0.05, 0, 0, 0.025, DARK), ...rings([[0.15, 0.05, ORANGE], [0.106, 0.35, WHITE], [0.084, 0.5, ORANGE], [0.073, 0.58, WHITE], [0.059, 0.68, ORANGE], [0.035, 0.85, ORANGE], [0, 0.851]])] });
const barrel = () => ({ slim:0.54, drawn:[bar(0.3, 0.24, [0, 0, 0], [0, 0, 1], ORANGE, 12)],
  body:rings([[0.36, 0, DARK], [0.36, 0.08, DARK], [0.3, 0.09, ORANGE], [0.29, 0.28, WHITE], [0.28, 0.43, ORANGE], [0.27, 0.58, WHITE], [0.26, 0.73, ORANGE], [0.24, 1, ORANGE], [0, 1.001]]) });
// a sawhorse: two striped boards on A-frame legs
function barricade(){
  const legs = [-0.85, 0.85].flatMap(x => [-0.32, 0.32].map(y => bar(0.035, 0.035, [x, y, 0], [x, 0, 1.15], '#b9a88a', 3)));
  const boards = [0.98, 0.58], y = z => -0.32 * (1 - z / 1.15) - 0.05;
  const stripes = boards.flatMap(z => Array.from({ length:8 }, (_, i) => { const g = new THREE.BoxGeometry(0.3, 0.05, 0.22).translate(-1.05 + i * 0.3, y(z), z), p = g.attributes.position;
    for(let k = 0; k < p.count; k++){ const x = p.getX(k); if(Math.abs(x) < 1.19) p.setX(k, x + Math.sign(p.getZ(k) - z) * 0.09); }   // slanted, but square at the board's ends
    return part(g, i % 2 ? WHITE : ORANGE); }));
  return { slim:0.22, drawn:boards.map(z => box(2.4, 0.05, 0.22, 0, y(z), z, ORANGE)), body:[...legs, ...stripes] };
}
// a diamond on a folding stand, a few strokes for its words
function sign(){
  const drawn = [part(new THREE.BoxGeometry(1.06, 0.03, 1.06).rotateY(Math.PI / 4).translate(0, 0, 1.55), ORANGE)];
  const stand = [bar(0.03, 0.03, [0, 0.06, 0.1], [0, 0.06, 1.5], GREY, 3), ...[[-0.55, -0.35], [0.55, -0.35], [-0.55, 0.5], [0.55, 0.5]].map(([x, y]) => bar(0.03, 0.03, [0, 0.06, 0.45], [x, y, 0], GREY, 3))];
  return { slim:1, drawn, fine:[...stand, ...[[0.6, 0.2], [0.85, 0], [0.6, -0.2]].map(([w, z]) => box(w, 0.02, 0.1, 0, -0.025, 1.55 + z, DARK))] };
}
// the opened road: a sawn rectangle, its spoil, and a steel plate laid over part of it
function dig(){
  const edge = [[-0.95, -2.4], [0.9, -2.5], [1, -0.7], [0.92, 0.9], [1, 2.4], [-0.1, 2.5], [-0.98, 2.35], [-0.9, 0.6]];
  const heap = (r, h, x, y, hex) => part(new THREE.ConeGeometry(r, h, 7).rotateX(Math.PI / 2).translate(x, y, h / 2), hex, true);
  return { slim:0.5, drawn:[part(new THREE.ShapeGeometry(new THREE.Shape(edge.map(p => new THREE.Vector2(...p)))).translate(0, 0, 0.05), '#4b3d31'),
    box(1.6, 2.3, 0.05, 0.05, -0.9, 0.1, STEEL)], fine:[heap(0.62, 0.42, -0.2, 1.5, '#6a5745'), heap(0.4, 0.26, 0.4, 1.05, '#5a4a3c')] };
}
const chimney = () => ({ tall:true, slim:0.55, drawn:[box(0.95, 0.95, 0.12, 0, 0, 0.06, DARK), bar(0.29, 0.26, [0, 0, 0.12], [0, 0, 3.1], ORANGE, 12)],
  body:[box(0.95, 0.95, 0.12, 0, 0, 0.06, DARK), ...rings([[0.29, 0.12, ORANGE], [0.284, 0.7, WHITE], [0.278, 1.25, ORANGE], [0.272, 1.8, WHITE], [0.267, 2.35, ORANGE], [0.264, 2.85, WHITE], [0.26, 3.1, DARK], [0, 3.101]])] });

/* ---------------------------------------------------------------- LIGHTS AND STEAM
   One dot for each head: it sits at whichever lens is lit and takes its colour, never under a couple of pixels wide, with a
   halo after dark. Seen only from in front. aLit: lamp()'s 0 green, 1 yellow, 2 red; for a pedestrian signal 3 walk, 4 don't. */
const lensMaterial = ({ HOUR, INK }) => new THREE.ShaderMaterial({ uniforms:{ uLamps:HOUR.uLamps, uPx:INK.uPx, uMpp:INK.uMpp }, transparent:true, depthWrite:false, toneMapped:false,
  blending:THREE.CustomBlending, blendSrc:THREE.OneFactor, blendDst:THREE.OneMinusSrcAlphaFactor,   // premultiplied: vLit fades both
  vertexShader:/* glsl */`uniform float uPx, uMpp; uniform vec2 uLamps; attribute vec2 aFace; attribute float aLit; varying vec4 vLens; varying float vLit;
    void main(){
      vec4 p = modelMatrix * vec4(position, 1.0);
      if(aLit < 2.5) p.z += (aLit - 1.0) * ${LENS};
      vec3 E = cameraPosition - p.xyz;
      float d = length(E), front = dot(E.xy, aFace) / d, size = max((aLit < 2.5 ? 0.34 : 0.30) / (uMpp * d), 2.2 + 0.8 * uLamps.x), halo = 1.0 + 2.6 * uLamps.x;
      vec3 c = aLit < 0.5 ? vec3(0.05, 0.85, 0.42) : aLit < 1.5 ? vec3(1.0, 0.62, 0.06) : aLit < 2.5 ? vec3(1.0, 0.09, 0.05) : aLit < 3.5 ? vec3(0.95, 0.95, 0.88) : vec3(1.0, 0.33, 0.04);
      vLit = smoothstep(0.02, 0.2, front);
      vLens = vec4(c * vLit, halo);
      gl_Position = front < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * viewMatrix * vec4(p.xyz + E * min(1.6 / d + 0.003, 0.5), 1.0);
      gl_PointSize = size * halo * uPx;
    }`,
  fragmentShader:/* glsl */`uniform vec2 uLamps; varying vec4 vLens; varying float vLit;
    void main(){
      float r = length(gl_PointCoord - 0.5) * 2.0, core = smoothstep(1.0, 0.75, r * vLens.w), rim = max(1.0 - r, 0.0);
      gl_FragColor = vec4(vLens.rgb, vLit) * max(core, rim * rim * 0.7 * uLamps.x);
    }` });

// Steam: a few soft puffs that rise from the chimney, lean with the wind, and spread as they thin.
const steamMaterial = ({ HOUR, INK }) => new THREE.ShaderMaterial({ uniforms:{ uTint:HOUR.uTint, uLamps:HOUR.uLamps, uPx:INK.uPx, uMpp:INK.uMpp, uT:{ value:0 } }, transparent:true, depthWrite:false, toneMapped:false,
  vertexShader:/* glsl */`uniform float uPx, uMpp, uT; attribute float aPuff; varying float vThick, vTurn;
    void main(){
      float age = fract(uT / 7.0 + aPuff), w = sin(uT * 0.6 + aPuff * 40.0);
      vec4 p = modelMatrix * vec4(position, 1.0);
      p.xyz += vec3(2.6 * age * age + 0.25 * w * age, 1.3 * age * age, 5.5 * age * (1.0 - 0.25 * age));
      vThick = 0.5 * smoothstep(0.0, 0.08, age) * pow(1.0 - age, 1.4);
      vTurn = aPuff * 40.0 + age;
      vec4 q = viewMatrix * p;
      gl_Position = projectionMatrix * vec4(q.xyz * (1.0 - min(1.3 / length(q.xyz), 0.5)), 1.0);
      gl_PointSize = (0.55 + 2.6 * age) / (uMpp * length(q.xyz)) * uPx;
    }`,
  fragmentShader:/* glsl */`uniform vec3 uTint; uniform vec2 uLamps; varying float vThick, vTurn;
    void main(){
      vec2 p = (gl_PointCoord - 0.5) * 2.0;
      float a = atan(p.y, p.x), r = length(p) * (1.0 + 0.13 * sin(a * 3.0 + vTurn) + 0.07 * sin(a * 5.0 - vTurn * 2.0));
      gl_FragColor = vec4(vec3(0.95, 0.93, 0.88) * uTint + vec3(0.60, 0.48, 0.32) * uLamps.x, smoothstep(1.0, 0.25, r) * vThick);
    }` });

export default kit => {
  const REACH = kit.PHONE ? 350 : 700, FEWER = kit.PHONE ? 0.3 : 1;
  const all = Object.assign(new THREE.Group(), { visible:false });
  kit.scene.add(all);

  const paint = new THREE.MeshStandardMaterial({ vertexColors:true });
  kit.lifted(kit.washed(paint));

  /* Many of one thing: the painted body and its ink, sharing their places. drawn: the parts that are inked; fine: those too
     small to be; body: what's painted, if that isn't just the two together (stripes are painted on, not inked round);
     near: the last few parts, left off from further away; slim: how wide the narrowest inked part is. */
  function stock({ drawn, fine = [], body = [...drawn, ...fine], near = [], tall, slim }, most){
    const cap = Math.ceil(most * FEWER), mesh = new THREE.InstancedMesh(mergeGeometries([...body, ...near]), paint, cap);
    const lines = new THREE.InstancedMesh(kit.inkShape(new THREE.Group().add(new THREE.Mesh(mergeGeometries(drawn)))), kit.inkInstanced, cap);
    lines.instanceMatrix = mesh.instanceMatrix;
    lines.renderOrder = 1;
    mesh.receiveShadow = tall;                               // the sheet that shows shadows on the ground (city.js) already lies over what's low
    mesh.frustumCulled = lines.frustumCulled = false;
    all.add(mesh, lines);
    return { mesh, lines, cap, slim, n:0, few:body.reduce((n, g) => n + g.attributes.position.count, 0) };
  }
  const things = { post:stock(post(), 1800), mast0:stock(mast(ARMS[0]), 300), mast1:stock(mast(ARMS[1]), 300), mast2:stock(mast(ARMS[2]), 300),
                   cone:stock(cone(), 1200), barrel:stock(barrel(), 240), barricade:stock(barricade(), 100), sign:stock(sign(), 80), dig:stock(dig(), 120), chimney:stock(chimney(), 50) };
  const kinds = Object.values(things);

  // Stand one at x, y, z, facing traffic that goes (dx, dy), on ground that climbs by up a metre that way.
  function stand(kind, x, y, z, dx, dy, up = 0){
    const k = things[kind];
    if(k.n >= k.cap) return;
    const h = Math.hypot(1, up), a = k.mesh.instanceMatrix.array, i = k.n++ * 16;
    a[i] = dy; a[i + 1] = -dx; a[i + 2] = a[i + 3] = a[i + 7] = a[i + 11] = 0;
    a[i + 4] = dx / h; a[i + 5] = dy / h; a[i + 6] = up / h;
    a[i + 8] = -dx * up / h; a[i + 9] = -dy * up / h; a[i + 10] = 1 / h;
    a[i + 12] = x; a[i + 13] = y; a[i + 14] = z; a[i + 15] = 1;
  }

  const dots = (most, attrs, material, order) => {
    const g = new THREE.BufferGeometry(), n = Math.ceil(most * FEWER);
    for(const [k, size] of Object.entries({ position:3, ...attrs })) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * size), size));
    const p = Object.assign(new THREE.Points(g, material), { frustumCulled:false, renderOrder:order });
    all.add(p);
    return p;
  };
  const lenses = dots(2700, { aFace:2, aLit:1 }, lensMaterial(kit), 3), steam = dots(50 * PUFFS, { aPuff:1 }, steamMaterial(kit), 2);

  let net = null, cx = Infinity, cy = 0, lit = [], stacks = [];
  roads().then(n => { lamps(net = n); kit.redraw(); }).catch(err => console.warn('furniture: no roads', err));
  const o = {}, q = {};

  /* ---------------------------------------------------------------- SIGNALS */
  // whether (x, y) is in any roadway
  function inRoad(x, y){
    for(const i of net.near(x, y, 16)){
      const e = net.edges[i], p = e.pts;
      for(let j = 0; j + 5 < p.length; j += 3){
        const ax = p[j], ay = p[j + 1], bx = p[j + 3] - ax, by = p[j + 4] - ay;
        if(Math.abs(x - ax) + Math.abs(y - ay) > 60) continue;                 // points are at most 25 m apart
        const l = Math.hypot(bx, by) || 1, ux = bx / l, uy = by / l, s = (x - ax) * ux + (y - ay) * uy, d = (x - ax) * uy - (y - ay) * ux;   // along it, and to its right
        if(s > -1 && s < l + 1 && d < e.R + 0.3 && d > -e.L - 0.3) return true;
      }
    }
    return false;
  }
  // the edge that carries on from node n the way (dx, dy) points, if one does
  function onward(n, dx, dy, not){
    let best = null, most = 0.75;
    for(const i of net.nodes[n].out){
      const e = net.edges[i];
      if(e === not || e.a === e.b) continue;
      const away = e.a === n ? 1 : -1, s = Math.min(6, e.len / 2);
      at(e, away > 0 ? s : e.len - s, 0, q);
      const k = (q.dx * dx + q.dy * dy) * away;
      if(k > most){ most = k; best = e; }
    }
    return best;
  }
  const signalled = n => net.nodes[n].signal !== null;

  /* The mast for the traffic that reaches the end of edge e (its b end if fwd): { x, y, z, dx, dy, arm, n, g }, or null.
     It never changes, so it's worked out once. */
  function mastFor(e, fwd){
    const n = fwd ? e.b : e.a, g = fwd ? e.pb : e.pa, mine = fwd ? e.f : e.back;
    if(g < 0 || !signalled(n) || !mine.length || e.a === e.b || e.inner) return null;
    const s0 = Math.min(8, e.len / 2);
    at(e, fwd ? e.len - s0 : s0, 0, o);
    let dx = fwd ? o.dx : -o.dx, dy = fwd ? o.dy : -o.dy, far = onward(n, dx, dy, e), m = n;
    for(let hop = 0; far?.inner && hop < 4; hop++){ m = far.a === m ? far.b : far.a; far = onward(m, dx, dy, far); }
    // the far corner on the right: just past the crosswalk, and on from there until it's clear of every roadway
    const out = far?.a === m, kerb = (far ? far.corner[out ? 0 : 1] : fwd ? e.R : e.L) + 0.6, N = net.nodes[m];
    let ok = false;
    for(let s = far ? Math.max((out ? far.s0 : far.s1) - 1.5, 2) : 5; s < 32 && !ok; s += 1.5){
      if(!far) Object.assign(o, { x:N.x + dx * s + dy * kerb, y:N.y + dy * s - dx * kerb, z:N.z });
      else if(s > far.len / 2 + 8) break;
      else at(far, out ? s : far.len - s, out ? kerb : -kerb, o);
      ok = !inRoad(o.x, o.y);
    }
    if(!ok) return null;
    if(far){ dx = out ? o.dx : -o.dx; dy = out ? o.dy : -o.dy; }
    // an arm that reaches the middle of its lanes, or as near as they come
    const there = far ? out ? far.f : far.back : [], lanes = there.length ? there : mine, right = there.length ? out : fwd;
    const reach = kerb - (right ? 1 : -1) * lanes.reduce((a, b) => a + b, 0) / lanes.length;
    return { x:o.x, y:o.y, z:o.z + 0.1, dx, dy, arm:reach < 5.3 ? 0 : reach < 6.8 ? 1 : 2, n, g };
  }
  function signals(near){
    const up = [], { position, aFace } = lenses.geometry.attributes;
    let k = 0;
    lit = [];
    for(const i of near){
      const e = net.edges[i];
      for(const p of e.masts ||= [mastFor(e, true), mastFor(e, false)]){
        if(!p) continue;
        let { x, y, z } = p;
        const twin = up.find(t => Math.abs(t.x - x) < 2 && Math.hypot(t.x - x, t.y - y) < 2);
        if(twin){ if(twin.dx * p.dx + twin.dy * p.dy > 0.9) continue; ({ x, y, z } = twin); }     // one pole, two arms
        up.push(p);
        stand('mast' + p.arm, x, y, z, p.dx, p.dy);
        if((k + 3) * 3 > position.array.length) continue;
        for(const [lx, ly, lz] of [[0.2 - ARMS[p.arm], -0.2, 5.2 + HEAD / 2], [0, -0.48, 4.1], [0, -0.4, 2.8]]){
          position.setXYZ(k, x + p.dy * lx + p.dx * ly, y - p.dx * lx + p.dy * ly, z + lz);
          aFace.setXY(k++, -p.dx, -p.dy);
        }
        lit.push({ n:net.nodes[p.n], g:p.g, k:k - 3, was:-1 });
      }
    }
    lenses.geometry.setDrawRange(0, k);
    position.needsUpdate = aFace.needsUpdate = true;
  }
  // Each mast's lenses follow lamp(). Walk goes with the green, until there'd be no time left to cross.
  function change(t){
    const { aLit } = lenses.geometry.attributes;
    for(const s of lit){
      const c = lamp(s.n, s.g, t), walk = c === 0 && lamp(s.n, s.g, t + 9) === 0, now = walk ? 10 : c;
      if(now === s.was) continue;
      s.was = now;
      aLit.array[s.k] = aLit.array[s.k + 1] = c;
      aLit.array[s.k + 2] = walk ? 3 : 4;
      aLit.needsUpdate = true;
    }
  }

  /* ---------------------------------------------------------------- WORK ZONES
     Set out along the closed strip from the end its traffic meets first, u metres on and c metres out from the kerb. */
  function work(i){
    const e = net.edges[i], { side, from, to, lane, stack } = e.work, len = to - from;
    let seed = (i * 7919 + 17) % 2147483647;
    const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    rnd();
    const way = side < 0 && e.back.length ? -1 : 1, lanes = [...e.f, ...e.back];
    const open = lane >= 0 ? (e.f[lane] + (e.f[lane - side] ?? e.f[lane] - side * 3)) / 2 : side > 0 ? Math.max(...lanes) + 1.5 : Math.min(...lanes) - 1.5;   // where the traffic still goes
    let lo = open * side + 0.35, hi = Math.min(side > 0 ? e.R : e.L, lo + 6);       // the cones stand clear of it, and never take more than 6 m
    const bike = e.bike.map(d => d * side).find(d => d > lo - 0.8 && d < hi + 0.8);
    if(bike - lo > hi - bike) hi = bike - 0.8; else if(bike !== undefined) lo = bike + 0.8;   // cyclists ride on through (traffic.js), so whichever side of them is wider
    const wide = hi - lo, kerb = side * hi;
    if(!(wide > 0.8 && len > 8)) return;
    const put = (kind, u, c, turn = 0) => {
      const s = way > 0 ? from + u : to - u, d = kerb - side * c, ca = Math.cos(turn), sa = Math.sin(turn);
      const up = (at(e, Math.min(s + 2, e.len), d, q).z - at(e, Math.max(s - 2, 0), d, q).z) / 4 * way;
      at(e, s, d, o);
      const dx = o.dx * way, dy = o.dy * way;
      stand(kind, o.x, o.y, o.z, dx * ca - dy * sa, dy * ca + dx * sa, kind === 'dig' ? up * Math.sign(ca) : 0);
    };
    const taper = Math.min(4 + wide * 2, len * 0.3), n = 3 + Math.round(wide), gap = 3.5 + rnd();
    for(let k = 0; k <= n; k++) put('cone', taper * k / n, 0.4 + (wide - 0.4) * k / n, rnd());
    for(let u = taper + gap; u < len - 1; u += gap) put('cone', u + rnd() * 0.5 - 0.25, wide - 0.12 * rnd(), rnd() * 6);
    for(let c = wide - 1.2; c > 0.3; c -= 1.3) put('cone', len - 0.5, c, rnd());
    put('sign', taper * 0.75, Math.min(wide * 0.4, 1) + 0.1);
    let u = taper + 1.2;
    const horses = wide > 4.6 ? 2 : 1;
    if(wide > 1.8) for(let k = 0; k < horses; k++) put('barricade', u + k * 0.4, wide * (k + 0.5) / horses, (rnd() - 0.5) * 0.25);
    for(let k = 0, m = 2 + Math.floor(rnd() * 3); k < m; k++) put('barrel', u + 1.2 + k * (1.1 + rnd()), Math.max(0.4, wide - 0.4 - (k % 2) * rnd()));
    if(stack){
      put('chimney', Math.min(u + 5 + rnd() * 2, len - 2), wide / 2);
      if(things.chimney.n > stacks.length) stacks.push([o.x, o.y, o.z + 3]);
      return;
    }
    u += 5.5 + rnd() * 3;
    const mid = Math.min(Math.max(wide * (0.3 + 0.4 * rnd()), 1.05), wide - 1.05);
    if(wide > 1.9) for(let k = 0, m = 1 + Math.floor(rnd() * 2.6); k < m && u < len - 3; k++, u += 6 + rnd() * 6) put('dig', u, mid, rnd() < 0.5 ? 0 : Math.PI);
  }

  function place(x, y){
    cx = x; cy = y;
    for(const k of kinds) k.n = 0;
    stacks = [];
    // nearest first, so if there's ever more than there's room for, what's furthest goes without
    const far = new Map(net.near(x, y, REACH).map(i => [i, Math.hypot(net.edges[i].pts[0] - x, net.edges[i].pts[1] - y)]));
    const near = [...far.keys()].filter(i => far.get(i) < REACH + 50).sort((a, b) => far.get(a) - far.get(b));
    signals(near);
    for(const i of near){
      const e = net.edges[i], l = e.lamps;
      for(let j = 0; j < l.length; j += 3){ at(e, l[j], l[j + 1] * ((l[j + 1] > 0 ? e.R : e.L) + LAMP.back), o); stand('post', o.x, o.y, o.z, o.dx * l[j + 1], o.dy * l[j + 1]); }
      if(e.work) work(i);
    }
    for(const k of kinds){ k.mesh.count = k.lines.count = k.n; k.mesh.visible = k.lines.visible = k.n > 0; k.mesh.instanceMatrix.needsUpdate = true; }
    const { position, aPuff } = steam.geometry.attributes;
    stacks.forEach((p, i) => { for(let j = 0; j < PUFFS; j++){ position.setXYZ(i * PUFFS + j, ...p); aPuff.setX(i * PUFFS + j, j / PUFFS + i * 0.37); } });
    position.needsUpdate = aPuff.needsUpdate = true;
    steam.geometry.setDrawRange(0, stacks.length * PUFFS);
  }

  // Ink a thing only once it's 9 pixels across at its slimmest, as two strokes would otherwise leave none of its colour,
  // and then only the lines that would come to 5 pixels among those nearest the eye, as inkLod does in city.js.
  let inked = 0;
  function ink(mpp){
    if(Math.abs(Math.log(mpp / inked)) < 0.1) return;
    inked = mpp;
    for(const { mesh, lines, few, slim } of kinds){
      mesh.geometry.setDrawRange(0, mpp < 0.2 ? Infinity : few);
      const len = lines.geometry.userData.len;
      let n = 0;
      while(n < len.length && len[n] > 5 * 0.5 * mpp) n++;
      lines.geometry.setDrawRange(0, slim > 9 * mpp ? 6 * n : 0);
    }
  }

  function frame(v){
    all.visible = !!net && v.mpp < LEGIBLE;
    if(!all.visible) return false;
    if(!(Math.hypot(v.x - cx, v.y - cy) < 100)) place(v.x, v.y);
    ink(v.mpp);
    change(v.t);                                              // street time only passes on a frame, so a change is always drawn
    steam.material.uniforms.uT.value = v.t;
    const m = v.clip.elements;
    for(const [x, y, z] of stacks){                           // only steam that's on screen asks for more frames
      const w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if(w > 0 && Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) < w * 1.1 && Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) < w * 1.2) return true;
    }
    return false;
  }
  return { frame };
};
