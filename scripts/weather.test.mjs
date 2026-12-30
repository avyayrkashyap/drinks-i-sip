// node scripts/weather.test.mjs: Open-Meteo's hourly table read at a moment: totals belong to the hour before, and what falls stays a while.
import assert from 'node:assert';
import { read, weather } from '../weather.js';

const T0 = 1798574400, n = 12, at = h => new Date((T0 + h * 3600) * 1000), row = (o = {}) => Array.from({ length:n }, (_, i) => o[i] ?? 0);
const table = o => ({ time:row().map((_, i) => T0 + i * 3600), ...Object.fromEntries(['temperature_2m', 'rain', 'showers', 'snowfall', 'snow_depth', 'weather_code', 'cloud_cover', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'].map(k => [k, row()])), ...o });

const wet = table({ rain:row({ 5:4 }), cloud_cover:row({ 5:100 }) });       // 4 mm between 4:00 and 5:00
assert(read(wet, at(4.5)).rain > 0.7 && read(wet, at(4.5)).wet === 1, 'raining in the hour its total ends');
assert(read(wet, at(3)).rain === 0 && read(wet, at(3)).wet === 0, 'dry before it');
assert(read(wet, at(6)).rain === 0 && read(wet, at(6)).wet > 0.3 && read(wet, at(9)).wet === 0, 'the streets dry in a few hours');
assert(read(wet, at(5)).cloud === 1 && read(wet, at(5.5)).cloud === 0.5, 'cloud between the hours');

const white = table({ snowfall:row({ 5:1, 6:1 }), snow_depth:row({ 7:0.02, 8:0.02 }), temperature_2m:row().map(() => -2) });
assert(read(white, at(5)).snow > 0.5 && read(white, at(5)).lying > 0.1 && read(white, at(5)).rain === 0, 'snow settles as it falls');
assert(read(white, at(8)).snow === 0 && read(white, at(8)).lying > 0.5, 'and lies once it has stopped');
assert(read(white, at(8)).wet === 0 && read(table({ ...white, temperature_2m:row().map(() => 3) }), at(8)).wet > 0, 'wet only in a thaw');

const [e, north] = read(table({ wind_speed_10m:row().map(() => 10), wind_direction_10m:row().map(() => 270) }), at(3)).wind;
assert(Math.abs(e - 10) < 1e-6 && Math.abs(north) < 1e-6, 'a west wind blows east');
assert.equal(read(table({ weather_code:row({ 4:95 }) }), at(4.2)).thunder, 1);
for(const h of [-50, 0, 11, 80]) for(const v of Object.values(read(white, at(h))).flat()) assert(Number.isFinite(v), `${h}h: off either end of the table`);
assert.equal(weather().rain, 0);                                             // nothing fetched yet: clear
console.log('weather: ok');
