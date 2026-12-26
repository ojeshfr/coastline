// Second scenic pull-off (tile -15) free-roam checks.
// Run from repository root: node qa-v98-second-overlook.mjs
import assert from 'node:assert/strict';
import {
  FIRST_OVERLOOK_ZONE, SECOND_OVERLOOK_ZONE, OVERLOOK_ZONES, OVERLOOK_OBSTACLES,
  SECOND_OVERLOOK_OBSTACLES, OFFROAD_LIMITS, WATER, overlookZoneAt, isInOverlookSpan,
  isInOverlookZone, scenicKind, lookoutWeight, cliffEdge, beachWidth, ground,
  overlookRailInnerOffset, overlookApronOuterOffset, sampleGroundHeight,
  sampleGroundNormalAndSlope, sampleFreeRoamSurface, queryDrivability,
  checkOverlookObstacles,
} from './docs/offroad-surface.js';
import {stepSteering, syncRoadPose} from './docs/driving.js';
import {roadX, roadY, roadSlope} from './docs/road.js';
import {CAR_TYPES} from './docs/cars.js';
import {addVistaFurniture} from './docs/vista-pavilion.js';

const ZC = -2784, dt = 1 / 60, dry = {wetness: 0, gradeGravity: true};
const ok = (cond, msg) => assert.ok(cond, msg);
const near = (a, b, msg, eps = 1e-9) => ok(Math.abs(a - b) <= eps, `${msg}: ${a} != ${b}`);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const tangent = z => Math.atan(roadSlope(z));
const car = id => { const c = CAR_TYPES.find(t => t.id === id); ok(c, 'missing car ' + id); return c; };
const HALF = {gt: [.955, 2.31], apex: [1, 2.27], sedan: [.915, 2.32], suv: [.97, 2.29], porsche: [.95, 2.27]};
const CARS = Object.keys(HALF);

let failed = 0, count = 0;
const test = (title, fn) => {
  try { fn(); count++; console.log('PASS', title); }
  catch (e) { failed++; console.error('FAIL', title, e.stack || e); }
};

const mk = (z, off, heading, speed = 0) => syncRoadPose({
  x: roadX(z) + off, z, offset: off, heading, speed, steer: 0, lateralSpeed: 0,
  shake: 0, distance: 0, freeRoam: true, reversing: false, reverseHold: 0,
});

// [box index, anchor z rel. centre, x extent rel. roadX(anchor), z extent rel. centre]
// from world.js woodBench()/overlook() and vista-pavilion.js.
const STRUCTURES = [
  [0, 0, -18.5, -15.7, -2.45, 2.45], [0, 1, -18.58, -18.1, -.03, 2.03],
  [1, 0, -15.78, -15.46, -1, 1], [2, -17, -18.58, -18.1, -18.03, -15.97],
  [3, 17, -18.58, -18.1, 15.97, 18.03], [4, 24, -17.22, -15.58, 23.54, 24.46],
  [5, 24, -15.775, -15.325, 24.89, 25.35], [6, 24, -17.60005, -16.84744, 21.62, 21.98],
];

// Independent body outline: no side may cross a rail, and the rotated body
// rectangle may not enter a rendered structure (separating axes, world space).
function assertBodySafe(sim, id, label) {
  const [hw, hl] = HALF[id], c = Math.cos(sim.heading), s = Math.sin(sim.heading);
  for (const w of [-hw, hw]) for (let i = -4; i <= 4; i++) {
    const l = i / 4 * hl, z = sim.z - w * s - l * c, o = sim.x + w * c - l * s - roadX(z);
    ok(o >= overlookRailInnerOffset(z) - .03, `${label}: body past seaward rail o=${o} z=${z}`);
    ok(o <= 7.43 + .03, `${label}: body past landward rail o=${o} z=${z}`);
  }
  for (const [index, anchor, a0, a1, c0, c1] of STRUCTURES) {
    const x = roadX(ZC + anchor) + (a0 + a1) / 2, z = ZC + (c0 + c1) / 2;
    let depth = Infinity;
    for (const [ux, uz] of [[1, 0], [0, 1], [c, -s], [s, c]]) {
      const gap = Math.abs((sim.x - x) * ux + (sim.z - z) * uz);
      const body = hw * Math.abs(c * ux - s * uz) + hl * Math.abs(s * ux + c * uz);
      const solid = (a1 - a0) / 2 * Math.abs(ux) + (c1 - c0) / 2 * Math.abs(uz);
      depth = Math.min(depth, body + solid - gap);
    }
    ok(depth <= .03, `${label}: body overlaps ${SECOND_OVERLOOK_OBSTACLES[index].id} by ${depth}`);
  }
}

