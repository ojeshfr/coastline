import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from './docs/vendor/three.module.js';
import { World } from './docs/world.js';
import { coastRegion, regionalTerrainColor } from './docs/coast-regions.js';
import { L, WATER, noise } from './docs/offroad-surface.js';
import { roadX } from './docs/road.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const linear = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
const color = hex => [linear(((hex >> 16) & 255) / 255), linear(((hex >> 8) & 255) / 255), linear((hex & 255) / 255)];
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const rgbClose = (a, b, eps = 1e-12) => a.length === 3 && b.length === 3 && a.every((v, i) => Math.abs(v - b[i]) <= eps);
const maxDiff = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

const dry = color(0xa18b64), gravel = color(0x9a8b74), moss = color(0x526949), forest = color(0x586e4b), orchard = color(0x8b8655), chalk = color(0xb1a291);

// Exact pre-V122 regionalTerrainColor baseline for regression checks.
function legacyRegionalTerrainColor(o, z, y, base, noiseFn, village) {
  const k = Math.abs(o);
  if (k < 8.25 || o < 0 && y < -9.95) return base;
  const r = coastRegion(z), m = noiseFn(o * .12, z * .043, 3729), patch = noiseFn(o * .048, z * .014, 3733);
  const verge = (1 - sm(8.55, 10.20 + 1.8 * patch, k)) * sm(8.22, 8.65, k);
  const bare = clamp(r.exposure * .34 + (m - .45) * .36 + (patch - .45) * .40, 0, .64);
  let out = blend(base, blend(dry, chalk, r.warm * .36), bare);
  const green = sm(.33, .76, r.moisture) * (.22 + .32 * sm(.29, .69, patch));
  out = blend(out, blend(moss, forest, r.woodland * .67), green);
  if (o > 0 && village && k >= 39.2 && k <= 84) {
    const cultivated = village * sm(39, 44, k) * (1 - sm(79, 86, k));
    out = blend(out, blend(orchard, dry, .25 + .44 * m), cultivated * (.46 + .18 * m));
  }
  const dampPath = blend(blend(gravel, dry, .28 + .43 * r.warm), moss, sm(.45, .79, r.moisture) * .43);
  return blend(out, dampPath, verge * (.62 + .29 * m));
}

// World landColor source pigments (docs/world.js).
const sc = {
  olive: color(0x657549),
  straw: color(0xb2a46b),
  sage: color(0x88916a),
  moss: color(0x576846),
  shale: color(0x766e63),
  stone: color(0xa99a82),
  sand: color(0xc3aa89),
  gravel: color(0x938d80),
};
const headlandGrass = blend(sc.olive, sc.straw, .7);

// The only newly authorized exception is V146's strictly positive parcel weight.
const parcelMask = (o, z, village) => village > 0 && o > 39.2 && o < 84 && z > -555 && z < -405;
// Restore only the marked V146 contribution to independently check that V122's
// prior protected-village palette is still identical, even inside V146 parcels.
const regionSource = readFileSync(new URL('./docs/coast-regions.js', import.meta.url), 'utf8');
const parcelBlock = /[ \t]*\/\/ V146 patchwork begin[\s\S]*?\/\/ V146 patchwork end\r?\n/g;
assert.equal([...regionSource.matchAll(parcelBlock)].length, 1, 'V146 markers must identify exactly one block');
const beforeParcel = await import('data:text/javascript;base64,' + Buffer.from(regionSource.replace(parcelBlock, '')).toString('base64'));

