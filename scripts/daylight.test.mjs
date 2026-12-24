// node scripts/daylight.test.mjs: the sun against published sunrise tables, and the time zone lookup.
import assert from 'node:assert';
import { sunAt, whereabouts, daylight, clock, now } from '../daylight.js';

const near = (a, b, by, what) => assert(Math.abs(a - b) < by, `${what}: ${a}, expected ${b}`);
const NY = [40.71, -74.01];
near(sunAt(new Date('2026-12-24T12:18:00Z'), NY).altitude, -0.83, 0.4, 'New York sunrise, 24 December');   // 7:18 am
near(sunAt(new Date('2026-12-24T21:34:00Z'), NY).altitude, -0.83, 0.4, 'New York sunset, 24 December');    // 4:34 pm
near(sunAt(new Date('2026-06-21T16:58:00Z'), NY).altitude, 90 - 40.71 + 23.44, 0.1, 'New York noon, midsummer');
near(sunAt(new Date('2026-06-21T16:58:00Z'), NY).azimuth, 180, 2, 'due south at noon');
near((sunAt(new Date('2026-12-22T01:53:00Z'), [-33.87, 151.21]).azimuth + 180) % 360, 180, 6, 'Sydney noon: the sun is north');

assert.deepEqual(whereabouts('America/New_York'), [41, -74]);
assert.deepEqual(whereabouts('Asia/Calcutta'), whereabouts('Asia/Kolkata'));
assert.deepEqual(whereabouts('America/Argentina/Buenos_Aires'), [-35, -58]);
assert.deepEqual(whereabouts('UTC', 0), [40.8, -0]);
assert.deepEqual(whereabouts('Etc/GMT+5', 300), [40.8, -75]);

for(let h = 0; h < 24; h += 0.25){                         // every hour gives a whole palette
  const d = daylight(new Date(2026, 11, 24, Math.floor(h), h % 1 * 60));
  for(const v of [d.altitude, d.azimuth, d.strength, d.lamps, d.awake, ...d.sky, ...d.horizon, ...d.tint, ...d.key]) assert(Number.isFinite(v), `${h}h: ${JSON.stringify(d)}`);
  assert(d.strength >= 0 && d.strength <= 1 && d.lamps >= 0 && d.lamps <= 1);
}
const up = h => daylight(new Date(2026, 11, 24, h)).awake;   // the streets are busiest through the evening, and quiet before dawn
assert(up(21) === 1 && up(0) === 1 && up(4) < 0.5 && up(7) === 1);
clock.back = 24 * 60;
near(Date.now() - now(), 864e5, 1000, 'wound back a day');
console.log('daylight: ok');