// One checked tick: finite pose, bounded travel, body clear, consistent zone.
function tick(sim, id, input, label) {
  const before = {x: sim.x, y: sim.y, z: sim.z, speed: sim.speed};
  stepSteering(sim, car(id), {gas: 0, brake: 0, steer: 0, ...input}, dt, 'freeroam', dry);
  for (const k of ['x', 'y', 'z', 'heading', 'speed', 'offset', 'distance']) ok(Number.isFinite(sim[k]), `${label}: ${k} not finite`);
  const moved = Math.hypot(sim.x - before.x, sim.y - before.y, sim.z - before.z);
  ok(moved <= (Math.max(before.speed, sim.speed) + 12 * dt) * dt * 1.02 + 1e-6, `${label}: jumped ${moved}`);
  if (sim.offroad) {
    assert.equal(sim.offroadZone, 'overlook-2', label);
    near(sim.y, sampleGroundHeight(sim.x, sim.z), label + ' height');
  } else assert.equal(sim.offroadZone, null, label);
  assertBodySafe(sim, id, label);
}

// Steer to a heading relative to the road. dir +1 drives toward -z, -1 toward +z.
// Positive angle points seaward for either direction of travel.
function steerFor(sim, dir, angle) {
  const want = tangent(sim.z) + (dir < 0 ? Math.PI : 0) + dir * angle;
  return clamp(2.2 * wrap(sim.heading - want), -1, 1);
}

test('zone metadata, tile kind and lookup', () => {
  assert.deepEqual({...SECOND_OVERLOOK_ZONE}, {
    id: 'overlook-2', tileId: -15, centerZ: ZC, minZ: -2840, maxZ: -2728,
    fullWidthMinZ: -2806, fullWidthMaxZ: -2762, paveMinZ: -2838, paveMaxZ: -2730,
    roadEdge: 7.5, apronInnerOffset: -8.05, side: 'seaward',
  });
  assert.equal(scenicKind(-15), 'overlook');
  assert.equal((SECOND_OVERLOOK_ZONE.tileId + .5) * 192, ZC);
  assert.equal(OVERLOOK_ZONES.length, 2);
  ok(Object.isFrozen(OVERLOOK_ZONES) && Object.isFrozen(SECOND_OVERLOOK_ZONE));
  assert.equal(overlookZoneAt(-96), FIRST_OVERLOOK_ZONE);
  for (const z of [-2840, ZC, -2728]) assert.equal(overlookZoneAt(z), SECOND_OVERLOOK_ZONE);
  for (const z of [-2840.01, -2727.99, 0, -1000, NaN, Infinity, -Infinity]) assert.equal(overlookZoneAt(z), null);
  assert.equal(lookoutWeight(ZC), 1);
  assert.equal(lookoutWeight(-2806), 1);
  assert.equal(lookoutWeight(-2762), 1);
  assert.equal(lookoutWeight(-2840), 0);
  assert.equal(lookoutWeight(-2728), 0);
  ok(roadY(ZC) - WATER > 10, 'deck well above water');
  assert.equal(queryDrivability(roadX(ZC) - 12, ZC).zone, 'overlook-2');
  assert.equal(queryDrivability(roadX(-96) - 12, -96).zone, 'overlook-1');
  assert.equal(queryDrivability(roadX(ZC) - 5, ZC).zone, 'highway');
  assert.equal(mk(ZC, -12, tangent(ZC)).offroadZone, 'overlook-2');
  assert.equal(mk(-96, -12, tangent(-96)).offroadZone, 'overlook-1');
});

