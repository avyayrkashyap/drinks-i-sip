/* Times Square: the bowtie where Broadway crosses Seventh Avenue, 42nd to 47th Street, as a Times Square of
   every era at once. Its screens run the classic signs: the Camel smoker blowing rings out over the square
   (1941–1966), Wrigley's neon aquarium (1936–1948), Bond's waterfall between its two giant statues
   (1948–1954), Coca-Cola at the north end, Cup Noodles' steaming cup on One Times Square, and the bulb
   signs of the 1900s (Studebaker, Trimble Whiskey, Budweiser) taking turns on the rest. One Times Square
   carries the news zipper round its waist and the ball on its mast; Duffy Square has the TKTS red steps.

   Sources: the city's own tiles (NYC Building Footprints and the DoITT 3D model) for every wall the screens
   hang on, found by looking out sideways from both avenues every 4 m and keeping the first wall seen within
   38 m of them; One Times Square (BIN 1022581, 68 and 102 m) and the TKTS booth (BIN 1085637, 4.9 m, 27
   steps) from the same; OpenStreetMap for the avenues and the ball. The signs are drawn here in the city's
   comic style, each name in plain lettering rather than the company's own artwork, and sit where they
   stood or close by; screens start 5 m up, above the shop fronts.

   Metres east and north of the middle of the bowtie. The signs light themselves (they aren't washed), and
   while they're on screen and the camera is within 1.2 km they ask the city for the next frame (see
   scene.userData.again in city.js) so they keep running; from further off they hold still. */
import * as THREE from 'three';
import { plain, kit, walls, cap, rng } from './chrysler.js';

// Screens round the square: [ax, ay, bx, by, z0, z1, sign], the wall from a to b with the square on its right;
// sign 0 takes turns, 1 Coca-Cola, 2 Camel, 3 Bond, 4 Wrigley's. One Times Square's blocks [roof, ring]; the TKTS booth.
const PANELS = [
  [13.2, 125.7, 18.4, 145.3, 5, 12.8, 0], [18.4, 145.3, 20.2, 152, 5, 13.5, 0], [47.6, 61.8, 43.9, 55.2, 5, 14.8, 0], [55.8, 57.4, 47.6, 61.8, 5, 14.8, 0],
  [58, 83.4, 58, 76.8, 5, 15.8, 0], [62.7, 88, 58, 83.4, 5, 15.8, 0], [56.9, 168.3, 67.1, 162.6, 5, 16.3, 0], [61, 182.8, 56.9, 168.3, 5, 16.3, 0],
  [-5, -59.2, -2.8, -71.7, 5, 16.8, 0], [11.3, -13.4, 3.2, -36.3, 5, 16.8, 0], [3.2, -36.3, -5, -59.2, 5, 16.8, 0], [41.9, -26.8, 14.9, -11.8, 5, 16.8, 0],
  [-2.8, -71.7, 19, -83.8, 5, 16.8, 0], [43.9, 55.2, 31, 31.1, 5, 17.3, 3], [31, 31.1, 18.2, 7, 5, 17.3, 0], [18.2, 7, 45.1, -7.5, 5, 17.3, 0],
  [-13.8, 116.3, 7.2, 103.8, 5, 17.5, 0], [7.2, 103.8, 11.1, 118.5, 5, 17.5, 0], [11.1, 118.5, 13.2, 125.7, 5, 17.7, 0], [20.2, 152, 23.6, 164.8, 5, 17.9, 0],
  [23.6, 164.8, 2.3, 176.7, 5, 17.9, 0], [7.2, 196.1, 20.8, 188.6, 5, 18.1, 0], [31.7, 193, 37.5, 214, 5, 18.1, 0], [37.5, 214, 43.2, 235, 5, 18.1, 0],
  [-14.3, -86.6, -28.9, -128, 5, 25.4, 2], [-28.9, -128, -23, -131.3, 5, 25.4, 0], [12.4, -101.4, -14.3, -86.6, 5, 25.4, 0], [-53.6, -43.5, -49, -37.2, 5, 25.7, 0],
  [-43.9, -42.3, -20.2, 1.2, 5, 25.7, 0], [-49, -37.2, -43.9, -42.3, 5, 25.7, 0], [-26.1, 2.2, -48, -38, 5, 25.7, 0], [-27.3, -139.2, -31.7, -147.4, 5, 25.8, 0],
  [-31.7, -147.4, -9.9, -159.4, 5, 25.8, 0], [-48, -38, -26.1, 2.2, 5, 29.3, 4], [-27.3, 2.5, -24.4, 10.1, 5, 29.3, 0], [-81.1, -28.4, -53.6, -43.5, 5, 34.4, 0],
  [-132.6, -181.9, -126.4, -182, 5, 35.4, 0], [-126.4, -182, -120.9, -179.1, 5, 35.4, 0], [-120.9, -179.1, -117.2, -173.5, 5, 35.4, 0], [-24.4, 10.1, -55.5, 27.2, 5, 38, 0],
  [-9.8, 49.3, -4.5, 53, 5, 38, 0], [-113.2, -101.5, -105.1, -106, 5, 38, 0], [-23.3, 46.8, -7.3, 75.9, 5, 38, 0], [-105.1, -106, -85.4, -116.9, 5, 38, 0],
  [-85.4, -116.9, -55.9, -63.2, 5, 38, 0], [-55.9, -63.2, -81.6, -49, 5, 38, 0], [74.8, 217.6, 62.3, 188, 5, 38, 1], [-102.7, -148.9, -95.7, -136.3, 5, 38, 0],
  [-97.1, -131.9, -120.8, -118.5, 5, 38, 0], [-16.2, -119, -27.3, -139.2, 5, 38, 0], [-144.4, -171.1, -135.5, -176.2, 5, 38, 0], [-116.8, -167.7, -105.4, -147.5, 5, 38, 0],
  [1.5, 84.9, -22.7, 98.4, 5, 38, 0], [-47.2, 44.1, -23.5, 30.9, 5, 38, 0], [-12.8, 40.9, -40.5, 56.4, 5, 38, 0], [-112.5, -230.1, -127.2, -257, 5, 38, 0],
  [-89.6, -242.8, -112.5, -230.1, 5, 38, 0], [-41.4, -173, -51.6, -215.8, 5, 38, 0], [-51.6, -215.8, -50.9, -222.5, 5, 38, 0], [-16.6, -176.1, -30, -168.7, 5, 38, 0],
];
const ONE_TS = [[68.1, [[-76.7, -164.8], [-89, -186.6], [-77.4, -193.3], [-71, -168.1]]], [102, [[-89.7, -186.2], [-98.4, -201.5], [-81.9, -210.9], [-77.4, -193.3]]]];
const TKTS = [[44.1, 134], [53.3, 129], [61.6, 144.2], [48.8, 151.3]];   // BIN 1085637, 4.9 m

