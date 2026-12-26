import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  NAV_DEFAULTS,
  wrapAngle,
  navQuantizedKey,
  headingCompass,
  clipSegmentToRect,
  projectNavPoint,
  buildPorscheNavMap,
} from './docs/porsche-nav-map.js';

const src = fs.readFileSync('./docs/porsche-nav-map.js', 'utf8');

// Purity: zero DOM, Canvas, Three.js, or network dependencies.
assert.equal(/\b(document|window|navigator|fetch|XMLHttpRequest|OffscreenCanvas|THREE)\b/.test(src), false,
  'docs/porsche-nav-map.js must remain pure without DOM/Canvas/Three/network globals');

// NAV_DEFAULTS viewport legibility invariants against docs/porsche-instruments.js 512x168 map layout.
assert.equal(Object.isFrozen(NAV_DEFAULTS), true, 'NAV_DEFAULTS must be frozen');
assert.equal(NAV_DEFAULTS.roadWidthM, 14.86, 'roadWidthM must preserve actual road width');
const mapX = 12;
const mapY = 31;
const mapW = 382;
const mapH = 127;
const clipTop = mapY + 2;
const clipBottom = mapY + mapH - 2;
const originX = mapX + mapW * 0.5;
const originY = mapY + mapH - 27;
const scale = NAV_DEFAULTS.scalePxPerM;

assert.ok(scale > 0.56, 'scalePxPerM should improve zoom/legibility over 0.56');
assert.ok(NAV_DEFAULTS.roadWidthM * scale > 8, 'projected road ribbon must exceed 8px floor');
assert.ok((originY - clipTop) / scale < NAV_DEFAULTS.ahead, 'ahead sample range must extend beyond top clip');
assert.ok((clipBottom - originY) / scale < NAV_DEFAULTS.behind, 'behind sample range must extend beyond bottom clip');
for (const rangeM of [50, 100, 150]) {
  const gy = originY - rangeM * scale;
  assert.ok(gy > clipTop && gy < clipBottom, `${rangeM}m range gridline must stay inside map viewport`);
}
const barRight = mapX + 10 + NAV_DEFAULTS.scaleBarM * scale;
assert.ok(barRight < originX - 40, 'metric scale bar must remain well clear of center heading arrow');

// wrapAngle
assert.ok(Math.abs(wrapAngle(0)) < 1e-12);
assert.ok(Math.abs(wrapAngle(2 * Math.PI)) < 1e-12);
assert.ok(Math.abs(wrapAngle(-2 * Math.PI)) < 1e-12);
assert.ok(Math.abs(wrapAngle(Math.PI / 2) - Math.PI / 2) < 1e-12);
assert.ok(Math.abs(wrapAngle(-Math.PI / 2) + Math.PI / 2) < 1e-12);
assert.ok(Math.abs(Math.abs(wrapAngle(3 * Math.PI)) - Math.PI) < 1e-12);

// headingCompass
assert.deepEqual(headingCompass(0), { degrees: 0, cardinal: 'N' });
assert.deepEqual(headingCompass(-Math.PI / 2), { degrees: 90, cardinal: 'E' });
assert.deepEqual(headingCompass(Math.PI), { degrees: 180, cardinal: 'S' });
assert.deepEqual(headingCompass(-Math.PI), { degrees: 180, cardinal: 'S' });
assert.deepEqual(headingCompass(Math.PI / 2), { degrees: 270, cardinal: 'W' });
assert.equal(headingCompass(NaN), null);
assert.equal(headingCompass(Infinity), null);

// navQuantizedKey: fail-closed, wrap-seam periodic invariance, and jitter suppression.
assert.equal(navQuantizedKey({ x: NaN, z: 0, heading: 0 }), 'invalid');
assert.equal(navQuantizedKey({ x: 0, z: Infinity, heading: 0 }), 'invalid');
assert.equal(navQuantizedKey({ x: 0, z: 0, heading: undefined }), 'invalid');

const k0 = navQuantizedKey({ x: 1, z: 10, heading: 0 });
assert.equal(navQuantizedKey({ x: 1, z: 10, heading: 2 * Math.PI }), k0, '0 and 2pi must share cache key');
assert.equal(navQuantizedKey({ x: 1, z: 10, heading: -2 * Math.PI }), k0, '0 and -2pi must share cache key');

const kPi = navQuantizedKey({ x: 1, z: 10, heading: Math.PI });
assert.equal(navQuantizedKey({ x: 1, z: 10, heading: -Math.PI }), kPi, 'pi and -pi must share cache key');
assert.equal(navQuantizedKey({ x: 1, z: 10, heading: 3 * Math.PI }), kPi, 'pi and 3pi must share cache key');