test('height, slope, grip and drag are continuous across the bay and both ends', () => {
  for (const z of [-2840, -2833, -2823, -2806, ZC, -2762, -2743, -2728]) {
    let prev = null;
    for (let o = -6; o >= overlookRailInnerOffset(z) + .01; o -= .1) {
      const s = sampleFreeRoamSurface(o, z), y = sampleGroundHeight(roadX(z) + o, z);
      ok(Number.isFinite(y) && y > WATER + OFFROAD_LIMITS.minWaterClearance, `height z=${z} o=${o}`);
      ok(s.drivable, `not drivable inside the rail z=${z} o=${o}: ${s.reason}`);
      if (prev) {
        ok(Math.abs(y - prev.y) < .05, `height jump z=${z} o=${o}`);
        ok(Math.abs(s.grip - prev.grip) < .08, `grip jump z=${z} o=${o}`);
        ok(Math.abs(s.rollingDrag - prev.drag) < .25, `drag jump z=${z} o=${o}`);
      }
      prev = {y, grip: s.grip, drag: s.rollingDrag};
    }
  }
  for (let z = -2844; z <= -2724; z += .25) {
    for (let o = -6.6; o >= overlookRailInnerOffset(z) + .01; o -= .1) {
      const x = roadX(z) + o, {slope, nx, ny, nz} = sampleGroundNormalAndSlope(x, z);
      ok(slope <= OFFROAD_LIMITS.maxSlope, `slope ${slope} at z=${z} o=${o}`);
      near(Math.hypot(nx, ny, nz), 1, 'unit normal');
      const step = Math.abs(sampleGroundHeight(roadX(z + .05) + o, z + .05) - sampleGroundHeight(x, z));
      ok(step < .03, `longitudinal step ${step} at z=${z} o=${o}`);
    }
  }
  near(sampleGroundHeight(roadX(ZC) - 12, ZC), roadY(ZC) - .018, 'apron height', 1e-6);
  assert.equal(queryDrivability(roadX(ZC) - 7.8, ZC).surfaceType, 'gravel');
  assert.equal(queryDrivability(roadX(ZC) - 12, ZC).surfaceType, 'pulloff');
  assert.equal(queryDrivability(roadX(ZC) - 18.6, ZC).surfaceType, 'grass');
  for (let z = -2806; z <= -2762; z += 1) ok(queryDrivability(roadX(z) - 12.5, z).drivable, 'bay blocked at z=' + z);
});

test('rail stays inland of the cliff margin and nothing beyond it is drivable', () => {
  for (let z = -2840; z <= -2728; z += .5) {
    const rail = overlookRailInnerOffset(z), edge = cliffEdge(z);
    ok(rail > -(edge - OFFROAD_LIMITS.cliffMargin), 'rail seaward of cliff margin at z=' + z);
    for (const o of [rail - .05, -(edge - 1), -edge - 2, -edge - beachWidth(z) - 25]) {
      assert.equal(queryDrivability(roadX(z) + o, z).drivable, false, `drivable beyond rail z=${z} o=${o}`);
    }
  }
  assert.equal(queryDrivability(roadX(ZC) + overlookRailInnerOffset(ZC) - .2, ZC).reason, 'guardrail');
  assert.equal(queryDrivability(roadX(ZC) - cliffEdge(ZC) - 2, ZC).reason, 'cliff');
  assert.equal(queryDrivability(roadX(ZC) - cliffEdge(ZC) - beachWidth(ZC) - 25, ZC).reason, 'water');
});

