/* The city map shared by nyc.html and index.html: MapLibre for terrain, water, streets and
   parks, with city.js drawing the buildings, trees and landmarks in three.js on top.
   Manhattan and the edges of Brooklyn, Queens and the Bronx, from open data at true scale.
   Buildings, trees and their materials stream in as map tiles (tiles/, built by scripts/tiles.py).
   Terrain: AWS Terrarium elevation tiles (USGS 3DEP), the rivers flattened by terrain.js. Needs maplibregl on window. */
import { cityLayer, focusPolygons, focusPaper, sceneOf, FAR } from './city.js';
import { daylight } from './daylight.js';
import { weather, refresh } from './weather.js';
import { SIMS, dim } from './weather/index.js';
import { terrain } from './terrain.js';
import { roads, lamps, LAMP } from './roads.js';

// Lengths on the ground in metres -> line pixels at any zoom (MapLibre's 512 px tiles, at ~40.78°N).
const m = v => ['interpolate',['exponential',2],['zoom'], 0,['*',v,1 / 59270], 24,['*',v,2 ** 24 / 59270]];
const ST = { source:'streets', 'source-layer':'street' }, kind = k => ['==',['get','kind'],k];
const PT = { source:'streets', 'source-layer':'paint' }, PAINT = '#f7f2e6';   // street paint: the paper left bare
// Paint too thin to show at a distance comes in as the map zooms, in steps at whole zooms: each tile of ground is drawn
// once at whatever zoom it's first seen and kept, so a smooth ramp would leave neighbours unlike.
const near = (...o) => ['step',['zoom'], o[0], 17,o[1], 18,o[2], 19,o[3]];
const INK = '#3a2f27';
// typical NYC roadbeds, in metres, by OSM class
const ROAD_WIDTH = ['match',['get','class'], 'motorway',22, 'trunk',18, 'primary',16, 'secondary',13, 'tertiary',11, 'minor',9, 'service',5, 6];
const AVENUES = ['motorway','trunk','primary','secondary','tertiary'];
// ink lines a hair wide at street level, fading out as the map zooms away
const hair = w => ['interpolate',['linear'],['zoom'], 13,w * 0.3, 16,w * 0.8, 18,w * 1.2];
const AREA = [[-74.03,40.695],[-73.94,40.69],[-73.935,40.735],[-73.90,40.745],[-73.895,40.79],[-73.89,40.82],
  [-73.895,40.87],[-73.91,40.885],[-73.935,40.885],[-74.0,40.80],[-74.03,40.74],[-74.03,40.695]];   // = scripts/tiles.py
// the one modelled bridge reaching outside AREA; the East and Harlem River ones are inside it, where OSM roads aren't drawn
const GWB = [[-73.985,40.843],[-73.935,40.843],[-73.935,40.86],[-73.985,40.86],[-73.985,40.843]];
const PARK = [[-73.9819,40.7681],[-73.9582,40.8003],[-73.9493,40.7969],[-73.9730,40.7644],[-73.9819,40.7681]];   // Central Park
// the East River between its modelled bridges' ends, whose footpaths would lie on the water under them
const EAST_RIVER = [[-74.006,40.713],[-73.996,40.7165],[-73.987,40.7195],[-73.973,40.721],[-73.967,40.7625],[-73.935,40.752],[-73.958,40.706],[-73.984,40.6965],[-73.992,40.6965],[-74.006,40.713]];

// The ground as watercolour washes, painted on canvases as the style loads: a base colour that pools
// darker and thins lighter in soft blotches, a few hard-edged blooms where a wash dried unevenly,
// a few strokes (streaks: the paper left bare, for water), then granulation. Wrapped so they tile seamlessly.
// ponytail: MapLibre keeps fill patterns a constant size on screen, so the washes stay soft and low in
// contrast to hide the repeat; world-scaled washes would need the ground drawn in three.js instead.
let seed = 7;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
function surface(base, { size = 512, blotch = 0.12, blooms = 3, tide = 1, grain = 12, streaks = 0, pool = '70,45,40' } = {}){
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = size;
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  const wrap = draw => { for(const dx of [-size, 0, size]) for(const dy of [-size, 0, size]){ g.save(); g.translate(dx, dy); draw(); g.restore(); } };
  for(let i = 0; i < 28; i++){
    const x = rnd() * size, y = rnd() * size, r = size * (0.08 + rnd() * 0.25), dark = rnd() < 0.55;
    const w = g.createRadialGradient(x, y, 0, x, y, r);
    w.addColorStop(0, dark ? `rgba(${pool},${blotch})` : `rgba(255,252,240,${blotch * 1.3})`);
    w.addColorStop(1, dark ? `rgba(${pool},0)` : 'rgba(255,252,240,0)');
    wrap(() => { g.fillStyle = w; g.fillRect(x - r, y - r, 2 * r, 2 * r); });
  }
  for(let i = 0; i < blooms; i++){                       // a bloom: paler inside, a darker tide line round it
    const x = rnd() * size, y = rnd() * size, r = size * (0.05 + rnd() * 0.08), pts = [];
    for(let k = 0; k < 24; k++){ const t = k / 24 * Math.PI * 2, q = r * (0.75 + 0.4 * rnd()); pts.push([x + Math.cos(t) * q, y + Math.sin(t) * q]); }
    wrap(() => {
      g.beginPath(); pts.forEach(([px, py], k) => k ? g.lineTo(px, py) : g.moveTo(px, py)); g.closePath();
      g.fillStyle = `rgba(255,252,240,${0.10 * tide})`; g.fill();
      g.strokeStyle = `rgba(${pool},${0.16 * tide})`; g.lineWidth = 2; g.stroke();
    });
  }
  g.lineCap = 'round';
  for(let i = 0; i < streaks; i++){
    const x = rnd() * size, y = rnd() * size, l = size * (0.05 + rnd() * 0.12);
    wrap(() => { g.strokeStyle = 'rgba(255,253,246,0.55)'; g.lineWidth = 1.5 + rnd() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + l * 0.08); g.stroke(); });
  }
  const img = g.getImageData(0, 0, size, size), d = img.data;
  for(let i = 0; i < d.length; i += 4){
    const n = (rnd() - 0.5) * grain - (rnd() < 0.02 ? 18 : 0);   // pigment settling in the paper's tooth
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  return img;
}

