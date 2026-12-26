// Focused deterministic QA for the unique nonrepeating Ridge Market hillside district
// (exact chunks -23, -24: z in [-4608, -4224], 384m adjacent beyond Coastal Town).
// Run with: node qa-ridge-market.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {
  RIDGE_MARKET_CHUNKS,
  RIDGE_MARKET_Z_MIN,
  RIDGE_MARKET_Z_MAX,
  RIDGE_MARKET_INFO,
  RIDGE_MARKET_LANDMARK_RESERVES,
  RIDGE_MARKET_FUTURE_CORRIDOR,
  isRidgeMarketChunk,
  ridgeMarketWeight,
  ridgeMarketShelfHeight,
  isRidgeMarketReserved,
  isInRidgeMarketFutureCorridor,
  doesBoxOverlapFutureCorridor
} from './docs/ridge-market.js';
import { isTownChunk, townWeight } from './docs/coastal-town.js';
import { regionEntry } from './docs/wayfinding.js';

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

// 1. Exact bounded nonrepeating district identity & zero cyclic reuse.
assert.deepEqual([...RIDGE_MARKET_CHUNKS], [-23, -24]);
assert.equal(RIDGE_MARKET_Z_MAX - RIDGE_MARKET_Z_MIN, 384);
assert.equal(RIDGE_MARKET_INFO.navigableSideStreets, true);
assert.equal(RIDGE_MARKET_INFO.futureCorridorActivated, true);
for (let id = -100; id <= 100; id++) {
  assert.equal(isRidgeMarketChunk(id), id === -23 || id === -24, `cyclic/unexpected chunk ${id}`);
  assert.ok(!(isRidgeMarketChunk(id) && isTownChunk(id)), `must not overlap Coastal Town chunk ${id}`);
}
assert.equal(ridgeMarketWeight(RIDGE_MARKET_Z_MAX), 0);
assert.equal(ridgeMarketWeight(RIDGE_MARKET_Z_MAX + 1), 0);
assert.equal(ridgeMarketWeight(RIDGE_MARKET_Z_MIN), 0);
assert.equal(ridgeMarketWeight(RIDGE_MARKET_Z_MIN - 1), 0);
assert.equal(ridgeMarketWeight(-4416), 1, 'weight reaches 1 at inner join');
// Strictly disjoint from Coastal Town (-20/-21/-22).
assert.equal(townWeight(-4224), 0);
assert.equal(townWeight(-4320), 0);
assert.equal(ridgeMarketWeight(-4100), 0);

// 2. Connected player corridor, still exact reserved footprint.
const fc = RIDGE_MARKET_FUTURE_CORRIDOR;
assert.equal(fc.chunkId, -24);
assert.equal(fc.enabled, true);
assert.equal(fc.drivableInCurrentBuild, true);
assert.equal(fc.geometryActivated, true);
assert.equal(fc.physicsActivated, true);
assert.equal(isInRidgeMarketFutureCorridor(fc.peakOffset, fc.midZ), true);
assert.equal(isInRidgeMarketFutureCorridor(fc.peakOffset, -4320), false); // never leaks into -23

// 3. Seam continuity across outer boundaries (-4224, -4608) and inner join (-4416).
for (const mobile of [false, true]) {
  for (const seamZ of [-4224, -4416, -4608]) {
    for (const o of [-14, -7.5, 0, 7.5, 9.5, 14, 22, 34, 42, 55, 70]) {
      const a = m.terrainHeight(o, seamZ - 0.05, mobile);
      const b = m.terrainHeight(o, seamZ + 0.05, mobile);
      assert.ok(Number.isFinite(a) && Number.isFinite(b));
      assert.ok(Math.abs(a - b) < 0.25, `seam discontinuity at z=${seamZ}, o=${o}, mobile=${mobile}: ${a} vs ${b}`);
    }
  }
  for (const o of [10, 18, 30, 44, 58]) {
    const base = 11.7;
    assert.equal(ridgeMarketShelfHeight(o, -4224, base, 5), base);
    assert.equal(ridgeMarketShelfHeight(o, -4608, base, 5), base);
    assert.equal(ridgeMarketShelfHeight(7.4, -4416, base, 5), base);
    assert.equal(ridgeMarketShelfHeight(-12, -4416, base, 5), base);
  }
}

// 4. Build High & Low tiles for -25, -24, -23, -22 and check landmarks, exclusions, parity, budgets.
const wHigh = makeHost('high');
const wLow = makeHost('low');
const summary = { high: {}, low: {} };
const signReserve = RIDGE_MARKET_LANDMARK_RESERVES[0];