test('obstacle boxes cover the rendered structures and every one blocks', () => {
  assert.equal(SECOND_OVERLOOK_OBSTACLES.length, 7);
  assert.deepEqual(SECOND_OVERLOOK_OBSTACLES.map(b => b.id), OVERLOOK_OBSTACLES.map(b => b.id));
  for (const [index, anchor, a0, a1, c0, c1] of STRUCTURES) {
    const box = SECOND_OVERLOOK_OBSTACLES[index];
    // Exact collision: every part of the rendered footprint itself is solid.
    for (let i = 0; i <= 8; i++) for (const a of [a0 + .001, (a0 + a1) / 2, a1 - .001]) {
      const z = ZC + c0 + .001 + (c1 - c0 - .002) * i / 8;
      assert.equal(queryDrivability(roadX(ZC + anchor) + a, z).reason, 'obstacle', `${box.id} open at a=${a} z=${z}`);
    }
    for (let i = 0; i <= 8; i++) for (const a of [a0, a1]) {
      const z = ZC + c0 + (c1 - c0) * i / 8, o = roadX(ZC + anchor) + a - roadX(z);
      ok(o >= box.minO - 1e-3 && o <= box.maxO + 1e-3, `${box.id} misses structure at o=${o} z=${z}`);
      ok(z >= box.minZ - 1e-6 && z <= box.maxZ + 1e-6, `${box.id} misses structure at z=${z}`);
    }
  }
  for (const b of SECOND_OVERLOOK_OBSTACLES) {
    ok(b.maxO < -14.5, b.id + ' intrudes on the drivable bay: ' + b.maxO);
    const o = (b.minO + b.maxO) / 2, z = (b.minZ + b.maxZ) / 2, q = queryDrivability(roadX(z) + o, z);
    assert.equal(q.drivable, false, b.id);
    assert.equal(q.reason, 'obstacle', b.id);
    assert.equal(q.obstacle, b.id);
    ok(checkOverlookObstacles(o, o, z, z), b.id);
  }
});

test('exact high telescope geometry lies inside the second collider', () => {
  // Invoke the production builder with a lightweight vertex collector, independent
  // of collider constants. All barrel/lens beams and base box corners are included.
  const points = [];
  const collector = {face(...args) { points.push(...args.slice(0, 4)); }};
  addVistaFurniture(collector, 0, {
    roadX: () => 0, terrainAt: () => 0, overlookSurface: () => 0,
    box: (_b, x, y, z, w, h, d) => {
      for (const a of [-1, 1]) for (const c of [-1, 1]) for (const e of [-1, 1])
        points.push([x+a*w/2, y+c*h/2, z+e*d/2]);
    }, tint: x => x, mult: x => x,
  });
  const scope = points.filter(p => p[2] < -1.5);
  ok(scope.length > 100, 'telescope geometry missing');
  ok(Math.min(...scope.map(p => p[0])) < -17.59, 'original min-width regression absent');
  ok(Math.max(...scope.map(p => p[0])) > -16.87, 'original max-width regression absent');
  const ax = roadX(ZC + 24);
  for (const [x, , dz] of scope) {
    const z = ZC + 24 + dz;
    assert.equal(queryDrivability(ax + x, z).obstacle, 'vista-scope', 'uncovered actual telescope vertex');
  }
});