const PHONE = matchMedia('(pointer: coarse)').matches;
// the atlas: 4 by 4 cells of 2:1, each [first cell, frames]
const AD = { camel:[0, 3], wrigley:[3, 3], bond:[6, 3], coke:[9, 2], studebaker:[11, 1], trimble:[12, 1], budweiser:[13, 1], noodles:[14, 1], sip:[15, 1] };
const PLAY = ['studebaker', 'coke', 'trimble', 'wrigley', 'budweiser', 'camel', 'sip', 'bond'].map(k => new THREE.Vector2(...AD[k]));
const KIND = [null, 'coke', 'camel', 'bond', 'wrigley'];

export default {
  name: 'Times Square',
  lng: -73.98555, lat: 40.7579,
  hide: { bins: ['1022581', '1085637'] },
  build(){
    const time = { value:0 }, g = new THREE.Group(), atlas = adAtlas();
    const signs = signMaterial(atlas, time), bezel = plain(0x1f2124, 0.6), stone = plain(0xd3ccbf, 0.85);
    const run = (o, fn) => { o.onBeforeRender = (renderer, scene, camera) => { time.value = performance.now() / 1000; fn?.(time.value);
      if(near(o, camera)) scene.userData.again?.(); };
      fn?.(0);                                    // in place from the start: it's only moved while it's drawn
      return o; };

    /* The screens round the square, each on a dark frame standing off its wall. Most of the square's buildings
       are low, so as there, their signs rise past the roof to about 30 m. Screens taking turns are stacked to
       stay near 2:1; a classic gets a 2:1 board at the top of its wall, with a screen taking turns below it. */
    const sp = [], frames = kit(), seed = () => (sp.length * 0.618) % 1, boards = {};
    for(const [ax, ay, bx, by, z0, z1, kind] of PANELS){
      const k = KIND[kind], top = z1 < 28 ? Math.min(z1 + 15, 30) : z1, L = Math.hypot(bx - ax, by - ay);
      let low = top;
      if(k){ const h = Math.min(top - z0, L / 1.9); sp.push(boards[k] = [ax, ay, bx, by, top - h, top, AD[k], seed()]); low = top - h; }
      const n = Math.max(k ? 0 : 1, Math.round((low - z0) / Math.max(L / 2, 5)));
      for(let j = 0; j < n; j++) sp.push([ax, ay, bx, by, z0 + (low - z0) * j / n, z0 + (low - z0) * (j + 1) / n, null, seed()]);
    }
    // One Times Square: two limestone blocks almost hidden by screens, the zipper round them, the ball on its mast
    const [lo, hi] = ONE_TS, shared = sharedEdge(lo[1], hi[1]);
    for(const [h, ring] of ONE_TS){
      frames.add(walls(ring, 0, h, { bay:3, vz:4 }), stone);
      frames.add(cap(ring, h, 1), stone);
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if(L < 4) return;
        const inner = shared.has(key(a, b)), z0 = inner ? lo[0] + 2 : 6, z1 = h - (h > 90 ? 7 : 4);
        if(inner && h === lo[0]) return;                                  // the face between the blocks
        const n = Math.max(1, Math.round((z1 - z0) / Math.max(L * 0.55, 9)));
        for(let j = 0; j < n; j++) sp.push([...a, ...b, z0 + (z1 - z0) * j / n, z0 + (z1 - z0) * (j + 1) / n, null, (sp.length * 0.618) % 1]);
      });
    }
    const screens = run(new THREE.Mesh(panels(sp, frames, bezel), signs));
    g.add(screens, frames.group());
    g.add(zipper(lo[1], hi[1], shared, run));
    g.add(...ball(hi, run), ...noodles(lo, run), ...camelRings(boards.camel, run));
    g.add(redSteps());
    return g;
  }
};

