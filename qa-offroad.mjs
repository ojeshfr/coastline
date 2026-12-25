// Deterministic free-roam off-road foundation checks.
// Run from repository root: node qa-offroad.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL, fileURLToPath} from 'node:url';

const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), 'docs');
const mod = s => import(pathToFileURL(path.resolve(dist, s)));
const ok = (cond, msg) => assert.ok(cond, msg);
const finite = (v, label) => ok(Number.isFinite(v), label + ' must be finite: ' + v);

// Independent body outline (GT half width/length): signed road offset and z of
// the corners and points along both sides.
function bodyPoints(sim, roadX) {
  const c = Math.cos(sim.heading), s = Math.sin(sim.heading), pts = [];
  for (const w of [-.955, .955]) for (let i = -4; i <= 4; i++) {
    const l = i / 4 * 2.31, x = sim.x + w * c - l * s, z = sim.z - w * s - l * c;
    pts.push({o: x - roadX(z), z});
  }
  return pts;
}
function assertClearOfStructures(sim, roadX, obstacles) {
  const pts = bodyPoints(sim, roadX);
  const os = pts.map(p => p.o), zs = pts.map(p => p.z);
  for (const b of obstacles) {
    const overlapO = Math.min(Math.max(...os), b.maxO) - Math.max(Math.min(...os), b.minO);
    const overlapZ = Math.min(Math.max(...zs), b.maxZ) - Math.max(Math.min(...zs), b.minZ);
    ok(!(overlapO > .03 && overlapZ > .03), `body overlaps ${b.id}: ${overlapO} x ${overlapZ}`);
  }
}

let count = 0, failed = 0;
async function test(title, fn) {
  try { await fn(); console.log('PASS', title); count++; }
  catch (e) { failed++; console.error('FAIL', title, e.stack || e); }
}

await test('Exact zone metadata, shared constants, obstacle table and road coordinates', async () => {
  const {
    FIRST_OVERLOOK_ZONE, OVERLOOK_OBSTACLES, OFFROAD_LIMITS, WATER,
    lookoutWeight, cliffEdge, overlookRailInnerOffset, overlookApronOuterOffset,
    scenicKind,
  } = await mod('offroad-surface.js');
  const {roadX, roadY} = await mod('road.js');

  assert.equal(FIRST_OVERLOOK_ZONE.tileId, -1);
  assert.equal(scenicKind(-1), 'overlook');
  assert.equal(FIRST_OVERLOOK_ZONE.centerZ, -96);
  assert.equal(FIRST_OVERLOOK_ZONE.minZ, -152);
  assert.equal(FIRST_OVERLOOK_ZONE.maxZ, -40);
  assert.equal(lookoutWeight(-96), 1);
  assert.equal(lookoutWeight(-118), 1);
  assert.equal(lookoutWeight(-74), 1);
  assert.equal(lookoutWeight(-152), 0);
  assert.equal(lookoutWeight(-40), 0);
  assert.equal(lookoutWeight(0), 0);

  const rx = roadX(-96), ry = roadY(-96);
  finite(rx, 'roadX(-96)'); finite(ry, 'roadY(-96)');
  ok(ry - WATER > 10, 'overlook deck must sit well above water level');
  ok(Math.abs(overlookRailInnerOffset(-96) + 19.192) < 1e-9, 'full-width rail inner face');
  ok(Math.abs(overlookApronOuterOffset(-96) + 18.16) < 1e-9, 'full-width apron outer edge');
  ok(-cliffEdge(-96) + OFFROAD_LIMITS.cliffMargin < overlookRailInnerOffset(-96), 'guardrail must stay inland of cliff margin');
  assert.equal(OVERLOOK_OBSTACLES.length, 7);
});

