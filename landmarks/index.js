/* Hand-built landmarks that replace the generic extruded buildings on their lots.
   Each module (see viewer.html for the contract) gives an anchor, the BINs it replaces and
   build() -> THREE.Group in metres. A module that's missing or fails to load is skipped, so the
   city still draws the plain building there. */
const SLUGS = [
  'empire-state', 'one-wtc', 'flatiron',
  'central-park-tower', 'steinway-tower', '432-park', 'one57', '220-cps', '53w53',
  'st-patricks', 'trinity-church', 'st-john-divine', 'riverside-church',
  'met-museum', 'amnh', 'guggenheim',
  'chrysler', 'woolworth', '30-rock', 'grand-central', 'metlife', 'seagram', 'un-secretariat', 'one-vanderbilt', '270-park',
  'apple-fifth-avenue', 'louis-vuitton', 'tiffany',
  'hearst-tower', 'dakota', '8-spruce', '56-leonard', '33-thomas', 'nypl', 'municipal-building',
  'hudson-yards', 'oculus', '911-memorial', 'little-island', 'times-square', 'washington-square', 'bethesda',
  'brooklyn-bridge', 'manhattan-bridge', 'williamsburg-bridge', 'queensboro-bridge', 'george-washington-bridge', 'rfk-hell-gate', 'high-bridge'];

export async function loadLandmarks(){
  const loaded = await Promise.all(SLUGS.map(slug =>
    import(`./${slug}.js`).then(m => ({ slug, ...m.default })).catch(() => null)));
  return loaded.filter(Boolean);
}