const key = (a, b) => [a, b].map(p => p.map(v => v.toFixed(0)).join(',')).sort().join('|');
// The edge the two blocks share (their ends are rounded a little differently in the data, so matched by middles).
const edges = r => r.map((a, i) => [a, r[(i + 1) % r.length]]);
function sharedEdge(r1, r2){
  const out = new Set(), mid = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  for(const e of edges(r1)) for(const f of edges(r2)){
    const [m, n] = [mid(e), mid(f)];
    if(Math.hypot(m[0] - n[0], m[1] - n[1]) < 1.5){ out.add(key(...e)); out.add(key(...f)); }
  }
  return out;
}
// Only worth running when the camera's down among them: from further off they're specks, and every frame redraws the city.
const near = (o, camera) => {
  const e = camera.matrixWorld.elements, p = o.getWorldPosition(new THREE.Vector3());
  return Math.hypot(e[12] - p.x, e[13] - p.y, e[14] - p.z) < 1200;
};

/* Screen quads 0.35 m off their walls, each with what it shows: aAd = first cell, frames, whether it takes
   turns with the others, and a seed so neighbours don't change together. Their frames go to the kit. */
function panels(list, frames, bezel){
  const P = [], N = [], U = [], A = [], I = [];
  for(const [ax, ay, bx, by, z0, z1, ad, seed] of list){
    const L = Math.hypot(bx - ax, by - ay), nx = (by - ay) / L, ny = -(bx - ax) / L, o = 0.35;
    const base = P.length / 3, q = [[ax, ay, z0, 0, 0], [bx, by, z0, 1, 0], [bx, by, z1, 1, 1], [ax, ay, z1, 0, 1]];
    for(const [x, y, z, u, v] of q){ P.push(x + nx * o, y + ny * o, z); N.push(nx, ny, 0); U.push(u, v); A.push(...(ad ? [ad[0], ad[1], 0] : [0, 1, 1]), seed); }
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    const f = o - 0.05, ring = [[ax, ay], [ax + nx * f, ay + ny * f], [bx + nx * f, by + ny * f], [bx, by]];   // just behind the screen
    frames.add(walls(ring, z0 - 0.4, z1 + 0.4, { bay:2, vz:1 }), bezel);
    frames.add(cap(ring, z1 + 0.4, 1), bezel);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('aAd', new THREE.Float32BufferAttribute(A, 4));
  g.setIndex(I);
  return g;
}

/* The signs light themselves. Each shows its cell of the atlas, stepping through its frames a couple of
   times a second the way neon and bulbs were switched; screens taking turns hold each sign seven seconds.
   Bulb signs get a chase of lights running along them. */
function signMaterial(map, time){
  const m = new THREE.MeshBasicMaterial({ map, toneMapped:false });
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uTime:time, uPlay:{ value:PLAY } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aAd;\nvarying vec4 vAd;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvAd = aAd;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec2 uPlay[8];\nvarying vec4 vAd;')
      .replace('#include <map_fragment>', /* glsl */`
        float cell = vAd.x, frames = vAd.y, seed = vAd.w;
        if(vAd.z > 0.5){ int k = int(mod(floor(uTime / 7.0 + seed * 8.0), 8.0)); cell = uPlay[k].x; frames = uPlay[k].y; }
        cell += mod(floor(uTime * 2.2 + seed * 3.1), frames);
        vec2 uv = clamp(vMapUv, 0.012, 0.988);
        vec4 ad = texture2D(map, vec2((mod(cell, 4.0) + uv.x) / 4.0, 1.0 - (floor(cell / 4.0) + 1.0 - uv.y) / 4.0));
        float bulbs = step(10.5, cell) * step(cell, 13.5), lum = dot(ad.rgb, vec3(0.3, 0.59, 0.11));
        ad.rgb *= 1.0 - bulbs * smoothstep(0.55, 0.85, lum) * 0.5 * step(0.5, fract(uv.x * 26.0 + uv.y * 4.0 - uTime * 1.7));
        diffuseColor *= ad;`);
  };
  m.customProgramCacheKey = () => 'ts-signs';
  return m;
}

