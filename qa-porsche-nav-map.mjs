import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as T from './docs/vendor/three.module.js';
import { roadX, roadSlope, roadMetric } from './docs/road.js';
import {
  NAV_DEFAULTS,
  wrapAngle,
  navQuantizedKey,
  headingCompass,
  clipSegmentToRect,
  projectNavPoint,
  buildPorscheNavMap,
} from './docs/porsche-nav-map.js';
import {
  buildPorscheInstruments,
  updatePorscheInstruments,
  porscheInstrumentsMeta,
  disposePorscheInstruments,
} from './docs/porsche-instruments.js';

const home = path.dirname(fileURLToPath(import.meta.url));
const near = (a, b, eps = 1e-4, msg = '') => {
  assert.ok(Math.abs(a - b) <= eps, `${msg} expected ${a} ~= ${b} (eps ${eps})`);
};

function makeRecordingCanvasFactory() {
  const created = [];
  const factory = (width, height) => {
    const texts = [];
    const strokes = [];
    let currentSegments = 0;
    const makeGrad = () => ({ addColorStop() {} });
    const ctx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      clearRect() { texts.length = 0; strokes.length = 0; },
      drawImage() {},
      beginPath() { currentSegments = 0; },
      closePath() {},
      moveTo(x, y) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y), 'non-finite moveTo');
      },
      lineTo(x, y) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y), 'non-finite lineTo');
        currentSegments++;
      },
      quadraticCurveTo() {},
      arc() {},
      fill() {},
      stroke() {
        strokes.push({
          strokeStyle: this.strokeStyle,
          lineWidth: this.lineWidth,
          segments: currentSegments,
        });
      },
      fillRect() {},
      fillText(value, x, y) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y), 'non-finite fillText');
        texts.push({ text: String(value), x, y, fillStyle: this.fillStyle, font: this.font });
      },
    };
    ctx.createRadialGradient = makeGrad;
    ctx.createLinearGradient = makeGrad;
    const canvas = {
      width,
      height,
      texts,
      strokes,
      getContext(type) { return type === '2d' ? ctx : null; },
    };
    created.push(canvas);
    return canvas;
  };
  return { factory, created };
}

function makeCenterScreenModel() {
  const geom = new T.BufferGeometry();
  // Exact valid component in CENTER_SCREEN_GATE (aspect 2.6, planar, below eye).
  const verts = new Float32Array([
    -0.08, 0.77, -0.38,  0.22, 0.77, -0.38,  0.22, 0.885, -0.38,
    -0.08, 0.77, -0.38,  0.22, 0.885, -0.38, -0.08, 0.885, -0.38,
  ]);
  geom.setAttribute('position', new T.BufferAttribute(verts, 3));
  const mesh = new T.Mesh(geom, new T.MeshStandardMaterial({ name: 'mat_cab_screen_cover' }));
  mesh.name = 'body_screen_cover';
  const model = new T.Group();
  model.add(mesh);
  model.updateMatrixWorld(true);
  return { model, mesh };
}

let passed = 0;
async function test(label, fn) {
  await fn();
  passed++;
  console.log('PASS', label);
}

await test('straight road projection preserves lateral offset and ahead/behind split', () => {
  const straight = () => 0;
  const flatMetric = () => 1;
  const navRight = buildPorscheNavMap({
    x: 5.25, z: -100, heading: 0, freeRoam: false, roadX: straight, roadMetric: flatMetric,
  });
  assert.ok(navRight);
  assert.equal(navRight.sense, 1);
  near(navRight.lateralOffsetM, 5.25, 1e-6, 'right-lane offset');
  near(navRight.arrowRotationDeg, 0, 1e-6, 'aligned arrow');
  assert.equal(navRight.samples[navRight.splitIndex].distM, 0);
  near(navRight.samples[navRight.splitIndex].rightM, -5.25, 1e-6, 'road centerline left of driver');
  near(navRight.samples[navRight.splitIndex].forwardM, 0, 1e-6);
  assert.ok(navRight.ahead[navRight.ahead.length - 1].forwardM > 170, 'ahead reaches lookahead');
  assert.ok(navRight.behind[0].forwardM < -40, 'behind reaches rear span');
  assert.equal(navRight.ahead[0], navRight.behind[navRight.behind.length - 1], 'split shares driver station');

  const navLeft = buildPorscheNavMap({
    x: -5.25, z: -100, heading: 0, freeRoam: false, roadX: straight, roadMetric: flatMetric,
  });
  near(navLeft.lateralOffsetM, -5.25, 1e-6, 'left-lane offset');
  near(navLeft.samples[navLeft.splitIndex].rightM, 5.25, 1e-6, 'road centerline right of driver');

  // Large off-center lateral offset remains unclipped in raw map coordinates.
  const navFar = buildPorscheNavMap({
    x: 80, z: 0, heading: 0, freeRoam: true, roadX: straight, roadMetric: flatMetric,
  });
  near(navFar.samples[navFar.splitIndex].rightM, -80, 1e-6);
});

