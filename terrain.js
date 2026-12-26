/* Elevation tiles (AWS Terrarium: metres = red * 256 + green + blue / 256 - 32768) with the tidal rivers laid flat
   at sea level. In the water the source has mounds up to 94 m high and pits thousands of metres deep, so the
   shoreline in river.json (scripts/river.py) is filled in over it, and so is whatever is left below sea level, as
   some pits run on past the shore and no land here is that low. city-map.js drapes the ground over these tiles
   and city-worker.js stands the buildings and trees on them. */
const river = fetch(new URL('./river.json', import.meta.url)).then(r => r.json()).then(({ origin, rings }) => {
  const path = new Path2D();
  for(const r of rings){
    for(let i = 0; i < r.length; i += 2) path[i ? 'lineTo' : 'moveTo'](r[i], r[i + 1]);
    path.closePath();
  }
  return { origin, path };
}).catch(() => ({ origin:[0, 0], path:new Path2D() }));      // without it, the heights as they come

/* An 8-bit RGB or RGBA PNG's pixels, straight from the file. Not by way of a canvas: private tabs in Safari nudge every pixel
   a canvas is asked for, against fingerprinting, and one step of red is 256 m of hill. */
export async function unpng(buf){
  const at = new DataView(buf), b = new Uint8Array(buf), w = at.getUint32(16), h = at.getUint32(20), n = b[25] === 6 ? 4 : 3, idat = [];
  if(b[24] !== 8 || (b[25] | 4) !== 6 || b[28]) throw new Error('not a PNG this can read');
  for(let i = 8; i < b.length; i += 12 + at.getUint32(i)) if(at.getUint32(i + 4) === 0x49444154) idat.push(b.subarray(i + 8, i + 8 + at.getUint32(i)));
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const W = w * n, px = new Uint8Array(W * h), out = new Uint8ClampedArray(w * h * 4).fill(255);
  for(let y = 0, i = 0, r = 0; y < h; y++) for(let x = 0, f = raw[r++]; x < W; x++, i++){
    const A = x < n ? 0 : px[i - n], B = y ? px[i - W] : 0, C = x < n || !y ? 0 : px[i - W - n], a = Math.abs(B - C), b = Math.abs(A - C), c = Math.abs(A + B - 2 * C);
    px[i] = raw[r++] + (f === 1 ? A : f === 2 ? B : f === 3 ? (A + B) >> 1 : f === 4 ? (a <= b && a <= c ? A : b <= c ? B : C) : 0);
  }
  for(let i = 0, o = 0; i < px.length; i += n, o += 4) for(let k = 0; k < n; k++) out[o + k] = px[i + k];
  return { width:w, height:h, data:out };
}

// -> { width, height, data } (RGBA), or null if there's no such tile
export async function terrain(z, x, y, signal){
  const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, { signal });
  if(!r.ok) return null;
  const [img, { origin:[ox, oy], path }] = await Promise.all([r.arrayBuffer().then(unpng), river]);
  const wet = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently:true }), k = 2 ** (z - 15);
  wet.setTransform(k, 0, 0, k, (ox * k - x) * 256, (oy * k - y) * 256);
  wet.fill(path, 'evenodd');
  // Each pixel is all river (red 128: 0 m) or none: a soft edge would blend a height's bytes separately, into a spike.
  const mask = wet.getImageData(0, 0, 256, 256).data, px = new Uint32Array(img.data.buffer);
  for(let i = 0; i < px.length; i++) if(mask[4 * i + 3] > 127 || img.data[4 * i] < 128) px[i] = 0xff000080;
  return img;
}
