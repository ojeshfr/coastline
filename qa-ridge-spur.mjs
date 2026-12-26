// Focused deterministic QA for Ridge Market chunk -24 second spur
// (private visual-only geometry & shared terrain shelf; NO gameplay/physics enabled).
// Run with: node qa-ridge-spur.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import { roadX, roadY, roadSlope, roadGrade, roadMetric } from './docs/road.js';
import {
  RIDGE_MARKET_FUTURE_CORRIDOR,
  RIDGE_MARKET_INFO,
  RIDGE_MARKET_LANDMARK_RESERVES,
  doesBoxOverlapFutureCorridor,
  isInRidgeMarketFutureCorridor,
  sampleFutureCorridorOffset
} from './docs/ridge-market.js';
import {
  SPUR_STAGE,
  SPUR_ID,
  SPUR_CHUNK_ID,
  SPUR_Z_START,
  SPUR_Z_END,
  SPUR_SPAN_Z,
  SPUR_MID_Z,
  SPUR_START_OFFSET,
  SPUR_PEAK_OFFSET,
  SPUR_ASPHALT_HALF_WIDTH,
  SPUR_CORRIDOR_HALF_WIDTH,
  SPUR_RESERVED_HALF_WIDTH,
  SPUR_SOUTH_JUNCTION,
  SPUR_NORTH_JUNCTION,
  C1_HALF_WIDTH,
  isSpurChunk,
  spurOffset,
  spurOffsetDeriv,
  spurOffsetSecondDeriv,
  sampleSpurAtZ,
  sampleSpurByU
} from './docs/ridge-spur-route.js';
import {
  SPUR_SHELF_DROP,
  SPUR_SHELF_FLAT_HALF,
  SPUR_SHELF_OUTER_HALF,
  SPUR_SHELF_O_MIN,
  SPUR_SHELF_O_MAX,
  SPUR_UV_U0,
  SPUR_UV_U1,
  SPUR_HIGH_SEGMENTS,
  SPUR_LOW_SEGMENTS,
  ridgeSpurShelfWeight,
  ridgeSpurShelfHeight
} from './docs/ridge-spur-render.js';
import { regionEntry } from './docs/wayfinding.js';
import { BRANCH_HIGH_SEGMENTS, BRANCH_LOW_SEGMENTS } from './docs/town-branch-render.js';

