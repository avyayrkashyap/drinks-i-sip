/* Washington Square: the Arch (McKim, Mead & White, Stanford White, 1892) at the foot of Fifth Avenue, and the
   fountain on its axis across the park.

   The Arch is Tuckahoe marble, 77 ft (23.5 m) high and 62 ft (18.9 m) wide, its opening 30 ft (9.1 m) wide
   and 47 ft (14.3 m) high. It has:
   - plinths and impost bands on its two piers;
   - archivolts round the opening with a keystone on each face;
   - Frederick MacMonnies' winged Victories in the spandrels and rosettes in the coffers under the arch;
   - a frieze of stars under the cornice, and an attic carved with Washington's words on the north face and
     the dedication on the south;
   - on the north face, Washington at War (Hermon MacNeil, 1916) on the east pier and Washington at Peace
     (A. Stirling Calder, 1918) on the west, each in front of a relief of two allegorical figures.
   The fountain (1852, realigned with the Arch in 2009) is a basin 23 m across behind a low granite rim, with
   a plume at its centre and a ring of jets arching in toward it. The lawns and planting beds keep behind
   their low iron railings. The Park House (BKSK, 2014) is a pergola: granite columns, a trellis of reclaimed
   wood shading its walls, solar panels on its roof. The Hangman's Elm, an English elm some 300 years old,
   stands in the north-west corner.

   Sources: NYC Building Footprints for the Arch (BIN 1088400: 7.2 m deep, on the axis of Fifth Avenue,
   32.8° east of north; its record carries only 20.8 m) and the Park House (BIN 1088179, 5.6 m);
   OpenStreetMap for the fountain, the lawns and beds, and the elm; published figures for the Arch's
   dimensions and the Park House's materials. The mouldings, reliefs and statues are drawn from photographs, close rather than
   measured. The city's own statue records here (the two Washingtons and a pillar standing in for the Arch)
   give way to these.

   Plan coordinates: metres from the middle of the Arch, x across it to the east-south-east, y through it to
   the north-north-east (up Fifth Avenue); the group turns them to true east/north. */
import * as THREE from 'three';
import { facade, plain, kit, walls, cap, rect, circle, inset } from './chrysler.js';

const GRID = 32.8 * Math.PI / 180;
const W = 18.9, D = 7.2, H = 23.5, OW = 9.14, R = OW / 2, SPRING = 14.3 - R, PIER = (W - OW) / 2;
const BODY = 16.4, FRIEZE = 17.4, CORNICE = 18.4, ATTIC = 22.9;
const FOUNTAIN = [-0.7, -53.7], BASIN = 11.6;
const HOUSE = [[-69, -98.2], [-67.7, -103.4], [-62.2, -103.7], [-57, -104.5], [-47, -107.2], [-43.3, -103], [-46, -100.5], [-48.9, -98.5],
  [-52.8, -97], [-56.7, -96.1], [-61.2, -95.8], [-65.4, -96.6]];
