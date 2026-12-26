import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coastalCandidates, createStemIndex } from './docs/coastal-planting.js';
import { coastRegion } from './docs/coast-regions.js';
import { h2, cliffEdge, bridgeWeight, scenicWeight, L } from './docs/offroad-surface.js';

const VERGE_SEA = 'coastal verge scrub';
const VERGE_LAND = 'landward verge scrub';
const isVerge = p => p.kind === VERGE_SEA || p.kind === VERGE_LAND;

const realZoneAt = z => {
  const village = scenicWeight(z, 'village', 43, 75);
  const bridge = bridgeWeight(z);
  const region = coastRegion(z);
  return { wood: region.woodland, region, village, bridge, edge: cliffEdge(z) };
};

// 1. Determinism and invariants across a broad coastal sample including -2784 (id = -15).
const sampleIds = [-20, -19, -18, -17, -16, -15, -14, -13, -12, -11, -10, -5, -1, 0];
let totalVerge = 0;
let totalSeaVerge = 0;
let totalLandVerge = 0;
let maxVergeInTile = 0;
const tileCounts = new Map();

for (const id of sampleIds) {
  const z0 = id * L;
  const a = coastalCandidates(id, z0, h2, realZoneAt);
  const b = coastalCandidates(id, z0, h2, realZoneAt);
  assert.deepEqual(a, b, `coastalCandidates must be deterministic for tile ${id}`);

  const verge = a.filter(isVerge);
  const sea = verge.filter(p => p.kind === VERGE_SEA);
  const land = verge.filter(p => p.kind === VERGE_LAND);

  assert(sea.length <= 25, `tile ${id} sea verge exceeded cap 25: ${sea.length}`);
  assert(land.length <= 25, `tile ${id} land verge exceeded cap 25: ${land.length}`);
  assert(verge.length <= 50, `tile ${id} combined verge exceeded cap 50: ${verge.length}`);

  for (const p of verge) {
    assert.equal(p.slot, 5, 'verge greenery must use existing billboard foliage slot 5 only');
    assert(Number.isFinite(p.z) && p.z >= z0 + 0.5 && p.z <= z0 + 191.5, `z out of tile bounds: ${p.z}`);
    assert(Number.isFinite(p.h) && p.h >= 0.28 && p.h <= 1.30, `verge height out of bounds: ${p.h}`);
    assert(Number.isFinite(p.w) && p.w / p.h >= 1.25 && p.w / p.h <= 1.92, `verge width/height ratio out of bounds: ${p.w / p.h}`);
    assert(Number.isFinite(p.tint) && p.tint >= 0.78 && p.tint <= 1.04, `verge tint out of bounds: ${p.tint}`);
    assert(Number.isFinite(p.angle) && p.angle >= 0 && p.angle <= Math.PI * 2, `verge angle out of bounds: ${p.angle}`);
    assert(Math.abs(p.off) >= 8.3 + p.w * 0.57, `road reserve violated: |${p.off}| < ${8.3 + p.w * 0.57}`);
    const zInfo = realZoneAt(p.z);
    assert(zInfo.bridge <= 0.08, `verge placed on bridge: ${zInfo.bridge}`);
    assert(zInfo.village <= 0.12, `verge placed in village: ${zInfo.village}`);
    if (p.kind === VERGE_SEA) {
      assert(p.off < 0, 'sea verge must stay seaward (off < 0)');
      assert(p.off >= -zInfo.edge + 1.3, `sea verge cliff margin violated: ${p.off} < ${-zInfo.edge + 1.3}`);
    } else {
      assert(p.off > 0 && p.off <= 25.5, `land verge offset out of bounds: ${p.off}`);
    }
  }

  // Legacy headland scrub gate must remain exposure >= 0.53.
  for (const p of a) {
    if (p.kind === 'headland scrub') {
      assert(realZoneAt(p.z).region.exposure >= 0.53, 'legacy headland scrub exposure gate changed');
    }
    if (p.slot < 5) {
      assert(!isVerge(p), 'verge layers must never add mature trees (slot < 5)');
    }
  }

  totalVerge += verge.length;
  totalSeaVerge += sea.length;
  totalLandVerge += land.length;
  maxVergeInTile = Math.max(maxVergeInTile, verge.length);
  tileCounts.set(id, verge.length);
}

// 2. Real matched wet-apron area tile (-2784 lies in id = -15, z0 = -2880).
const targetId = Math.floor(-2784 / L);
assert.equal(targetId, -15);
const targetTile = coastalCandidates(targetId, targetId * L, h2, realZoneAt);
const targetVerge = targetTile.filter(isVerge);
assert(targetVerge.length > 0, 'tile -15 (-2784 area) should gain livable coastal verge clumps');