/* The zipper: headlines in amber bulbs scrolling round One Times Square's waist. On the homepage they're
   the places and their ratings; elsewhere, the news of the day. */
function zipper(lo, hi, shared, run){
  const places = globalThis.PLACES || [];
  const items = places.length ? [...places].sort((a, b) => b.score - a.score).map(p => `${p.place.toUpperCase()} ${+(+p.score).toFixed(2)}/10`)
    : ['HOT CHOCOLATE SEASON OPENS', 'MARSHMALLOWS UP 3 POINTS', 'COCOA FUTURES STEAMING', 'NEW CUP SPOTTED DOWNTOWN'];
  const text = '★ DRINKS I SIP ★  ' + items.join('  ★  ') + '  ';
  const c = document.createElement('canvas'), x = c.getContext('2d'), H = 64, font = 'bold 44px "Courier New", monospace';
  x.font = font;
  c.width = Math.min(8192, 2 ** Math.ceil(Math.log2(x.measureText(text).width + 8))); c.height = H;
  x.fillStyle = '#0b0b0b'; x.fillRect(0, 0, c.width, H);
  x.font = font; x.textBaseline = 'middle'; x.fillStyle = '#ffbf3a'; x.shadowColor = '#ff8a00'; x.shadowBlur = 8;
  for(let s = 0; s < c.width; s += x.measureText(text).width) x.fillText(text, s, H / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 4;
  // once round the outside of both blocks: each ring's edges from the one after their shared edge
  const after = r => { const e = edges(r), i = e.findIndex(([a, b]) => shared.has(key(a, b))); return [...e.slice(i + 1), ...e.slice(0, i)]; };
  const path = [...after(hi), ...after(lo)];
  const P = [], U = [], len = c.width / H * 1.8;           // metres of zipper per repeat of the text
  let s = 0;
  for(const [a, b] of path){
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / L, ny = -(b[0] - a[0]) / L, o = 0.7;
    for(const [p, z, u, v] of [[a, 13.5, s, 0], [b, 13.5, s + L, 0], [b, 15.3, s + L, 1], [a, 13.5, s, 0], [b, 15.3, s + L, 1], [a, 15.3, s, 1]]){
      P.push(p[0] + nx * o, p[1] + ny * o, z); U.push(u / len, v);
    }
    s += L;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.computeVertexNormals();
  return run(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map:tex, toneMapped:false })), t => { tex.offset.x = (t * 6 / len) % 1; });   // 6 m a second
}

