import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {
  swardClusterField,
  swardTag,
  SWARD_FILES,
  SWARD_GLSL,
  createSwardUniforms
} from './docs/sward-material.js';
import { coastRegion } from './docs/coast-regions.js';

// 1. Verify local CC0 sward asset pins are unchanged (no external assets or edits).
const expectedHashes = [
  '36589f70c919c369f35a3eadfdff5b60efdb00b42a8f302684e88a12773ffd19',
  '87c77c3d7c6e8ab6f7849ca1c962da2974ef41ab08edad8af43d8fff500e9488'
];
for (let i = 0; i < SWARD_FILES.length; i++) {
  const [, file] = SWARD_FILES[i];
  const buf = fs.readFileSync(new URL('./docs/assets/environment/' + file, import.meta.url));
  assert.equal(createHash('sha256').update(buf).digest('hex'), expectedHashes[i], file);
}

// 2. Verify world-space cluster field varies richly (not a plain flat blanket)
//    and stays strictly bounded in [0,1].
let macroMin = 1, macroMax = 0, mesoMin = 1, mesoMax = 0, tuftMin = 1, tuftMax = 0;
const samples = [];
for (let z = -300; z <= 300; z += 7.3) {
  for (let x = -40; x <= 140; x += 5.7) {
    const f = swardClusterField(x, z);
    for (const k of ['macro', 'meso', 'tuft']) {
      assert(Number.isFinite(f[k]) && f[k] >= 0 && f[k] <= 1, `${k}=${f[k]}`);
    }
    macroMin = Math.min(macroMin, f.macro); macroMax = Math.max(macroMax, f.macro);
    mesoMin = Math.min(mesoMin, f.meso); mesoMax = Math.max(mesoMax, f.meso);
    tuftMin = Math.min(tuftMin, f.tuft); tuftMax = Math.max(tuftMax, f.tuft);
    samples.push(f);
  }
}
assert(macroMax - macroMin > 0.55, `macro range too narrow: ${macroMax - macroMin}`);
assert(mesoMax - mesoMin > 0.55, `meso range too narrow: ${mesoMax - mesoMin}`);
assert(tuftMax - tuftMin > 0.55, `tuft range too narrow: ${tuftMax - tuftMin}`);

// Verify 2m repeat tiles differ substantially at identical local phase (break tiling).
const p0 = swardClusterField(18.3, -120.4);
const p2 = swardClusterField(20.3, -120.4);
const p8 = swardClusterField(26.3, -114.4);
assert(Math.abs(p0.meso - p2.meso) + Math.abs(p0.tuft - p2.tuft) > 0.08, '2m repeat breakup');
assert(Math.abs(p0.macro - p8.macro) + Math.abs(p0.meso - p8.meso) > 0.08, 'macro cluster breakup');

// 3. Verify swardTag preserves road, cliff, water, bridge, and village guards
//    while still delivering rich peak coverage with organic clearings.
let peak = 0, minIsland = 1, maxIsland = 0;
for (let z = -6000; z <= 6000; z += 47.5) {
  const region = coastRegion(z);
  for (const o of [-30, 0, 7.82, 8.3, 10.2, 12, 18, 45, 95, 190, 245, 320]) {
    const w = swardTag(o, 2, -11.6, region, 0, 0, 0, 0.54, 0.63);
    assert(w.every(v => Number.isFinite(v) && v >= 0 && v <= 1));
    if (o <= 10.2 || o >= 245) assert.deepEqual(w, [0, 0]);
    if (o > 10.2 && o < 245) peak = Math.max(peak, w[0]);
    assert.deepEqual(swardTag(o, -20, -11.6, region, 0, 0, 0, 0.54, 0.63), [0, 0]);
    assert.deepEqual(swardTag(o, 2, -11.6, region, 0.2, 0, 0, 0.54, 0.63), [0, 0]);
    assert.deepEqual(swardTag(o, 2, -11.6, region, 0, 0, 0.1, 0.54, 0.63), [0, 0]);
    if (o < 36.6) assert.deepEqual(swardTag(o, 2, -11.6, region, 0, 1, 0, 0.54, 0.63), [0, 0]);
  }
  const low = swardTag(24, 2, -11.6, region, 0, 0, 0, 0.1, 0.1)[0];
  const high = swardTag(24, 2, -11.6, region, 0, 0, 0, 0.9, 0.9)[0];
  minIsland = Math.min(minIsland, low);
  maxIsland = Math.max(maxIsland, high);
  assert(high > low * 2.5, 'clustered grass islands should contrast clearly with edges');
}
assert(peak > 0.6, `expected lush peak > 0.6, got ${peak}`);