await test('Continuous terrain height, normal/slope bounds and High/Low World agreement', async () => {
  const {
    sampleGroundHeight, sampleGroundNormalAndSlope, sampleFreeRoamSurface,
    overlookRailInnerOffset, overlookApronOuterOffset, WATER, OFFROAD_LIMITS,
  } = await mod('offroad-surface.js');
  const {roadX, roadY} = await mod('road.js');
  const T = await mod('vendor/three.module.js');
  const {World} = await mod('world.js');

  // Cross-section continuity at center and tapers
  for (const z of [-152, -145, -135, -118, -96, -74, -55, -40]) {
    const rail = overlookRailInnerOffset(z);
    let prevY = null, prevGrip = null, prevDrag = null;
    for (let o = -6.0; o >= rail + 0.01; o -= 0.1) {
      const x = roadX(z) + o;
      const y = sampleGroundHeight(x, z);
      const ns = sampleGroundNormalAndSlope(x, z);
      const s = sampleFreeRoamSurface(o, z);
      finite(y, 'height'); finite(ns.slope, 'slope');
      ok(y > WATER + OFFROAD_LIMITS.minWaterClearance, `water clearance violated at z=${z}, o=${o}`);
      ok(ns.slope <= OFFROAD_LIMITS.maxSlope, `slope ${ns.slope} exceeded ${OFFROAD_LIMITS.maxSlope} at z=${z}, o=${o}`);
      ok(Math.abs(Math.hypot(ns.nx, ns.ny, ns.nz) - 1) < 1e-9, 'unit normal');
      if (prevY !== null) ok(Math.abs(y - prevY) < 0.05, `height jump ${Math.abs(y - prevY)} at z=${z}, o=${o}`);
      if (prevGrip !== null && s.drivable) ok(Math.abs(s.grip - prevGrip) < 0.08, `grip jump at z=${z}, o=${o}`);
      if (prevDrag !== null && s.drivable) ok(Math.abs(s.rollingDrag - prevDrag) < 0.25, `drag jump at z=${z}, o=${o}`);
      prevY = y; prevGrip = s.drivable ? s.grip : null; prevDrag = s.drivable ? s.rollingDrag : null;
    }
  }

  // Dense sweep across both zone ends: bounded slope and no steps along z or o
  for (let z = -156; z <= -36; z += 0.25) {
    for (let o = -6.6; o >= overlookRailInnerOffset(z) + 0.01; o -= 0.1) {
      const x = roadX(z) + o, slope = sampleGroundNormalAndSlope(x, z).slope;
      ok(slope <= OFFROAD_LIMITS.maxSlope, `slope ${slope} at z=${z}, o=${o}`);
      const step = Math.abs(sampleGroundHeight(roadX(z + .05) + o, z + .05) - sampleGroundHeight(x, z));
      ok(step < 0.03, `longitudinal height step ${step} at z=${z}, o=${o}`);
    }
  }

  // Exact match with paved apron height and grass edge continuity
  const zc = -96;
  ok(Math.abs(sampleGroundHeight(roadX(zc) - 12, zc) - (roadY(zc) - 0.018)) < 1e-6, 'apron height matches overlookSurface');
  const outer = overlookApronOuterOffset(zc);
  ok(Math.abs(sampleGroundHeight(roadX(zc) + outer, zc) - sampleGroundHeight(roadX(zc) + outer - 0.02, zc)) < 0.01, 'apron-to-grass height continuity');

  // Verify World builds tile -1 in both High and Low with valid geometry and matching road elevation
  for (const quality of ['high', 'low']) {
    const scene = new T.Scene();
    const w = new World(scene, quality);
    w.update(zc, 1 / 60, 0.57);
    const tile = w.tiles.get(-1);
    ok(tile && tile.feature === 'overlook', quality + ' missing overlook tile -1');
    const worldY = w.planarSurfaceHeight(roadX(zc) - 12, zc);
    finite(worldY, quality + ' planarSurfaceHeight');
    ok(Math.abs(worldY - (roadY(zc) - 0.22)) < 0.08, quality + ' terrain base under overlook matches analytic ground');
    w.dispose();
  }
});

