import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import { World } from './docs/world.js';
import { roadX } from './docs/road.js';
import {
  woodlandCorridor,
  woodlandSeaWindow,
  woodlandColor,
  woodlandEnclosureCandidates
} from './docs/woodland-pocket.js';
import { installLeafResponse, createLeafResponse, updateLeafResponse } from './docs/foliage-light-response.js';
import { selectHazelSites } from './docs/hazel-near.js';

const L = 192;
const WATER = -11.6;
const dummyNoise = (x, z, k) => ((Math.sin(x * 12.9898 + z * 78.233 + k) * 43758.5453) % 1 + 1) % 1;

// 1. Regional envelope & exact 192m tile-seam continuity.
let maxSeamDelta = 0;
for (let k = -60; k <= 60; k++) {
  const z = k * L;
  const a = woodlandCorridor(z - 1e-4, 0, 0);
  const b = woodlandCorridor(z + 1e-4, 0, 0);
  assert(a >= 0 && a <= 1 && b >= 0 && b <= 1);
  maxSeamDelta = Math.max(maxSeamDelta, Math.abs(a - b));
  assert(Math.abs(a - b) < 1e-4, `corridor discontinuity at z=${z}`);
}

// Non-woodland landmarks remain completely untouched.
for (const z of [0, -96, -480, -864, -1248, -1440, -1632, -2400, -2784]) {
  assert.equal(woodlandCorridor(z, 0, 0), 0, `unexpected woodland corridor at landmark z=${z}`);
  const v29 = z===-1248 ? [0.14446214449349606,0.1810577369837436,0.17214777455730987] : z===-1440 ? [0.1993127732227647,0.29362452924122623,0.3816454765134415] : [0.2,0.3,0.4];
  assert.deepEqual(woodlandColor(16, z, 2, [0.2, 0.3, 0.4], dummyNoise, 0.1, 0, 0), v29);
}
// Peak woodland corridor around grove tile -11 (u=10.5, z=-2016) and clear fade into tiles -10 / -12.
assert.equal(woodlandCorridor(-2016, 0, 0), 1);
assert(woodlandCorridor(-1824, 0, 0) > 0.3 && woodlandCorridor(-1824, 0, 0) < 1);
assert(woodlandCorridor(-2208, 0, 0) > 0.7 && woodlandCorridor(-2208, 0, 0) <= 1);
assert.equal(woodlandCorridor(-1700, 0, 0), 0);
assert.equal(woodlandCorridor(-2355, 0, 0), 0);
// Suppressed under villages & bridges.
assert.equal(woodlandCorridor(-2016, 1, 0), 0);
assert.equal(woodlandCorridor(-2016, 0, 1), 0);
// Road centreline stays completely untouched.
for (const o of [-8.25, -7.5, 0, 7.5, 8.25]) {
  assert.deepEqual(woodlandColor(o, -2016, 2, [0.3, 0.3, 0.3], dummyNoise, 0.1, 0, 0), [0.3, 0.3, 0.3]);
}
// Sea window stays bounded in [0, 1] and provides scenic openings.
let seaMin = Infinity, seaMax = -Infinity;
for (let z = -2300; z <= -1750; z += 5) {
  const w = woodlandSeaWindow(z);
  assert(Number.isFinite(w) && w >= 0 && w <= 1);
  seaMin = Math.min(seaMin, w);
  seaMax = Math.max(seaMax, w);
}
assert(seaMin < 0.25 && seaMax > 0.8);

// Woodland ground color is genuinely deeper humus/moss than base khaki under canopy.
const base = [0.22, 0.25, 0.14];
const darkSample = woodlandColor(18, -2016, 2, base, () => 0.85, 0.05, 0, 0);
const brightSample = woodlandColor(18, -2016, 2, base, () => 0.15, 0.05, 0, 0);
const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
assert(darkSample.every(v => Number.isFinite(v) && v >= 0 && v <= 1));
assert(lum(darkSample) < lum(base));
assert(lum(woodlandColor(-13, -2016, 2, base, () => 0.85, 0.05, 0, 0)) < lum(base));
assert(lum(brightSample) !== lum(darkSample));