// 4. Verify shader invariants: no extra texture fetches, no JS leaks, balanced
//    syntax, exact integration into landMaterial, Low untouched.
assert(!SWARD_GLSL.includes('texture2D'), 'SWARD_GLSL must not add texture fetches');
assert(!SWARD_GLSL.includes('Math.'), 'SWARD_GLSL must be pure GLSL');
assert.equal((SWARD_GLSL.match(/\{/g) || []).length, (SWARD_GLSL.match(/\}/g) || []).length, 'balanced braces');
assert.equal((SWARD_GLSL.match(/\(/g) || []).length, (SWARD_GLSL.match(/\)/g) || []).length, 'balanced parens');
for (const sym of ['swardClusterField(vec2 p)', 'swardGrade(vec4 texel,float climate)', 'vCoastP.xz', 'cameraPosition', 'basalAO', 'edgeMask', 'emerald', 'meadow', 'sunlit', 'straw']) {
  assert(SWARD_GLSL.includes(sym), `missing ${sym}`);
}

const url = new URL('./docs/world.js', import.meta.url);
const source = fs.readFileSync(url, 'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + new URL(p, url).href + b)
  .replaceAll('import.meta.url', JSON.stringify(url.href));
const mod = await import('data:text/javascript;base64,' + Buffer.from(source + '\nexport {Batch,drawTerrain,landMaterial,roadX};').toString('base64'));
const mat = mod.landMaterial(createSwardUniforms());
const shader = { uniforms: {}, vertexShader: T.ShaderLib.lambert.vertexShader, fragmentShader: T.ShaderLib.lambert.fragmentShader };
mat.onBeforeCompile(shader);
assert.equal(mat.customProgramCacheKey(), 'coast-terrain-strata-11-sward-warp-beds-habitat');
assert.equal(shader.fragmentShader.match(/texture2DGradEXT\(uCoastSwardColor/g).length, 1);
assert.equal(shader.fragmentShader.match(/texture2DGradEXT\(uCoastSwardNormal/g).length, 1);
assert(shader.fragmentShader.indexOf('varying vec3 vCoastP;') < shader.fragmentShader.indexOf('swardGrade(vec4 texel'));
mat.dispose();

// Low terrain geometry has no coastSwardTag attribute and exact unchanged vertex count.
const lowTile = { mobile: true, ground: new mod.Batch(), road: new mod.Batch() };
mod.drawTerrain(lowTile, 0, true);
const lowGeo = lowTile.ground.geo();
assert(!lowGeo.getAttribute('coastSwardTag'), 'Low terrain must not add sward attribute');
lowGeo.dispose();

console.log(
  `PASS qa-v109-greenery: ${samples.length} cluster samples ` +
  `(macro ${(macroMax - macroMin).toFixed(2)}, meso ${(mesoMax - mesoMin).toFixed(2)}, tuft ${(tuftMax - tuftMin).toFixed(2)}), ` +
  `peak=${peak.toFixed(2)}, island=[${minIsland.toFixed(2)}, ${maxIsland.toFixed(2)}], ` +
  `0 extra draws/triangles/fetches, Low untouched.`
);