// 1. Exact protected inputs: road/shoulder, ocean/shore, rock, gravel, sand, village, high cultivation.
let protectedChecks = 0, parcelChecks = 0;
for (const z of [-96, -480, -902, -1632, -2016, -2784]) {
  // Road / inner shoulder (|o| < 8.25) returns base reference directly.
  for (const o of [-8.24, -4, 0, 4, 8.24]) {
    assert.equal(regionalTerrainColor(o, z, 2, headlandGrass, noise, 0), headlandGrass);
    protectedChecks++;
  }
  // Seaward shore / underwater (o < 0 && y < -9.95) returns base reference directly.
  for (const y of [-14, WATER, -10.0, -9.96]) {
    assert.equal(regionalTerrainColor(-18, z, y, sc.sand, noise, 0), sc.sand);
    protectedChecks++;
  }
  // Rock, gravel and sand pigments are unchanged from legacy everywhere.
  for (const o of [-16, 16, 48]) {
    for (const base of [sc.shale, sc.stone, sc.sand, sc.gravel]) {
      const actual = regionalTerrainColor(o, z, 3, base, noise, 0);
      const expected = legacyRegionalTerrainColor(o, z, 3, base, noise, 0);
      assert.ok(rgbClose(actual, expected), `Protected pigment changed at o=${o}, z=${z}`);
      protectedChecks++;
    }
  }
  // Active village mask (village >= 0.45) remains legacy-exact outside V146's parcel support.
  for (const o of [-16, 16, 45, 65]) {
    for (const village of [0.45, 0.85, 1.0]) {
      const actual = regionalTerrainColor(o, z, 3, headlandGrass, noise, village);
      const expected = legacyRegionalTerrainColor(o, z, 3, headlandGrass, noise, village);
      if (parcelMask(o, z, village)) {
        const withoutParcel = beforeParcel.regionalTerrainColor(o, z, 3, headlandGrass, noise, village);
        assert.ok(rgbClose(withoutParcel, expected), 'V122 village palette changed independently of the parcel overlay');
        assert.ok(actual.every(v => Number.isFinite(v) && v >= 0 && v <= 1));
        assert.ok(!rgbClose(actual, expected), 'Expected in-mask V146 parcel contribution');
        parcelChecks++;
      } else {
        assert.ok(rgbClose(actual, expected), `Village protected land changed at o=${o}, z=${z}, village=${village}`);
        protectedChecks++;
      }
    }
  }
}
assert.equal(parcelChecks, 6, 'all six intentional parcel samples must be covered');
// Test the exact zero-weight boundaries and just outside them. V146 independently
// checks the inside colour field, continuity, and unchanged streamed Low geometry.
for (const village of [0.45, 1]) {
  const outside = [
    ...[-556, -555, -405, -404].flatMap(z => [45, 65, 80].map(o => [o, z])),
    ...[39, 39.2, 84, 85].flatMap(o => [-550, -480, -410].map(z => [o, z])),
  ];
  for (const [o, z] of outside) {
    assert.ok(!parcelMask(o, z, village));
    const actual = regionalTerrainColor(o, z, 3, headlandGrass, noise, village);
    const expected = legacyRegionalTerrainColor(o, z, 3, headlandGrass, noise, village);
    assert.ok(rgbClose(actual, expected), `Legacy palette changed outside V146 parcel mask at o=${o}, z=${z}`);
    protectedChecks++;
  }
}
// High cultivation zone (village landmark centre u=2.5, cultivation > 0.9) is unchanged even with village=0.
const villageZ = -2.5 * L;
assert.ok(coastRegion(villageZ).cultivation > .9);
for (const o of [-16, 16, 42, 60]) {
  const actual = regionalTerrainColor(o, villageZ, 3, headlandGrass, noise, 0);
  const expected = legacyRegionalTerrainColor(o, villageZ, 3, headlandGrass, noise, 0);
  assert.ok(rgbClose(actual, expected), `High cultivation zone changed at o=${o}`);
  protectedChecks++;
}

// 2. Smooth seams across verge, shore elevation, and chunk boundaries.
let maxSeamStep = 0;
// Seaward shore elevation seam (-9.95 to -7.95).
let prev = regionalTerrainColor(-16, -96, -9.96, headlandGrass, noise, 0);
for (let y = -9.94; y <= -7.95; y += .05) {
  const cur = regionalTerrainColor(-16, -96, y, headlandGrass, noise, 0);
  maxSeamStep = Math.max(maxSeamStep, maxDiff(prev, cur));
  prev = cur;
}
assert.ok(maxSeamStep < .05, `Discontinuous shore transition: ${maxSeamStep}`);

// Landward and seaward gravel-verge transitions (|o| from 8.26 to 14.0).
let maxVergeStep = 0;
for (const sign of [-1, 1]) {
  prev = regionalTerrainColor(sign * 8.26, -96, 3, headlandGrass, noise, 0);
  for (let k = 8.4; k <= 14.0; k += .2) {
    const cur = regionalTerrainColor(sign * k, -96, 3, headlandGrass, noise, 0);
    maxVergeStep = Math.max(maxVergeStep, maxDiff(prev, cur));
    prev = cur;
  }
}
assert.ok(maxVergeStep < .12, `Discontinuous verge transition: ${maxVergeStep}`);

// Exact chunk boundary continuity (z = k * 192 +/- 0.001).
let maxChunkStep = 0;
for (let k = -16; k <= 0; k++) {
  const z = k * L;
  for (const o of [-16, 16]) {
    const lo = regionalTerrainColor(o, z - .001, 3, headlandGrass, noise, 0);
    const hi = regionalTerrainColor(o, z + .001, 3, headlandGrass, noise, 0);
    maxChunkStep = Math.max(maxChunkStep, maxDiff(lo, hi));
  }
}
assert.ok(maxChunkStep < 1e-4, `Chunk boundary jump: ${maxChunkStep}`);