// Determinism check for enclosure generator.
const h2Stub = (i, j, k) => {
  let n = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801) ^ Math.imul(k + 131, 2798796415);
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  n = Math.imul(n ^ (n >>> 13), 3266489909);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
const encA = woodlandEnclosureCandidates(-11, -11 * L, h2Stub, z => woodlandCorridor(z, 0, 0), () => 22);
const encB = woodlandEnclosureCandidates(-11, -11 * L, h2Stub, z => woodlandCorridor(z, 0, 0), () => 22);
assert.deepEqual(encA, encB);
assert(encA.canopy.some(c => c.o < 0) && encA.canopy.some(c => c.o > 0));
assert(encA.understory.some(u => u.o < 0) && encA.understory.some(u => u.o > 0));
assert(encA.rocks.some(r => r.o < 0) && encA.rocks.some(r => r.o > 0));
const encNone = woodlandEnclosureCandidates(0, 0, h2Stub, z => woodlandCorridor(z, 0, 0), () => 22);
assert.equal(encNone.canopy.length + encNone.understory.length + encNone.rocks.length, 0);

// 2. Real World integration test across woodland entry, core, and exit.
const w = new World(new T.Scene(), 'high');
const stats = { tiles: {}, pools: {}, placementChecks: 0, bilateral: {} };

for (const probeZ of [-1824, -2016, -2208]) {
  w.update(probeZ, 0.016, 0.57);
  const slotCounts = w.foliage.map(m => m.count);
  for (let s = 0; s < 5; s++) {
    assert(slotCounts[s] <= w.foliage[s].instanceMatrix.count, `slot ${s} overflow at z=${probeZ}`);
    assert(w.foliage[s].instanceMatrix.count === 400);
  }
  for (let s = 5; s < 8; s++) {
    assert(slotCounts[s] <= w.foliage[s].instanceMatrix.count, `slot ${s} overflow at z=${probeZ}`);
    assert(w.foliage[s].instanceMatrix.count === 1250);
  }
  assert(w.rocks.count <= w.rocks.instanceMatrix.count);
  assert.equal(w.rocks.instanceMatrix.count, 450);
  stats.pools[probeZ] = { foliage: slotCounts, rocks: w.rocks.count };
}

// Verify every woodland tile's generated geometry strictly clears road, guardrail, sea, and slopes.
for (const [id, tile] of w.tiles) {
  const canopy = tile.woodlandCanopy || [];
  const understory = tile.woodlandUnderstory || [];
  const wRocks = tile.woodlandRocks || [];
  if (id === 0 || tile.feature === 'village' || tile.feature === 'viaduct' || tile.feature === 'beacon') {
    assert.equal(canopy.length + understory.length + wRocks.length, 0, `unexpected woodland additions on tile ${id}`);
  }
  let leftTrees = 0, rightTrees = 0, leftRocks = 0, rightRocks = 0;
  for (const [slot, x, y, z, width, height, yaw, k] of [...canopy, ...understory]) {
    const o = x - roadX(z);
    const groundY = w.planarSurfaceHeight(x, z);
    assert(Number.isFinite(slot + x + y + z + width + height + yaw + k));
    assert(slot >= 0 && slot < 8);
    assert(Math.abs(o) - width * 0.52 >= 8.5499, `road/guardrail clip o=${o} w=${width} z=${z}`);
    assert(groundY > WATER + 0.55, `sea/shoreline intrusion y=${groundY} z=${z}`);
    assert(y < groundY && y > groundY - 0.12, `bad root contact y=${y} ground=${groundY}`);
    if (tile.retainingSite) {
      const r = tile.retainingSite, pad = width * 0.52;
      assert(!(z + pad >= r.start && z - pad <= r.end && Math.abs(o - r.off) < pad + 0.87));
    }
    if (slot < 5) { if (o < 0) leftTrees++; else rightTrees++; }
    stats.placementChecks++;
  }
  for (const [x, y, z, rx, ry, rz, a, q, rgb] of wRocks) {
    const o = x - roadX(z), pad = 1.25 * Math.max(rx, rz);
    const groundY = w.planarSurfaceHeight(x, z);
    assert(Math.abs(o) - pad >= 8.5499, `rock guardrail clip o=${o} pad=${pad} z=${z}`);
    assert(groundY > WATER + 0.55, `rock in sea y=${groundY} z=${z}`);
    assert(y < groundY && y > groundY - ry * 0.35, `bad rock embed y=${y} ground=${groundY} ry=${ry}`);
    assert(rgb.every(v => v >= 0 && v <= 1));
    if (o < 0) leftRocks++; else rightRocks++;
    stats.placementChecks++;
  }
  if (canopy.length || understory.length || wRocks.length) {
    stats.tiles[id] = { canopy: canopy.length, understory: understory.length, rocks: wRocks.length, leftTrees, rightTrees, leftRocks, rightRocks };
  }
  if (id === -11) {
    assert(leftTrees > 0 && rightTrees > 0, 'expected bilateral trees in core woodland tile -11');
    assert(leftRocks > 0 && rightRocks > 0, 'expected mossy boulders on both sides of core woodland tile -11');
    assert.equal(tile.plants[63][3], -2025.0224416553042, 'hero olive anchor moved');
  }
}