await test('Drivability query rejects guardrails, obstacles, cliffs, water and steep slopes', async () => {
  const {queryDrivability, OVERLOOK_OBSTACLES, cliffEdge, beachWidth, overlookRailInnerOffset} = await mod('offroad-surface.js');
  const {roadX} = await mod('road.js');
  const zc = -96, rx = roadX(zc);

  // Drivable surfaces along the pull-off cross-section
  assert.equal(queryDrivability(rx - 5.25, zc).surfaceType, 'asphalt');
  assert.equal(queryDrivability(rx - 7.80, zc).surfaceType, 'gravel');
  assert.equal(queryDrivability(rx - 12.0, zc).surfaceType, 'pulloff');
  assert.equal(queryDrivability(rx - 18.6, zc).surfaceType, 'grass');
  assert.equal(queryDrivability(rx - 12.0, zc).drivable, true);
  assert.equal(queryDrivability(rx - 18.6, zc).drivable, true);

  // Guardrail rejection
  const rail = overlookRailInnerOffset(zc);
  const beyondRail = queryDrivability(rx + rail - 0.2, zc);
  assert.equal(beyondRail.drivable, false);
  assert.equal(beyondRail.reason, 'guardrail');

  // Solid obstacle rejection for every overlook structure
  for (const obs of OVERLOOK_OBSTACLES) {
    const midO = (obs.minO + obs.maxO) * 0.5;
    const midZ = (obs.minZ + obs.maxZ) * 0.5;
    const q = queryDrivability(roadX(midZ) + midO, midZ);
    assert.equal(q.drivable, false, obs.id + ' must block driving');
    assert.equal(q.reason, 'obstacle', obs.id + ' reason');
    assert.equal(q.obstacle, obs.id, obs.id + ' id');
  }

  // Cliff and ocean rejection
  const ce = cliffEdge(zc);
  const atCliff = queryDrivability(rx - ce - 2, zc);
  assert.equal(atCliff.drivable, false);
  assert.equal(atCliff.reason, 'cliff');

  const bw = beachWidth(zc);
  const inWater = queryDrivability(rx - ce - bw - 25, zc);
  assert.equal(inWater.drivable, false);
  assert.equal(inWater.reason, 'water');

  // The hazards are physically real, not just labels
  ok(atCliff.offset < -ce, 'cliff sample lies beyond the analytic cliff edge');
  ok(inWater.waterClearance < 0.8, 'water sample is at or below water clearance');

  // Along the whole zone the rail stands inland of the cliff margin and nothing
  // at or seaward of it is drivable.
  for (let z = -152; z <= -40; z += 1) {
    const r = overlookRailInnerOffset(z), edge = cliffEdge(z);
    ok(r > -(edge - 1.2), 'rail must stand inland of the cliff margin at z=' + z);
    for (const o of [r - .05, -(edge - 1), -edge - 2, -edge - beachWidth(z) - 25]) {
      assert.equal(queryDrivability(roadX(z) + o, z).drivable, false, `drivable beyond rail z=${z} o=${o}`);
    }
  }

  // Steep landward cut slope rejection (outside pull-off zone)
  const rightCut = queryDrivability(rx + 18, zc);
  assert.equal(rightCut.drivable, false);
  ok(rightCut.reason === 'slope' || rightCut.reason === 'outside-zone', 'right cut rejected');

  // Non-finite input rejection
  assert.equal(queryDrivability(NaN, zc).drivable, false);
  assert.equal(queryDrivability(rx, Infinity).reason, 'nonfinite');
});

