// V108 deterministic wet-road reflection coherence checks (no browser/GPU/network).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { wetRoadMaskGLSL, wetRoadReference } from './docs/road-wet.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

function findDeepPuddle({ wetness = 0.96, rain = 0 } = {}) {
  for (let z = 0; z < 160; z += 1.5) {
    for (let o = -6.2; o <= 6.2; o += 0.4) {
      if (Math.abs(o) < 0.4 || Math.abs(Math.abs(o) - 3.5) < 0.35) continue;
      const sample = wetRoadReference({ o, z, wetness, rain, dist: 10 });
      if (sample.puddleRaw > 0.999 && sample.paint === 0) return { o, z };
    }
  }
  throw new Error('Could not locate a bare deep-puddle sample point.');
}

check('dry frames remain strictly neutral', () => {
  const s = wetRoadReference({ o: 2.1, z: 18, wetness: 0, rain: 0, dist: 10 });
  assert.equal(s.film, 0);
  assert.equal(s.puddle, 0);
  assert.equal(s.puddleRaw, 0);
  assert.equal(s.damp, 0);
  assert.equal(s.paint, 0);
  assert.equal(s.dark, 1);
  assert.equal(s.roughness, 0.91);
  assert.equal(s.clearcoat, 0);
  assert.equal(s.specular, 1);
});

check('shallow damp road stays free of pooling', () => {
  const s = wetRoadReference({ o: 5.9, z: 12, wetness: 0.25, rain: 0.1, dist: 12 });
  assert.equal(s.puddleRaw, 0);
  assert.equal(s.puddle, 0);
  assert.equal(s.damp, 0);
  assert.ok(s.film > 0, 'wet film should still develop');
});

check('calm near puddles stay reflective with subtle breakup', () => {
  const samples = [];
  for (let z = 0; z < 180; z += 2) {
    for (let o = -6.2; o <= 6.2; o += 0.5) {
      if (Math.abs(o) < 0.4 || Math.abs(Math.abs(o) - 3.5) < 0.35) continue;
      const s = wetRoadReference({ o, z, wetness: 0.96, rain: 0, dist: 10 });
      if (s.puddleRaw > 0.999 && s.paint === 0) samples.push(s);
    }
  }
  assert.ok(samples.length >= 10, `expected >= 10 deep puddle samples, got ${samples.length}`);
  for (const s of samples) {
    assert.ok(s.puddle >= 0.859 && s.puddle <= 1.0, `unexpected puddle ${s.puddle}`);
    assert.ok(s.coatRoughness >= 0.075 && s.coatRoughness <= 0.095, `unexpected coatRoughness ${s.coatRoughness}`);
    assert.ok(s.clearcoat >= 0.99, `near calm puddle should keep rich wet coat`);
  }
  const vals = samples.map(s => s.puddle);
  assert.ok(Math.max(...vals) - Math.min(...vals) > 0.01, 'puddle interior should have subtle organic breakup');
});

check('active rain softens puddle mirror sharpness without brightening albedo', () => {
  const { o, z } = findDeepPuddle();
  const calm = wetRoadReference({ o, z, wetness: 0.96, rain: 0, dist: 10 });
  const lightRain = wetRoadReference({ o, z, wetness: 0.96, rain: 0.3, dist: 10 });
  const heavyRain = wetRoadReference({ o, z, wetness: 0.96, rain: 0.85, dist: 10 });

  assert.ok(lightRain.puddle < calm.puddle, 'light rain should soften puddle mirror slightly');
  assert.ok(heavyRain.puddle < lightRain.puddle, 'heavy rain should soften puddle mirror further');
  assert.ok(heavyRain.coatRoughness > calm.coatRoughness + 0.015, 'heavy rain should raise coatRoughness');
  assert.ok(heavyRain.coatRoughness <= 0.13, 'rainy near puddle should remain visibly glossy');
  assert.equal(heavyRain.puddleRaw, calm.puddleRaw, 'raw puddle depth mask should stay unchanged');
  assert.ok(heavyRain.dark <= calm.dark + 1e-9, 'albedo darkening must not wash out in rain');
});