assert.equal(navQuantizedKey({ x: 1.1, z: 10.2, heading: 0.002 }), k0, 'sub-pixel jitter must not bust cache key');
assert.notEqual(navQuantizedKey({ x: 2, z: 10, heading: 0 }), k0, 'meaningful lateral move must update key');
assert.notEqual(navQuantizedKey({ x: 1, z: 12, heading: 0 }), k0, 'meaningful forward move must update key');
assert.notEqual(navQuantizedKey({ x: 1, z: 10, heading: 0.1 }), k0, 'meaningful heading change must update key');
assert.notEqual(navQuantizedKey({ x: 1, z: 10, heading: 0, freeRoam: true }), k0, 'freeRoam flag must update key');
assert.notEqual(navQuantizedKey({ x: 1, z: 10, heading: 0, reversing: true }), k0, 'reversing flag must update key');

// clipSegmentToRect
assert.deepEqual(clipSegmentToRect(-10, 5, 20, 5, 0, 0, 10, 10), [0, 5, 10, 5]);
assert.deepEqual(clipSegmentToRect(2, 3, 8, 7, 0, 0, 10, 10), [2, 3, 8, 7]);
assert.equal(clipSegmentToRect(-10, -10, -1, -1, 0, 0, 10, 10), null);
assert.equal(clipSegmentToRect(NaN, 0, 5, 5, 0, 0, 10, 10), null);

// projectNavPoint
assert.deepEqual(projectNavPoint({ rightM: 10, forwardM: 20 }, { originX: 200, originY: 130, scale: 0.5 }), [205, 120]);

// buildPorscheNavMap: fail-closed
assert.equal(buildPorscheNavMap({ x: NaN, z: 0, heading: 0, roadX: () => 0 }), null);
assert.equal(buildPorscheNavMap({ x: 0, z: 0, heading: 0, roadX: null }), null);
assert.equal(buildPorscheNavMap({ x: 0, z: 0, heading: 0, roadX: () => NaN }), null);

// Straight road north
const straight = buildPorscheNavMap({ x: 2.5, z: -100, heading: 0, roadX: () => 0 });
assert.ok(straight, 'straight road map should build');
assert.equal(straight.sense, 1);
assert.equal(straight.reversing, false);
assert.ok(Math.abs(straight.arrowRotationRad) < 1e-9);
assert.equal(straight.lateralOffsetM, 2.5);
assert.ok(straight.sampleCount <= NAV_DEFAULTS.maxSamples);
assert.deepEqual(straight.behind[straight.behind.length - 1], straight.ahead[0], 'behind and ahead must meet seamlessly');
for (let i = 1; i < straight.samples.length; i++) {
  assert.ok(straight.samples[i].forwardM > straight.samples[i - 1].forwardM, 'straight road samples must advance forward');
}

// Rightward steering rotates arrow positively (clockwise) relative to road tangent.
const steeredRight = buildPorscheNavMap({ x: 0, z: 0, heading: -0.25, roadX: () => 0 });
assert.ok(steeredRight.arrowRotationRad > 0, 'rightward heading relative to tangent must yield positive arrow rotation');

// Reversing preserves forward road orientation while flagging reversing state.
const rev = buildPorscheNavMap({ x: 0, z: 0, heading: 0, reversing: true, roadX: () => 0 });
assert.equal(rev.sense, 1);
assert.equal(rev.reversing, true);

// Free-roam U-turn flips road sense to follow driver heading.
const uturn = buildPorscheNavMap({ x: 0, z: 0, heading: Math.PI, freeRoam: true, roadX: () => 0 });
assert.equal(uturn.sense, -1);
assert.ok(Math.abs(uturn.arrowRotationRad) < 1e-9);

// Curved road with custom roadMetric stays finite and bounded.
const curveRoad = z => Math.sin(z * 0.01) * 18;
const curveMetric = z => Math.hypot(1, Math.cos(z * 0.01) * 0.18);
const curved = buildPorscheNavMap({
  x: curveRoad(-200),
  z: -200,
  heading: -0.1,
  roadX: curveRoad,
  roadMetric: curveMetric,
});
assert.ok(curved && curved.sampleCount >= 8 && curved.sampleCount <= NAV_DEFAULTS.maxSamples);
assert.ok(curved.samples.every(pt => Number.isFinite(pt.rightM) && Number.isFinite(pt.forwardM)));

console.log('qa-v105-cockpit-map PASS', {
  scalePxPerM: NAV_DEFAULTS.scalePxPerM,
  roadWidthPx: Number((NAV_DEFAULTS.roadWidthM * NAV_DEFAULTS.scalePxPerM).toFixed(2)),
  sampleCountStraight: straight.sampleCount,
  sampleCountCurved: curved.sampleCount,
});