// The ball: a crystal geodesic on a mast over One Times Square, slowly changing colour.
function ball([h, ring], run){
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 24, 8).rotateX(Math.PI / 2).translate(cx, cy, h + 12), plain(0x8d8f92, 0.5));
  const mat = new THREE.MeshBasicMaterial({ color:0xffffff, toneMapped:false });
  const orb = run(new THREE.Mesh(new THREE.IcosahedronGeometry(1.85, 1).translate(cx, cy, h + 23), mat), t => mat.color.setHSL((t / 12) % 1, 0.7, 0.62));
  return [mast, orb];
}

// Cup Noodles: a cup some 11 m tall on the lower block's roof, steam puffing out of it.
function noodles([h, ring], run){
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const label = new THREE.CanvasTexture(cellCanvas(AD.noodles[0]));
  label.colorSpace = THREE.SRGBColorSpace;
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(4.3, 3.4, 11, 32, 1, true).rotateX(Math.PI / 2).translate(cx, cy, h + 5.5),
    new THREE.MeshBasicMaterial({ map:label, toneMapped:false, side:THREE.DoubleSide }));
  const lid = new THREE.Mesh(new THREE.CircleGeometry(4.25, 32).translate(cx, cy, h + 10.9), plain(0xf4efe6, 0.8));
  const puffs = [0, 1, 2, 3].map(i => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color:0xffffff, transparent:true, depthWrite:false, toneMapped:false }));
    m.userData.noShadow = true;
    return run(m, t => {
      const s = (t / 3.5 + i / 4) % 1;
      m.position.set(cx + Math.sin(i * 2.1 + s * 3) * 1.5, cy + s * 4, h + 11 + s * 16);
      m.scale.setScalar(1.4 + 4 * s);
      m.material.opacity = 0.75 * (1 - s) * Math.min(1, s * 8);
    });
  });
  return [cup, lid, ...puffs];
}

// Camel's smoke rings: from the smoker's mouth out over the square, growing and fading, one every 1.3 s.
function camelRings(p, run){
  if(!p) return [];
  const [ax, ay, bx, by, z0, z1] = p, L = Math.hypot(bx - ax, by - ay), n = new THREE.Vector3((by - ay) / L, -(bx - ax) / L, 0);
  const mouth = new THREE.Vector3(ax + (bx - ax) * 0.26, ay + (by - ay) * 0.26, z0 + (z1 - z0) * 0.29).addScaledVector(n, 0.6);   // the O, as drawn
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n), size = (z1 - z0) / 12;
  return [0, 1, 2].map(i => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.32, 8, 24), new THREE.MeshBasicMaterial({ color:0xf2f2f2, transparent:true, depthWrite:false, toneMapped:false }));
    m.quaternion.copy(turn); m.userData.noShadow = true;
    return run(m, t => {
      const s = (t / 4 + i / 3) % 1;
      m.position.copy(mouth).addScaledVector(n, s * 16).add(new THREE.Vector3(0, 0, s * 7));
      m.scale.setScalar(size * (0.6 + 3 * s));
      m.material.opacity = 0.85 * (1 - s) * Math.min(1, s * 10);
    });
  });
}

// The TKTS red steps: 27 risers of red glass climbing 4.9 m to the north, the booth under them.
function redSteps(){
  const k = kit(), red = plain(0xc8232b, 0.35), [p0, p1, p2, p3] = TKTS, lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for(let i = 0; i < 27; i++){
    const r = [lerp(p0, p3, i / 27), lerp(p1, p2, i / 27), lerp(p1, p2, (i + 1) / 27), lerp(p0, p3, (i + 1) / 27)], z = 4.9 * (i + 1) / 27;
    k.add(walls(r, 0, z, { bay:2, vz:1 }), red);
    k.add(cap(r, z, 1), red);
  }
  return k.group();
}

/* ------------------------------------------------------------------- THE SIGNS
   Drawn once into a 4 by 4 atlas of 2:1 cells (512 by 256 px, half that on a phone), in the city's comic
   style: thick black outlines, flat colour, neon as a glowing tube with a white-hot core, bulbs as dots. */