await test('Free-roam driving off-road: pull-off entry, grass surface, grip/drag physics, reverse, stop and re-entry', async () => {
  const {CAR_TYPES} = await mod('cars.js');
  const {stepSteering, syncRoadPose} = await mod('driving.js');
  const {roadX, roadSlope, roadY} = await mod('road.js');
  const {sampleGroundHeight} = await mod('offroad-surface.js');
  const car = CAR_TYPES[0], dt = 1 / 60;
  const surface = {wetness: 0, gradeGravity: true};

  // Start on highway approaching first scenic pull-off from south (z = -50 -> -96)
  const mk = (z, off, speed = 0, heading = Math.atan(roadSlope(z))) => syncRoadPose({
    x: roadX(z) + off, z, offset: off, heading, speed, steer: 0, lateralSpeed: 0,
    shake: 0, distance: 0, freeRoam: true, reversing: false, reverseHold: 0,
  });

  // 1) Drive smoothly off pavement onto pull-off apron and outer grass strip
  const sim = mk(-102, -5.25, 6, Math.atan(roadSlope(-102)) + 0.85);
  const seen = new Set();
  for (let i = 0; i < 240; i++) {
    stepSteering(sim, car, {gas: sim.speed < 4 ? 0.45 : 0, brake: 0, steer: sim.offset < -14 ? 0.25 : 0}, dt, 'freeroam', surface);
    seen.add(sim.surfaceType);
    ok(Number.isFinite(sim.x) && Number.isFinite(sim.y) && Number.isFinite(sim.z), 'finite pose');
    ok(Math.abs(sim.y - sampleGroundHeight(sim.x, sim.z)) < 1e-9, 'sim.y must match continuous ground height');
    if (sim.offset < -17.5) break;
  }
  ok(sim.offroad === true, 'must be off-road');
  ok(seen.has('asphalt') && seen.has('gravel') && seen.has('pulloff'), 'must traverse asphalt->gravel->pulloff: ' + [...seen]);
  ok(sim.distance > 10, '3D trip distance must grow off-road');

  // 2) Stop cleanly on pull-off without creeping
  // Release at the first true stop: holding the brake selects reverse by design.
  for (let i = 0; i < 180 && sim.speed > 0; i++) stepSteering(sim, car, {gas: 0, brake: 1, steer: 0}, dt, 'freeroam', surface);
  assert.equal(sim.speed, 0, 'car must brake to standstill off-road');
  assert.equal(sim.reversing, false, 'stopping must not already be reversing');
  const stopX = sim.x, stopZ = sim.z;
  for (let i = 0; i < 60; i++) stepSteering(sim, car, {gas: 0, brake: 0, steer: 0}, dt, 'freeroam', surface);
  assert.equal(sim.speed, 0, 'car must stay stopped with no creep');
  assert.equal(sim.x, stopX); assert.equal(sim.z, stopZ);

  // 3) Reverse cleanly off-road (hold brake while stopped)
  for (let i = 0; i < 90; i++) stepSteering(sim, car, {gas: 0, brake: 1, steer: 0}, dt, 'freeroam', surface);
  assert.equal(sim.reversing, true, 'reverse must engage off-road');
  ok(sim.speed > 0.5 && Math.hypot(sim.x - stopX, sim.z - stopZ) > 0.5, 'must actually displace while reversing');

  // Exit reverse with throttle and stop
  for (let i = 0; i < 180; i++) stepSteering(sim, car, {gas: sim.reversing ? 1 : 0, brake: 0, steer: 0}, dt, 'freeroam', surface);
  assert.equal(sim.reversing, false, 'throttle must exit reverse');

  // 4) Compare braking distance and coasting drag: asphalt vs pulloff vs grass
  // Keep start/end strictly inside the full-width bay (z in [-118, -74]) parallel to road curve (zero rail contact).
  // z = -101.6 keeps the whole body clear of the pavilion and north bench.
  const brakeStopDist = (off, z = -101.6) => {
    const p = mk(z, off, 8, Math.atan(roadSlope(z)));
    const startZ = p.z;
    for (let i = 0; i < 300 && p.speed > 0; i++) {
      p.heading = Math.atan(roadSlope(p.z));
      p.x = roadX(p.z) + off;
      stepSteering(p, car, {gas: 0, brake: 1, steer: 0}, dt, 'freeroam', surface);
    }
    assert.equal(p.speed, 0);
    assert.equal(p.railContact, false, `unexpected rail contact at offset=${off}`);
    return Math.abs(p.z - startZ);
  };
  const dAsphalt = brakeStopDist(-3.0);
  const dPulloff = brakeStopDist(-12.0);
  const dGrass = brakeStopDist(-18.18);
  ok(dPulloff > dAsphalt, `pulloff braking (${dPulloff.toFixed(2)}m) must be longer than asphalt (${dAsphalt.toFixed(2)}m)`);
  ok(dGrass > dPulloff, `grass braking (${dGrass.toFixed(2)}m) must be longer than pulloff (${dPulloff.toFixed(2)}m)`);

  const coastFinalSpeed = (off, z = -101.6) => {
    const p = mk(z, off, 8, Math.atan(roadSlope(z)));
    for (let i = 0; i < 60; i++) {
      p.heading = Math.atan(roadSlope(p.z));
      p.x = roadX(p.z) + off;
      stepSteering(p, car, {gas: 0, brake: 0, steer: 0}, dt, 'freeroam', surface);
    }
    assert.equal(p.railContact, false, `unexpected rail contact while coasting at offset=${off}`);
    return p.speed;
  };
  const vAsphalt = coastFinalSpeed(-3.0);
  const vPulloff = coastFinalSpeed(-12.0);
  const vGrass = coastFinalSpeed(-18.18);
  ok(vPulloff < vAsphalt, 'pulloff must have higher rolling drag than asphalt');
  ok(vGrass < vPulloff, 'grass must have higher rolling drag than pulloff');

  // 5) Smooth re-entry back onto highway asphalt
  const re = mk(-106, -12.0, 5, Math.atan(roadSlope(-106)) - 0.85);
  for (let i = 0; i < 240; i++) {
    stepSteering(re, car, {gas: re.speed < 5 ? 0.4 : 0, brake: 0, steer: 0}, dt, 'freeroam', surface);
    if (re.offset >= -3.5) break;
  }
  assert.equal(re.offroad, false, 'must return to road state after re-entry');
  assert.equal(re.surfaceType, 'asphalt');
  ok(Math.abs(re.y - roadY(re.z)) < 1e-9, 're-entry y must match roadY');
});

