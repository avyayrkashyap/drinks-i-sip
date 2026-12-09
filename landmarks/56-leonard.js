/* 56 Leonard Street, "Jenga" (Herzog & de Meuron, 2017), Tribeca.

   Sources: NYC Building Footprints (BIN 1088646, which carries only 255 ft, so the city drew it short);
   the OpenStreetMap outline of the tower; published figures: 821 ft (250 m), 57 storeys of about
   4.4 m. The tower is a stack of floor slabs, each shifted a little from the one below so the glass
   walls step in and out in cantilevers, and at the top the stack breaks up into a pile of boxes jutting
   several metres out. Glass with white concrete slab edges. The stacking here is generated from a
   fixed seed, so it has the character of the real building, not its exact floor-by-floor offsets.

   At its foot, at the corner of Leonard and Church, sits Anish Kapoor's untitled sculpture (2023), known
   as the Bean: some 14.6 m long and 5.8 m tall of mirror-polished stainless steel, pressed under the
   tower's corner as if squeezed out by its weight. Here it's a squashed ellipsoid and a true mirror: a
   camera at its middle photographs the drawn city round it into a cube, which its surface reflects.

   Plan coordinates: metres on the downtown grid from the anchor (a along Leonard Street, b up Church
   Street); the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rect, rng } from './chrysler.js';

const GRID = 31.6 * Math.PI / 180;
const FL = 4.4, LOBBY = 9;

export default {
  name: '56 Leonard Street',
  lng: -74.0062842, lat: 40.7176520,
  hide: { bins: ['1088646'] },
  build(){
    const k = kit();
    const glass = facade(1.5, FL, 40, paintFloor, 0.12), lobby = facade(3, LOBBY, 16, paintLobby, 0.1);
    const slab = plain(0xe3e1dc, 0.85), roof = plain(0x9a9893, 0.9);
    const rand = rng(56), j = s => (rand() * 2 - 1) * s;

    const base = [-20, 18, -15, 14];
    // the lobby, cut back at the corner of Leonard and Church (north-east) where the Bean sits under the floors above
    k.add(walls([[-18.5, -13.5], [16.5, -13.5], [16.5, 4.5], [5, 4.5], [5, 12.5], [-18.5, 12.5]], 0, LOBBY, { bay:3, vz:LOBBY }), lobby);
    let z = LOBBY;
    for(let f = 0; f < 55;){
      const top = f >= 40, n = top ? 1 : f < 30 ? 2 : 1;
      const t = top ? (f - 40) / 14 : 0, shrink = 1 - 0.38 * t, wild = top ? 2 + 5 * t : 1.4;
      const cx = (base[0] + base[1]) / 2 + j(top ? 3 * t : 0), cy = (base[2] + base[3]) / 2 + j(top ? 3 * t : 0);
      const hx = (base[1] - base[0]) / 2 * shrink, hy = (base[3] - base[2]) / 2 * shrink;
      const r = rect(cx - hx + j(wild), cy - hy + j(wild), cx + hx + j(wild), cy + hy + j(wild));
      const z1 = z + n * FL;
      k.add(walls(r, z, z1, { bay:1.5, vz:FL, v0:LOBBY }), glass);
      k.add(cap(r, z1, 1), f + n >= 55 ? roof : slab);
      k.add(cap(r, z, -1), slab);
      z = z1; f += n;
    }
    const g = k.group();
    g.add(bean());
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

// Kapoor's bean, tucked under the tower's corner at Leonard and Church (OpenStreetMap places it there), long side along Leonard.
function bean(){
  const geo = new THREE.SphereGeometry(1, 72, 44), p = geo.attributes.position;
  for(let i = 0; i < p.count; i++){
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    y *= 1 - .14 * Math.exp(-x * x * 5) * (y < 0 ? 1 : 0);   // a kidney's waist on the side against the building
    x *= 7.3; y *= 3.9; z *= 3.2;
    if(z > 1.9) z = 1.9 + (z - 1.9) * .28;                     // pressed flat on top
    p.setXYZ(i, x, y, z + 3.05);                               // its foot just into the pavement
  }
  geo.computeVertexNormals();
  /* The mirror. MapLibre draws the sky and the ground, not three.js, so while the camera takes its six
     pictures a dome stands in for them: sky above the horizon, pavement below. The pictures are retaken
     while the Bean is on screen, at most every 1.5 s and ten times in all, as the streets round it load. */
  const cube = new THREE.CubeCamera(1, 260, new THREE.WebGLCubeRenderTarget(256));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ envMap:cube.renderTarget.texture, color:0xf2f4f5, toneMapped:false }));
  const dome = new THREE.Mesh(sky(), new THREE.MeshBasicMaterial({ vertexColors:true, side:THREE.BackSide, alphaTest:0.01, toneMapped:false }));
  dome.visible = false;
  dome.userData.noShadow = true;
  cube.position.z = dome.position.z = 3;
  cube.rotation.z = GRID;                                      // undo the grid's turn: the cube's faces must face true north, east and up
  const g = new THREE.Group().add(m, dome, cube);              // beside the Bean, not in it: hiding it would hide them too
  let shots = 0, last = -1e9;
  m.onBeforeRender = (renderer, scene) => {
    const now = performance.now();
    if(shots >= 10 || now - last < 1500) return;
    shots++; last = now;
    const gl = renderer.getContext(), range = gl.getParameter(gl.DEPTH_RANGE);
    m.visible = false; dome.visible = true; gl.depthRange(0, 1);    // MapLibre narrows the depth range for its 3D layers
    renderer.autoClear = true;                                         // the city never clears; each picture must
    cube.update(renderer, scene);
    renderer.autoClear = false;
    gl.depthRange(range[0], range[1]); m.visible = true; dome.visible = false;
  };
  g.position.set(14, 10.8, 0);
  return g;
}
// The stand-in sky and street, 250 m round: pale at the horizon deepening overhead, grey pavement below.
function sky(){
  const g = new THREE.SphereGeometry(250, 32, 16).rotateX(Math.PI / 2), p = g.attributes.position, col = [], c = new THREE.Color();
  const [haze, blue, kerb, road] = ['#eef1ef', '#8fb2cc', '#a29d94', '#6c6964'].map(h => new THREE.Color(h));
  for(let i = 0; i < p.count; i++){
    const z = p.getZ(i) / 250;
    z > 0 ? c.copy(haze).lerp(blue, Math.sqrt(z)) : c.copy(kerb).lerp(road, Math.sqrt(-z));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// One storey: the white slab edge, then floor-to-ceiling glass in 1.5 m panes.
function paintFloor(R){
  R(0, 0, 1.5, FL, '#2f3d47', 1, 0.06);
  R(0, 0, 1.5, 0.55, '#e4e2dd');
  R(0, 0.55, 0.06, FL, '#9aa3a8', 0.4, 0.3);
  R(0, 2.9, 1.5, 2.96, '#6d777d', 0.6, 0.2);
}
function paintLobby(R){
  R(0, 0, 3, LOBBY, '#e4e2dd');
  R(0.1, 0.2, 2.9, LOBBY - 0.8, '#26313a', 1, 0.06);
}