// the lawns and planting beds, each ringed by its railing (OpenStreetMap, simplified to 0.8 m)
const LAWNS = [
  [[-64.8, -52.5], [-52, -52.3], [-52.3, -56.9], [-64.8, -56.8]],
  [[-46.5, -52.6], [-34.9, -52.1], [-34.9, -56.4], [-46.3, -56.2]],
  [[-97.7, -74.2], [-86.5, -64.9], [-80.5, -67.5], [-76.6, -67.7], [-72.4, -66.6], [-66.9, -61.9], [-48.5, -61.9], [-49.2, -66.7], [-61.5, -70.3], [-69, -76.2], [-81.8, -78], [-88.2, -75.6], [-94.4, -75.9]],
  [[-105, -31.1], [-101.9, -30.1], [-96.4, -31.9], [-83.7, -30.8], [-76, -31.8], [-70, -35.4], [-63.7, -36.7], [-56.5, -41.2], [-53.7, -46.4], [-67.7, -46.3], [-74.6, -41.6], [-78.7, -41], [-82.9, -42.1], [-87.9, -45.9]],
  [[-95.5, -56.7], [-91, -57], [-89.6, -60.9], [-93.2, -64.4]],
  [[-115.7, -48.7], [-111.4, -43.8], [-107.9, -35], [-91.5, -50.3], [-112, -51.2]],
  [[-39, -4.1], [-22.3, 0.2], [-19.4, -0.1], [-16.2, -3.4], [-15.5, -13.7], [-20.8, -13.9], [-32, -11.5], [-35.5, -9.4]],
  [[-117.7, -19.8], [-113, -10.4], [-108, -3.9], [-102.3, -0.2], [-95, 1.8], [-77.7, -1.6], [-74.5, 1], [-59.3, -5.9], [-39, -4.1], [-35.5, -9.4], [-32, -11.5], [-20.8, -13.9], [-15.5, -13.7], [-16, -23.8], [-26.3, -32], [-30.4, -37.4], [-33.7, -46.5], [-53.7, -46.4], [-56.5, -41.2], [-60.2, -38.8], [-79.2, -31.1], [-96.4, -31.9], [-101.9, -30.1], [-105, -31.1]],
  [[31.6, -42.6], [24, -30.8], [14.5, -23.5], [14.4, -19.2], [21.8, -19.9], [28.4, -22.6], [33.6, -25.7], [37.4, -30.8], [38.4, -35.6], [36.8, -39.8]],
  [[33.7, -52.5], [43.9, -52.5], [43.9, -56.7], [33.4, -57.1]],
  [[-33.8, -105.7], [-42, -97.1], [-33.6, -101.8], [-31.8, -101.2], [-27.3, -90.8], [-24.7, -89.7], [-19.9, -91.4], [-13.4, -96.4], [-6.5, -97.9], [-12.2, -105.8], [-18.3, -109.7], [-24.4, -109.4]],
  [[-75.7, -122.5], [-96.9, -122.2], [-94.2, -115.6], [-78.4, -104.9], [-77.6, -105.4], [-84.8, -111.7], [-86.4, -117.6], [-85.6, -119.7], [-83, -121.3]],
  [[-73.3, -120.4], [-38.3, -120.5], [-35.7, -119.4], [-34.5, -118], [-34.9, -115.6], [-38, -111.7], [-47.3, -106.4], [-44.1, -102.2], [-32.9, -112.1], [-20.7, -115.1], [-16.5, -122.6], [-73.1, -122.4]],
  [[-93.4, -109.2], [-94.6, -105.7], [-82.1, -95.9], [-77.7, -91], [-69.1, -86], [-63.8, -85.8], [-62.3, -90.7], [-69.1, -91.9], [-75, -95.2], [-87.9, -106.1]],
  [[-112.7, -110.3], [-115.4, -107.7], [-113.1, -107.9], [-106.6, -104.7], [-102.7, -97.4], [-92.5, -94], [-93.9, -88.5], [-99.8, -84.2], [-106.8, -86], [-108.7, -87.2], [-111.9, -93.1], [-118.3, -95.6], [-117.6, -90.9], [-97.7, -74.2], [-94.4, -75.9], [-88.2, -75.6], [-81.8, -78], [-69, -76.2], [-61.5, -70.3], [-49.2, -66.7], [-48.5, -61.9], [-34.1, -61.8], [-30.1, -72.1], [-23.6, -79.8], [-15, -85.6], [-4.5, -88.5], [-6.5, -97.9], [-13.4, -96.4], [-19.9, -91.4], [-24.7, -89.7], [-27.3, -90.8], [-30, -99], [-33.6, -101.8], [-49.3, -92.6], [-57.2, -90.2], [-62.3, -90.7], [-63.8, -85.8], [-66.3, -85.3], [-77.7, -91], [-82.1, -95.9], [-94.6, -105.7], [-93.4, -109.2], [-103.4, -111.3]],
  [[29.9, -70.1], [37.6, -75.3], [43.3, -80.8], [39.9, -81.4], [30.2, -76.3], [27.9, -73.5]],
  [[0.3, -101], [6.3, -103.6], [15.1, -100.6], [19, -100.8], [19.6, -104.2], [9, -111], [-1.2, -111.1], [-3.3, -107.1]],
  [[0.3, -101], [2.6, -88.7], [9.8, -87.3], [17.2, -83.7], [27.9, -73.5], [30.2, -76.3], [38.2, -80.4], [43.3, -80.8], [47, -86.5], [29.5, -97.8], [20.8, -98.5], [19, -100.8], [15.1, -100.6], [6.3, -103.6]],
  [[47.9, -77.9], [42.6, -72.1], [32, -64.9], [32.9, -62.2], [46.4, -62.2], [50.5, -66], [50.3, -69.9], [51.6, -72.8], [55, -75.5], [61.3, -73.6], [62, -67.2], [66.9, -64], [72.9, -69.9], [67.2, -71.9], [60.1, -77.6], [51.6, -78.7]],
  [[51.6, -83.6], [47.9, -77.9], [51.6, -78.7], [60.1, -77.6], [67.2, -71.9], [71.3, -70.8]],
  [[77.8, -66.7], [70.3, -59.1], [70.5, -57.9], [87.6, -57.7], [89.6, -59.1]],
  [[91.6, -49.7], [87.7, -51.1], [70.6, -51.4], [67.9, -48.8], [68.3, -46.9], [80.2, -36.1], [80.3, -43], [87.9, -48.9]],
  [[76, -23.7], [77.7, -32.3], [65.5, -43.4], [57.2, -40.6], [54.9, -41.1], [54.6, -44], [52.1, -41.8], [46.6, -45.8], [32.7, -46.8], [31.6, -42.6], [36.8, -39.8], [38.4, -35.6], [37.4, -30.8], [33.6, -25.7], [28.4, -22.6], [21.8, -19.9], [14.4, -19.2], [14.7, -16.4], [18.8, -16.9], [19.3, -16], [19, -14.7], [14.6, -13.7], [14.5, -3.5], [18, 0.3], [27.6, -0.5], [29, -6], [34.9, -10.9], [31.7, -11.8], [30.3, -13.8], [30.1, -17.7], [37.5, -27.5], [44.7, -32], [54.6, -33.2], [64.8, -31.4], [69.1, -29.7]],
  [[52.7, -10.2], [41.3, -11.6], [34.9, -10.9], [29, -6], [27.6, -0.5], [52.8, -5.3]],
  [[48.3, 5.8], [49.6, 2.9], [52.6, 1.6], [52.8, -0.4], [30.7, 3.1], [29.3, 10.3], [30.3, 13.7], [38.5, 13.5]],
  [[30.3, 13.7], [29.3, 10.3], [30.7, 3.1], [18.5, 7.1], [14.3, 13.5]],
  [[56.5, -0.2], [56.7, 2.1], [67.4, 4.7], [69.9, 4.1], [70.7, 0.4]],
  [[56.3, -10], [56, -5.3], [73.8, -3.6], [70.3, -10.7]],
  [[48.3, 5.8], [38.5, 13.5], [124.1, 12.7], [125.7, 11], [112, 2.2], [102.2, 0.7], [85.5, 2.4], [70.7, 0.4], [69.9, 4.1], [67.4, 4.7], [59.8, 3], [60.4, 7.2], [55, 9.6], [49.5, 8.2]],
  [[77.1, -21.3], [78.9, -17.5], [78.5, -15.1], [75.3, -11.8], [70.3, -10.7], [73.8, -3.6], [90.8, -3.3], [97.3, -5.1], [100.4, -9], [100.1, -11.9], [91.6, -19.6], [89.9, -16.9], [90.1, -9.7], [88.4, -7.1], [85.9, -6.5], [81.3, -11.1], [82.2, -19.2], [79.8, -21.3]],
  [[77.7, -32.3], [76, -23.7], [77.1, -21.3], [79.8, -21.3], [82.2, -19.2], [81.3, -11.1], [85.9, -6.5], [88.4, -7.1], [90.1, -9.7], [89.9, -16.9], [91.6, -19.6]],
  [[94.3, -23.7], [103.3, -15.2], [105.3, -15], [107.1, -16], [111.6, -27.1], [104.8, -23.4]],
  [[99.2, -49.7], [107.2, -42.9], [110.5, -36.4], [114.1, -35.2], [114.3, -43.1], [101.8, -51.2]],
  [[91.6, -49.7], [87.9, -48.9], [80.3, -43], [80.2, -36.1], [94.3, -23.7], [104.8, -23.4], [111.6, -27.1], [114.1, -35.2], [110.5, -36.4], [107.2, -42.9], [99.2, -49.7], [96.4, -48.8]]
];