await test('Collision rejection: guardrail, pavilion, benches, plaque, bin, telescope and rotation clamp', async () => {
  const {CAR_TYPES} = await mod('cars.js');
  const {stepSteering, syncRoadPose} = await mod('driving.js');
  const {roadX, roadSlope} = await mod('road.js');
  const {OVERLOOK_OBSTACLES, overlookRailInnerOffset} = await mod('offroad-surface.js');
  const car = CAR_TYPES[0], dt = 1 / 60;
  const surface = {wetness: 0, gradeGravity: true};

  // Drive straight into seaward guardrail at z = -108 (clear of pavilion)
  const railSim = syncRoadPose({
    x: roadX(-108) - 12, z: -108, offset: -12, heading: Math.PI * 0.5,
    speed: 6, steer: 0, lateralSpeed: 0, shake: 0, distance: 0, freeRoam: true,
  });
  let contacts = 0, closest = Infinity;
  for (let i = 0; i < 180; i++) {
    stepSteering(railSim, car, {gas: 0.7, brake: 0, steer: 0}, dt, 'freeroam', surface);
    if (railSim.railContact) contacts++;
    for (const p of bodyPoints(railSim, roadX)) {
      const gap = p.o - overlookRailInnerOffset(p.z);
      closest = Math.min(closest, gap);
      ok(gap >= -0.03, `car body clipped past guardrail by ${-gap} on tick ${i}`);
    }
    assertClearOfStructures(railSim, roadX, OVERLOOK_OBSTACLES);
  }
  ok(contacts > 0, 'guardrail must register contact');
  ok(closest < 0.1, 'body must actually reach the guardrail, closest gap ' + closest);

  // Drive straight toward every solid structure from the road side
  for (const obs of OVERLOOK_OBSTACLES) {
    const midZ = (obs.minZ + obs.maxZ) * 0.5;
    const startOff = Math.max(-11.5, obs.maxO + 3.5);
    const p = syncRoadPose({
      x: roadX(midZ) + startOff, z: midZ, offset: startOff, heading: Math.PI * 0.5,
      speed: 4, steer: 0, lateralSpeed: 0, shake: 0, distance: 0, freeRoam: true,
    });
    let hit = null;
    for (let i = 0; i < 180; i++) {
      stepSteering(p, car, {gas: 0.5, brake: 0, steer: 0}, dt, 'freeroam', surface);
      if (p.obstacleContact) hit = p.obstacleContact;
      ok(p.offset >= obs.maxO + 0.85, `clipped into ${obs.id}: offset=${p.offset} maxO=${obs.maxO}`);
      assertClearOfStructures(p, roadX, OVERLOOK_OBSTACLES);
    }
    ok(hit !== null, `should have rejected collision against ${obs.id}`);
  }

  // Safe recovery from non-finite pose
  const bad = {x: NaN, z: NaN, offset: NaN, heading: 0, speed: 99, steer: 0, distance: 10, freeRoam: true};
  stepSteering(bad, car, {gas: 0, brake: 0, steer: 0}, dt, 'freeroam', surface);
  finite(bad.x, 'recovered x'); finite(bad.z, 'recovered z'); finite(bad.y, 'recovered y');
  assert.equal(bad.speed, 0);
  assert.equal(bad.offroadRejection, 'recovery');
  assert.equal(bad.offroad, false);
});