// 3. Exposed coastal grass shifts modestly greener with organic bounded variation (no neon).
const samples = [];
const headlandDeltas = [];
const landmarks = [
  ['overlook-1', -0.5 * L],
  ['arch', -4.7 * L],
  ['woodland', -10.5 * L],
  ['beacon', -8.5 * L],
  ['overlook-2', -14.6 * L],
];
for (const [name, zc] of landmarks) {
  for (let dz = -40; dz <= 40; dz += 16) {
    for (const o of [-20, -14.5, 14.5, 22]) {
      const z = zc + dz;
      const cur = regionalTerrainColor(o, z, 2.5, headlandGrass, noise, 0);
      const old = legacyRegionalTerrainColor(o, z, 2.5, headlandGrass, noise, 0);
      assert.ok(cur.every(v => Number.isFinite(v) && v >= 0 && v <= 1));
      const gr = cur[1] - cur[0];
      const chroma = cur[1] - Math.max(cur[0], cur[2]);
      const oldGr = old[1] - old[0];
      samples.push({ name, gr, chroma, deltaGr: gr - oldGr });
      assert.ok(gr > oldGr, `Expected greener balance than legacy at ${name} o=${o} z=${z}`);
      // Modest, non-neon bound in linear RGB.
      assert.ok(chroma < .14, `Excessive neon green chroma ${chroma} at ${name}`);
      if (name !== 'woodland') headlandDeltas.push(gr - oldGr);
    }
  }
}
const grValues = samples.map(s => s.gr);
const minGr = Math.min(...grValues), maxGr = Math.max(...grValues);
assert.ok(maxGr - minGr > .03, `Regional/patch green variation too flat: ${maxGr - minGr}`);
const meanHeadlandShift = headlandDeltas.reduce((a, b) => a + b, 0) / headlandDeltas.length;
assert.ok(meanHeadlandShift > .02 && meanHeadlandShift < .16, `Headland green shift out of modest range: ${meanHeadlandShift}`);

// 4. Determinism with real World sampler & Low quality bypass.
const w1 = new World(new THREE.Scene(), 'high');
const w2 = new World(new THREE.Scene(), 'high');
w1.update(-96, .016, .57);
w2.update(-96, .016, .57);
const t1 = w1.tiles.get(-1), t2 = w2.tiles.get(-1);
assert.ok(t1 && t2);
const m1 = t1.group.children.find(m => m.material === w1.landMat);
const m2 = t2.group.children.find(m => m.material === w2.landMat);
assert.ok(m1 && m2);
const c1 = m1.geometry.attributes.color, c2 = m2.geometry.attributes.color;
assert.equal(c1.count, c2.count);
for (let i = 0; i < c1.count; i++) {
  assert.equal(c1.getX(i), c2.getX(i));
  assert.equal(c1.getY(i), c2.getY(i));
  assert.equal(c1.getZ(i), c2.getZ(i));
  assert.ok(Number.isFinite(c1.getX(i)) && c1.getX(i) >= 0 && c1.getX(i) <= 1);
  assert.ok(Number.isFinite(c1.getY(i)) && c1.getY(i) >= 0 && c1.getY(i) <= 1);
  assert.ok(Number.isFinite(c1.getZ(i)) && c1.getZ(i) >= 0 && c1.getZ(i) <= 1);
}
// Verify seaward vertices on overlook headland have finite bounded color and road stays exact.
const p1 = m1.geometry.attributes.position;
let headlandCount = 0;
for (let i = 0; i < p1.count; i++) {
  const o = p1.getX(i) - roadX(p1.getZ(i));
  if (o < -12 && o > -25 && p1.getY(i) > WATER + 2) headlandCount++;
}
assert.ok(headlandCount > 0, 'Expected exposed seaward headland vertices on tile -1');

// Low quality bypasses regionalTerrainColor and carries no coastSwardTag attribute.
w1.setQuality('low');
w1.update(-96, .016, .57);
for (const tile of w1.tiles.values()) {
  assert.ok(tile.group.children.every(m => !m.geometry.attributes.coastSwardTag));
}
w1.dispose();
w2.dispose();

console.log(JSON.stringify({
  protectedChecks,
  parcelChecks,
  maxSeamStep,
  maxVergeStep,
  maxChunkStep,
  samples: samples.length,
  grRange: [Number(minGr.toFixed(4)), Number(maxGr.toFixed(4))],
  meanHeadlandShift: Number(meanHeadlandShift.toFixed(4)),
  headlandVerticesChecked: headlandCount,
  deterministicHigh: true,
  lowBypassVerified: true,
}, null, 2));