export default {
  name: 'Washington Square Arch',
  lng: -73.9970973, lat: 40.7312303,
  hide: { bins: ['1088400', '1088179'], statues: 12 },
  trees: [[-127.7, 82.4, 27, 11, '#4d6a30']],          // the Hangman's Elm, metres east/north of the Arch
  build(){
    const k = kit(), ashlar = marble(), smooth = plain(0xe9e3d6, 0.8);
    const frieze = facade(2.4, 1, 60, paintFrieze, 0.03), rim = plain(0xb9b2a6, 0.75), water = plain(0x7a9fb2, 0.15);
    const spray = new THREE.MeshStandardMaterial({ color:0xffffff, transparent:true, opacity:0.6, depthWrite:false, side:THREE.DoubleSide });
    const box = (x0, y0, x1, y1, z0, z1, mat = smooth) => { const r = rect(x0, y0, x1, y1); k.add(walls(r, z0, z1, { bay:1.2, vz:0.6 }), mat); k.add(cap(r, z1, 1), mat); k.add(cap(r, z0, -1), mat); };

    // the piers and the arch between them, one block of ashlar up to the frieze
    const g = new THREE.Group();
    g.add(new THREE.Mesh(archBody(), ashlar));
    for(const s of [-1, 1]){
      const x0 = s > 0 ? OW / 2 : -W / 2, x1 = s > 0 ? W / 2 : -OW / 2;
      box(x0 - 0.25, -D / 2 - 0.25, x1 + 0.25, D / 2 + 0.25, 0, 1.2);                       // plinth
      box(x0 - 0.15, -D / 2 - 0.15, x1 + 0.15, D / 2 + 0.15, SPRING - 0.6, SPRING);           // impost
    }
    for(const f of [-1, 1]){                                                                 // each face: archivolt and keystone
      k.add(archivolt(f), smooth);
      box(-0.55, f > 0 ? D / 2 : -D / 2 - 0.45, 0.55, f > 0 ? D / 2 + 0.45 : -D / 2, SPRING + R - 0.4, SPRING + R + 1.3);
    }
    // the frieze of stars, the cornice, the attic and its coping
    k.add(walls(rect(-W / 2, -D / 2, W / 2, D / 2), BODY, FRIEZE, { bay:2.4, vz:1, v0:BODY }), frieze);
    box(-W / 2 - 0.6, -D / 2 - 0.6, W / 2 + 0.6, D / 2 + 0.6, FRIEZE, CORNICE);
    k.add(walls(rect(-W / 2 + 0.3, -D / 2 + 0.3, W / 2 - 0.3, D / 2 - 0.3), CORNICE, ATTIC, { bay:1, vz:1 }), ashlar);   // in metres, as the marble wants
    box(-W / 2 + 0.1, -D / 2 + 0.1, W / 2 - 0.1, D / 2 - 0.1, ATTIC, H);
    // Washington at War (east pier) and at Peace (west), on their pedestals before the north face
    for(const s of [-1, 1]){
      const x = s * (W / 2 - PIER / 2);
      box(x - 1.6, D / 2, x + 1.6, D / 2 + 1.6, 0, 2.6);
      k.add(washington(x, D / 2 + 0.85, 2.6, s > 0), smooth);
    }
    // the fountain: granite rim, water, the plume and the ring of jets
    const [fx, fy] = FOUNTAIN, at = r => r.map(([x, y]) => [x + fx, y + fy]);
    k.add(walls(at(circle(BASIN + 0.8, 64)), 0, 0.5, { bay:2, vz:0.5 }), rim);
    k.add(walls(at(circle(BASIN, 64)).reverse(), 0.12, 0.5, { bay:2, vz:0.5 }), rim);
    k.add(new THREE.RingGeometry(BASIN, BASIN + 0.8, 64).translate(fx, fy, 0.5), rim);
    k.add(new THREE.CircleGeometry(BASIN, 64).translate(fx, fy, 0.12), water);
    k.add(jets(fx, fy), spray);

    // the Park House: granite columns and a wooden trellis, its roof overhanging, solar panels on top
    const house = facade(2.4, 4.4, 40, paintTrellis, 0.08), wood = plain(0x8a5f3c, 0.8), solar = facade(8, 8, 16, paintSolar, 0.25);
    k.add(walls(HOUSE, 0, 4.4, { bay:2.4, vz:4.4 }), house);
    const eave = inset(HOUSE, -0.7);
    k.add(walls(eave, 4.4, 4.8, { bay:2, vz:1 }), wood); k.add(cap(eave, 4.4, -1), wood); k.add(cap(eave, 4.8, 1), solar);

    g.add(k.group(), railings(), ...carvings());
    g.rotation.z = -GRID;
    return new THREE.Group().add(g);
  }
};

