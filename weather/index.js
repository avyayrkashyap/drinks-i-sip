/* What the weather looks like, one module to a kind. None of it may hide the city: no fog, no cloud in the way, and what falls
   is fine and sparse. Each module may export any of these, and everything it draws scales with weather.js's numbers, down to
   costing nothing when there's none of it:
     uniforms          shared by every shader below, {uName:{value}}; set them in set()
     wash              GLSL for everything the city is washed with (wash() in city.js): head, declared before it, and
                       surface, light, colour, glow, each run in a scope of its own at that point in it
     shade             the same for the ground's cast shadows (`shade` in city.js): head, and dark, which may change wDark (0-1) at vFocusXY
     tree              for the leaf cards' vertices: head, and sway, which may move mvPosition (scene metres) and tint vColor
     images            name -> surface => ImageData: patterns for the ground
     ground            { layers:[[id to go before, a MapLibre layer]], set(map, w, d) }
     dim(d, w)         daylight's palette under this weather
     default kit => ({ set(w, d), frame(v), veil(v) })
                       set: the weather or the hour has changed; true if there's now something for its veil to draw. frame: before
                       each draw of the city, true while it has something moving there, or how many ms can pass till the next. veil: draw what's in the air (see veil.js) */
import * as clouds from './clouds.js';
import * as rain from './rain.js';
import * as snow from './snow.js';
import * as wind from './wind.js';
import * as lightning from './lightning.js';

export const SIMS = [clouds, rain, snow, wind, lightning];   // in the order their shaders run: snow lies over the wet
export const uniforms = Object.assign({}, ...SIMS.map(s => s.uniforms));
export const glsl = (part, at) => SIMS.map(s => s[part]?.[at]).filter(Boolean).map(c => at === 'head' ? c : `{ ${c} }`).join('\n');
export const dim = (d, w) => SIMS.reduce((d, s) => s.dim?.(d, w) ?? d, d);
