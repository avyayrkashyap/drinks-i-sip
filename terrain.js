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

// -> ImageBitmap, or null if there's no such tile
export async function terrain(z, x, y, signal){
  const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`, { signal });
  if(!r.ok) return null;
  const [img, { origin:[ox, oy], path }] = await Promise.all([r.blob().then(b => createImageBitmap(b)), river]);
  const [wet, out] = [0, 0].map(() => new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently:true })), k = 2 ** (z - 15);
  wet.setTransform(k, 0, 0, k, (ox * k - x) * 256, (oy * k - y) * 256);
  wet.fill(path, 'evenodd');
  out.drawImage(img, 0, 0);
  // Each pixel is all river (red 128: 0 m) or none: a soft edge would blend a height's bytes separately, into a spike.
  const mask = wet.getImageData(0, 0, 256, 256), px = new Uint32Array(mask.data.buffer), high = out.getImageData(0, 0, 256, 256).data;
  for(let i = 0; i < px.length; i++) px[i] = px[i] >>> 31 || high[4 * i] < 128 ? 0xff000080 : 0;
  wet.putImageData(mask, 0, 0);
  out.drawImage(wet.canvas, 0, 0);
  return out.canvas.transferToImageBitmap();
}