// The railings round the lawns and beds: a rail at knee height, a post every 1.6 m, drawn as ink lines.
function railings(){
  const P = [];
  for(const ring of LAWNS) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.6));
    P.push(a[0], a[1], 0.45, b[0], b[1], 0.45);
    for(let j = 0; j < n; j++){ const t = j / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; P.push(x, y, -0.3, x, y, 0.45); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial());
}

// The piers and arch as one extrusion of the front elevation through the Arch's depth.
function archBody(){
  const s = new THREE.Shape();
  s.moveTo(-W / 2, 0); s.lineTo(-W / 2, BODY); s.lineTo(W / 2, BODY); s.lineTo(W / 2, 0);
  s.lineTo(OW / 2, 0); s.lineTo(OW / 2, SPRING); s.absarc(0, SPRING, R, 0, Math.PI, false); s.lineTo(-OW / 2, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth:D, bevelEnabled:false, curveSegments:32 });
  return g.rotateX(Math.PI / 2).translate(0, D / 2, 0);          // elevation up, depth along y, centred
}
// The moulding round the opening on one face (f = 1 north, -1 south), standing 0.25 m proud of it.
function archivolt(f){
  const s = new THREE.Shape();
  s.absarc(0, SPRING, R + 0.75, 0, Math.PI, false); s.lineTo(-R, SPRING); s.absarc(0, SPRING, R, Math.PI, 0, true); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth:0.25, bevelEnabled:false, curveSegments:32 }).rotateX(Math.PI / 2);
  return g.translate(0, f > 0 ? D / 2 + 0.25 : -D / 2, 0);
}
// Washington, in a cloak and tricorne, about 4.3 m tall; at War with a sword at his side, at Peace with a book held up.
function washington(x, y, z, war){
  const body = new THREE.LatheGeometry([[0, 0], [0.82, 0], [0.76, 0.35], [0.62, 1.5], [0.5, 2.3], [0.56, 2.75], [0.74, 2.95], [0.66, 3.12], [0.3, 3.3], [0, 3.35]].map(([r, h]) => new THREE.Vector2(r, h)), 18);
  const parts = [body.rotateX(Math.PI / 2), new THREE.SphereGeometry(0.33, 12, 8).translate(0, 0, 3.62),
    new THREE.CylinderGeometry(0.46, 0.42, 0.22, 3).rotateX(Math.PI / 2).translate(0, 0, 3.98)];
  const arm = (side, lift) => new THREE.CylinderGeometry(0.15, 0.13, 1.25, 8).translate(0, -0.62, 0).rotateX(lift).rotateZ(side * 0.12).translate(side * 0.7, 0, 2.95);
  if(war) parts.push(arm(1, -0.1), arm(-1, 0.2), new THREE.BoxGeometry(0.09, 0.09, 1.7).rotateY(0.18).translate(0.8, 0.3, 1.45));   // hand on his sword
  else parts.push(arm(1, -0.2), arm(-1, 1.1), new THREE.BoxGeometry(0.42, 0.1, 0.55).rotateX(-0.5).translate(-0.7, 0.85, 3.1));     // a book held up
  const g = mergeAll(parts);
  return g.translate(x, y, z);
}
function mergeAll(parts){
  const out = new THREE.BufferGeometry(), flat = parts.map(p => p.index ? p.toNonIndexed() : p);
  for(const a of ['position', 'normal', 'uv']) out.setAttribute(a, new THREE.Float32BufferAttribute(flat.flatMap(p => [...p.attributes[a].array]), flat[0].attributes[a].itemSize));
  return out;
}
// A plume 7 m high with a spray crown and a splash round its foot, and sixteen jets arching in from 9 m out.
function jets(fx, fy){
  const parts = [new THREE.CylinderGeometry(0.75, 0.2, 7, 12, 1, true).rotateX(Math.PI / 2).translate(fx, fy, 3.6),
    new THREE.SphereGeometry(1.4, 12, 8).scale(1, 1, 0.6).translate(fx, fy, 7.2),
    new THREE.TorusGeometry(2.2, 0.35, 6, 24).translate(fx, fy, 0.35)];
  for(let i = 0; i < 16; i++){
    const a = i / 16 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(fx + 9 * c, fy + 9 * s, 0.15), new THREE.Vector3(fx + 6 * c, fy + 6 * s, 4.6), new THREE.Vector3(fx + 3 * c, fy + 3 * s, 0.15));
    parts.push(new THREE.TubeGeometry(curve, 12, 0.09, 5, false));
  }
  return mergeAll(parts);
}