await test('free roam U-turn reverses sense and lane side; reversing keeps orientation', () => {
  const straight = () => 0;
  const flatMetric = () => 1;

  // Driver turned around facing south (+Z) in southbound lane (x = -5.25).
  const uturn = buildPorscheNavMap({
    x: -5.25, z: -50, heading: Math.PI, freeRoam: true, roadX: straight, roadMetric: flatMetric,
  });
  assert.ok(uturn);
  assert.equal(uturn.sense, -1, 'U-turn must flip route sense south');
  near(uturn.arrowRotationDeg, 0, 1e-4, 'arrow points straight up along southbound route');
  near(uturn.samples[uturn.splitIndex].rightM, -5.25, 1e-5, 'centerline is to left of southbound right-lane driver');
  assert.ok(uturn.ahead[uturn.ahead.length - 1].z > uturn.z, 'ahead advances toward +Z when facing south');
  assert.ok(uturn.behind[0].z < uturn.z, 'behind trails toward -Z when facing south');
  assert.ok(uturn.ahead[uturn.ahead.length - 1].forwardM > 170, 'ahead stays positive forwardM');
  assert.ok(uturn.behind[0].forwardM < -40, 'behind stays negative forwardM');

  // Outside freeRoam, facing opposite does not flip route sense; arrow rotates 180 deg.
  const nonFree = buildPorscheNavMap({
    x: 0, z: 0, heading: Math.PI, freeRoam: false, roadX: straight, roadMetric: flatMetric,
  });
  assert.equal(nonFree.sense, 1);
  near(Math.abs(nonFree.arrowRotationDeg), 180, 1e-4);

  // Reversing while facing north preserves northbound map orientation and marks reversing.
  const rev = buildPorscheNavMap({
    x: 5.25, z: -50, heading: 0, freeRoam: true, reversing: true, roadX: straight, roadMetric: flatMetric,
  });
  assert.equal(rev.sense, 1);
  assert.equal(rev.reversing, true);
  near(rev.arrowRotationDeg, 0, 1e-6);
  assert.ok(rev.ahead[rev.ahead.length - 1].z < rev.z);
});

await test('curving real Coastline roadX/roadMetric projects smooth bends and arrow yaw', () => {
  for (const z0 of [0, -220, -640]) {
    const tangent = Math.atan(roadSlope(z0));
    const nav = buildPorscheNavMap({
      x: roadX(z0) + 4.5,
      z: z0,
      heading: tangent - 0.35, // steering right relative to road tangent
      freeRoam: true,
      roadX,
      roadMetric,
    });
    assert.ok(nav);
    assert.equal(nav.sense, 1);
    assert.ok(nav.sampleCount > 10 && nav.sampleCount <= NAV_DEFAULTS.maxSamples);
    assert.ok(nav.arrowRotationDeg > 18 && nav.arrowRotationDeg < 22, 'right steer rotates arrow clockwise');
    const maxLat = Math.max(...nav.samples.map(p => Math.abs(p.rightM)));
    assert.ok(maxLat > 1, `expected visible curve lateral deviation at z=${z0}, got ${maxLat}`);
    // Ahead distances increase monotonically away from driver.
    for (let i = 1; i < nav.ahead.length; i++) {
      assert.ok(nav.ahead[i].forwardM > nav.ahead[i - 1].forwardM - 1e-4);
    }
    for (let i = 1; i < nav.behind.length; i++) {
      assert.ok(nav.behind[i].forwardM > nav.behind[i - 1].forwardM - 1e-4);
    }
  }
});