test('enter from the road, stop, reverse and rejoin, both travel directions', () => {
  for (const id of CARS) for (const dir of [1, -1]) {
    const label = `${id} dir=${dir}`, start = ZC + dir * 36;
    const sim = mk(start, -5.25, tangent(start) + (dir < 0 ? Math.PI : 0), 4), seen = new Set();
    const drive = (target, gas) => tick(sim, id, {gas, steer: steerFor(sim, dir, clamp((sim.offset - target) * .15, -.6, .6))}, label);
    for (let i = 0; i < 1200 && dir * (sim.z - ZC) > 4; i++) { drive(-12.5, sim.speed < 4 ? .45 : 0); seen.add(sim.surfaceType); }
    ok(sim.offroad && sim.offroadZone === 'overlook-2' && sim.offset < -10, label + ' did not reach the bay: ' + sim.offset);
    ok(seen.has('asphalt') && seen.has('gravel') && seen.has('pulloff'), label + ' surfaces ' + [...seen]);

    for (let i = 0; i < 240 && sim.speed > 0; i++) tick(sim, id, {brake: 1}, label);
    assert.equal(sim.speed, 0, label);
    assert.equal(sim.reversing, false, label);
    const stop = {x: sim.x, z: sim.z};
    for (let i = 0; i < 60; i++) tick(sim, id, {}, label);
    assert.equal(sim.x, stop.x, label + ' crept'); assert.equal(sim.z, stop.z, label + ' crept');

    for (let i = 0; i < 90; i++) tick(sim, id, {brake: 1}, label);
    ok(sim.reversing && Math.hypot(sim.x - stop.x, sim.z - stop.z) > .5, label + ' did not reverse');
    for (let i = 0; i < 180; i++) tick(sim, id, {gas: sim.reversing ? 1 : 0}, label);
    assert.equal(sim.reversing, false, label);

    for (let i = 0; i < 1200 && sim.offset < -3.5; i++) drive(-2, sim.speed < 4 ? .45 : 0);
    ok(sim.offset >= -3.5, label + ' did not rejoin: ' + sim.offset);
    assert.equal(sim.offroad, false, label);
    assert.equal(sim.surfaceType, 'asphalt', label);
    near(sim.y, roadY(sim.z), label + ' road height');
  }
});

test('sustained steering seaward never crosses the rail or a structure', () => {
  let rail = 0;
  const hits = new Set();
  for (const id of CARS) for (const dir of [1, -1]) for (const speed of [2, 6, 14, 30]) {
    for (const angle of [.3, .9, Math.PI / 2]) for (const dz of [-44, -30, -12, 12, 30, 44]) {
      const z = ZC + dz, label = `${id} dir=${dir} v=${speed} a=${angle} z=${z}`;
      const sim = mk(z, -5.25, tangent(z) + (dir < 0 ? Math.PI : 0), speed);
      for (let i = 0; i < 360; i++) {
        tick(sim, id, {gas: sim.speed < speed ? .6 : 0, steer: steerFor(sim, dir, angle)}, label);
        if (sim.railContact) rail++;
        if (sim.obstacleContact) hits.add(sim.obstacleContact);
      }
    }
  }
  ok(rail > 0, 'no rail contact exercised');
  ok(hits.size > 0, 'no structure contact exercised');
});

test('driving straight at every structure from the road and along the bay is stopped', () => {
  for (const id of CARS) for (const b of SECOND_OVERLOOK_OBSTACLES) for (const speed of [2, 6, 12]) {
    const midZ = (b.minZ + b.maxZ) / 2, label = `${id} ${b.id} v=${speed}`;
    const side = mk(midZ, -11.5, Math.PI / 2, speed);
    let hit = false;
    for (let i = 0; i < 360; i++) {
      tick(side, id, {gas: .5}, label + ' from road');
      if (side.obstacleContact) hit = true;
      ok(side.offset > b.maxO, `${label}: crossed to o=${side.offset}`);
    }
    ok(hit, label + ' never touched from the road');

    // Along the bay, lapping the road-side edge of the structure from either end.
    for (const dir of [1, -1]) {
      const z = midZ + dir * 8, off = Math.max(b.maxO, -17);
      // The rail tapers: spawn inside it along the whole body, then steer to off.
      const railNear = Math.max(...[-2.6, -1.3, 0, 1.3, 2.6].map(d => overlookRailInnerOffset(z + d)));
      const startOff = Math.max(off, railNear + HALF[id][0] + .15);
      const sim = mk(z, startOff, tangent(z) + (dir < 0 ? Math.PI : 0), speed);
      if (checkOverlookObstacles(startOff - 2, startOff + 2, z - 2.5, z + 2.5)) continue; // start not clear
      assertBodySafe(sim, id, label + ' start dir=' + dir);
      for (let i = 0; i < 360; i++) {
        tick(sim, id, {gas: .5, steer: steerFor(sim, dir, clamp((sim.offset - off) * .2, -.5, .5))}, label + ' along dir=' + dir);
      }
    }
  }
});

