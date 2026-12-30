# Drinks I Sip

Hot chocolates and other drinks I've had around New York, floating over a
model of the city, on a board and on a shelf. No build step, no dependencies.

| Page | What it is |
| --- | --- |
| `index.html` | The city — a 3D model of Manhattan from open data, with every cup floating over the place it came from. Pick one for its card; hold it and the screen becomes the camera. |
| `board.html` | The board — a split-flap display, a 3D map of the buildings I drank in, and a paper cup wearing each place's sleeve. |
| `nyc.html` | The city model on its own, with the view kept in the URL (not linked; the homepage's Explore City does this in place). |
| `hold.html` | Holding a cup in front of the camera, on its own. |
| `vessels.html` | The cup configurator; it writes `cups.js`. |
| `drawings.html` | The original shelf — one hand-drawn cup per drink, filterable by kind. |

## The city (`index.html`)

The map and the city come from `city-map.js` and `city.js` (shared with
`nyc.html`); the buildings, trees and statues are pre-built tiles in `tiles/`
(`scripts/tiles.py`), streamed a quarter tile at a time and kept only while they're in view or about
to be (`city.js`, `update()`), the streets are in `streets/` (`scripts/streets.py`),
the rivers are laid flat along `river.json` (`terrain.js`, `scripts/river.py`), and
the hand-modelled landmarks and bridges are in `landmarks/`. The page itself is
`home.js`: Manhattan lies across the screen (the Bronx left, the Battery right)
under one evenly spaced row of cups, in the order their places come along the
island. Dragging or scrolling moves the row, it settles on the cup in the middle,
the camera glides to that place at a fixed zoom and tilts down onto it, and a
line drops from the cup to the building. Once it's still, the camera swings round
to that place's best angle, worked out from the tiles: a three-quarter view of its
street front that its neighbours don't hide, turned to keep a bridge in the
frame whenever one is in reach, and zoomed in when a landmark stands close by. Everything beyond Manhattan's
neighbouring shores fades to an underdrawing (`focus: MANHATTAN`): the waterfronts across the rivers and a block or
two in stay drawn, about 1.1 km, and the rest shades off to paper by about 2.5 km. Landmarks can plant trees of
their own (the 9/11 Memorial's oak grove, Little Island's) and the memorial's pools sink below the street through
openings cut with the stencil buffer (see `landmarks/911-memorial.js`). Times Square runs its classic signs
(`landmarks/times-square.js`): Camel's smoke rings, Wrigley's neon fish, Bond's waterfall, Coca-Cola, Cup Noodles'
steaming cup and the old bulb signs, with the zipper and the ball on One Times Square, animating only while the
camera is down among them. Washington Square (`landmarks/washington-square.js`) has the Arch in marble with its
statues, reliefs and inscriptions, the fountain on its axis, the Park House's trellis, the railings round the
lawns and the Hangman's Elm, and Bethesda Fountain (`landmarks/bethesda.js`) its angel, cherubs and falling water. Fifth Avenue has its shops at 57th to 59th Street: Apple's glass cube, Louis Vuitton's
stack of trunks and Tiffany's; their shaders light themselves after dark by adding to `wGlow` (see `WASHED` in
`city.js`). A landmark can stand in for the city's buildings (`hide.bins`) and for its statue
records near it (`hide.statues`, metres). The city keeps the visitor's own time of day (`daylight.js`): their clock and
their time zone's city, which the browser gives without asking, say where the sun stands in their sky, and that sets
the light, the shadows and the sky; after dusk the windows, shops, street lamps, bridges and landmarks light up, and in the
small hours fewer windows stay lit and the streets dim. The street light comes from some 76,000 lamps `roads.js` lays out
along the streets by rule: `city-map.js` draws the pool under each, `city.js` lights whatever stands near them, and `glow.js` lets what's bright bleed a little. Add `?at=21:30` to the address to see another hour; `node scripts/daylight.test.mjs` checks the sun.

Statues, and the figures on the Arch and Bethesda Fountain, are sculpted by `node scripts/sculpt.mjs` (its modelling
tools are in `scripts/clay.mjs`) into `statues.bin`, about 700 KB, which `statues.js` unpacks. `scripts/statues.py` casts each of the city's
monuments as one of those figures and turns it the way it faces: run it after `scripts/tiles.py`, which only knows the
broad kinds. After dark each is lit as it really is: the Washington Square Arch near white from the lights at its feet
(`floodlit()`), the Columbus and Sherman monuments floodlit (`SPOTLIT` in `scripts/statues.py`), and Bethesda Fountain and the
rest by no more than the lamps along the paths (`lamplit`).