await test('bounded sampling, compass bearing, Liang-Barsky clip, and cache key', () => {
  // Sample count stays strictly bounded even with extreme range and tiny step.
  const bounded = buildPorscheNavMap({
    x: 0, z: 0, heading: 0, roadX, roadMetric, ahead: 500, behind: 200, step: 0.5, maxSamples: 16,
  });
  assert.ok(bounded);
  assert.ok(bounded.sampleCount <= 16, 'sample count exceeded maxSamples: ' + bounded.sampleCount);

  // Compass convention matches Coastline (-Z north, right turn decreases heading).
  assert.deepEqual(headingCompass(0), { degrees: 0, cardinal: 'N' });
  assert.deepEqual(headingCompass(-Math.PI / 2), { degrees: 90, cardinal: 'E' });
  assert.deepEqual(headingCompass(Math.PI), { degrees: 180, cardinal: 'S' });
  assert.deepEqual(headingCompass(Math.PI / 2), { degrees: 270, cardinal: 'W' });
  assert.equal(headingCompass(NaN), null);
  near(wrapAngle(Math.PI * 3), Math.PI, 1e-6);

  // Segment clipping.
  assert.deepEqual(clipSegmentToRect(10, 10, 20, 20, 0, 0, 100, 100), [10, 10, 20, 20]);
  assert.equal(clipSegmentToRect(-20, 10, -5, 10, 0, 0, 100, 100), null);
  const crossed = clipSegmentToRect(-10, 50, 110, 50, 0, 0, 100, 100);
  assert.deepEqual(crossed, [0, 50, 100, 50]);
  const vert = clipSegmentToRect(50, -20, 50, 20, 0, 0, 100, 100);
  assert.deepEqual(vert, [50, 0, 50, 20]);
  assert.equal(clipSegmentToRect(150, -20, 150, 20, 0, 0, 100, 100), null);

  // Projection matches isotropic pixels-per-metre convention.
  assert.deepEqual(projectNavPoint({ rightM: 10, forwardM: 20 }, { originX: 200, originY: 130, scale: 0.5 }), [205, 120]);

  // Quantized key ignores sub-threshold jitter and triggers on meaningful movement or state change.
  const k0 = navQuantizedKey({ x: 5.01, z: -10.02, heading: 0.001, freeRoam: true, reversing: false });
  const kTiny = navQuantizedKey({ x: 5.02, z: -10.05, heading: 0.002, freeRoam: true, reversing: false });
  const kMoved = navQuantizedKey({ x: 5.5, z: -10.02, heading: 0.001, freeRoam: true, reversing: false });
  const kTurn = navQuantizedKey({ x: 5.01, z: -10.02, heading: 0.1, freeRoam: true, reversing: false });
  const kRev = navQuantizedKey({ x: 5.01, z: -10.02, heading: 0.001, freeRoam: true, reversing: true });
  assert.equal(k0, kTiny);
  assert.notEqual(k0, kMoved);
  assert.notEqual(k0, kTurn);
  assert.notEqual(k0, kRev);
  assert.equal(navQuantizedKey({ x: NaN, z: 0, heading: 0 }), 'invalid');
});

await test('invalid inputs fail closed with null and never synthesize a route', () => {
  assert.equal(buildPorscheNavMap(), null);
  assert.equal(buildPorscheNavMap({ x: NaN, z: 0, heading: 0, roadX }), null);
  assert.equal(buildPorscheNavMap({ x: 0, z: Infinity, heading: 0, roadX }), null);
  assert.equal(buildPorscheNavMap({ x: 0, z: 0, heading: undefined, roadX }), null);
  assert.equal(buildPorscheNavMap({ x: 0, z: 0, heading: 0, roadX: null }), null);
  assert.equal(buildPorscheNavMap({ x: 0, z: 0, heading: 0, roadX: () => NaN }), null);
  assert.equal(buildPorscheNavMap({ x: 0, z: 0, heading: 0, roadX: z => (z < -20 ? Infinity : 0) }), null);

  // Invalid roadMetric safely falls back to 2D slope derivative instead of breaking.
  const okFallback = buildPorscheNavMap({
    x: 0, z: 0, heading: 0, roadX, roadMetric: () => -5,
  });
  assert.ok(okFallback && okFallback.sampleCount > 10);
});