test('full lock at speed stays contained for both facings', () => {
  for (const id of CARS) for (const z of [-2833, -2808, ZC, -2743]) {
    for (const v of [14, 28, 50]) for (const steer of [-1, 1]) for (const facing of [1, -1]) {
      const sim = mk(z, 5.25 * facing, tangent(z) + (facing < 0 ? Math.PI : 0), v);
      for (let i = 0; i < 360; i++) tick(sim, id, {steer}, `${id} z=${z} v=${v} steer=${steer} facing=${facing}`);
      ok(sim.speed < v);
    }
  }
});

test('first pull-off values are unchanged', () => {
  assert.deepEqual({...FIRST_OVERLOOK_ZONE}, {
    id: 'overlook-1', tileId: -1, centerZ: -96, minZ: -152, maxZ: -40,
    fullWidthMinZ: -118, fullWidthMaxZ: -74, paveMinZ: -150, paveMaxZ: -42,
    roadEdge: 7.5, apronInnerOffset: -8.05, side: 'seaward',
  });
  const box = (id, minO, maxO, a, b) => ({id, minO, maxO, minZ: -96 + a, maxZ: -96 + b});
  assert.deepEqual(OVERLOOK_OBSTACLES.map(b => ({...b})), [
    box('pavilion', -18.58, -15.70, -2.55, 2.55), box('pavilion-step', -15.70, -15.46, -1.05, 1.05),
    box('bench-north', -18.60, -18.10, -18.03, -15.97), box('bench-south', -18.60, -18.10, 15.97, 18.03),
    box('vista-plaque', -17.24, -15.56, 23.51, 24.49), box('vista-bin', -15.80, -15.30, 24.87, 25.37),
    box('vista-scope', -17.39, -16.87, 21.54, 22.06),
  ]);
  near(overlookRailInnerOffset(-96), -19.192, 'rail');
  near(overlookApronOuterOffset(-96), -18.16, 'apron');
  near(sampleGroundHeight(roadX(-96) - 12, -96), roadY(-96) - .018, 'apron height', 1e-6);
  for (const [o, type] of [[-5.25, 'asphalt'], [-7.8, 'gravel'], [-12, 'pulloff'], [-18.6, 'grass']]) {
    assert.equal(queryDrivability(roadX(-96) + o, -96).surfaceType, type);
  }
  for (const b of OVERLOOK_OBSTACLES) {
    const z = (b.minZ + b.maxZ) / 2, q = queryDrivability(roadX(z) + (b.minO + b.maxO) / 2, z);
    assert.equal(q.obstacle, b.id);
  }
});

test('other periodic overlook repeats stay closed', () => {
  for (const id of [-33, -19, 3, 17]) {
    assert.equal(scenicKind(id), 'overlook', 'tile ' + id);
    const zc = (id + .5) * 192;
    for (const dz of [-40, 0, 40]) {
      const z = zc + dz;
      assert.equal(overlookZoneAt(z), null);
      assert.equal(isInOverlookSpan(z), false);
      assert.equal(isInOverlookZone(-12, z), false);
      assert.equal(sampleFreeRoamSurface(-12, z).drivable, false);
      assert.equal(queryDrivability(roadX(z) - 12, z).drivable, false);
      near(sampleGroundHeight(roadX(z) - 12, z), ground(-12, z), 'closed tile has no apron');
      assert.equal(checkOverlookObstacles(-19, -12, z - 2, z + 2), null);
    }
    const sim = mk(zc, -5.25, tangent(zc), 6);
    for (let i = 0; i < 180; i++) {
      stepSteering(sim, car('gt'), {gas: .4, brake: 0, steer: -1}, dt, 'freeroam', dry);
      ok(!sim.offroad && Math.abs(sim.offset) <= 6.6200001, `left the road in closed tile ${id}: ${sim.offset}`);
    }
  }
});

console.log(`\n${count} second-overlook tests passed; ${failed} failed.`);
if (failed) process.exitCode = 1;