The streets are alive (`traffic.js`, `vehicles.js`, `furniture.js`, `subway.js`, each a module `city.js` hands a small kit
and calls before every frame). `scripts/roads.py` builds `roads.json`, the network they all share: lanes, parking, bus and
bike lanes laid out between the city's surveyed kerbs, signals where OpenStreetMap has them, and street works where the
city's permits and closures are. Cars keep to their lanes, queue at the lights and go round the cones; signals run a 90
second cycle in green waves down the avenues; and the subway runs wherever it's really in the open (`scripts/subway.py`,
`subway.json`), coming up out of the ground at 122nd Street and Broadway, over 125th on the viaduct and across the
Manhattan and Williamsburg Bridges. The same network says where `scripts/streets.py` paints the streets, so after changing
it run `roads.py`, then `streets.py` and `subway.py`, all with the same work folder. Nothing moves for visitors who ask for
reduced motion, or while something covers the city. `scripts/roads.test.mjs`, `traffic.test.mjs` and `subway.test.mjs`
check that signals never show two greens, nobody runs a red or a cone, and no train meets the next.

The city has New York's weather (`weather.js`): Open-Meteo's hourly table for Central Park, fetched without a key and with
nothing about the visitor, every quarter of an hour while the page is open. It covers the last day too, so the Settings slider winds the
weather back along with the light. What each kind looks like is a module in `weather/` (the contract is at the top of
`weather/index.js`): `clouds.js` lets shadows drift over the streets and softens the light, `rain.js` falls and leaves the
streets wet, `snow.js` falls and lies, `wind.js` rocks the trees and roughens the rivers, and `lightning.js` strikes the
tallest towers. None of it hides the city, so there is no fog and no cloud is ever drawn. What's in the air is on a canvas of
its own over the map (`weather/veil.js`), so it can fall smoothly while the city under it is redrawn only when it has to be;
visitors who ask for reduced motion get the snow on the ground and the wet streets, but nothing falling or flashing. Add
`?weather=snow` to the address to see another: `clear`, `clouds`, `overcast`, `rain`, `storm`, `snow` or `wind`, with `&at=21:30` for the
hour. `node scripts/weather.test.mjs` checks the table is read right.

View Tray flies every cup off the row onto a
wooden tray, in the same order, each beside a card with its details; clicking one
goes back to it in the city. The info button carries the rating method and sources and, under Settings,
a slider that winds the city's light and weather back up to 24 hours. Explore City
slides the panel's paper off the edges and sends the cups away, so the map can be
dragged, zoomed and turned freely from where it was; coming back drops the cups in
again on the one nearest wherever you got to. While the city loads, hot chocolate
pours into a cup (filling with the tiles that have arrived); then it floods the
panel and drains away as the cups drop in. All of it is three.js, inked like the cups. Places and cups come from `places.js`
and `cups.js`, the same lists the board uses.

## The board (`board.html`)

Add a place to the `PLACES` array in `places.js`:

```js
{
  place:   "Dante",
  address: "550 Hudson St",
  lat:     40.7300,
  lng:     -74.0040,
  visits:  1,
  score:   8.33,      // out of 10
  price:   6.50,      // optional, in $
  sleeve:  "dante",   // optional
  closed:  false      // optional
}
```

`lat`/`lng` are looked up once by hand — right-click the storefront in Google
Maps and copy the coordinates. Don't geocode at runtime.

The building each pin stands in is fetched from NYC Open Data at load, so
places outside the city (or in a park, with no footprint) show a pin but no 3D
building. Nothing to configure — it either matches or it doesn't.

`sleeve` points at `assets/hot-chocolates/<slug>.png`, a **1400×428** image that
wraps the cup. Without one the cup wears a plain grey band.

Data and tiles: [OpenFreeMap](https://openfreemap.org/) for the basemap
(attribution is required and rendered on the map), and NYC Open Data's
[Building Footprints](https://data.cityofnewyork.us/City-Government/Building-Footprints/5zhs-2jue)
for the extrusions.

## The shelf (`drawings.html`)

Drop the illustration in `assets/`, then add a block to the `DRINKS` array:

```js
{
  image:   "assets/dante.png",
  place:   "Dante",
  address: "550 Hudson St, New York, NY 10014",
  drink:   "Garibaldi",
  kind:    "Cocktail",
  city:    "NYC",
  rank:    1,
  note:    "The orange juice is the whole point."
}
```

`kind` drives the filter pills — they build themselves from the data, so a new
category appears on its own. `city`, `rank`, and `note` are optional; leave them
empty and they simply don't render. A cup without an `address` isn't clickable.

## The icon

`favicon.ico` (16, 32 and 48 px) and `apple-touch-icon.png` (180 px, on `#ffd23f`) are drawn from `assets/favicon.svg`.
Browsers ask for both by name at the root of the site, so no page links to them.

## Running locally

```
python3 -m http.server 8000
```

Every page needs to be served over HTTP — opening the file directly breaks the
map tiles and the footprint lookup.