await test('CameraRig (landscape/portrait), Compatibility 2D fallback and non-freeroam modes untouched', async () => {
  const T = await mod('vendor/three.module.js');
  const {CameraRig} = await mod('camera-rig.js');
  const {CanvasWorld} = await mod('fallback.js');
  const {CAR_TYPES} = await mod('cars.js');
  const {stepSteering, syncRoadPose} = await mod('driving.js');
  const {roadX, roadSlope} = await mod('road.js');

  const offSim = syncRoadPose({
    x: roadX(-108) - 16.5, z: -108, offset: -16.5, heading: Math.PI * 0.5,
    speed: 3, steer: 0, lateralSpeed: 0, shake: 0, distance: 5, freeRoam: true,
  });
  assert.equal(offSim.offroad, true);

  // CameraRig portrait (mobile) & landscape (desktop), chase & cockpit
  for (const aspect of [2.16, 0.46]) {
    for (const mode of ['chase', 'cockpit']) {
      const rig = new CameraRig();
      const cam = new T.PerspectiveCamera(57, aspect, 0.07, 3800);
      ok(rig.update(cam, offSim, {dt: 1 / 60, mode, aspect, first: true}), 'camera updated');
      ok(cam.position.toArray().every(Number.isFinite), 'finite camera position');
      ok(cam.position.y > offSim.y + 0.8 && cam.position.y < offSim.y + 5.5, `camera height consistent with offroad terrain (${mode}, aspect=${aspect})`);
    }
  }

  // Compatibility 2D renderer accepts off-road sim without NaN drawing commands
  let commands = 0;
  const ctx = new Proxy({
    canvas: null,
    createLinearGradient: () => ({addColorStop() {}}),
    createRadialGradient: () => ({addColorStop() {}}),
    measureText: s => ({width: String(s).length * 5}),
    getLineDash: () => [],
  }, {
    get: (o, k) => k in o ? o[k] : (...args) => {
      for (const a of args) if (typeof a === 'number') finite(a, '2d:' + String(k));
      commands++;
    },
    set: (o, k, v) => { if (typeof v === 'number') finite(v, '2d:' + String(k)); o[k] = v; return true; },
  });
  const canvas = {width: 430, height: 932, clientWidth: 430, clientHeight: 932, getContext: () => ctx, getBoundingClientRect: () => ({width: 430, height: 932})};
  ctx.canvas = canvas;
  const cw = new CanvasWorld(canvas);
  cw.render(offSim, {trafficActors: [], cameraMode: 'chase', selected: 'gt', dt: 1 / 60, first: true});
  ok(commands > 200, 'fallback rendered off-road scene');

  // Assisted, Manual and Sport/Drift remain strictly clamped to ROAD_EDGE (6.62)
  const car = CAR_TYPES[0];
  for (const mode of ['assisted', 'manual', 'drift']) {
    const p = {x: roadX(-96) - 5.25, z: -96, offset: -5.25, heading: Math.atan(roadSlope(-96)), speed: 15, steer: 0, lateralSpeed: 0, shake: 0, distance: 0};
    for (let i = 0; i < 300; i++) stepSteering(p, car, {gas: 0.3, brake: 0, steer: -1, handbrake: 0}, 1 / 60, mode, {wetness: 0, gradeGravity: true});
    ok(Math.abs(p.offset) <= 6.63, `${mode} mode must remain road-clamped (offset=${p.offset})`);
  }
});

console.log(`\n${count} off-road foundation tests passed; ${failed} failed.`);
if (failed) process.exitCode = 1;