// A sheet of paper laid over the whole map: fine tooth, a few fibres and a faint cockle, multiplied in.
function paper(){
  const N = 256, c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = N;
  const img = g.createImageData(N, N), d = img.data;
  for(let i = 0; i < N * N; i++){
    const v = 246 + rnd() * 9 - (rnd() < 0.05 ? 10 : 0);
    d[4 * i] = v + 4; d[4 * i + 1] = v + 1; d[4 * i + 2] = v - 7; d[4 * i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for(let i = 0; i < 18; i++){                           // cockle: big soft dips in the sheet
    const x = rnd() * N, y = rnd() * N, r = N * (0.15 + rnd() * 0.25), w = g.createRadialGradient(x, y, 0, x, y, r);
    w.addColorStop(0, 'rgba(120,100,80,0.035)'); w.addColorStop(1, 'rgba(120,100,80,0)');
    for(const dx of [-N, 0, N]) for(const dy of [-N, 0, N]){ g.fillStyle = w; g.save(); g.translate(dx, dy); g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore(); }
  }
  g.strokeStyle = 'rgba(110,90,70,0.13)'; g.lineWidth = 0.7;
  for(let i = 0; i < 40; i++){                           // fibres
    const x = rnd() * N, y = rnd() * N, a = rnd() * Math.PI * 2, l = 6 + rnd() * 14;
    for(const dx of [-N, 0, N]) for(const dy of [-N, 0, N]){
      g.beginPath(); g.moveTo(x + dx, y + dy);
      g.quadraticCurveTo(x + dx + Math.cos(a + 0.6) * l * 0.6, y + dy + Math.sin(a + 0.6) * l * 0.6, x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l);
      g.stroke();
    }
  }
  const el = document.createElement('div');
  el.className = 'city-paper';
  Object.assign(el.style, { position:'absolute', inset:'0', pointerEvents:'none', mixBlendMode:'multiply',
                            backgroundImage:`url(${c.toDataURL()})`, backgroundSize:'128px' });
  return el;
}
function hatch(size = 32){                                // painted median: diagonal stripes ~3 m apart at street level
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = size;
  g.strokeStyle = PAINT; g.lineWidth = 4;
  for(const k of [-size, 0, size]){ g.moveTo(k, size); g.lineTo(k + size, 0); }
  g.stroke();
  return g.getImageData(0, 0, size, size);
}
const MATERIALS = {
  asphalt:()=>surface('#b1aaa4', { blotch:0.14, blooms:4, tide:0 }),   // roadbeds: a warm grey wash with a little violet; its patches are drawn at true size, below
  lot:()=>surface('#c3baa9'),
  'park-asphalt':()=>surface('#d0c6b1', { blotch:0.1 }),     // Central Park's paths
  concrete:()=>surface('#e9ddcb', { blotch:0.1, grain:8 }),  // sidewalks and raised islands: barely tinted paper
  pavers:()=>surface('#ddd0ba', { grain:14 }),
  yard:()=>surface('#d8ccb1', { blooms:2 }),                 // whatever lies between and under the buildings
  grass:()=>surface('#b6c78a', { blotch:0.16, blooms:5, grain:14, pool:'60,80,30' }),
  wood:()=>surface('#91ac70', { blotch:0.18, blooms:4, grain:16, pool:'40,65,30' }),
  water:()=>surface('#a5c1cb', { blotch:0.14, blooms:2, grain:10, streaks:14, pool:'40,70,110' }),
  'bus-lane':()=>surface('#b98474', { blotch:0.16, grain:18 }),    // red and green paint, worn thin by the traffic
  'bike-lane':()=>surface('#a3b79b', { blotch:0.14, grain:16, pool:'60,80,60' }),
  hatch
};
for(const { images = {} } of SIMS) for(const id in images) MATERIALS[id] = () => images[id](surface);

/* Manhattan, for focus: the borough as NYC Open Data draws it (Borough Boundaries, clipped to the shoreline),
   simplified to ~12 m, with Randall's and Wards, Governors, Roosevelt, Ellis and Liberty Islands and Marble Hill.
   A GeoJSON MultiPolygon in [lng, lat]. */
export const MANHATTAN = { type:'MultiPolygon', coordinates:[
  [[[-73.92641,40.87762],[-73.92753,40.87671],[-73.92815,40.87652],[-73.92901,40.87574],[-73.92998,40.87434],[-73.93191,40.87113],[-73.93221,40.8701],[-73.93205,40.8696],[-73.93213,40.86942],[-73.93236,40.86951],[-73.93235,40.86976],[-73.93247,40.86948],[-73.93219,40.86937],[-73.93257,40.86904],[-73.93225,40.86868],[-73.93252,40.86872],[-73.93265,40.86847],[-73.93249,40.86868],[-73.93227,40.86856],[-73.93243,40.86757],[-73.9326,40.86731],[-73.93284,40.86742],[-73.9329,40.86729],[-73.93266,40.86724],[-73.93402,40.86504],[-73.93648,40.86193],[-73.93753,40.8601],[-73.93831,40.85938],[-73.93911,40.85804],[-73.94029,40.85664],[-73.94187,40.85387],[-73.94348,40.85228],[-73.94433,40.85182],[-73.94467,40.85192],[-73.94565,40.85121],[-73.94612,40.85117],[-73.94628,40.85084],[-73.9465,40.85098],[-73.94696,40.85047],[-73.94703,40.85004],[-73.94664,40.84891],[-73.94682,40.84713],[-73.94635,40.84624],[-73.94652,40.846],[-73.94617,40.84539],[-73.94612,40.84389],[-73.94843,40.83986],[-73.94954,40.83688],[-73.94928,40.83674],[-73.94955,40.8366],[-73.95021,40.8343],[-73.95119,40.83264],[-73.95454,40.82786],[-73.9547,40.82792],[-73.95504,40.82741],[-73.95632,40.82794],[-73.95695,40.827],[-73.95726,40.82712],[-73.95956,40.82369],[-73.95814,40.82302],[-73.95823,40.82289],[-73.95794,40.82277],[-73.9582,40.82228],[-73.95853,40.82184],[-73.95905,40.82254],[-73.95893,40.82271],[-73.9596,40.82299],[-73.95991,40.82257],[-73.95923,40.82229],[-73.959,40.82241],[-73.95882,40.82152],[-73.95909,40.82121],[-73.95915,40.82157],[-73.95943,40.82125],[-73.95913,40.82117],[-73.95981,40.8203],[-73.96,40.82038],[-73.96414,40.81577],[-73.96856,40.80907],[-73.97205,40.80453],[-73.98462,40.78659],[-73.98581,40.78662],[-73.98595,40.78649],[-73.98466,40.78653],[-73.98502,40.78601],[-73.98568,40.78631],[-73.98577,40.7862],[-73.98508,40.78592],[-73.98543,40.78541],[-73.98613,40.78624],[-73.98712,40.78521],[-73.98617,40.78607],[-73.98547,40.78536],[-73.98808,40.78165],[-73.98892,40.78023],[-73.98889,40.77988],[-73.99142,40.77976],[-73.99155,40.77957],[-73.98887,40.77969],[-73.9904,40.77759],[-73.99093,40.77757],[-73.99239,40.77556],[-73.99206,40.7755],[-73.99227,40.77512],[-73.99262,40.77497],[-73.99394,40.77318],[-73.9961,40.77409],[-73.99618,40.77399],[-73.99606,40.77389],[-73.99624,40.77379],[-73.99505,40.7733],[-73.99502,40.77348],[-73.99429,40.77316],[-73.99414,40.7729],[-73.99383,40.77293],[-73.99416,40.77249],[-73.99612,40.77328],[-73.99623,40.77313],[-73.99445,40.77238],[-73.99477,40.77193],[-73.99687,40.77282],[-73.99707,40.77254],[-73.99498,40.77166],[-73.99494,40.77147],[-73.99531,40.7712],[-73.9959,40.77145],[-73.996,40.77131],[-73.99542,40.77103],[-73.99602,40.77045],[-73.99588,40.7704],[-73.99631,40.7698],[-73.99876,40.77083],[-73.99903,40.77046],[-73.99657,40.76942],[-73.99707,40.76873],[-73.99947,40.76976],[-73.99974,40.76951],[-73.99646,40.7681],[-73.99716,40.76713],[-74.00039,40.7685],[-74.00065,40.76825],[-73.99738,40.76682],[-73.99807,40.76587],[-74.00131,40.76725],[-74.00156,40.767],[-73.99827,40.76555],[-73.99869,40.76521],[-73.99858,40.765],[-73.99888,40.76457],[-74.00202,40.76589],[-74.00229,40.76556],[-73.99915,40.76421],[-73.99962,40.76356],[-73.99993,40.76341],[-74.00315,40.76474],[-74.00322,40.76464],[-74.00295,40.76462],[-74.00315,40.76433],[-74.00097,40.76342],[-74.00139,40.76285],[-74.00361,40.76378],[-74.00376,40.76358],[-74.00153,40.76264],[-74.0022,40.76173],[-74.0044,40.76267],[-74.00456,40.76252],[-74.00234,40.76154],[-74.00279,40.76093],[-74.00313,40.76108],[-74.00393,40.76],[-74.00357,40.75985],[-74.00367,40.75971],[-74.00432,40.75991],[-74.00381,40.75951],[-74.00391,40.75938],[-74.00421,40.7595],[-74.0045,40.75908],[-74.00651,40.75989],[-74.007,40.75923],[-74.00503,40.75836],[-74.00528,40.75803],[-74.0048,40.75781],[-74.00521,40.75723],[-74.00542,40.75732],[-74.00774,40.75434],[-74.00835,40.75235],[-74.00869,40.75249],[-74.00879,40.75235],[-74.00997,40.75293],[-74.00843,40.75216],[-74.00848,40.75202],[-74.00934,40.75236],[-74.00858,40.75204],[-74.00906,40.75221],[-74.00865,40.75194],[-74.00914,40.7521],[-74.00853,40.75188],[-74.009,40.75065],[-74.01056,40.75132],[-74.01068,40.75102],[-74.0091,40.75037],[-74.00925,40.74999],[-74.00956,40.74997],[-74.00995,40.74893],[-74.01111,40.74905],[-74.01122,40.74868],[-74.00895,40.74841],[-74.00906,40.74779],[-74.0113,40.74801],[-74.01141,40.74763],[-74.00914,40.74736],[-74.00924,40.74676],[-74.01148,40.74699],[-74.01159,40.7466],[-74.00936,40.74634],[-74.00946,40.74575],[-74.01168,40.74598],[-74.01178,40.7456],[-74.01184,40.74513],[-74.01167,40.74511],[-74.01174,40.74552],[-74.01115,40.74545],[-74.01139,40.74507],[-74.01104,40.74505],[-74.0111,40.74545],[-74.01053,40.74538],[-74.01059,40.74502],[-74.01076,40.74501],[-74.01042,40.74498],[-74.01047,40.74539],[-74.00997,40.74532],[-74.01017,40.74494],[-74.00987,40.74492],[-74.00992,40.74533],[-74.00956,40.74529],[-74.00961,40.745],[-74.00873,40.74488],[-74.0089,40.74392],[-74.00944,40.74397],[-74.00951,40.74368],[-74.01202,40.74394],[-74.01215,40.74356],[-74.00958,40.74326],[-74.00962,40.74295],[-74.00909,40.74289],[-74.00919,40.74229],[-74.01013,40.74258],[-74.01029,40.74236],[-74.01084,40.7426],[-74.0114,40.74182],[-74.01038,40.7414],[-74.01021,40.74161],[-74.00962,40.74136],[-74.00941,40.74115],[-74.00949,40.74074],[-74.01266,40.74075],[-74.01146,40.74058],[-74.01158,40.73926],[-74.01039,40.73917],[-74.01045,40.73836],[-74.01114,40.73839],[-74.01109,40.73809],[-74.01048,40.73806],[-74.01081,40.73428],[-74.012,40.73434],[-74.01202,40.73406],[-74.01083,40.73401],[-74.01073,40.73344],[-74.0109,40.7333],[-74.014,40.73333],[-74.014,40.73307],[-74.01094,40.73301],[-74.01116,40.73045],[-74.01404,40.73069],[-74.01439,40.72846],[-74.01138,40.72823],[-74.01154,40.72645],[-74.01512,40.72679],[-74.0152,40.72636],[-74.01165,40.72587],[-74.01254,40.7215],[-74.01362,40.72159],[-74.01312,40.72147],[-74.01316,40.72125],[-74.01562,40.72154],[-74.01569,40.72121],[-74.0129,40.72087],[-74.013,40.72033],[-74.01631,40.72073],[-74.01638,40.72038],[-74.01341,40.72002],[-74.01346,40.7198],[-74.01291,40.71973],[-74.01307,40.71892],[-74.01321,40.71832],[-74.01671,40.71862],[-74.01772,40.71307],[-74.01758,40.7136],[-74.01632,40.71341],[-74.01662,40.71216],[-74.0178,40.71235],[-74.01777,40.71283],[-74.01886,40.70805],[-74.01819,40.70782],[-74.01854,40.70692],[-74.01885,40.70697],[-74.01863,40.70714],[-74.01912,40.70698],[-74.01934,40.70609],[-74.01889,40.70473],[-74.01811,40.70455],[-74.01748,40.70467],[-74.01866,40.70443],[-74.01845,40.70416],[-74.01784,40.70424],[-74.01782,40.70394],[-74.01779,40.70423],[-74.01757,40.70418],[-74.01767,40.70361],[-74.01788,40.70354],[-74.01767,40.70359],[-74.01715,40.70271],[-74.01579,40.70135],[-74.01514,40.70084],[-74.01502,40.70099],[-74.01467,40.70083],[-74.01507,40.70032],[-74.01464,40.70082],[-74.01432,40.70066],[-74.01467,40.70021],[-74.01429,40.70064],[-74.01422,40.70011],[-74.01395,40.70099],[-74.01356,40.70094],[-74.01367,40.70013],[-74.01349,40.70048],[-74.01327,40.7005],[-74.01311,40.69977],[-74.01311,40.70051],[-74.01291,40.70052],[-74.01261,40.70011],[-74.01259,40.70057],[-74.01239,40.70062],[-74.01196,40.70004],[-74.01209,40.70068],[-74.01185,40.70074],[-74.01163,40.70046],[-74.01173,40.70077],[-74.0115,40.70082],[-74.01133,40.70057],[-74.01136,40.70085],[-74.01115,40.7009],[-74.01082,40.7002],[-74.01129,40.70125],[-74.01111,40.70128],[-74.01118,40.70145],[-74.00958,40.70184],[-74.00862,40.70055],[-74.00835,40.70067],[-74.00854,40.70092],[-74.00759,40.70133],[-74.00776,40.70155],[-74.0087,40.70114],[-74.00929,40.70193],[-74.00679,40.70357],[-74.00568,40.70258],[-74.00554,40.70265],[-74.00549,40.70243],[-74.0053,40.70256],[-74.0066,40.70369],[-74.00614,40.70398],[-74.00602,40.70387],[-74.00406,40.70515],[-74.00287,40.70408],[-74.00263,40.70422],[-74.00383,40.7053],[-74.00332,40.70563],[-74.00243,40.70468],[-74.00197,40.70474],[-74.00269,40.70545],[-74.00257,40.70552],[-74.00206,40.70542],[-74.00145,40.70487],[-74.00059,40.70541],[-74.00141,40.70618],[-74.00098,40.70642],[-74.00119,40.70686],[-73.99808,40.70851],[-73.9888,40.70997],[-73.98839,40.70913],[-73.98125,40.70983],[-73.98129,40.71022],[-73.978,40.71056],[-73.97671,40.71154],[-73.97605,40.7126],[-73.97386,40.7177],[-73.97315,40.71999],[-73.97149,40.72735],[-73.97169,40.72741],[-73.97148,40.72925],[-73.97196,40.73],[-73.97341,40.73128],[-73.97387,40.73307],[-73.97368,40.73321],[-73.97396,40.73342],[-73.97444,40.73532],[-73.97354,40.73494],[-73.9733,40.73504],[-73.9733,40.73524],[-73.97295,40.73507],[-73.97276,40.73551],[-73.97293,40.73561],[-73.97281,40.73552],[-73.97306,40.73518],[-73.97447,40.73567],[-73.97425,40.7358],[-73.97451,40.73589],[-73.9745,40.73604],[-73.97414,40.73596],[-73.9745,40.73606],[-73.97447,40.73628],[-73.97403,40.73613],[-73.97446,40.73629],[-73.97441,40.73641],[-73.97287,40.73577],[-73.97249,40.7358],[-73.97266,40.73922],[-73.97222,40.74031],[-73.97229,40.74072],[-73.97174,40.74266],[-73.97189,40.74272],[-73.97121,40.74377],[-73.97136,40.74384],[-73.97117,40.74411],[-73.9707,40.74399],[-73.97111,40.7442],[-73.97094,40.74447],[-73.97079,40.74441],[-73.96894,40.74652],[-73.96817,40.74767],[-73.96223,40.75452],[-73.96066,40.75592],[-73.95918,40.75786],[-73.95442,40.76218],[-73.95007,40.76703],[-73.94866,40.76886],[-73.94293,40.77468],[-73.942,40.77619],[-73.94207,40.77692],[-73.94243,40.7773],[-73.94212,40.77726],[-73.94234,40.77777],[-73.94228,40.77735],[-73.94246,40.77741],[-73.943,40.77885],[-73.94273,40.77926],[-73.94211,40.77945],[-73.9424,40.78003],[-73.94344,40.77976],[-73.9436,40.78016],[-73.94388,40.78153],[-73.94365,40.78266],[-73.94324,40.78333],[-73.93983,40.78526],[-73.93812,40.78718],[-73.93715,40.78917],[-73.93624,40.7888],[-73.93613,40.78893],[-73.93708,40.78937],[-73.93583,40.79109],[-73.93348,40.79277],[-73.9302,40.79459],[-73.92928,40.79585],[-73.92904,40.79676],[-73.92903,40.80108],[-73.93031,40.80379],[-73.93356,40.8076],[-73.93434,40.80956],[-73.93387,40.81415],[-73.93386,40.81448],[-73.93401,40.81448],[-73.93383,40.81559],[-73.93383,40.81972],[-73.93442,40.82704],[-73.93516,40.83268],[-73.93492,40.83523],[-73.93089,40.84254],[-73.92972,40.84523],[-73.92444,40.85284],[-73.92152,40.8566],[-73.9217,40.85667],[-73.92234,40.85568],[-73.92238,40.85598],[-73.92238,40.85658],[-73.92114,40.85755],[-73.92091,40.85822],[-73.92131,40.8589],[-73.92187,40.85918],[-73.92159,40.86007],[-73.92127,40.86019],[-73.92048,40.8591],[-73.91977,40.85879],[-73.9204,40.85916],[-73.91944,40.85886],[-73.91729,40.86168],[-73.91539,40.86308],[-73.91548,40.86335],[-73.9152,40.86395],[-73.91587,40.86413],[-73.9159,40.86431],[-73.91509,40.86445],[-73.91441,40.86417],[-73.91492,40.86458],[-73.91392,40.86475],[-73.91255,40.86651],[-73.91273,40.86661],[-73.91108,40.86904],[-73.91147,40.86945],[-73.91092,40.86944],[-73.91072,40.87095],[-73.91043,40.87149],[-73.91065,40.8723],[-73.91143,40.87318],[-73.91261,40.87376],[-73.91522,40.87449],[-73.91644,40.87451],[-73.91787,40.8739],[-73.91758,40.87455],[-73.91793,40.87398],[-73.91861,40.87347],[-73.91839,40.87321],[-73.91893,40.87332],[-73.91927,40.87365],[-73.91888,40.87468],[-73.92081,40.87548],[-73.92118,40.87514],[-73.9207,40.87439],[-73.9208,40.87419],[-73.92063,40.87423],[-73.91979,40.87361],[-73.92056,40.873],[-73.92126,40.87308],[-73.92218,40.87368],[-73.92261,40.87441],[-73.9224,40.87678],[-73.92329,40.87726],[-73.92457,40.87743],[-73.92619,40.87706],[-73.92646,40.87726],[-73.92641,40.87762]]],   // Manhattan
  [[[-73.92134,40.80085],[-73.92191,40.8015],[-73.92263,40.80187],[-73.92528,40.802],[-73.92578,40.80173],[-73.92651,40.80066],[-73.92689,40.80084],[-73.92705,40.80065],[-73.92687,40.80078],[-73.92655,40.8006],[-73.92667,40.80018],[-73.92717,40.80041],[-73.92711,40.80056],[-73.92725,40.80039],[-73.9267,40.80015],[-73.92748,40.79812],[-73.9272,40.79739],[-73.92771,40.7973],[-73.92719,40.79735],[-73.92712,40.7972],[-73.92694,40.7955],[-73.92735,40.79446],[-73.92832,40.7931],[-73.92827,40.79233],[-73.9278,40.792],[-73.92714,40.79193],[-73.92787,40.79095],[-73.92649,40.79102],[-73.92637,40.79166],[-73.92674,40.79193],[-73.92559,40.79182],[-73.92657,40.79186],[-73.92616,40.79172],[-73.9261,40.79073],[-73.92807,40.79082],[-73.92972,40.79137],[-73.93084,40.79099],[-73.9324,40.78972],[-73.93571,40.78568],[-73.93607,40.78422],[-73.93581,40.78371],[-73.93502,40.78301],[-73.93105,40.7824],[-73.9281,40.78092],[-73.92732,40.78109],[-73.92572,40.78218],[-73.92448,40.78232],[-73.92285,40.78356],[-73.92219,40.78551],[-73.91851,40.78943],[-73.91856,40.7897],[-73.91711,40.79047],[-73.91687,40.79036],[-73.91617,40.79101],[-73.91631,40.79112],[-73.91514,40.79201],[-73.91378,40.79384],[-73.9138,40.79451],[-73.91444,40.79567],[-73.91545,40.79706],[-73.91663,40.79786],[-73.92031,40.79938],[-73.92134,40.80085]]],   // Randall's and Wards Islands
  [[[-74.01675,40.69334],[-74.01973,40.69311],[-74.02021,40.69203],[-74.02643,40.68618],[-74.02658,40.68524],[-74.02567,40.68424],[-74.02422,40.68394],[-74.02276,40.68428],[-74.02237,40.68378],[-74.02319,40.683],[-74.02306,40.68292],[-74.02213,40.68377],[-74.02259,40.68436],[-74.02234,40.68448],[-74.02212,40.68435],[-74.02224,40.68452],[-74.02061,40.68524],[-74.02028,40.68481],[-74.02095,40.68438],[-74.0194,40.68509],[-74.02021,40.68483],[-74.02054,40.68527],[-74.01712,40.68684],[-74.01667,40.68631],[-74.01514,40.68644],[-74.01665,40.68642],[-74.01705,40.68688],[-74.01605,40.68734],[-74.01488,40.68725],[-74.01317,40.68815],[-74.01231,40.68928],[-74.01223,40.69046],[-74.01198,40.69061],[-74.0122,40.69103],[-74.01183,40.69106],[-74.01253,40.69115],[-74.0126,40.69133],[-74.01203,40.6915],[-74.01261,40.69136],[-74.01334,40.69201],[-74.01246,40.69221],[-74.0119,40.69209],[-74.01185,40.69252],[-74.0123,40.69257],[-74.0125,40.6923],[-74.01344,40.69212],[-74.01422,40.69282],[-74.01516,40.69302],[-74.01494,40.69314],[-74.01513,40.69324],[-74.01526,40.69304],[-74.01517,40.69326],[-74.01539,40.6933],[-74.0154,40.69307],[-74.01675,40.69334]]],   // Governors Island
  [[[-73.9418,40.76905],[-73.94112,40.76941],[-73.94028,40.77067],[-73.94028,40.7723],[-73.94001,40.77284],[-73.94018,40.77296],[-73.94089,40.77237],[-73.94213,40.77203],[-73.94472,40.76979],[-73.94525,40.76877],[-73.94556,40.7688],[-73.9457,40.76833],[-73.94909,40.76426],[-73.94997,40.76365],[-73.95094,40.76257],[-73.95209,40.76086],[-73.95298,40.75996],[-73.95312,40.76005],[-73.95339,40.7598],[-73.95846,40.75395],[-73.95902,40.7536],[-73.96154,40.74972],[-73.96133,40.7496],[-73.96091,40.7498],[-73.95791,40.75211],[-73.95322,40.75643],[-73.95254,40.7571],[-73.95178,40.7584],[-73.94943,40.76055],[-73.94286,40.7683],[-73.9418,40.76905]]],   // Roosevelt Island
  [[[-73.90665,40.87575],[-73.90704,40.8769],[-73.9095,40.87878],[-73.91033,40.87904],[-73.91149,40.87902],[-73.91206,40.87812],[-73.91485,40.87667],[-73.91579,40.87572],[-73.91092,40.87415],[-73.90972,40.8732],[-73.90893,40.87216],[-73.90846,40.87262],[-73.90774,40.87285],[-73.90665,40.87575]]],   // Marble Hill
  [[[-74.03995,40.70089],[-74.0408,40.70027],[-74.0411,40.70049],[-74.04297,40.699],[-74.0427,40.6988],[-74.04367,40.69802],[-74.04166,40.69645],[-74.03991,40.6977],[-74.04175,40.69915],[-74.04124,40.69954],[-74.03934,40.69812],[-74.039,40.69837],[-74.03823,40.69837],[-74.0381,40.69904],[-74.03771,40.69934],[-74.03995,40.70089]]],   // Ellis Island
  [[[-74.04388,40.69019],[-74.04615,40.69112],[-74.04717,40.69099],[-74.0472,40.69042],[-74.04689,40.69006],[-74.04743,40.6898],[-74.04759,40.68998],[-74.04773,40.68992],[-74.04748,40.68961],[-74.0468,40.68995],[-74.04628,40.68933],[-74.04439,40.68852],[-74.04364,40.68877],[-74.04347,40.68964],[-74.04255,40.68996],[-74.0427,40.69016],[-74.04351,40.68969],[-74.04388,40.69019]]],   // Liberty Island
]};

// Out of focus, the ground is mostly paper: focusPaper() lays it on round the focus, fading in over the
// neighbouring shores; beyond its picture, this covers the rest of the world. The focus is outlined in ink.
function outOfFocus(polys, corners){
  const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  return { type:'FeatureCollection', features:[
    { type:'Feature', properties:{ kind:'out' }, geometry:{ type:'Polygon', coordinates:[world, [...corners, corners[0]]] } },
    { type:'Feature', properties:{ kind:'in' }, geometry:{ type:'MultiPolygon', coordinates:polys } }] };
}

// Paint on the road, in the order it goes down: LINES under the medians, EDGES over them.
const LINES = [
  // lane lines: 3 m dashes, 9 m apart. The rest is solid
  { id:'lane-lines', type:'line', ...PT, filter:kind('lane'),
    paint:{ 'line-color':PAINT, 'line-width':m(0.15), 'line-dasharray':[20, 60], 'line-opacity':near(0.3, 0.6, 0.85, 0.95) } },
  { id:'solid-lines', type:'line', ...PT, filter:kind('solid'),
    paint:{ 'line-color':PAINT, 'line-width':m(0.12), 'line-opacity':near(0.2, 0.45, 0.75, 0.9) } },
  { id:'stop-bars', type:'line', ...PT, filter:kind('stop'),
    paint:{ 'line-color':PAINT, 'line-width':m(0.5), 'line-opacity':near(0.6, 0.85, 0.95, 0.95) } },
  { id:'arrows', type:'fill', ...PT, filter:kind('arrow'), minzoom:17, paint:{ 'fill-color':PAINT, 'fill-opacity':near(0, 0.7, 0.9, 0.95) } },
  { id:'bus-only', type:'line', ...PT, filter:kind('text'), minzoom:17,
    paint:{ 'line-color':PAINT, 'line-width':m(0.15), 'line-opacity':near(0, 0.5, 0.85, 0.95) } },
  { id:'centre-lines', type:'line', ...PT, filter:kind('centre'),
    paint:{ 'line-color':'#dcb24a', 'line-width':m(0.13), 'line-gap-width':m(0.17), 'line-opacity':near(0.45, 0.7, 0.9, 1) } },
];
const EDGES = [
  { id:'painted-median-edges', type:'line', ...ST, filter:kind('hatch'),
    paint:{ 'line-color':PAINT, 'line-width':m(0.15), 'line-offset':m(0.1) } },
  // continental crosswalks: 0.6 m bars, 0.6 m apart, across a 4 m wide crossing; ladders add the side lines
  { id:'crosswalks', type:'line', ...ST, filter:['all', kind('zebra'), ['!=',['get','m'],'lines']],
    paint:{ 'line-color':PAINT, 'line-width':m(4), 'line-dasharray':[0.15, 0.15] } },
  { id:'crosswalk-sides', type:'line', ...ST, filter:['all', kind('zebra'), ['!=',['get','m'],'zebra']],
    paint:{ 'line-color':PAINT, 'line-width':m(0.3), 'line-gap-width':m(4) } },
];
/* After dark: the pool of light under every street lamp (roads.js), as map tiles drawn here when they're first asked for.
   Each falls off as a lamp's light on flat ground does, with its height over its distance. */
const POOL = 45, SPRITE = 128;                          // metres out to where a pool has faded away, and the drawing of one
let pool = null;
async function poolTile(z, x, y){
  const all = lamps(await roads());
  if(!pool){
    pool = new OffscreenCanvas(SPRITE, SPRITE);
    const g = pool.getContext('2d'), img = g.createImageData(SPRITE, SPRITE);
    for(let i = 0; i < SPRITE * SPRITE; i++){
      const d = Math.hypot(i % SPRITE - SPRITE / 2 + 0.5, Math.floor(i / SPRITE) - SPRITE / 2 + 0.5) / (SPRITE / 2);
      img.data.set([255, 188, 112, 255 * 0.48 * (1 + (d * POOL / LAMP.height) ** 2) ** -1.5 * Math.max(0, 1 - d ** 4)], i * 4);
    }
    g.putImageData(img, 0, 0);
  }
  const N = 512, { ox, oy, s } = sceneOf(ORIGIN), k = N * 2 ** z, r = POOL * s * k, g = new OffscreenCanvas(N, N).getContext('2d');
  g.globalCompositeOperation = 'lighter';               // where pools overlap, their light adds up
  for(let i = 0; i < all.length; i += 4){
    const px = (ox + all[i] * s) * k - x * N, py = (oy - all[i + 1] * s) * k - y * N;
    if(px < -r || py < -r || px > N + r || py > N + r) continue;
    for(let power = all[i + 3]; power > 0.05; power -= 1){ g.globalAlpha = Math.min(power, 1); g.drawImage(pool, px - r, py - r, 2 * r, 2 * r); }
  }
  return createImageBitmap(g.canvas);                    // not transferToImageBitmap: Safari doesn't premultiply that, and every pool's faint edge comes out at full strength
}
// The lamps' light lies over the paint and hides it, so it's drawn once more on top: see light()
const WORN = 0.45, LIT = [...LINES, ...EDGES].map(l => ({ ...l, id:l.id + '-lit', layout:{ ...l.layout, visibility:'none' } }));

/* view: MapLibre camera options; hash: keep the view in the URL; the rest goes to cityLayer
   (onStatus, onFrame, focus: e.g. MANHATTAN, to draw only that area in full). Returns the map. */
// Phones and tablets get a smaller drawing budget: iOS ends a tab that holds too much graphics memory,
// and a 3x screen at full resolution with 4x antialiasing is ~100 MB for the map's canvas alone.
const COARSE = matchMedia('(pointer: coarse)').matches;
const ORIGIN = [-73.965, 40.782];                       // Central Park; the scene is measured from here

export function cityMap(container, { view, hash = false, ...layer } = {}){
  const focus = layer.focus && focusPolygons(layer.focus), faded = layer.focus && focusPaper(layer.focus, ORIGIN);
  maplibregl.addProtocol('terrain', async ({ url }, { signal }) => {
    const t = await terrain(...url.match(/\d+/g).map(Number), signal);
    if(!t) throw new Error('no elevation tile ' + url);
    return { data:await createImageBitmap(new ImageData(t.data, t.width, t.height)) };
  });
  maplibregl.addProtocol('lamps', async ({ url }) => ({ data:await poolTile(...url.match(/\d+/g).map(Number)) }));
  const weathered = SIMS.flatMap(s => s.ground?.layers || []);           // [the layer it goes before, layer]
  const map = new maplibregl.Map({
    container, ...view, hash, fadeDuration:0,           // no labels to fade, and it would redraw for 0.3 s after every frame of traffic
    maxPitch:80, canvasContextAttributes:{ antialias:!COARSE },
    pixelRatio:Math.min(devicePixelRatio, COARSE ? 2 : 3),
    attributionControl:{ compact:true, customAttribution:'NYC Open Data: DoITT 3D Building Model, LPC, PLUTO, NYC Parks Forestry and Monuments | <a href="https://open-meteo.com/" target="_blank">Weather data by Open-Meteo.com</a>' },
    style:{
      version:8,
      transition:{ duration:0 },   // the ground is drawn once per change, over the terrain: a fading colour would stick partway
      sources:{
        omt:{ type:'vector', url:'https://tiles.openfreemap.org/planet' },
        dem:{ type:'raster-dem', encoding:'terrarium', tileSize:256, maxzoom:15,
              tiles:['terrain://{z}/{x}/{y}'],
              attribution:'Elevation: USGS 3DEP via AWS Terrain Tiles' },
        lamps:{ type:'raster', tileSize:512, minzoom:13, maxzoom:16, tiles:['lamps://{z}/{x}/{y}'], bounds:[-74.03, 40.69, -73.89, 40.885] },
        // roadbeds, sidewalks, medians and crosswalks (streets/, built by scripts/streets.py)
        streets:{ type:'vector', minzoom:13, maxzoom:16, bounds:[-74.03, 40.69, -73.89, 40.885],
                  tiles:[new URL('streets/', location.href).href + '{z}/{x}/{y}.pbf'],   // braces added after URL(), so they stay unencoded
                  attribution:'Streets: NYC Planimetric Database, OpenStreetMap, NYC DOT, MTA' },
        ...(focus && { focus:{ type:'geojson', data:outOfFocus(focus, faded.coordinates) }, faded:{ type:'image', ...faded },
                     'faded-night':{ type:'image', ...focusPaper(layer.focus, ORIGIN, [86, 97, 138]) } })
      },
      // ponytail: ~3–10 m DEM; swap for the NYC 2017 1-ft LiDAR DEM (pre-tiled to terrarium PMTiles) for rock outcrops
      terrain:{ source:'dem', exaggeration:1 },
      layers:[
        // land that is neither street nor park: back yards, lots and whatever lies under the buildings
        { id:'bg', type:'background', paint:{ 'background-pattern':'yard' } },
        { id:'park', type:'fill', source:'omt', 'source-layer':'landcover',
          filter:['in',['get','class'],['literal',['grass','wood','wetland']]],
          paint:{ 'fill-pattern':['match',['get','class'], 'wood','wood', 'grass'] } },
        // hillshade under the water, so the riverbed's relief doesn't show through it
        { id:'shade', type:'hillshade', source:'dem',
          paint:{ 'hillshade-shadow-color':'#4f4d78', 'hillshade-highlight-color':'#fffaf0',   // shade as a cool glaze
                  'hillshade-accent-color':'#6f6a58', 'hillshade-exaggeration':0.3,
                  'hillshade-illumination-anchor':'map' } },
        { id:'water', type:'fill', source:'omt', 'source-layer':'water', paint:{ 'fill-pattern':'water' } },
        // inked shorelines and park edges
        { id:'water-edge', type:'line', source:'omt', 'source-layer':'water',
          paint:{ 'line-color':'#2f3f4f', 'line-width':hair(1.2), 'line-opacity':0.75 } },
        { id:'park-edge', type:'line', source:'omt', 'source-layer':'landcover',
          filter:['in',['get','class'],['literal',['grass','wood']]],
          paint:{ 'line-color':'#3f4a2a', 'line-width':hair(0.9), 'line-opacity':0.5 } },
        // beyond the surveyed area, OSM centre lines at typical NYC roadbed widths
        { id:'roads', type:'line', source:'omt', 'source-layer':'transportation',
          filter:['all', ['==',['geometry-type'],'LineString'], ['!=',['get','brunnel'],'tunnel'], ['!=',['get','class'],'path'], ['!',['within',{ type:'Polygon', coordinates:[AREA] }]],
                  ['!',['all', ['==',['get','brunnel'],'bridge'], ['within',{ type:'Polygon', coordinates:[GWB] }]]]],   // landmarks/ draws its deck
          layout:{ 'line-cap':'round', 'line-join':'round' },
          paint:{ 'line-color':'#b1aaa4', 'line-width':m(ROAD_WIDTH) } },
        // park paths from OSM, under the surveyed ones so those win where both exist
        { id:'paths', type:'line', source:'omt', 'source-layer':'transportation',
          filter:['all', ['==',['get','class'],'path'], ['!=',['get','brunnel'],'tunnel'],
                  ['!',['all', ['==',['get','brunnel'],'bridge'], ['within',{ type:'Polygon', coordinates:[EAST_RIVER] }]]]],
          layout:{ 'line-cap':'round', 'line-join':'round' },
          paint:{ 'line-color':['match',['get','surface'], 'unpaved','#d6c39c', '#d0c6b1'],
                  'line-width':m(['match',['get','subclass'], 'bridleway',3.5, 'steps',2.5, 2.2]) } },
        { id:'lots', type:'fill', ...ST, filter:kind('lot'), paint:{ 'fill-pattern':'lot' } },
        { id:'plazas', type:'fill', ...ST, filter:kind('plaza'), paint:{ 'fill-pattern':'pavers' } },
        { id:'sidewalks', type:'fill', ...ST, filter:kind('walk'), paint:{ 'fill-pattern':'concrete' } },
        { id:'park-paths', type:'fill', ...ST, filter:kind('path'), paint:{ 'fill-pattern':'park-asphalt' } },
        { id:'roadbeds', type:'fill', ...ST, filter:kind('road'), paint:{ 'fill-pattern':'asphalt' } },
        // the asphalt's age: a darker band down each lane where cars drip and stop, dug up and patched, manholes and grates
        { id:'wear', type:'line', ...PT, filter:kind('wear'),
          paint:{ 'line-color':'#4f4550', 'line-opacity':near(0.05, 0.09, 0.11, 0.11), 'line-width':m(1.5), 'line-blur':m(1) } },
        { id:'patches', type:'fill', ...PT, filter:kind('patch'),
          paint:{ 'fill-color':['match',['get','m'], 'dark','#6d6468', '#d8d0c6'], 'fill-opacity':near(0.12, 0.24, 0.3, 0.3) } },
        { id:'patch-seams', type:'line', ...PT, filter:kind('patch'), minzoom:17,
          paint:{ 'line-color':INK, 'line-width':m(0.07), 'line-opacity':near(0, 0.2, 0.35, 0.45) } },
        { id:'bus-lanes', type:'fill', ...PT, filter:kind('bus'), paint:{ 'fill-pattern':'bus-lane' } },
        { id:'bike-lanes', type:'fill', ...PT, filter:kind('bike'), paint:{ 'fill-pattern':'bike-lane' } },
        { id:'grates', type:'line', ...PT, filter:kind('grate'), minzoom:17,
          paint:{ 'line-color':INK, 'line-width':m(0.6), 'line-opacity':near(0, 0.3, 0.5, 0.6) } },
        { id:'covers', type:'line', ...PT, filter:kind('cover'), minzoom:17, layout:{ 'line-cap':'round' },
          paint:{ 'line-color':'#5d5254', 'line-width':m(0.75), 'line-opacity':near(0, 0.4, 0.6, 0.7) } },
        // the roadbed's wash pooling darker along its edge, and the curb inked over it
        { id:'gutters', type:'line', ...ST, filter:kind('road'),
          paint:{ 'line-color':'#6e5f5a', 'line-opacity':0.22, 'line-width':m(1.2), 'line-offset':m(0.6), 'line-blur':m(0.6) } },
        { id:'curbs', type:'line', ...ST, filter:kind('road'),
          paint:{ 'line-color':INK, 'line-width':hair(1.1), 'line-opacity':['interpolate',['linear'],['zoom'], 13,0.25, 16,0.7] } },
        ...LINES,
        { id:'painted-medians', type:'fill', ...ST, filter:kind('hatch'), paint:{ 'fill-pattern':'hatch' } },
        { id:'islands', type:'fill', ...ST, filter:kind('island'), paint:{ 'fill-pattern':'concrete' } },
        { id:'verges', type:'fill', ...ST, filter:kind('verge'), paint:{ 'fill-pattern':'grass' } },
        ...EDGES,
        ...(focus ? [
          { id:'focus-fade', type:'fill', source:'focus', filter:['==',['get','kind'],'out'],
            paint:{ 'fill-color':'#f3ede1', 'fill-opacity':0.85 } },
          { id:'focus-paper', type:'raster', source:'faded', paint:{ 'raster-fade-duration':0 } }] : []),
        // The hour: a glaze over all of the ground, then the street lamps shining above it (see light()): a pool under
        // each, or beyond the surveyed area, a glow along the street.
        { id:'dusk', type:'background', paint:{ 'background-color':'#000', 'background-opacity':0 } },
        { id:'lamplight', type:'line', source:'omt', 'source-layer':'transportation', minzoom:12,
          filter:['all', ['!',['has','brunnel']], ['in',['get','class'],['literal',[...AVENUES, 'minor']]], ['!',['within',{ type:'Polygon', coordinates:[AREA] }]]],
          layout:{ 'line-cap':'round', 'line-join':'round' },
          paint:{ 'line-color':'#ffcc8a', 'line-opacity':0, 'line-width':m(['*',ROAD_WIDTH,1.8]), 'line-blur':m(['*',ROAD_WIDTH,1.2]) } },
        // the river goes darker than the streets, and Central Park's paths have a lamp every 35 m
        { id:'night-water', type:'fill', source:'omt', 'source-layer':'water', paint:{ 'fill-color':'#070b1c', 'fill-opacity':0 } },
        ...[['park-glow', { 'line-width':m(18), 'line-blur':m(17) }], ['park-lamps', { 'line-width':m(2.2), 'line-dasharray':[0, 16] }]].map(([id, paint]) => ({
          id, type:'line', source:'omt', 'source-layer':'transportation', minzoom:13, filter:['all', ['==',['get','class'],'path'], ['within',{ type:'Polygon', coordinates:[PARK] }]],
          layout:{ 'line-cap':'round' }, paint:{ 'line-color':'#ffcb85', 'line-opacity':0, ...paint } })),
        { id:'pools', type:'raster', source:'lamps', layout:{ visibility:'none' }, paint:{ 'raster-fade-duration':0 } },
        ...LIT,
        ...(focus ? [                                     // out of focus, the lamps go under night-coloured paper
          { id:'night-fade', type:'fill', source:'focus', filter:['==',['get','kind'],'out'], paint:{ 'fill-color':'#56618a', 'fill-opacity':0 } },
          { id:'night-paper', type:'raster', source:'faded-night', paint:{ 'raster-fade-duration':0, 'raster-opacity':0 } },
          { id:'focus-edge', type:'line', source:'focus', filter:['==',['get','kind'],'in'], layout:{ 'line-join':'round' },
            paint:{ 'line-color':INK, 'line-width':hair(2), 'line-opacity':0.85 } }] : [])
      ].flatMap(l => [...weathered.filter(([before]) => before === l.id).map(([, l]) => l), l])
    }
  });
  // before any tile is drawn; a background layer never fires styleimagemissing, so lazy loading isn't an option
  map.once('style.load', () => { for(const id in MATERIALS) map.addImage(id, MATERIALS[id](), { pixelRatio:2 }); });
  // No further out than the buildings go. They're drawn within FAR metres of the view's centre, and at the tilt the city
  // is mostly seen at (48°) the window's far corners are 1.2 of its heights past the centre and 0.85 of its widths to the
  // side. At most 15, so a huge screen can still open on the usual view.
  const limit = () => { const { clientWidth:w, clientHeight:h } = map.getContainer(); map.setMinZoom(Math.min(15, Math.log2(59270 * Math.hypot(1.2 * h, 0.85 * w) / FAR))); };
  limit();
  map.on('resize', limit);
  map.getCanvasContainer().appendChild(paper());          // under markers added later
  // The visitor's own time of day and New York's weather, kept up with as they pass. The sky is a pale wash fading into the haze.
  let city = null;
  const css = c => `rgb(${c.map(v => Math.round(v * 255))})`;
  const light = () => {
    const w = weather(), d = dim(daylight(), w), ground = d.tint.map(t => t * (1 - 0.25 * d.lamps ** 3)), low = Math.min(...ground), glaze = 1 - low;   // after dark, darker than the walls, for the lamps to light
    map.setSky({ 'sky-color':css(d.sky), 'horizon-color':css(d.horizon), 'fog-color':css(d.horizon),
                 'sky-horizon-blend':0.6, 'horizon-fog-blend':1, 'fog-ground-blend':0.55 });
    map.getContainer().style.background = css(d.horizon);         // haze where the land runs out, short of the horizon
    map.setPaintProperty('shade', 'hillshade-illumination-direction', d.azimuth);
    // the hour's tint as a see-through colour that does to the ground's average what multiplying by it would
    map.setPaintProperty('dusk', 'background-color', css(ground.map((t, i) => glaze && [0.8, 0.79, 0.7][i] * (t - low) / glaze)));
    map.setPaintProperty('dusk', 'background-opacity', glaze);
    const lamps = d.lamps ** 3 * (0.4 + 0.6 * d.awake);           // busiest while people are out, never quite off
    map.setPaintProperty('lamplight', 'line-opacity', 0.4 * lamps);
    map.setLayoutProperty('pools', 'visibility', lamps > 0.02 ? 'visible' : 'none');
    map.setPaintProperty('pools', 'raster-opacity', lamps);
    map.setPaintProperty('park-lamps', 'line-opacity', 0.85 * lamps);
    map.setPaintProperty('park-glow', 'line-opacity', 0.3 * lamps);
    map.setPaintProperty('night-water', 'fill-opacity', 0.55 * lamps);
    for(const { id, type, paint } of LIT){
      const o = type + '-opacity', full = paint[o] ?? 1;
      map.setLayoutProperty(id, 'visibility', lamps > 0.02 ? 'visible' : 'none');
      map.setPaintProperty(id, o, full === 1 ? lamps * WORN : full.map((v, i) => i > 1 && i % 2 === 0 ? v * lamps * WORN : v));   // the values of a step, not its stops
    }
    if(focus){ map.setPaintProperty('night-fade', 'fill-opacity', 0.85 * lamps); map.setPaintProperty('night-paper', 'raster-opacity', lamps); }
    for(const s of SIMS) s.ground?.set?.(map, w, d);
    city?.light(d, w);
  };
  map.once('style.load', () => { const keep = () => { light(); refresh().then(fresh => fresh && light()); }; keep(); setInterval(keep, 60e3); map.relight = light; });   // relight: for when the clock is wound
  map.on('load', () => { city = cityLayer({ origin:ORIGIN, ...layer }); map.addLayer(city); light(); });
  // If the browser takes the graphics context back (iOS does, under memory pressure or in the background),
  // the city's GPU state is gone with it: start again rather than limp on with a broken map.
  map.on('webglcontextrestored', () => location.reload());
  return map;
}