const url = new URL('./docs/world.js', import.meta.url);
const src = readFileSync(url, 'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + new URL(p, url).href + b)
  .replaceAll('import.meta.url', JSON.stringify(url.href));
const m = await import('data:text/javascript;base64,' + Buffer.from(
  src + '\nexport {Batch,drawTerrain,tileSurface,terrainHeight,rightCut,makeTile,roadX,roadY,roadSlope};'
).toString('base64'));

const mats = ['foamMat', 'landMat', 'landMatLow', 'roadMat', 'propMat', 'propMatHigh', 'signMat', 'signMatHigh'];
const makeHost = q => ({
  quality: q,
  _cottage: { variant: 'sculta' },
  ...Object.fromEntries(mats.map(k => [k, new T.MeshLambertMaterial()]))
});

const approx = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b} (diff ${Math.abs(a - b)})`);

// 1. Source of truth & strictly inactive gameplay/physics/AI corridor flags.
const fc = RIDGE_MARKET_FUTURE_CORRIDOR;
assert.equal(SPUR_STAGE, 'private-visual-only');
assert.equal(SPUR_ID, fc.id);
assert.equal(SPUR_CHUNK_ID, -24);
assert.equal(SPUR_Z_START, fc.zStart);
assert.equal(SPUR_Z_END, fc.zEnd);
assert.equal(SPUR_SPAN_Z, 120);
assert.equal(SPUR_MID_Z, -4512);
assert.equal(SPUR_START_OFFSET, 5.25);
assert.equal(SPUR_PEAK_OFFSET, 29.5);
assert.equal(SPUR_ASPHALT_HALF_WIDTH * 2, 6.5);
assert.equal(SPUR_CORRIDOR_HALF_WIDTH, fc.corridorHalfWidth);
assert.equal(SPUR_RESERVED_HALF_WIDTH, fc.reservedHalfWidth);
assert.equal(fc.enabled, false);
assert.equal(fc.drivableInCurrentBuild, false);
assert.equal(fc.geometryActivated, false);
assert.equal(fc.physicsActivated, false);
assert.equal(RIDGE_MARKET_INFO.futureCorridorActivated, false);
for (const jn of [SPUR_SOUTH_JUNCTION, SPUR_NORTH_JUNCTION]) {
  assert.equal(jn.enabled, false);
  assert.equal(jn.drivableInCurrentBuild, false);
  assert.equal(jn.physicsActivated, false);
  assert.equal(jn.aiEnabled, false);
}
for (let id = -50; id <= 10; id++) assert.equal(isSpurChunk(id), id === -24);
assert.equal(SPUR_HIGH_SEGMENTS,60,'2m sections for road/physics agreement');
assert.equal(SPUR_LOW_SEGMENTS,SPUR_HIGH_SEGMENTS,'same physical roadway in both tiers');

// 2. Analytic endpoint, tangent, normal, grade, metric & derivative accuracy.
for (const epZ of [SPUR_Z_START, SPUR_Z_END]) {
  const s = sampleSpurAtZ(epZ);
  assert.ok(s);
  approx(s.offset, 5.25, 1e-12, `endpoint offset at ${epZ}`);
  approx(s.x, roadX(epZ) + 5.25, 1e-12, `endpoint x at ${epZ}`);
  approx(s.y, roadY(epZ), 1e-12, `endpoint y at ${epZ}`);
  approx(s.offsetDeriv, 0, 1e-12, `endpoint offsetDeriv at ${epZ}`);
  approx(s.dxDz, roadSlope(epZ), 1e-12, `endpoint tangent dxDz at ${epZ}`);
  approx(s.heading, Math.atan(roadSlope(epZ)), 1e-12, `endpoint heading at ${epZ}`);
  approx(s.dyDz, roadGrade(epZ), 1e-12, `endpoint dyDz at ${epZ}`);
  approx(s.metric, roadMetric(epZ), 1e-12, `endpoint metric at ${epZ}`);
}
const mid = sampleSpurByU(0.5);
approx(mid.z, SPUR_MID_Z, 1e-12, 'mid z');
approx(mid.offset, 29.5, 1e-12, 'peak offset');
approx(mid.offsetDeriv, 0, 1e-12, 'peak zero slope');
assert.equal(sampleSpurAtZ(SPUR_Z_START + 0.01), null);
assert.equal(sampleSpurAtZ(SPUR_Z_END - 0.01), null);

const h = 0.02;
for (let i = 1; i < 40; i++) {
  const z = SPUR_Z_END + SPUR_SPAN_Z * (i / 40);
  const s = sampleSpurAtZ(z);
  assert.equal(spurOffset(z), sampleFutureCorridorOffset(z), 'delegates to corridor descriptor');
  const d1 = (spurOffset(z + h) - spurOffset(z - h)) / (2 * h);
  const d2 = (spurOffsetDeriv(z + h) - spurOffsetDeriv(z - h)) / (2 * h);
  approx(s.offsetDeriv, d1, 1e-6, `first derivative at ${z}`);
  approx(s.offsetSecondDeriv, d2, 1e-5, `second derivative at ${z}`);
  approx(Math.hypot(s.tangentX, s.tangentZ), 1, 1e-12, `unit tangent at ${z}`);
  approx(Math.hypot(s.normalX, s.normalZ), 1, 1e-12, `unit normal at ${z}`);
  approx(Math.hypot(s.tangent3X, s.tangent3Y, s.tangent3Z), 1, 1e-12, `unit 3D tangent at ${z}`);
  approx(s.tangentX * s.normalX + s.tangentZ * s.normalZ, 0, 1e-12, `orthogonal frame at ${z}`);
  approx(s.metric, Math.hypot(1, s.dxDz, s.dyDz), 1e-12, `analytic metric at ${z}`);
  assert.ok(s.normalX > 0, `normal points inland at ${z}`);
  assert.ok(Number.isFinite(s.curvatureXZ) && Number.isFinite(s.grade));
}

// 3. Shared terrain shelf containment, exact High/Low agreement & seam continuity.
assert.equal(SPUR_SHELF_DROP, 0.06);
assert.ok(SPUR_SHELF_FLAT_HALF >= SPUR_CORRIDOR_HALF_WIDTH);
assert.ok(SPUR_SHELF_OUTER_HALF <= 8.1, 'shelf stays strictly clear of chunk -24 buildings');
for (const z of [-4608, -4578, -4577, -4447, -4446, -4416, -4320, -3744]) {
  for (const o of [7.5, 8.4, 12, 20, 29.5, 38, 40]) {
    assert.equal(ridgeSpurShelfWeight(o, z), 0, `shelf must be zero at o=${o}, z=${z}`);
  }
}
for (const o of [-10, 0, 7.5, SPUR_SHELF_O_MIN, SPUR_SHELF_O_MAX, 45]) {
  assert.equal(ridgeSpurShelfWeight(o, SPUR_MID_Z), 0, `shelf zero outside lateral bounds o=${o}`);
}
approx(ridgeSpurShelfWeight(29.5, SPUR_MID_Z), 1, 1e-12, 'full shelf weight at spur peak');
approx(ridgeSpurShelfHeight(29.5, SPUR_MID_Z, 12.3, 5.0), 5.0 - SPUR_SHELF_DROP, 1e-12, 'exact shelf drop height');
for (const seamZ of [-4608, -4416]) {
  for (const mobile of [false, true]) {
    for (const o of [-12, 0, 7.5, 10, 18, 29.5, 42]) {
      const a = m.terrainHeight(o, seamZ - 0.05, mobile);
      const b = m.terrainHeight(o, seamZ + 0.05, mobile);
      assert.ok(Number.isFinite(a) && Number.isFinite(b));
      assert.ok(Math.abs(a - b) < 0.25, `seam discontinuity at z=${seamZ}, o=${o}, mobile=${mobile}: ${a} vs ${b}`);
    }
  }
}
// High and Low terrain share exact same shelf grade across the entire spur span.
for (let i = 0; i <= 24; i++) {
  const z = SPUR_Z_END + SPUR_SPAN_Z * (i / 24);
  const centerO = spurOffset(z);
  if (centerO >= SPUR_SHELF_O_MIN + 0.85) {
    const hi = m.terrainHeight(centerO, z, false);
    const lo = m.terrainHeight(centerO, z, true);
    approx(hi, roadY(z) - SPUR_SHELF_DROP, 1e-9, `High terrain grade at z=${z}`);
    approx(lo, roadY(z) - SPUR_SHELF_DROP, 1e-9, `Low terrain grade at z=${z}`);
  }
}

// 4. Build chunk -24, neighbors (-25, -23, -22), and first branch (-20).
const wHigh = makeHost('high');
const wLow = makeHost('low');
const tHi24 = m.makeTile(wHigh, -24);
const tLo24 = m.makeTile(wLow, -24);

assert.equal(tHi24.group.children.length, regionEntry(-24) ? 5 : 4, 'zero new high draw calls on -24');
assert.equal(tLo24.group.children.length, (((-24 % 5) + 5) % 5 === 0) ? 4 : 3, 'zero new low draw calls on -24');

const spHi = tHi24.ridgeSpur;
const spLo = tLo24.ridgeSpur;
assert.ok(spHi && spLo, 'ridgeSpur metadata missing on chunk -24');
for (const sp of [spHi, spLo]) {
  assert.equal(sp.stage, 'private-visual-only');
  assert.equal(sp.privateVisualOnly, true);
  assert.equal(sp.gameplayEnabled, false);
  assert.equal(sp.enabled, false);
  assert.equal(sp.drivableInCurrentBuild, false);
  assert.equal(sp.physicsActivated, false);
  assert.equal(sp.collisionResolved, false);
  assert.equal(sp.aiEnabled, false);
  assert.equal(sp.terrainFlattened, true);
  assert.equal(sp.zStart, SPUR_Z_START);
  assert.equal(sp.zEnd, SPUR_Z_END);
  assert.equal(sp.spanZ, SPUR_SPAN_Z);
  assert.equal(sp.peakOffset, SPUR_PEAK_OFFSET);
  approx(sp.maxOffset, SPUR_PEAK_OFFSET, 1e-9, 'peak offset reached in geometry');
}
assert.equal(spHi.segments, SPUR_HIGH_SEGMENTS);
assert.equal(spLo.segments, SPUR_LOW_SEGMENTS);
assert.equal(spHi.asphaltVertices, (SPUR_HIGH_SEGMENTS + 1) * 2);
assert.equal(spLo.asphaltVertices, (SPUR_LOW_SEGMENTS + 1) * 2);
assert.equal(spHi.asphaltTriangles, SPUR_HIGH_SEGMENTS * 2);
assert.equal(spLo.asphaltTriangles, SPUR_LOW_SEGMENTS * 2);
assert.equal(spLo.curbTriangles, 0, 'low mode has no curbs');
assert.equal(spLo.leftCurbSegments, 0);
assert.equal(spLo.rightCurbSegments, 0);
assert.ok(spHi.curbTriangles > 0 && spHi.rightCurbSegments > 0 && spHi.leftCurbSegments > 0, 'high curbs built on separated portions');
assert.ok(spHi.clippedSamples > 0 && spLo.clippedSamples > 0, 'C1 overlap clipped at endpoints');

// Check appended road geometry: C1 66 verts intact, zero overlap, exact roadY,
// positive +Y wound triangles, stripe-free UVs, and finite coordinates.
for (const [tile, host, sp] of [[tHi24, wHigh, spHi], [tLo24, wLow, spLo]]) {
  const road = tile.group.children.find(o => o.material === host.roadMat);
  assert.ok(road, 'road mesh exists');
  const pos = road.geometry.attributes.position;
  const uv = road.geometry.attributes.uv;
  const nrm = road.geometry.attributes.normal;
  const idx = road.geometry.index;
  const c1Verts = pos.count - sp.asphaltVertices;
  assert.equal(c1Verts, 66, 'original C1 66 vertices preserved');

  for (let i = c1Verts; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    assert.ok([x, y, z].every(Number.isFinite));
    assert.ok(x - roadX(z) >= C1_HALF_WIDTH - 1e-5, `spur vertex overlaps C1 at z=${z}: o=${x - roadX(z)}`);
    approx(y, roadY(z), 1e-4, `spur vertex matches exact roadY at z=${z}`);
    // Normal cross-sections may extend past their centreline station along Z.
    const section=sampleSpurAtZ(SPUR_Z_END+SPUR_SPAN_Z*Math.floor((i-c1Verts)/2)/sp.segments);
    const zSpan=Math.abs(section.normalZ)*section.asphaltHalfWidth;
    assert.ok(Math.abs(z-section.z)<=zSpan+.0003,'spur vertex outside analytic station section');
    assert.ok(uv.getX(i) >= SPUR_UV_U0 - 1e-6 && uv.getX(i) <= SPUR_UV_U1 + 1e-6, `stripe-free UV x: ${uv.getX(i)}`);
    approx(uv.getY(i) * 48, z, 0.01, `road UV z repeat at ${z}`);
    assert.ok(nrm.getY(i) > 0.99, `road vertex normal points +Y: ${nrm.getY(i)}`);
  }

  // Geometric triangle winding check on every appended spur triangle.
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  const ab = new T.Vector3(), ac = new T.Vector3(), fn = new T.Vector3();
  let spurTriCount = 0;
  for (let t = 0; t < idx.count; t += 3) {
    const i0 = idx.getX(t), i1 = idx.getX(t + 1), i2 = idx.getX(t + 2);
    if (i0 < c1Verts) continue;
    assert.ok(i1 >= c1Verts && i2 >= c1Verts, 'spur triangle indices stay inside spur range');
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    fn.crossVectors(ab, ac);
    assert.ok(fn.y > 0, `spur triangle normal must face +Y upward, got ${fn.y}`);
    spurTriCount++;
  }
  assert.equal(spurTriCount, sp.asphaltTriangles);
}

// Building parity, corridor clearance & prop exclusion on chunk -24.
assert.equal(tLo24.ridgeMarket.buildingCount, tHi24.ridgeMarket.buildingCount, 'High/Low building parity preserved');
for (const b of tHi24.ridgeMarket.buildings) {
  assert.equal(doesBoxOverlapFutureCorridor(b.minOff, b.maxOff, b.minZ, b.maxZ, 0), false, 'building clears spur corridor');
}
for (const r of tHi24.rocks) {
  const o = r[0] - roadX(r[2]);
  assert.equal(isInRidgeMarketFutureCorridor(o, r[2], 1.35 * Math.max(r[3], r[5])), false, 'boulder clears spur corridor');
}

// Outside chunk -24 and first branch chunk -20 stay completely untouched.
const signReserve = RIDGE_MARKET_LANDMARK_RESERVES[0];
for (const id of [-25, -23, -22, -20, 0]) {
  const th = m.makeTile(wHigh, id);
  const tl = m.makeTile(wLow, id);
  assert.equal(th.ridgeSpur, undefined, `chunk ${id} must not spawn ridgeSpur`);
  assert.equal(tl.ridgeSpur, undefined, `low chunk ${id} must not spawn ridgeSpur`);
  if (id === -20) {
    assert.ok(th.townBranch && tl.townBranch, 'first town branch preserved');
    assert.equal(th.townBranch.segments, BRANCH_HIGH_SEGMENTS);
    assert.equal(tl.townBranch.segments, BRANCH_LOW_SEGMENTS);
  }
  if (id === -23) {
    assert.equal(th.feature, 'arch', 'chunk -23 sea arch preserved');
    assert.equal(regionEntry(-23), true, 'chunk -23 district sign preserved');
    for (const b of th.ridgeMarket.buildings) {
      const hitsSign = b.maxOff > signReserve.oMin && b.minOff < signReserve.oMax &&
        b.maxZ > signReserve.zMin && b.minZ < signReserve.zMax;
      assert.equal(hitsSign, false, 'chunk -23 sign reserve intact');
    }
  }
  th.group.traverse(o => o.geometry?.dispose());
  tl.group.traverse(o => o.geometry?.dispose());
}
tHi24.group.traverse(o => o.geometry?.dispose());
tLo24.group.traverse(o => o.geometry?.dispose());

// 5. Full streaming scene budgets through chunk -24 and adjacent districts.
const countTris = root => {
  let tris = 0, meshes = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    meshes++;
    const nInst = o.isInstancedMesh ? o.count : 1;
    const g = o.geometry;
    tris += ((g.index?.count || g.attributes.position.count) / 3) * nInst;
  });
  return { tris: Math.round(tris), meshes };
};
const peak = {};
for (const [quality, triBudget, meshBudget] of [['low', 9500, 29], ['high', 290000, 59]]) {
  const scene = new T.Scene();
  const w = new m.World(scene, quality);
  let maxT = 0, maxM = 0;
  for (const id of [-20, -21, -22, -23, -24, -25]) {
    w.update((id + 0.5) * 192, 1 / 60, 0.57);
    const s = countTris(scene);
    maxT = Math.max(maxT, s.tris);
    maxM = Math.max(maxM, s.meshes);
    assert.ok(s.tris <= triBudget, `${quality} chunk ${id} exceeded triangle budget: ${s.tris} > ${triBudget}`);
    assert.ok(s.meshes <= meshBudget, `${quality} chunk ${id} exceeded mesh budget: ${s.meshes} > ${meshBudget}`);
  }
  peak[quality] = { maxTris: maxT, triBudget, maxMeshes: maxM, meshBudget };
  w.dispose();
}

for (const k of mats) { wHigh[k].dispose(); wLow[k].dispose(); }
console.log(JSON.stringify({
  ok: true,
  stage: SPUR_STAGE,
  spurId: SPUR_ID,
  high: { segments: spHi.segments, asphaltVerts: spHi.asphaltVertices, asphaltTris: spHi.asphaltTriangles, curbTris: spHi.curbTriangles, leftCurbs: spHi.leftCurbSegments, rightCurbs: spHi.rightCurbSegments },
  low: { segments: spLo.segments, asphaltVerts: spLo.asphaltVertices, asphaltTris: spLo.asphaltTriangles },
  peak
}));