check('distance fade reduces horizon glare while keeping pools dark', () => {
  const { o, z } = findDeepPuddle();
  const near = wetRoadReference({ o, z, wetness: 0.96, rain: 0.4, dist: 12 });
  const mid = wetRoadReference({ o, z, wetness: 0.96, rain: 0.4, dist: 50 });
  const far = wetRoadReference({ o, z, wetness: 0.96, rain: 0.4, dist: 90 });

  assert.ok(near.puddle > mid.puddle && mid.puddle > far.puddle, 'puddle mirror should fade monotonically with distance');
  assert.ok(near.coatRoughness < mid.coatRoughness && mid.coatRoughness < far.coatRoughness, 'coatRoughness should rise with distance');
  assert.ok(far.coatRoughness >= 0.11, 'distant puddle should not remain a razor-sharp mirror');
  assert.ok(Math.abs(far.dark - near.dark) < 0.02, 'distant puddle albedo should remain richly dark');
});

check('far=1 backwards-compatible parameter matches dist>=78 fade', () => {
  const { o, z } = findDeepPuddle();
  const byFar = wetRoadReference({ o, z, wetness: 0.96, rain: 0, far: 1 });
  const byDist = wetRoadReference({ o, z, wetness: 0.96, rain: 0, dist: 90 });
  assert.equal(byFar.puddle, byDist.puddle);
  assert.equal(byFar.coatRoughness, byDist.coatRoughness);
  assert.equal(byFar.dark, byDist.dark);
});

check('painted lane markings avoid peak mirror glare in puddles', () => {
  const { o, z } = findDeepPuddle();
  const bare = wetRoadReference({ o, z, luma: 0.06, wetness: 0.96, rain: 0.2, dist: 10 });
  const painted = wetRoadReference({ o, z, luma: 0.60, wetness: 0.96, rain: 0.2, dist: 10 });
  assert.ok(painted.paint > 0.9, 'high luma should register as paint');
  assert.ok(painted.puddle < bare.puddle * 0.8, 'painted region should soften specular mirror glare');
  assert.ok(painted.coatRoughness > bare.coatRoughness + 0.015, 'painted region should have softer coat roughness');
});

check('GLSL shader invariants, single-pass, balanced delimiters, and unchanged siblings', () => {
  assert.ok(wetRoadMaskGLSL.includes('wetPuddleRaw'), 'GLSL should track wetPuddleRaw');
  assert.ok(wetRoadMaskGLSL.includes('wetNearFade'), 'GLSL should apply distance fade');
  assert.ok(wetRoadMaskGLSL.includes('wetBreak'), 'GLSL should apply subtle spatial breakup');
  assert.ok(wetRoadMaskGLSL.includes('wetRainSoft'), 'GLSL should soften glare in active rain');
  assert.ok(wetRoadMaskGLSL.includes('wetPaintSoft'), 'GLSL should soften glare on road paint');
  assert.ok(wetRoadMaskGLSL.includes('wetPuddleRaw*.22'), 'wetDark should use wetPuddleRaw');
  assert.equal((wetRoadMaskGLSL.match(/length\(cameraPosition-vWetWorld\)/g) || []).length, 1, 'wetDist should be computed once');
  assert.ok(!wetRoadMaskGLSL.includes('texture2D'), 'no extra texture fetches allowed');
  assert.ok(!wetRoadMaskGLSL.includes('sampler2D'), 'no new samplers allowed');

  let braces = 0;
  let parens = 0;
  for (const ch of wetRoadMaskGLSL) {
    if (ch === '{') braces++;
    else if (ch === '}') braces--;
    else if (ch === '(') parens++;
    else if (ch === ')') parens--;
    assert.ok(braces >= 0 && parens >= 0, 'unbalanced closing delimiter in wetRoadMaskGLSL');
  }
  assert.equal(braces, 0, 'unbalanced braces in wetRoadMaskGLSL');
  assert.equal(parens, 0, 'unbalanced parens in wetRoadMaskGLSL');

  const postfx = fs.readFileSync(new URL('./docs/road-postfx.js', import.meta.url), 'utf8');
  assert.ok(postfx.includes('POSTFX_IDLE_RETAIN_MS=5000'), 'speedFX idle cache retention preserved');
  assert.ok(postfx.includes("quality!=='high'"), 'speedFX Low quality fallback preserved');

  const world = fs.readFileSync(new URL('./docs/world.js', import.meta.url), 'utf8');
  assert.ok(world.includes('lowRoadMaterial'), 'Low road material fallback preserved');
  assert.ok(world.includes('${wetRoadMaskGLSL}'), 'world.js consumes wetRoadMaskGLSL');
});

console.log(`\nALL ${passed} V108 wet-reflection checks passed.`);