// Check irregular clustering (non-uniform spacing along Z) on tile -15.
const targetSeaZ = targetVerge.filter(p => p.kind === VERGE_SEA).map(p => p.z).sort((x, y) => x - y);
if (targetSeaZ.length >= 4) {
  const gaps = [];
  for (let i = 1; i < targetSeaZ.length; i++) gaps.push(targetSeaZ[i] - targetSeaZ[i - 1]);
  const meanGap = gaps.reduce((s, g) => s + g, 0) / gaps.length;
  const maxGap = Math.max(...gaps);
  const minGap = Math.min(...gaps);
  assert(maxGap > minGap * 1.5 && maxGap > meanGap * 1.2, 'seaward verge clumps should be clustered irregularly, not uniform');
}

// 3. Semi-exposed sheltered pocket check: legacy headland scrub is 0 (exposure < 0.53),
// while new verge layers still add low green clumps.
const semiExposedZone = () => ({
  wood: 0.25,
  region: { exposure: 0.42, moisture: 0.34, woodland: 0.25, cultivation: 0.05, warm: 0.6 },
  village: 0,
  bridge: 0,
  edge: 18
});
const semi = coastalCandidates(-15, -15 * L, h2, semiExposedZone);
assert.equal(semi.filter(p => p.kind === 'headland scrub').length, 0, 'legacy dry headland scrub must stay 0 for exposure < 0.53');
const semiVerge = semi.filter(isVerge);
assert(semiVerge.length > 0, 'semi-exposed coastal pocket should receive verge clumps');

// 4. Bridge, village, and narrow-cliff rejection checks.
assert.equal(coastalCandidates(-15, -15 * L, h2, () => ({ ...semiExposedZone(), bridge: 0.5 })).filter(isVerge).length, 0);
assert.equal(coastalCandidates(-15, -15 * L, h2, () => ({ ...semiExposedZone(), village: 0.5 })).filter(isVerge).length, 0);
assert.equal(coastalCandidates(-15, -15 * L, h2, () => ({ ...semiExposedZone(), edge: 9.5 })).filter(p => p.kind === VERGE_SEA).length, 0);

// 5. Stem index spacing check: mature trunks & substantial shrubs still reserve space.
const stems = createStemIndex([
  [0, 10, 0, -2780, 10, 12],
  [5, 30, 0, -2780, 4, 1.4],
  [5, 50, 0, -2780, 1.2, 0.7]
]);
assert.equal(stems.accept(11, -2780, 0.5), false, 'mature tree trunk spacing must be preserved');
assert.equal(stems.accept(30.5, -2780, 0.5), false, 'substantial shrub spacing must be preserved');
assert.equal(stems.accept(50.2, -2780, 0.2), true, 'low grass/scrub clump (<1.05m) does not block nearby low tufts');

// 6. Five-tile window bound check (world.js streams d <= 2 for slot 5).
let maxFiveTileWindow = 0;
for (let i = 0; i <= sampleIds.length - 5; i++) {
  let sum = 0;
  for (let j = i; j < i + 5; j++) sum += tileCounts.get(sampleIds[j]);
  maxFiveTileWindow = Math.max(maxFiveTileWindow, sum);
}
assert(maxFiveTileWindow <= 250, `5-tile window new verge cap exceeded: ${maxFiveTileWindow}`);

// 7. Static High-only & pool-cap guard check on docs/world.js (no edit to world.js).
const worldSrc = readFileSync('./docs/world.js', 'utf8');
assert(worldSrc.includes('if(!mobile){\r\n const additions=coastalCandidates(') || worldSrc.includes('if(!mobile){\n const additions=coastalCandidates('), 'coastalCandidates must remain High-only (!mobile)');
assert(worldSrc.includes('s<5?400:1250'), 'existing slot 5 InstancedMesh cap (1250) must be preserved');

console.log(
  `PASS qa-v114-verge-greenery: tiles=${sampleIds.length} totalVerge=${totalVerge} (sea=${totalSeaVerge}, land=${totalLandVerge}) avgPerTile=${(totalVerge / sampleIds.length).toFixed(1)} maxTile=${maxVergeInTile} tileMinus15=${targetVerge.length} semiExposed=${semiVerge.length} max5TileWindow=${maxFiveTileWindow} (High-only, slot 5 cap 1250 unchanged)`
);