function adAtlas(){
  const c = document.createElement('canvas'), W = PHONE ? 1024 : 2048;
  c.width = W; c.height = W / 2;
  const x = c.getContext('2d');
  for(let i = 0; i < 16; i++){ x.drawImage(cellCanvas(i), (i % 4) * W / 4, Math.floor(i / 4) * W / 8, W / 4, W / 8); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const PAINT = [];
function cellCanvas(i){
  const c = document.createElement('canvas'), s = PHONE ? 0.5 : 1;
  c.width = 512 * s; c.height = 256 * s;
  const x = c.getContext('2d');
  x.scale(s, s);
  x.lineJoin = x.lineCap = 'round';
  PAINT[i]?.(x);
  x.lineWidth = 8; x.strokeStyle = '#111'; x.strokeRect(4, 4, 504, 248);   // every sign's inked edge
  return c;
}
const FONT = '"Bangers", Impact, "Arial Black", sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
function text(x, s, px, y, size, fill, { font = FONT, stroke = '#111', width = 8, align = 'center', italic = '' } = {}){
  x.font = `${italic} ${size}px ${font}`; x.textAlign = align; x.textBaseline = 'middle';
  if(stroke){ x.lineWidth = width; x.strokeStyle = stroke; x.strokeText(s, px, y); }
  x.fillStyle = fill; x.fillText(s, px, y);
}
function neon(x, colour, width, draw){
  x.save(); x.shadowColor = colour; x.shadowBlur = 18; x.strokeStyle = colour; x.lineWidth = width;
  x.beginPath(); draw(); x.stroke();
  x.shadowBlur = 0; x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = width * 0.35; x.stroke(); x.restore();
}
function neonText(x, s, px, y, size, colour, font = FONT){
  x.save(); x.font = `${size}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = colour; x.shadowBlur = 20; x.lineWidth = 5; x.strokeStyle = colour; x.strokeText(s, px, y);
  x.shadowBlur = 0; x.lineWidth = 1.6; x.strokeStyle = '#fff'; x.strokeText(s, px, y); x.restore();
}
// lettering made of bulbs: the words drawn off-screen, then a lamp wherever a grid point falls inside them
function bulbs(x, s, px, y, size, colour, step = 9, font = FONT){
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const o = c.getContext('2d'); o.font = `${size}px ${font}`; o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText(s, px, y);
  const d = o.getImageData(0, 0, 512, 256).data;
  x.save(); x.shadowColor = colour; x.shadowBlur = 8;
  for(let j = step / 2; j < 256; j += step) for(let i = step / 2; i < 512; i += step){
    if(d[((j | 0) * 512 + (i | 0)) * 4 + 3] < 128) continue;
    x.fillStyle = colour; x.beginPath(); x.arc(i, j, step * 0.36, 0, 7); x.fill();
    x.fillStyle = '#fffbe8'; x.beginPath(); x.arc(i, j, step * 0.15, 0, 7); x.fill();
  }
  x.restore();
}
function bulbBorder(x, colour, phase){
  for(let i = 0; i < 60; i++){
    const t = i / 60, p = t < 0.33 ? [16 + t / 0.33 * 480, 16] : t < 0.5 ? [496, 16 + (t - 0.33) / 0.17 * 224] : t < 0.83 ? [496 - (t - 0.5) / 0.33 * 480, 240] : [16, 240 - (t - 0.83) / 0.17 * 224];
    x.fillStyle = (i + phase) % 2 ? colour : '#5a4a2a'; x.beginPath(); x.arc(p[0], p[1], 4.5, 0, 7); x.fill();
  }
}

// Camel: a smoker on the left, an O for a mouth, a ring leaving it in each frame.
for(const f of [0, 1, 2]) PAINT[AD.camel[0] + f] = x => {
  x.fillStyle = '#16264a'; x.fillRect(0, 0, 512, 256);
  bulbBorder(x, '#ffd34d', f);
  x.lineWidth = 6; x.strokeStyle = '#111';
  x.fillStyle = '#e9b98a'; x.beginPath(); x.ellipse(118, 140, 62, 76, 0, 0, 7); x.fill(); x.stroke();          // face
  x.fillStyle = '#3a2414'; x.beginPath(); x.ellipse(112, 84, 66, 32, -0.1, Math.PI, Math.PI * 2); x.fill(); x.stroke(); // hair
  x.fillStyle = '#111'; for(const ex of [96, 140]){ x.beginPath(); x.arc(ex, 128, 6, 0, 7); x.fill(); }
  x.beginPath(); x.moveTo(84, 112); x.lineTo(106, 108); x.moveTo(130, 108); x.lineTo(152, 112); x.stroke();     // brows
  x.beginPath(); x.moveTo(120, 132); x.quadraticCurveTo(128, 154, 116, 158); x.stroke();                        // nose
  x.fillStyle = '#5a1a14'; x.beginPath(); x.ellipse(132, 182, 11, 13, 0, 0, 7); x.fill(); x.stroke();         // the O
  for(let r = 0; r <= f; r++){                                                                                  // rings, oldest furthest
    const k = (f - r + 1) / 3;
    x.strokeStyle = `rgba(245,245,245,${1 - k * 0.5})`; x.lineWidth = 7 - k * 3;
    x.beginPath(); x.ellipse(150 + k * 110, 176 - k * 70, 10 + k * 26, 7 + k * 18, -0.3, 0, 7); x.stroke();
  }
  text(x, 'CAMELS', 372, 112, 96, '#ffd34d');
  text(x, 'COSTLIER TOBACCOS', 372, 186, 30, '#ffffff', { width:6 });
};
// Wrigley's: tropical fish in neon tubes, swimming a little further each frame, bubbles rising.
for(const f of [0, 1, 2]) PAINT[AD.wrigley[0] + f] = x => {
  x.fillStyle = '#050d1e'; x.fillRect(0, 0, 512, 256);
  neonText(x, "WRIGLEY'S", 256, 48, 62, '#ff3b5c');
  neonText(x, 'SPEARMINT GUM', 256, 218, 44, '#3dff7a');
  const fish = (fx, fy, s, colour, wag) => neon(x, colour, 5, () => {
    x.moveTo(fx - 30 * s, fy); x.quadraticCurveTo(fx, fy - 26 * s, fx + 30 * s, fy); x.quadraticCurveTo(fx, fy + 26 * s, fx - 30 * s, fy);
    x.moveTo(fx + 30 * s, fy); x.lineTo(fx + 48 * s, fy - (14 + wag) * s); x.lineTo(fx + 48 * s, fy + (14 - wag) * s); x.closePath();
    x.moveTo(fx - 12 * s, fy - 22 * s); x.lineTo(fx - 4 * s, fy - 44 * s); x.lineTo(fx + 8 * s, fy - 20 * s);
  });
  fish(140 - f * 14, 128, 1.1, '#ffd23d', f * 6 - 6);
  fish(330 - f * 10, 110, 0.9, '#36d8ff', 6 - f * 6);
  fish(410 - f * 16, 150, 0.7, '#ff8a3d', f * 5 - 5);
  for(let b = 0; b < 7; b++){ const bx = 60 + b * 62, by = 190 - ((b * 37 + f * 22) % 110); neon(x, '#9fe8ff', 2.5, () => x.arc(bx, by, 4 + (b % 3), 0, 7)); }
};
// Bond: the name in neon over a waterfall between two great gilded figures.
for(const f of [0, 1, 2]) PAINT[AD.bond[0] + f] = x => {
  x.fillStyle = '#0b1020'; x.fillRect(0, 0, 512, 256);
  neonText(x, 'BOND', 256, 52, 84, '#7fd3ff');
  x.fillStyle = '#1d4b7a'; x.fillRect(200, 96, 112, 140);
  for(let s = 0; s < 14; s++){ const sx = 206 + s * 7.6, off = (s * 23 + f * 18) % 40; x.strokeStyle = s % 2 ? '#e6f6ff' : '#9fd6ff'; x.lineWidth = 3;
    x.beginPath(); for(let y = 96 - off; y < 236; y += 40){ x.moveTo(sx, Math.max(96, y)); x.lineTo(sx, Math.min(236, y + 26)); } x.stroke(); }
  x.fillStyle = '#e8f7ff'; x.beginPath(); x.ellipse(256, 236, 70, 12, 0, 0, 7); x.fill();
  const figure = (fx, flip) => { x.save(); x.translate(fx, 0); x.scale(flip, 1); x.fillStyle = '#d4a73a'; x.strokeStyle = '#111'; x.lineWidth = 5;
    x.beginPath(); x.arc(0, 100, 15, 0, 7); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(-18, 120); x.lineTo(18, 120); x.lineTo(14, 176); x.lineTo(20, 240); x.lineTo(4, 240); x.lineTo(0, 188); x.lineTo(-4, 240); x.lineTo(-20, 240); x.lineTo(-14, 176); x.closePath(); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(-18, 124); x.lineTo(-34, 170); x.moveTo(18, 124); x.lineTo(30, 92); x.lineWidth = 9; x.strokeStyle = '#d4a73a'; x.stroke(); x.restore(); };
  figure(130, 1); figure(382, -1);
  text(x, 'CLOTHES', 256, 92, 22, '#ffffff', { width:5 });
};
// Coca-Cola: white lettering on red, a bottle, a border of bulbs chasing round.
for(const f of [0, 1]) PAINT[AD.coke[0] + f] = x => {
  x.fillStyle = '#d0141f'; x.fillRect(0, 0, 512, 256);
  bulbBorder(x, '#fff1c2', f);
  text(x, 'DRINK', 200, 64, 32, '#ffffff', { font:SERIF, width:5, italic:'bold' });
  text(x, 'Coca-Cola', 200, 130, 66, '#ffffff', { font:SERIF, width:7, italic:'italic bold' });
  text(x, 'DELICIOUS AND REFRESHING', 200, 196, 20, '#ffffff', { font:SERIF, width:4, italic:'bold' });
  x.fillStyle = '#3a1a0e'; x.strokeStyle = '#111'; x.lineWidth = 5;
  x.beginPath(); x.moveTo(428, 44); x.lineTo(446, 44); x.lineTo(448, 84); x.quadraticCurveTo(470, 110, 462, 160); x.quadraticCurveTo(472, 196, 462, 226);
  x.lineTo(412, 226); x.quadraticCurveTo(402, 196, 412, 160); x.quadraticCurveTo(404, 110, 426, 84); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = '#ffffff'; x.fillRect(410, 150, 54, 14);
};
PAINT[AD.studebaker[0]] = x => {
  x.fillStyle = '#0c0c0c'; x.fillRect(0, 0, 512, 256);
  bulbs(x, 'STUDEBAKER', 256, 104, 92, '#ffe08a');
  bulbs(x, 'WAGONS & AUTOMOBILES', 256, 196, 38, '#ffb84a', 6);
};
PAINT[AD.trimble[0]] = x => {
  x.fillStyle = '#071a10'; x.fillRect(0, 0, 512, 256);
  bulbs(x, 'TRIMBLE', 256, 96, 110, '#9dff9a');
  bulbs(x, 'WHISKEY', 256, 196, 64, '#ffffff', 7);
};
PAINT[AD.budweiser[0]] = x => {
  x.fillStyle = '#140606'; x.fillRect(0, 0, 512, 256);
  bulbs(x, 'BUDWEISER', 256, 100, 96, '#ff5a4a');
  bulbs(x, 'KING OF BOTTLED BEER', 256, 194, 36, '#fff3d0', 6);
};
PAINT[AD.noodles[0]] = x => {                        // the cup's wrap
  x.fillStyle = '#fbf7ee'; x.fillRect(0, 0, 512, 256);
  x.fillStyle = '#d7261e'; x.fillRect(0, 0, 512, 40); x.fillRect(0, 216, 512, 40);
  x.fillStyle = '#d8b54a'; x.fillRect(0, 40, 512, 8);
  text(x, 'CUP NOODLES', 256, 132, 78, '#d7261e', { stroke:'#fbf7ee', width:2 });
};
PAINT[AD.sip[0]] = x => {                            // the house ad
  x.fillStyle = '#4a2a1c'; x.fillRect(0, 0, 512, 256);
  x.lineWidth = 6; x.strokeStyle = '#111'; x.fillStyle = '#f4efe6';
  x.beginPath(); x.moveTo(56, 92); x.lineTo(176, 92); x.lineTo(164, 226); x.lineTo(68, 226); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = '#6b3a24'; x.beginPath(); x.ellipse(116, 92, 60, 12, 0, 0, 7); x.fill(); x.stroke();
  neon(x, '#ffffff', 4, () => { for(const sx of [96, 120, 144]){ x.moveTo(sx, 72); x.bezierCurveTo(sx - 14, 56, sx + 14, 44, sx, 26); } });
  text(x, 'DRINKS I SIP!', 340, 104, 64, '#ffd34d');
  text(x, 'HOT CHOCOLATE, RATED', 340, 172, 28, '#ffffff', { width:5 });
};
