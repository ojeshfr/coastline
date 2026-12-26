import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {swardTag, SWARD_FILES, createSwardUniforms} from './docs/sward-material.js';
import {coastRegion} from './docs/coast-regions.js';
import {L, WATER, cliffEdge, lookoutWeight, bridgeWeight, scenicWeight, overlookApronOuterOffset} from './docs/offroad-surface.js';

const clamp = x => Math.max(0, Math.min(1, x));
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function legacyInlandSwardTag(o, y, water, region, bridge, village, cliff, coarse, patch) {
  if (o <= 10.2 || o >= 245 || y <= water + .35 || bridge > .14 || cliff > .045) return [0, 0];
  const climate = clamp(.12 + .93 * region.moisture - .23 * region.exposure);
  const edge = sm(10.2, 15.9, o) * (1 - sm(145, 245, o));
  const protectedLand = (1 - sm(.01, .14, bridge)) * (1 - village * (1 - sm(36.6, 44.6, o))) * (1 - sm(.002, .045, cliff));
  const leafIsland = sm(.18, .79, .54 * coarse + .46 * patch);
  const habitat = .72 + .28 * climate;
  const amount = clamp(edge * protectedLand * habitat * (.16 + .84 * leafIsland));
  return [amount, amount > 0 ? climate : 0];
}

// 1. Backwards-compatible 9-arg fallback keeps all negative offsets excluded.
for (const z of [-2784, -105, 0]) {
  const c = coastRegion(z);
  assert.deepEqual(swardTag(-25, 0, WATER, c, 0, 0, 0, .54, .63), [0, 0]);
  assert.deepEqual(swardTag(-10.2, 0, WATER, c, 0, 0, 0, .54, .63), [0, 0]);
  // Inland branch remains exact.
  for (const o of [10.2, 10.3, 18, 50, 145, 244.9, 245]) {
    assert.deepEqual(
      swardTag(o, 2, WATER, c, 0, 0, 0, .54, .63),
      legacyInlandSwardTag(o, 2, WATER, c, 0, 0, 0, .54, .63)
    );
  }
}

// 2. Unit eligibility checks for seaward turf helper (non-grass, apron, shore, cliff, bridge, village, offshore).
const grassBase = [0.16, 0.30, 0.08]; // grass-like linear RGB
const rockBase = [0.22, 0.21, 0.19];  // neutral rock linear RGB
const sandBase = [0.55, 0.42, 0.28];  // warm sand linear RGB
const dryRegion = coastRegion(-105);
assert.equal(swardTag(-26, 0, WATER, dryRegion, 0, 0, 0, .6, .6, {base: rockBase, edge: 30, look: 1, apronOuter: -18.16})[0], 0);
assert.equal(swardTag(-26, 0, WATER, dryRegion, 0, 0, 0, .6, .6, {base: sandBase, edge: 30, look: 1, apronOuter: -18.16})[0], 0);
assert.equal(swardTag(-18.16, 0, WATER, dryRegion, 0, 0, 0, .6, .6, {base: grassBase, edge: 30, look: 1, apronOuter: -18.16})[0], 0);
assert.equal(swardTag(-18.50, 0, WATER, dryRegion, 0, 0, 0, .6, .6, {base: grassBase, edge: 30, look: 1, apronOuter: -18.16})[0], 0);
assert.equal(swardTag(-26, WATER + 1.65, WATER, dryRegion, 0, 0, 0, .6, .6, {base: grassBase, edge: 30, look: 1, apronOuter: -18.16})[0], 0);
assert.equal(swardTag(-26, 0, WATER, dryRegion, 0, 0, .05, .6, .6, {base: grassBase, edge: 30, look: 1, apronOuter: -18.16})[0], 0);
assert.equal(swardTag(-26, 0, WATER, dryRegion, .15, 0, 0, .6, .6, {base: grassBase, edge: 30, look: 1, apronOuter: -18.16})[0], 0);
assert.equal(swardTag(-26, 0, WATER, dryRegion, 0, .5, 0, .6, .6, {base: grassBase, edge: 30, look: 1, apronOuter: -18.16})[0], 0);
assert.equal(swardTag(-31, 0, WATER, dryRegion, 0, 0, 0, .6, .6, {base: grassBase, edge: 30, look: 1, apronOuter: -18.16})[0], 0);
const mildHeadland = swardTag(-28, 0, WATER, dryRegion, 0, 0, 0, .6, .6, {base: grassBase, edge: 30, look: 1, apronOuter: -18.16});
assert(mildHeadland[0] > 0.05 && mildHeadland[0] <= 0.68, `Expected mild coastal sward at headland, got ${mildHeadland[0]}`);
assert(mildHeadland[1] >= 0 && mildHeadland[1] <= 1);

