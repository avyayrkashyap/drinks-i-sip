// node scripts/terrain.test.mjs: unpng() gives back a PNG's exact bytes, whichever of the five row filters it used
import assert from 'node:assert';
import { deflateSync } from 'node:zlib';
globalThis.Path2D = class {};
const { unpng } = await import('../terrain.js');
const w = 9, h = 10, chunk = (type, d) => { const c = Buffer.alloc(12 + d.length); c.writeUInt32BE(d.length); c.write(type, 4); d.copy(c, 8); return c; };
for(const n of [3, 4]){
  const px = Uint8Array.from({ length:w * h * n }, (_, i) => (i * 7919 >> 3) ^ i), rows = [];
  for(let y = 0; y < h; y++){
    rows.push(y % 5);
    for(let x = 0; x < w * n; x++){
      const i = y * w * n + x, a = x < n ? 0 : px[i - n], b = y ? px[i - w * n] : 0, c = x < n || !y ? 0 : px[i - w * n - n], p = a + b - c;
      const paeth = [a, b, c].reduce((m, v) => Math.abs(p - v) < Math.abs(p - m) ? v : m);
      rows.push(px[i] - [0, a, b, (a + b) >> 1, paeth][y % 5] & 255);
    }
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = n === 4 ? 6 : 2;
  const z = deflateSync(Buffer.from(rows)), png = Buffer.concat([Buffer.alloc(8), chunk('IHDR', head), chunk('IDAT', z.subarray(0, 40)), chunk('IDAT', z.subarray(40)), chunk('IEND', Buffer.alloc(0))]);
  const got = await unpng(new Uint8Array(png).buffer);
  assert.deepEqual([got.width, got.height], [w, h]);
  for(let i = 0; i < w * h; i++) for(let k = 0; k < 4; k++) assert.equal(got.data[4 * i + k], k < n ? px[i * n + k] : 255, `${n} channels, pixel ${i}`);
}
console.log('terrain: ok');
