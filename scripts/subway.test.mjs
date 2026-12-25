// node scripts/subway.test.mjs: subway.json's heights and grades, and that no train ever runs into the next.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
// subway.js draws with three, which only the page has; what's tested here doesn't need it
register('data:text/javascript,' + encodeURIComponent(`export const resolve = (s, c, next) => s === 'three' ? { url:'data:text/javascript,', shortCircuit:true } : next(s, c);`));
const { decode, frontAt, HEADWAY } = await import('../subway.js');

const lines = decode(JSON.parse(readFileSync(new URL('../subway.json', import.meta.url))));
const named = n => lines.find(s => s.name === n);
for(const s of lines){
  const mouths = [...s.kind].filter((k, i) => k === 'C' && (s.kind[i - 1] === 'T' || s.kind[i + 1] === 'T')).length;
  assert(mouths >= 1, `${s.name}: comes out of the ground somewhere`);
  for(let i = 0; i < s.n; i++){
    const h = s.z[i] - s.g[i], k = s.kind[i], where = `${s.name} ${i * s.step} m`;
    if(k === 'T') assert(h < -4, `${where}: a tunnel ${h} m under the street`);           // a car is 3.6 m high
    if(k === 'V') assert(h > 3.5 && h < 20, `${where}: ${h} m up`);
    if(k === 'D') assert(h > 0.2 && h < 2.7, `${where}: ${h} m over the bridge's deck`);
    // the bridges' own decks are steeper than any other track, and it hardly matters in a tunnel (heights are to 0.1 m)
    if(i) assert(Math.abs(s.z[i] - s.z[i - 1]) / s.step < (/[BDHT]/.test(k + s.kind[i - 1]) ? 0.09 : 0.045) + 0.011, `${where}: rises ${s.z[i] - s.z[i - 1]} m in ${s.step}`);
  }
  assert.equal(s.runs.length, 2);
  for(const r of s.runs){
    for(let i = 1; i < r.cum.length; i++) assert(r.cum[i] - r.cum[i - 1] > 4 && r.cum[i] - r.cum[i - 1] < 17, `${s.name}: the track doubles back at ${i}`);
    // the front of the next train against the back of this one, all the way through
    const T = r.times.length / 4 + r.long / r.times.top;
    let gap = Infinity;
    for(let t = HEADWAY; t < T; t += 0.5) gap = Math.min(gap, frontAt(r.times, r.L, t) - r.long - frontAt(r.times, r.L, t - HEADWAY));
    assert(gap > 20, `${s.name}: trains ${gap} m apart`);
    for(let t = 1; t < T; t++){ const v = frontAt(r.times, r.L, t) - frontAt(r.times, r.L, t - 1); assert(v >= 0 && v < r.times.top + 0.1, `${s.name}: ${v} m/s`); }
  }
}
// the street drops away under the viaduct at 125th, and the tracks don't
const mv = named('Manhattan Valley'), at125 = Math.round(mv.stations[0][1] / mv.step);
assert(mv.z[at125] - mv.g[at125] > 12);
const open = [...mv.kind].flatMap((k, i) => k === 'V' ? [mv.z[i]] : []);
assert(Math.max(...open) - Math.min(...open) < 1.5);
console.log('subway: ok');