// 3. Load actual docs/world.js to verify real vertex tags & shader invariants.
const url = new URL('./docs/world.js', import.meta.url);
const source = fs.readFileSync(url, 'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + new URL(p, url).href + b)
  .replaceAll('import.meta.url', JSON.stringify(url.href));
const m = await import('data:text/javascript;base64,' + Buffer.from(
  source + '\nexport {Batch, drawTerrain, landMaterial, roadX, terrainOffsets, cliffTag, rightCut};'
).toString('base64'));

// Shader invariants: zero extra texture samples or uniforms; inland branch exact.
const material = m.landMaterial(createSwardUniforms());
const shader = {uniforms: {}, vertexShader: T.ShaderLib.lambert.vertexShader, fragmentShader: T.ShaderLib.lambert.fragmentShader};
material.onBeforeCompile(shader);
assert.equal(shader.fragmentShader.match(/texture2DGradEXT\(uCoastSwardColor/g).length, 1);
assert.equal(shader.fragmentShader.match(/texture2DGradEXT\(uCoastSwardNormal/g).length, 1);
assert(shader.fragmentShader.includes('float swardSide=mix(1.,(1.-smoothstep(.002,.045,vCoastCliff.x))*(1.-smoothstep(.01,.035,floorG)),step(.5,vSeaward));'));
assert(shader.fragmentShader.includes('overlapGate*swardSide'));
assert(shader.fragmentShader.includes('float habitatMacro=clamp(vCoastSward.z,0.,1.)*(1.-step(.5,vSeaward))*'));
material.dispose();

// 4. Actual World vertex tags across overlook (-105, -2784), viaduct (-7), village (-3), and non-overlook (-5, 0).
const targetTiles = [-15, -7, -5, -3, -1, 0];
let seawardTagged = 0;
let inlandChecked = 0;
const zoneTagged = {'-105': 0, '-2784': 0};
for (const id of targetTiles) {
  for (const mobile of [true, false]) {
    const t = {mobile, ground: new m.Batch(), road: new m.Batch()};
    m.drawTerrain(t, id * L, mobile);
    const g = t.ground.geo();
    const rd = t.road.geo();
    assert(!rd.getAttribute('coastSwardTag'));
    const sw = g.getAttribute('coastSwardTag');
    if (mobile) {
      // Low quality: unchanged, no coastSwardTag attribute.
      assert(!sw, `Low tile ${id} must not carry coastSwardTag`);
      g.dispose();
      rd.dispose();
      continue;
    }
    const p = g.getAttribute('position');
    const cliff = g.getAttribute('coastCliffTag');
    for (let i = 0; i < sw.count; i++) {
      const z = p.getZ(i);
      const y = p.getY(i);
      const o = p.getX(i) - m.roadX(z);
      const w = sw.getX(i);
      const cl = sw.getY(i);
      assert(Number.isFinite(w) && w >= 0 && w <= 1);
      assert(Number.isFinite(cl) && cl >= 0 && cl <= 1);
      assert.equal(sw.getZ(i), 0);

      // Road & gravel shoulder excluded.
      if (Math.abs(o) <= 10.1999) assert.equal(w, 0, `Road/shoulder must be 0 at z=${z} o=${o}`);
      // Cliff faces excluded.
      if (cliff.getX(i) > 0.04501) assert.equal(w, 0, `Cliff face must be 0 at z=${z} o=${o}`);

      if (o < 0) {
        const edge = cliffEdge(z);
        const look = lookoutWeight(z);
        const br = bridgeWeight(z);
        const vil = scenicWeight(z, 'village', 43, 75);
        // Shore/sand/water excluded.
        if (y <= WATER + 1.65) assert.equal(w, 0, `Shore/water must be 0 at z=${z} o=${o} y=${y}`);
        // Overlook apron excluded.
        if (look > 0 && o >= overlookApronOuterOffset(z) - 0.35) {
          assert.equal(w, 0, `Overlook apron must be 0 at z=${z} o=${o}`);
        }
        // Bridge excluded.
        if (br > 0.14) assert.equal(w, 0, `Bridge must be 0 at z=${z} o=${o}`);
        // Village excluded.
        if (vil >= 0.45) assert.equal(w, 0, `Village seaward must be 0 at z=${z} o=${o}`);
        // Offshore / island rock beyond headland crest excluded.
        if (-o > edge + 0.5) assert.equal(w, 0, `Offshore rock must be 0 at z=${z} o=${o} edge=${edge}`);
        // Mild coastal cap.
        assert(w <= 0.6801, `Seaward sward must stay mild, got ${w} at z=${z} o=${o}`);
        if (w > 0.01) {
          seawardTagged++;
          if (Math.abs(z - (-105)) <= 20) zoneTagged['-105']++;
          if (Math.abs(z - (-2784)) <= 20) zoneTagged['-2784']++;
        }
      } else {
        inlandChecked++;
      }
    }
    g.dispose();
    rd.dispose();
  }
}
assert(seawardTagged > 0, 'Expected some safe seaward headland turf vertices to receive sward tag');
assert(zoneTagged['-105'] > 0, 'Expected seaward headland turf near z=-105 to receive sward tag');
assert(zoneTagged['-2784'] > 0, 'Expected seaward headland turf near z=-2784 to receive sward tag');

// 5. Low quality does not request sward textures.
const oldLoad = T.TextureLoader.prototype.load;
const oldDoc = globalThis.document;
let calls = 0;
T.TextureLoader.prototype.load = function() { calls++; return new T.Texture(); };
globalThis.document = {};
try {
  const lowWorld = Object.assign(Object.create(m.World.prototype), {
    quality: 'low', _disposed: false, _assetTextures: new Set(), _photoUniforms: createSwardUniforms()
  });
  lowWorld._loadSwardPhotos();
  assert.equal(calls, 0, 'Low quality must not load sward textures');
  assert.equal(lowWorld._photoUniforms.uCoastSwardMix.value, 0);
} finally {
  T.TextureLoader.prototype.load = oldLoad;
  if (oldDoc === undefined) delete globalThis.document;
  else globalThis.document = oldDoc;
}

console.log(JSON.stringify({
  ok: true,
  seawardTagged,
  zoneTagged,
  inlandChecked,
  swardFiles: SWARD_FILES.length,
  note: 'Source-only isolated test; actual WebGL visual before/after verification pending.'
}));