for (const id of [-25, -24, -23, -22]) {
  const tHi = m.makeTile(wHigh, id);
  const tLo = m.makeTile(wLow, id);
  // Adjacent coastal-town -22 now contains one shared High shop-sign batch.
  // Ridge Market tiles -25/-24/-23 retain their original exact mesh counts.
  const expectedHiMeshes = (regionEntry(id) ? 5 : 4) + (id === -22 ? 1 : 0);
  if (id === -22) assert.ok(tHi.coastalTown?.shopSignage?.length > 0, "adjacent coastal town owns the new sign batch");
  const expectedLoMeshes = (((id % 5) + 5) % 5 === 0) ? 4 : 3;
  assert.equal(tHi.group.children.length, expectedHiMeshes, `tile ${id} keeps existing ${expectedHiMeshes} high meshes`);
  assert.equal(tLo.group.children.length, expectedLoMeshes, `tile ${id} keeps existing ${expectedLoMeshes} low meshes`);

  if (isRidgeMarketChunk(id)) {
    const rmHi = tHi.ridgeMarket;
    const rmLo = tLo.ridgeMarket;
    assert.ok(rmHi && rmLo, `ridgeMarket metadata missing on chunk ${id}`);
    assert.equal(rmHi.navigableSideStreets, id === -24);
    assert.equal(rmHi.futureCorridorActivated, id === -24);
    assert.equal(tHi.coastalTown, undefined, `must not set coastalTown on ${id}`);
    assert.equal(tLo.coastalTown, undefined, `must not set coastalTown on low ${id}`);

    // Max counts and High/Low parity.
    assert.ok(rmHi.buildingCount >= 6 && rmHi.buildingCount <= 18, `bounded building count on ${id}: ${rmHi.buildingCount}`);
    assert.equal(rmLo.buildingCount, rmHi.buildingCount, `exact high/low building parity on ${id}`);
    assert.ok(rmHi.triangles > 400 && rmHi.triangles < 20000, `bounded high triangles on ${id}: ${rmHi.triangles}`);
    assert.ok(rmLo.triangles > 100 && rmLo.triangles < 1500, `bounded low triangles on ${id}: ${rmLo.triangles}`);
    assert.ok(rmLo.triangles < rmHi.triangles, `low mode simplifies buildings on ${id}`);
    assert.equal(rmLo.lampCount, 0);
    assert.equal(rmLo.treeCount, 0);
    assert.equal(rmLo.wallCount, 0);
    assert.equal(rmLo.stairCount, 0);

    for(const [tile,info] of [[tHi,rmHi],[tLo,rmLo]]){
      const ground=tile.group.children.find(mesh=>mesh.material===(tile.mobile?wLow.landMatLow:wHigh.landMat));
      assert.ok(ground?.geometry.attributes.position);
      const probeTile={...tile,ground:{p:ground.geometry.attributes.position.array}};
      const height=(z,o)=>m.tileSurface(probeTile,id*192,m.roadX(z)+o,z);
      for(const c of info.courtyardFootprints){
        for(let i=0;i<=4;i++)for(let j=0;j<=4;j++){
          const z=c.z0+(c.z1-c.z0)*i/4,o=c.lo+(c.hi-c.lo)*j/4;
          assert.ok(Math.abs(height(z,o+.4)-height(z,o-.4))<=.4402,'courtyard across steep slope');
          assert.ok(Math.abs(height(z+.4,o)-height(z-.4,o))<=.4402,'courtyard along steep slope');
        }
      }
    }
    // Determinism.
    const tHi2 = m.makeTile(wHigh, id);
    assert.deepEqual(tHi2.ridgeMarket.buildings, rmHi.buildings);
    assert.equal(tHi2.ridgeMarket.triangles, rmHi.triangles);
    tHi2.group.traverse(o => o.geometry?.dispose());

    // Landmark preservation on chunk -23: sea arch feature & sign reserve.
    if (id === -23) {
      assert.equal(tHi.feature, 'arch', 'chunk -23 preserves sea arch scenic feature');
      assert.equal(regionEntry(-23), true, 'chunk -23 retains district sign entry');
    }

    // Foundation burial, road exclusion, 1-3 storey bounds, non-overlap, sign & corridor clearance.
    for (const b of rmHi.buildings) {
      assert.ok([b.z, b.o, b.w, b.d, b.h, b.yBase, b.yFloor, b.minY, b.maxY, b.minOff, b.maxOff, b.minBurial]
        .every(Number.isFinite));
      assert.ok(b.minOff >= 13.0, `road exclusion violated on ${id}: minOff=${b.minOff}`);
      assert.ok(b.minBurial >= 0.35, `foundation burial violated on ${id}: minBurial=${b.minBurial}`);
      assert.ok(b.floors >= 1 && b.floors <= 3, `1-3 storey massing on ${id}: floors=${b.floors}`);
      assert.ok(b.yFloor > b.minY - 0.1, `ground floor never sunk below terrain on ${id}`);
      if (id === -23) {
        const hitsSign = b.maxOff > signReserve.oMin && b.minOff < signReserve.oMax &&
          b.maxZ > signReserve.zMin && b.minZ < signReserve.zMax;
        assert.equal(hitsSign, false, `building overlaps -23 district sign reserve`);
      }
      if (id === -24) {
        assert.equal(doesBoxOverlapFutureCorridor(b.minOff, b.maxOff, b.minZ, b.maxZ, 0), false,
          `building overlaps -24 reserved future corridor`);
      }
    }
    for (let i = 0; i < rmHi.buildings.length; i++) {
      for (let j = i + 1; j < rmHi.buildings.length; j++) {
        const a = rmHi.buildings[i], b = rmHi.buildings[j];
        assert.ok(a.maxOff <= b.minOff || b.maxOff <= a.minOff || a.maxZ <= b.minZ || b.maxZ <= a.minZ,
          `lot AABBs overlap on ${id}`);
      }
    }

    // Only existing prop surface tags [0..6].
    for (const child of tHi.group.children) {
      const uv = child.geometry.attributes.coastStoneUv;
      if (!uv) continue;
      for (let i = 0; i < uv.count; i++) {
        const tag = uv.getZ(i);
        assert.ok(Number.isInteger(tag) && tag >= 0 && tag <= 6, `invalid coastStoneUv tag ${tag}`);
      }
    }

    // Vegetation & boulder exclusion inside district.
    for (const r of tHi.rocks) {
      const o = r[0] - m.roadX(r[2]);
      assert.ok(!isRidgeMarketReserved(o, r[2], 1.35 * Math.max(r[3], r[5])), `boulder intrudes Ridge Market ${id} at o=${o}`);
    }

    summary.high[id] = {
      buildings: rmHi.buildingCount,
      triangles: rmHi.triangles,
      walls: rmHi.wallCount,
      stairs: rmHi.stairCount,
      lamps: rmHi.lampCount,
      trees: rmHi.treeCount
    };
    summary.low[id] = { buildings: rmLo.buildingCount, triangles: rmLo.triangles };
  } else {
    assert.equal(tHi.ridgeMarket, undefined, `outside chunk ${id} must not spawn Ridge Market`);
    assert.equal(tLo.ridgeMarket, undefined, `outside low chunk ${id} must not spawn Ridge Market`);
    if (id === -22) assert.ok(tHi.coastalTown, 'adjacent chunk -22 Coastal Town remains intact');
  }

  // Finite geometry check.
  for (const child of tHi.group.children) {
    const arr = child.geometry.attributes.position.array;
    for (let i = 0; i < arr.length; i++) assert.ok(Number.isFinite(arr[i]));
  }

  tHi.group.traverse(o => o.geometry?.dispose());
  tLo.group.traverse(o => o.geometry?.dispose());
}

// 5. Full World scene streaming budgets when driving directly through Coastal Town & Ridge Market.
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
for (const [quality, triBudget, meshBudget] of [['low', 9500, 29], ['high', 290000, 59]]) {
  const scene = new T.Scene();
  const w = new m.World(scene, quality);
  for (const id of [-20, -21, -22, -23, -24, -25]) {
    w.update((id + 0.5) * 192, 1 / 60, 0.57);
    const s = countTris(scene);
    assert.ok(s.tris <= triBudget, `${quality} chunk ${id} exceeded triangle budget: ${s.tris} > ${triBudget}`);
    assert.ok(s.meshes <= meshBudget, `${quality} chunk ${id} exceeded mesh budget: ${s.meshes} > ${meshBudget}`);
  }
  w.dispose();
}

for (const k of mats) { wHigh[k].dispose(); wLow[k].dispose(); }
console.log(JSON.stringify({ ok: true, district: RIDGE_MARKET_INFO.name, lengthM: RIDGE_MARKET_INFO.length, summary }));