await test('porsche-instruments lifecycle: unavailable, live map, cache, roadX swap, cap, dispose', () => {
  const { model, mesh } = makeCenterScreenModel();
  const { factory, created } = makeRecordingCanvasFactory();
  const state = buildPorscheInstruments(model, {
    eyeLocalInModel: new T.Vector3(-0.3399, 1.0505, 0.2775),
    vehicleCenterInModel: new T.Vector3(0, 0, 0),
    canvasFactory: factory,
  });
  assert.equal(state.centerScreenMounted, true);
  assert.equal(state.newDynamicCanvasCount, 1);
  assert.equal(created.length, 2, 'only 1 static + 1 dynamic canvas for center screen');
  const dyn = state.screen.dynamicCanvas;
  const texSnap = state.screen.texture;
  const matSnap = state.screen.material;
  const geoSnap = state.screen.geometry;

  // 1) Unavailable state renders explicit notice and zero route strokes.
  updatePorscheInstruments(state, {
    speed: 10, gear: 2, rpm: 2800, x: NaN, z: 0, heading: 0, roadX,
    dt: 0.1, forceDisplay: true, active: true, quality: 'high',
  });
  assert.ok(dyn.texts.some(t => t.text === 'NAVIGATION UNAVAILABLE'));
  assert.equal(porscheInstrumentsMeta(state).nav.available, false);
  assert.equal(dyn.strokes.some(s => s.strokeStyle === '#c0e2d2'), false, 'no ahead route line when unavailable');

  // 2) Valid coordinates paint real route, scale bar, compass, and compact speed/gear.
  const z0 = -120;
  const x0 = roadX(z0) + 5.25;
  const h0 = Math.atan(roadSlope(z0));
  updatePorscheInstruments(state, {
    speed: 20, gear: 3, rpm: 3800, distance: 840, driveMode: 'freeroam', weatherLabel: 'Clear',
    x: x0, z: z0, heading: h0, freeRoam: true, reversing: false, roadX, roadMetric,
    dt: 0.1, forceDisplay: true, active: true, quality: 'high',
  });
  assert.equal(porscheInstrumentsMeta(state).nav.available, true);
  assert.ok(dyn.texts.some(t => t.text === '100 m'), 'scale bar label missing');
  assert.ok(dyn.texts.some(t => t.text === '72'), 'compact speed missing');
  assert.ok(dyn.texts.some(t => t.text === '3'), 'compact gear missing');
  assert.ok(dyn.texts.some(t => t.text === '0.84 KM'), 'trip km missing');
  assert.ok(dyn.strokes.some(s => s.strokeStyle === '#c0e2d2' && s.segments >= 2), 'ahead route line missing');
  assert.ok(dyn.strokes.some(s => s.strokeStyle === '#5f7d82' && s.segments >= 1), 'behind route line missing');

  // 3) Stationary jitter causes zero repaints; roadX swap at same coords triggers repaint.
  const paintsBefore = state.screenPaintCount;
  for (let i = 0; i < 30; i++) {
    updatePorscheInstruments(state, {
      speed: 20, gear: 3, rpm: 3800 + (i % 2) * 400, distance: 840, driveMode: 'freeroam', weatherLabel: 'Clear',
      x: x0 + 0.01, z: z0 - 0.01, heading: h0 + 0.001, freeRoam: true, reversing: false, roadX, roadMetric,
      dt: 1 / 60, active: true, quality: 'high',
    });
  }
  assert.equal(state.screenPaintCount, paintsBefore, 'stationary jitter and RPM-only changes must not repaint nav screen');

  const altRoad = z => 12 * Math.sin(z / 90);
  updatePorscheInstruments(state, {
    speed: 20, gear: 3, rpm: 3800, distance: 840, driveMode: 'freeroam', weatherLabel: 'Clear',
    x: x0, z: z0, heading: h0, freeRoam: true, reversing: false, roadX: altRoad, roadMetric: () => 1,
    dt: 0.1, active: true, quality: 'high',
  });
  assert.equal(state.screenPaintCount, paintsBefore + 1, 'swapping roadX ref must repaint');
  assert.equal(state.screen.texture, texSnap);
  assert.equal(state.screen.material, matSnap);
  assert.equal(state.screen.geometry, geoSnap);

  // 4) Cadence cap: 2 seconds of rapid movement stays <= 15 Hz (<= 30 uploads).
  const startCap = state.screenPaintCount;
  for (let f = 0; f < 120; f++) {
    const zf = -120 - f * 0.8;
    updatePorscheInstruments(state, {
      speed: 48, gear: 4, rpm: 4500, distance: 840 + f * 0.8, driveMode: 'freeroam',
      x: roadX(zf) + 5.25, z: zf, heading: Math.atan(roadSlope(zf)), freeRoam: true, roadX, roadMetric,
      dt: 1 / 60, active: true, quality: 'high',
    });
  }
  const capUploads = state.screenPaintCount - startCap;
  assert.ok(capUploads > 0 && capUploads <= 30, 'center nav upload cap exceeded: ' + capUploads);

  // 5) Disposal releases owned resources and clears nav state cleanly.
  disposePorscheInstruments(state);
  assert.equal(state.navModel, null);
  assert.equal(state.navKey, '');
  assert.equal(state.navRoadX, null);
  assert.equal(state.navRoadMetric, null);
  assert.equal(mesh.parent, model);
  assert.equal(state.screen.staticCanvas, null);
  assert.equal(state.screen.dynamicCanvas, null);
  assert.equal(porscheInstrumentsMeta(state).nav.available, false);

  // Zero network/external URLs in helper source.
  const src = readFileSync(path.join(home, 'docs', 'porsche-nav-map.js'), 'utf8');
  assert.ok(!/https?:\/\//i.test(src));
  assert.ok(!/\bfetch\s*\(/i.test(src));
});

console.log(passed + ' focused Porsche nav map tests passed.');