/* --------------------------------------------------------------- CARVINGS
   The reliefs and inscriptions, drawn on canvases in the city's comic style, mounted a few centimetres off the
   stone: Victories in the spandrels, coffers under the arch, the attic's words, the figures behind each Washington. */
function carvings(){
  const out = [], mat = (c, extra = {}) => new THREE.MeshStandardMaterial({ map:tex(c), roughness:0.8, ...extra });
  const panel = (w, h, m, x, y, z, turn = 0) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(Math.PI / 2), m); p.rotation.z = turn; p.position.set(x, y, z); out.push(p); };
  const victory = { [-1]:mat(drawVictory(-1), { alphaTest:0.5 }), [1]:mat(drawVictory(1), { alphaTest:0.5 }) };
  for(const f of [-1, 1]) for(const s of [-1, 1])                               // two Victories over the arch on each face, leaning in along it
    panel(4.2, 3.6, victory[f > 0 ? -s : s], s * (R + 2.2), f * (D / 2 + 0.03), SPRING + R - 0.5, f > 0 ? Math.PI : 0);
  const coffers = tex(drawCoffer()); coffers.repeat.set(8, 4);
  out.push(new THREE.Mesh(new THREE.CylinderGeometry(R - 0.02, R - 0.02, D, 32, 1, true, -Math.PI / 2, Math.PI).translate(0, 0, SPRING),
    new THREE.MeshStandardMaterial({ map:coffers, roughness:0.85, side:THREE.BackSide })));
  const north = 'LET US RAISE A STANDARD TO WHICH THE WISE AND THE HONEST CAN REPAIR|THE EVENT IS IN THE HAND OF GOD · WASHINGTON';
  const south = 'ERECTED BY THE PEOPLE OF THE CITY OF NEW YORK TO COMMEMORATE THE CENTENNIAL|OF THE INAUGURATION OF GEORGE WASHINGTON AS FIRST PRESIDENT OF THE UNITED STATES';
  panel(W - 2, 2.4, mat(drawWords(north)), 0, D / 2 - 0.27, (CORNICE + ATTIC) / 2, Math.PI);
  panel(W - 2, 2.4, mat(drawWords(south)), 0, -D / 2 + 0.27, (CORNICE + ATTIC) / 2);
  for(const s of [-1, 1]) panel(4.3, 4.8, mat(drawAllegory(s > 0), { alphaTest:0.5 }), s * (W / 2 - PIER / 2), D / 2 + 0.03, 5.6, Math.PI);
  return out;
}
const tex = c => Object.assign(new THREE.CanvasTexture(c), { colorSpace:THREE.SRGBColorSpace, wrapS:THREE.RepeatWrapping, wrapT:THREE.RepeatWrapping, anisotropy:4 });
const canvas = (w, h) => { const c = Object.assign(document.createElement('canvas'), { width:w, height:h }), x = c.getContext('2d'); x.lineJoin = x.lineCap = 'round'; return [c, x]; };