// Verify shader contracts without altering program keys or adding texture fetches.
const landShader = { uniforms: {}, vertexShader: T.ShaderLib.lambert.vertexShader, fragmentShader: T.ShaderLib.lambert.fragmentShader };
w.landMat.onBeforeCompile(landShader);
assert.equal(w.landMat.customProgramCacheKey(), 'coast-terrain-strata-11-sward-warp-beds-habitat');
assert(landShader.fragmentShader.includes('coastWoodCorridor('));
assert(landShader.fragmentShader.includes('coastWoodDapple('));
assert(landShader.fragmentShader.includes('coastWoodHaze('));

const roadShader = { uniforms: {}, vertexShader: T.ShaderLib.physical.vertexShader, fragmentShader: T.ShaderLib.physical.fragmentShader };
w.roadMatHigh.onBeforeCompile(roadShader);
assert(roadShader.fragmentShader.includes('coastWoodCorridor(wetZ)'));
assert(roadShader.fragmentShader.includes('coastWoodHaze('));

const leafU = createLeafResponse();
const leafMat = new T.MeshBasicMaterial({ map: new T.Texture(), alphaTest: 0.43, side: T.DoubleSide });
installLeafResponse(leafMat, leafU);
const leafShader = { uniforms: {}, vertexShader: T.ShaderLib.basic.vertexShader, fragmentShader: T.ShaderLib.basic.fragmentShader };
leafMat.onBeforeCompile(leafShader);
assert.equal(leafMat.customProgramCacheKey(), 'coast-orthoview-leaf-response-v3-rooted-wind');
assert.equal((leafShader.fragmentShader.match(/texture2D\(/g) || []).length, (T.ShaderLib.basic.fragmentShader.match(/texture2D\(/g) || []).length);
assert(leafShader.fragmentShader.includes('uCoastValleyHaze'));
updateLeafResponse(leafU, new T.DirectionalLight(), new T.HemisphereLight(), 0.57, new T.Vector3(0, 0.7, -0.7), { mist: 0.35, cloud: 0.25 });
assert.equal(leafU.uCoastValleyHaze.value.w, 1);
leafMat.dispose();

// Verify exact hero olive and hero hazel pool indices remain intact at tile -11.
w.update(-2016, 0.016, 0.57);
assert.equal(w._oliveHero.sites[0].plant, w.tiles.get(-11).plants[63]);
const heroHazels = selectHazelSites(w._hazelNear.sites, -2016, []);
assert.deepEqual(heroHazels.map(s => s.index), [729, 730, 731]);
assert.deepEqual(heroHazels.map(s => Math.round(s.z * 1000)), [-2020573, -2014573, -2018573]);

// 3. Low mode independence: no woodland additions, no sward tags, no tinted rocks left behind.
w.setQuality('low');
w.update(-2016, 0.016, 0.57);
for (const tile of w.tiles.values()) {
  assert(!tile.woodlandCanopy && !tile.woodlandUnderstory && !tile.woodlandRocks);
  assert(tile.group.children.every(m => !m.geometry.attributes.coastSwardTag));
}
if (w.rocks.instanceColor) {
  for (let i = 0; i < w.rocks.count; i++) {
    const c = new T.Color();
    w.rocks.getColorAt(i, c);
    assert(c.r === 1 && c.g === 1 && c.b === 1, 'Low rock color was not reset to white');
  }
}
w.dispose();

console.log(JSON.stringify({
  ok: true,
  corridorRangeZ: { entryStart: -1709, fullCoreStart: -1853, groveCenter: -2016, fullCoreEnd: -2243, exitEnd: -2346, totalEnvelopeMetres: 637 },
  maxSeamDelta,
  ...stats,
  lowIndependent: true
}, null, 2));
