/* The Oculus, the World Trade Center Transportation Hub (Santiago Calatrava, 2016).

   Sources: NYC Building Footprints (BIN 1089309: an oval some 105 m long and 35 m across, its long axis
   running north-west to south-east); published figures and photographs: white steel ribs rise from both
   long sides of the oval hall, leaning outward as they climb so the pairs open like a bird's wings, the
   tallest at the middle reaching about 50 m and the ribs shortening toward the ends; a glass vault
   between them with a skylight slot down the spine.

   Plan coordinates: metres from the anchor, x along the hall's long axis to the south-east, y square to
   it; the group turns them to true east/north. */
import * as THREE from 'three';

const AXIS = Math.atan2(-64, 84);                  // the long axis, measured from east (about 37° south of it)
const HALF = 52, WIDE = 17, RIBS = 30;

export default {
  name: 'The Oculus',
  lng: -74.011421, lat: 40.711520,
  hide: { bins: ['1089309'] },
  build(){
    const g = new THREE.Group(), white = new THREE.MeshStandardMaterial({ color:0xf2f1ec, roughness:.5, side:THREE.DoubleSide });
    const P = [], N = [];
    for(const side of [-1, 1]) for(let i = 0; i < RIBS; i++){
      const t = (i + .5) / RIBS * 2 - 1, mid = 1 - t * t;        // -1 at the north-west end, 1 at the south-east
      const w = WIDE * Math.sqrt(Math.max(1 - t * t, .02));        // the oval's half-width here
      const H = 16 + 34 * mid, out = 6 + 16 * mid, fan = t * 9;    // taller and wider-flung toward the middle
      const curve = s => [HALF * t + fan * s * s, side * (w - 1.8 * Math.sin(Math.PI * s) + out * s * s), H * s];
      rib(P, N, curve, 2, 2);
    }
    const ribs = new THREE.BufferGeometry();
    ribs.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    ribs.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.add(new THREE.Mesh(ribs, white));

    // the glass vault between the rows, springing from the plaza and arching along its length too, with the
    // skylight slot following its spine; both run 2 m below the plaza so a sloping street never shows a gap
    const VH = 27, top = x => (VH + 2) * Math.sqrt(Math.max(0, 1 - (x / HALF) ** 2)) - 2;    // the vault's crest
    const vault = new THREE.SphereGeometry(1, 64, 20, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(HALF, WIDE * .92, VH + 2).translate(0, 0, -2);
    g.add(new THREE.Mesh(vault, new THREE.MeshStandardMaterial({ color:0xc9dbe4, roughness:.2 })));
    const slot = new THREE.BoxGeometry(HALF * 1.8, 1.6, .7, 60, 1, 1), sp = slot.attributes.position;
    for(let i = 0; i < sp.count; i++) sp.setZ(i, sp.getZ(i) + top(sp.getX(i)) + .05);
    slot.computeVertexNormals();
    g.add(new THREE.Mesh(slot, new THREE.MeshStandardMaterial({ color:0x3a4650, roughness:.3 })));
    // and the stone of the plaza it stands in
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.5, 48).rotateX(Math.PI / 2).scale(HALF + 3, WIDE + 3, 1).translate(0, 0, -.75), new THREE.MeshStandardMaterial({ color:0xd6d2c8, roughness:.9 })));
    g.rotation.z = AXIS;
    return g;
  }
};

/* One rib: a beam along curve(s), s from 0 at the ground to 1 at the tip, an oval a by d across, tapering
   to a point. Ten sides, so it reads as rounded: the city inks only its outline, not every edge. */
function rib(P, N, curve, a, d){
  const STEPS = 14, SIDES = 10, p = [], along = new THREE.Vector3(1, 0, 0), t = new THREE.Vector3();   // ribs stand across the hall's axis
  for(let j = 0; j <= STEPS; j++) p.push(new THREE.Vector3(...curve(j / STEPS)));
  const ring = j => {
    t.subVectors(p[Math.min(j + 1, STEPS)], p[Math.max(j - 1, 0)]).normalize();
    const side = new THREE.Vector3().crossVectors(t, along).normalize(), norm = new THREE.Vector3().crossVectors(side, t).normalize();
    const k = 1 - .85 * (j / STEPS) ** 2;
    return Array.from({ length:SIDES }, (_, f) => {
      const ang = f / SIDES * Math.PI * 2, c = Math.cos(ang), s = Math.sin(ang);
      return { v:p[j].clone().addScaledVector(side, c * a * k / 2).addScaledVector(norm, s * d * k / 2),
               n:side.clone().multiplyScalar(c / a).addScaledVector(norm, s / d).normalize() };
    });
  };
  let prev = ring(0);
  for(let j = 1; j <= STEPS; j++){
    const cur = ring(j);
    for(let f = 0; f < SIDES; f++){
      const g = (f + 1) % SIDES;
      for(const q of [prev[f], prev[g], cur[g], prev[f], cur[g], cur[f]]){ P.push(q.v.x, q.v.y, q.v.z); N.push(q.n.x, q.n.y, q.n.z); }
    }
    prev = cur;
  }
}