// The marble, laid in courses 0.6 m high of blocks 1.2 m long, joints thin and pale.
function marble(){
  const m = facade(2.4, 1.2, 50, R0 => {
    R0(0, 0, 2.4, 1.2, '#ebe5d8');
    R0(0.4, 0.25, 1.6, 0.3, '#e4ddce'); R0(1.3, 0.85, 2.2, 0.88, '#e4ddce');           // a little veining
    for(const y of [0, 0.6]) R0(0, y, 2.4, y + 0.02, '#c9c1b0');
    for(const [x, y] of [[0, 0], [1.2, 0], [0.6, 0.6], [1.8, 0.6]]) R0(x, y, x + 0.02, y + 0.6, '#c9c1b0');
  }, 0.03);
  for(const t of [m.map, m.roughnessMap]) t.repeat.set(1 / 2.4, 1 / 1.2);    // the extrusion's texture runs in metres
  return m;
}
// The Park House's walls: a granite column, then the trellis's reclaimed-wood slats over dark glass.
function paintTrellis(R0){
  R0(0, 0, 2.4, 4.4, '#2f3a40', 0.8, 0.1);
  for(let x = 0.6; x < 2.35; x += 0.16) R0(x, 0.3, x + 0.09, 4.2, x % 0.32 < 0.16 ? '#9a6b43' : '#86592f');
  R0(0, 0, 0.5, 4.4, '#9b968e'); R0(0, 4.2, 2.4, 4.4, '#7d5535');
}
// Its roof: rows of solar panels, dark blue in pale frames.
function paintSolar(R0){
  R0(0, 0, 8, 8, '#bdb8ae');
  for(let y = 0.3; y < 7.6; y += 1.8) for(let x = 0.3; x < 7.6; x += 1.2) R0(x, y, x + 1.05, y + 1.6, '#24364f', 0.6, 0.2);
}
// The frieze: stars between wreaths along the top of the Arch.
function paintFrieze(R0, A, P){
  R0(0, 0, 2.4, 1, '#e6dfd1');
  const star = (cx, cy, r) => P(Array.from({ length:10 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.42 : r; return [cx + q * Math.cos(a), cy + q * Math.sin(a)]; }), '#cfc6b4');
  star(0.6, 0.5, 0.32);
  P(Array.from({ length:16 }, (_, i) => { const a = i / 16 * Math.PI * 2; return [1.8 + 0.3 * Math.cos(a), 0.5 + 0.3 * Math.sin(a)]; }), '#d6cdbc');
  P(Array.from({ length:16 }, (_, i) => { const a = i / 16 * Math.PI * 2; return [1.8 + 0.2 * Math.cos(a), 0.5 + 0.2 * Math.sin(a)]; }), '#e6dfd1');
  R0(0, 0, 2.4, 0.05, '#bfb6a3'); R0(0, 0.95, 2.4, 1, '#bfb6a3');
}
function drawCoffer(){
  const [c, x] = canvas(128, 128);
  x.fillStyle = '#e6dfd1'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#cfc6b3'; x.fillRect(14, 14, 100, 100);
  x.fillStyle = '#ddd5c5'; x.fillRect(24, 24, 80, 80);
  x.strokeStyle = '#9d9483'; x.lineWidth = 3; x.strokeRect(14, 14, 100, 100); x.strokeRect(24, 24, 80, 80);
  x.fillStyle = '#efe9dd';
  for(let i = 0; i < 8; i++){ const a = i / 8 * Math.PI * 2; x.beginPath(); x.ellipse(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14, 11, 6, a, 0, 7); x.fill(); x.stroke(); }
  x.beginPath(); x.arc(64, 64, 8, 0, 7); x.fill(); x.stroke();
  return c;
}
// The attic's words, cut in serif capitals; '|' breaks the line.
function drawWords(text){
  const [c, x] = canvas(2048, 288);
  x.fillStyle = '#ebe5d8'; x.fillRect(0, 0, 2048, 288);
  x.strokeStyle = '#c9c1b0'; x.lineWidth = 6; x.strokeRect(10, 10, 2028, 268);
  x.fillStyle = '#5c5448'; x.textAlign = 'center'; x.textBaseline = 'middle';
  text.split('|').forEach((line, i) => {
    let size = 70; x.font = `bold ${size}px Georgia, "Times New Roman", serif`;
    while(x.measureText(line).width > 1960 && size > 30){ size -= 2; x.font = `bold ${size}px Georgia, "Times New Roman", serif`; }
    x.fillText(line, 1024, 96 + i * 100);
  });
  return c;
}
// A winged Victory in low relief, reclining along the curve of the arch toward the keystone (side -1 left, 1 right):
// spread wings in scalloped feathers, a robe in folds, a wreath held out, inked outlines.
function drawVictory(side){
  const [c, x] = canvas(420, 360);
  x.translate(210, 190); x.scale(side, 1); x.rotate(-0.5);
  x.strokeStyle = '#7f7666'; x.lineWidth = 5;
  for(const [dy, tone] of [[-10, '#d9d1c1'], [10, '#e6dfd0']]){                                       // wings, back then front
    x.fillStyle = tone; x.beginPath(); x.moveTo(-10, -40 + dy); x.bezierCurveTo(-60, -150, -150, -120, -190, -60 + dy);
    for(let i = 0; i < 6; i++) x.quadraticCurveTo(-170 + i * 26, -20 + dy + (i % 2) * 8, -150 + i * 26, -34 + dy + i * 6);
    x.closePath(); x.fill(); x.stroke();
  }
  x.fillStyle = '#e8e1d2';
  x.beginPath(); x.moveTo(-20, -30); x.bezierCurveTo(40, -30, 120, 10, 170, 60); x.lineTo(150, 100); x.bezierCurveTo(80, 70, 10, 50, -40, 40); x.closePath(); x.fill(); x.stroke();   // robe, lying along
  for(let i = 1; i < 5; i++){ x.beginPath(); x.moveTo(-10 + i * 30, -20 + i * 8); x.quadraticCurveTo(10 + i * 34, 30 + i * 6, -20 + i * 36, 52 + i * 8); x.stroke(); }       // folds
  x.beginPath(); x.arc(-34, -46, 24, 0, 7); x.fill(); x.stroke();                                                                       // head
  x.beginPath(); x.moveTo(-40, -20); x.lineTo(-110, 10); x.stroke(); x.beginPath(); x.arc(-128, 18, 20, 0, 7); x.stroke();              // arm, wreath
  return c;
}
// The two figures behind each Washington: Fame and Valor behind War, Wisdom and Justice behind Peace.
function drawAllegory(war){
  const [c, x] = canvas(430, 480);
  x.strokeStyle = '#8f8676'; x.lineWidth = 5; x.fillStyle = '#e2dbcc';
  for(const fx of [100, 330]){
    x.beginPath(); x.moveTo(fx - 22, 150); x.lineTo(fx + 22, 150); x.lineTo(fx + 60, 470); x.lineTo(fx - 60, 470); x.closePath(); x.fill(); x.stroke();
    x.beginPath(); x.arc(fx, 120, 26, 0, 7); x.fill(); x.stroke();
  }
  if(war){ x.beginPath(); x.moveTo(110, 160); x.lineTo(60, 20); x.stroke(); x.beginPath(); x.moveTo(330, 170); x.lineTo(330, 60); x.lineTo(370, 70); x.stroke(); }   // Fame's trumpet, Valor's standard
  else { x.beginPath(); x.moveTo(330, 170); x.lineTo(330, 40); x.stroke(); x.beginPath(); x.moveTo(300, 60); x.lineTo(360, 60); x.stroke();                      // Justice's scales
         x.beginPath(); x.arc(300, 80, 14, 0, Math.PI); x.stroke(); x.beginPath(); x.arc(360, 80, 14, 0, Math.PI); x.stroke();
         x.strokeRect(70, 210, 60, 44); }                                                                                                                       // Wisdom's book
  return c;
}
