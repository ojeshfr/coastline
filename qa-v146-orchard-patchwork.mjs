import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import { regionalTerrainColor, terraceBreaks } from './docs/coast-regions.js';
import { noise, scenicWeight } from './docs/offroad-surface.js';
import { roadX } from './docs/road.js';

// Baseline is the current source with only the marked V146 block removed.
const asData = s => 'data:text/javascript;base64,' + Buffer.from(s).toString('base64');
const source = readFileSync(new URL('./docs/coast-regions.js', import.meta.url), 'utf8');
const stripped = source.replace(/[ \t]*\/\/ V146 patchwork begin[\s\S]*?\/\/ V146 patchwork end\r?\n/, '');
assert.notEqual(stripped, source, 'V146 markers missing');
const baselineUrl = asData(stripped);
const { regionalTerrainColor: oldColor } = await import(baselineUrl);

const village = z => scenicWeight(z, 'village', 43, 75);
const base = [.19, .22, .08];
const at = (fn, o, z, v = village(z)) => fn(o, z, 6, base, noise, v);
const delta = (o, z) => { const a = at(regionalTerrainColor, o, z), b = at(oldColor, o, z); return a.map((x, i) => x - b[i]); };
const diff = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
const lum = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];

// Exactly unchanged outside the bench band, on the seaward side, outside the
// first hamlet (including later villages) and without a village envelope.
let unchanged = 0;
const same = (o, z, v) => { assert.deepEqual(at(regionalTerrainColor, o, z, v), at(oldColor, o, z, v), `changed o=${o} z=${z}`); unchanged++; };
for (let z = -600; z <= -360; z += 3) {
  for (const o of [-70, -48, -16, 0, 8.5, 20, 38.9, 39.2, 84, 86.1, 100]) same(o, z, village(z));
  for (const o of [45, 60, 75]) same(o, z, 0);
}
for (let z = -600; z <= -360; z += 1) if (z <= -555 || z >= -405) for (let o = 39; o <= 86; o += 1) same(o, z, 1);
for (const z of [-96, -902, -480 - 18 * 192, -480 + 18 * 192]) for (let o = 39; o <= 86; o += 1) same(o, z, 1);

// Bounded colour and real variation on every bench.
const benches = [];
for (const [row, offset] of [47.5, 59.5, 71, 80].entries()) {
  const values = [];
  for (let z = -522; z <= -438; z += 1) {
    const c = at(regionalTerrainColor, offset, z);
    assert.ok(c.every(x => Number.isFinite(x) && x >= 0 && x <= 1));
    values.push(lum(c));
  }
  const range = Math.max(...values) - Math.min(...values);
  if (row < 3) assert.ok(range > .04, `bench ${row} too uniform: ${range}`);
  benches.push(Number(range.toFixed(4)));
}

// C0: the added contribution has no jumps across plots, risers or envelopes.
let maxStep = 0;
for (let o = 39.5; o <= 83.5; o += 1.7) for (let z = -560, p = delta(o, z); z < -400; z += .02) {
  const c = delta(o, z + .02); maxStep = Math.max(maxStep, diff(p, c)); p = c;
}
for (let z = -552; z <= -408; z += 3.1) for (let o = 38.8, p = delta(o, z); o < 86.2; o += .02) {
  const c = delta(o + .02, z); maxStep = Math.max(maxStep, diff(p, c)); p = c;
}
assert.ok(maxStep < .006, `seam step ${maxStep}`);
assert.ok(terraceBreaks(-480).length === 4);

// Actual streamed tiles: same geometry and planting, recoloured land only.
const worldUrl = new URL('./docs/world.js', import.meta.url);
const loadWorld = async regions => {
  const s = readFileSync(worldUrl, 'utf8')
    .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + (p === './coast-regions.js' && regions ? regions : new URL(p, worldUrl).href) + b)
    .replaceAll('import.meta.url', JSON.stringify(worldUrl.href));
  return import(asData(s + '\nexport {makeTile};'));
};
const current = await loadWorld(), baseline = await loadWorld(baselineUrl);
const mats = ['foamMat', 'landMat', 'landMatLow', 'roadMat', 'propMat', 'propMatHigh', 'signMat', 'signMatHigh'];
const host = quality => ({ quality, _cottage: { variant: 'sculta' }, ...Object.fromEntries(mats.map(k => [k, new T.MeshLambertMaterial()])) });
const tiles = {};
for (const quality of ['high', 'low']) {
  const h = host(quality), a = current.makeTile(h, -3), b = baseline.makeTile(h, -3);
  assert.deepEqual(a.plants, b.plants);
  assert.deepEqual(a.rocks, b.rocks);
  assert.equal(a.group.children.length, b.group.children.length);
  let changed = 0;
  a.group.children.forEach((mesh, n) => {
    const g = mesh.geometry, q = b.group.children[n].geometry;
    assert.deepEqual(g.index?.array, q.index?.array);
    assert.deepEqual(Object.keys(g.attributes), Object.keys(q.attributes));
    for (const [name, attr] of Object.entries(g.attributes)) {
      const old = q.attributes[name];
      assert.equal(attr.array.length, old.array.length);
      if (name !== 'color' || mesh.material !== h.landMat || quality === 'low') {
        assert.deepEqual(attr.array, old.array, `${quality} mesh ${n} ${name}`);
        continue;
      }
      const p = g.attributes.position;
      for (let i = 0; i < attr.count; i++) {
        if ([0, 1, 2].every(j => attr.array[i * 3 + j] === old.array[i * 3 + j])) continue;
        const z = p.getZ(i), o = p.getX(i) - roadX(z);
        assert.ok(o > 39.1 && o < 84.1 && z > -555.1 && z < -404.9, `stray recolour o=${o} z=${z}`);
        changed++;
      }
    }
  });
  if (quality === 'high') assert.ok(changed > 0, 'no High land vertices recoloured');
  else assert.equal(changed, 0);
  tiles[quality] = changed;
}

console.log(JSON.stringify({ unchanged, benchLuminanceRange: benches, maxStep, recolouredVertices: tiles, scope: 'source-level checks; visual gate pending' }));
