/* The weather in the city: New York's own, whoever is looking. One request to Open-Meteo (no key; its data is CC BY 4.0)
   for Central Park, so nothing about the visitor goes with it. It brings the last day's hours too: winding the clock back
   (daylight.js) winds the weather back with it. ?weather=snow on the page's address shows another: see SHOW.
   What each kind of weather looks like is in weather/. */
import { now } from './daylight.js';

const FROM = 'https://api.open-meteo.com/v1/forecast?latitude=40.78&longitude=-73.97&timeformat=unixtime&wind_speed_unit=ms&past_hours=28&forecast_hours=24'
  + '&hourly=temperature_2m,rain,showers,snowfall,snow_depth,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m';

/* rain, snow: how hard it's falling; lying: how far snow covers the ground; wet: how wet the streets are; cloud: how much of
   the sky; thunder: 0 or 1. All 0-1. wind: metres a second [east, north], the way it's blowing to; gust: its gusts, m/s. */
const CALM = { rain:0, snow:0, lying:0, wet:0, cloud:0, thunder:0, wind:[1.5, -1], gust:3 };
const SHOW = {
  clear:{},
  clouds:{ cloud:0.5, wind:[5, -2], gust:8 },
  overcast:{ cloud:1, wind:[3, -1], gust:5 },
  rain:{ rain:0.55, wet:1, cloud:0.9, wind:[3, -1.5], gust:7 },
  storm:{ rain:1, wet:1, cloud:1, thunder:1, wind:[8, -4], gust:18 },
  snow:{ snow:0.6, lying:0.85, cloud:0.95, wind:[2, -1.5], gust:5 },
  wind:{ cloud:0.3, wind:[12, -5], gust:22 } };

const clamp = x => Math.min(1, Math.max(0, x)), soft = (x, k) => 1 - Math.exp(-x / k);

// The weather at a moment, from Open-Meteo's hourly table (its `hourly`). Falls are totals for the hour that ends at each row's time.
export function read(h, date){
  const n = h.time.length, t = Math.min(n - 1, Math.max(0, (date / 1000 - h.time[0]) / 3600));      // in rows
  const mix = (f, t) => { t = Math.min(n - 1, Math.max(0, t)); const i = Math.min(n - 2, Math.floor(t)); return f(i) + (f(i + 1) - f(i)) * (t - i); };
  const v = k => i => h[k][i] ?? 0, wet = i => v('rain')(i) + v('showers')(i), rate = f => mix(f, t + 0.5);
  const rain = rate(wet), snow = rate(v('snowfall')), temp = mix(v('temperature_2m'), t), at = Math.round(t), blow = trig => mix(i => -v('wind_speed_10m')(i) * trig(v('wind_direction_10m')(i) * Math.PI / 180), t);
  let fresh = 0, dry = 9;                                  // cm of snow in the last few hours, which the model's depth is slow to count; hours since it rained
  for(let i = Math.max(0, Math.floor(t) - 3); i <= t; i++){ fresh += v('snowfall')(i); if(wet(i) > 0.05) dry = t - i; }
  const depth = Math.max(mix(v('snow_depth'), t) * 100, fresh * 0.5);
  return { rain:rain > 0.05 ? Math.max(0.15, soft(rain, 3)) : 0, snow:snow > 0.02 ? Math.max(0.15, soft(snow, 1)) : 0, lying:depth > 0.1 ? soft(depth, 2.5) : 0,
           wet:clamp(Math.max(rain > 0.05 ? 1 : 1 - dry / 2.5, temp > 0.5 && depth > 0.1 ? 0.6 : 0)),       // it takes a couple of hours to dry, and a thaw keeps it wet
           cloud:clamp(mix(v('cloud_cover'), t) / 100), thunder:+(v('weather_code')(at) >= 95), wind:[blow(Math.sin), blow(Math.cos)], gust:mix(v('wind_gusts_10m'), t) };
}

let table = null, asked = 0;
// Ask for the weather, no more than every quarter of an hour; true if there's some new. Without it the sky stays clear.
export async function refresh(){
  if(Date.now() - asked < 15 * 60e3 || globalThis.document?.hidden) return false;
  asked = Date.now();
  try{
    const r = await fetch(FROM), j = await r.json();
    if(!j.hourly?.time?.length) throw new Error(j.reason || r.status);
    table = j.hourly;
    return true;
  }catch(err){ console.warn('no weather', err); return false; }
}

export function weather(date = now()){
  const show = SHOW[new URLSearchParams(globalThis.location?.search).get('weather')];
  return show ? { ...CALM, ...show } : table ? read(table, date) : { ...CALM };
}
