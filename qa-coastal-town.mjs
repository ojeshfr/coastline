// Focused deterministic QA for Stage 1 unique coastal town approach
// (exact chunks -20, -21, -22: z in [-4224, -3648], 576m through-route only).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {
  TOWN_CHUNKS, TOWN_Z_MIN, TOWN_Z_MAX, TOWN_INFO,
  isTownChunk, townWeight, townShelfHeight, isTownReserved
} from './docs/coastal-town.js';
import { isInTownBranchReservedEnvelope, sampleBranchAtZ } from './docs/town-route-graph.js';
import { TOWN_WAYFINDING, regionEntry } from './docs/wayfinding.js';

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

// 1. Exact nonrepeating region gating & honest metadata.
assert.deepEqual([...TOWN_CHUNKS], [-20, -21, -22]);
assert.equal(TOWN_Z_MAX - TOWN_Z_MIN, 576);
assert.equal(TOWN_INFO.navigableSideStreets, false);
assert.equal(TOWN_WAYFINDING.navigableSideStreets, false);
assert.deepEqual([...TOWN_WAYFINDING.chunks], [-20, -21, -22]);
for (const id of [-20, -21, -22]) assert.equal(isTownChunk(id), true);
for (const id of [-40, -39, -38, -23, -19, -4, -3, -2, -1, 0, 20, 21, 22]) {
  assert.equal(isTownChunk(id), false, `chunk ${id} must stay outside town`);
}
assert.equal(townWeight(TOWN_Z_MAX), 0);
assert.equal(townWeight(TOWN_Z_MAX + 1), 0);
assert.equal(townWeight(TOWN_Z_MIN), 0);
assert.equal(townWeight(TOWN_Z_MIN - 1), 0);
assert.ok(townWeight(-3936) === 1, 'town weight reaches 1 in core');

// 2. Seam continuity across outer boundaries (-3648, -4224) and inner joins (-3840, -4032).
for (const mobile of [false, true]) {
  for (const seamZ of [-3648, -3840, -4032, -4224]) {
    for (const o of [-14, -7.5, 0, 7.5, 9.5, 14, 22, 34, 42, 55, 70]) {
      const a = m.terrainHeight(o, seamZ - 0.05, mobile);
      const b = m.terrainHeight(o, seamZ + 0.05, mobile);
      assert.ok(Number.isFinite(a) && Number.isFinite(b));
      assert.ok(Math.abs(a - b) < 0.25, `seam continuity failed at z=${seamZ}, o=${o}, mobile=${mobile}: ${a} vs ${b}`);
    }
  }
  // Exact boundary matches untouched shelf value.
  for (const o of [10, 18, 30, 44, 58]) {
    const base = 12.3;
    assert.equal(townShelfHeight(o, -3648, base, 5), base);
    assert.equal(townShelfHeight(o, -4224, base, 5), base);
    assert.equal(townShelfHeight(7.4, -3936, base, 5), base);
  }
}

// 3. Build High & Low tiles for exact town chunks and adjacent outside chunks.
const wHigh = makeHost('high');
const wLow = makeHost('low');
const summary = { high: {}, low: {} };

for (const id of [-23, -22, -21, -20, -19]) {
  const tHi = m.makeTile(wHigh, id);
  const tLo = m.makeTile(wLow, id);
  const expectedHiMeshes = 5; // Shared High storefront sign batch; no extra mesh at existing district entry.
  const expectedLoMeshes = (((id % 5) + 5) % 5 === 0) ? 4 : 3;
  assert.equal(tHi.group.children.length, expectedHiMeshes, `tile ${id} keeps existing ${expectedHiMeshes} draw meshes`);
  assert.equal(tLo.group.children.length, expectedLoMeshes, `low tile ${id} keeps existing ${expectedLoMeshes} draw meshes`);

  if (isTownChunk(id)) {
    const ctHi = tHi.coastalTown;
    const ctLo = tLo.coastalTown;
    assert.ok(ctHi && ctLo, `town metadata missing on chunk ${id}`);
    assert.equal(ctHi.navigableSideStreets, false);
    assert.ok(ctHi.buildingCount >= 8 && ctHi.buildingCount <= 18, `bounded buildings on ${id}: ${ctHi.buildingCount}`);
    assert.ok(ctLo.buildingCount >= 6 && ctLo.buildingCount <= 18, `bounded low buildings on ${id}: ${ctLo.buildingCount}`);
    assert.ok(Math.abs(ctHi.buildingCount - ctLo.buildingCount) <= 2, `high/low building parity on ${id}`);
    assert.ok(ctHi.triangles > 500 && ctHi.triangles < 25000, `bounded high geometry on ${id}: ${ctHi.triangles}`);
    assert.ok(ctLo.triangles > 100 && ctLo.triangles < 3000, `bounded low geometry on ${id}: ${ctLo.triangles}`);
    assert.ok(ctLo.triangles < ctHi.triangles, `low mode must simplify buildings on ${id}`);

    // Determinism check: rebuilding same chunk produces identical metrics.
    const tHi2 = m.makeTile(wHigh, id);
    assert.deepEqual(tHi2.coastalTown.buildings, ctHi.buildings);
    assert.equal(tHi2.coastalTown.triangles, ctHi.triangles);
    tHi2.group.traverse(o => o.geometry?.dispose());

    // Surface contact, road hard clearance, and finite geometry checks.
    for (const b of ctHi.buildings) {
      assert.ok([b.z, b.o, b.w, b.d, b.h, b.yBase, b.yFloor, b.minY, b.maxY, b.minOff, b.maxOff, b.minBurial]
        .every(Number.isFinite));
      assert.ok(b.minOff >= 13.0, `building clears road footprint on ${id}: minOff=${b.minOff}`);
      assert.ok(b.minBurial >= 0.30, `foundation buried against floating on ${id}: minBurial=${b.minBurial}`);
      assert.ok(b.floors >= 2 && b.floors <= 4, `2-4 storey massing on ${id}: floors=${b.floors}`);
      assert.ok(b.yFloor > b.minY - 0.1, `ground floor never sunk below min terrain on ${id}`);
    }

    // Ground footprints must remain separated, including the relocated rear row.
    for(let i=0;i<ctHi.buildings.length;i++)for(let j=i+1;j<ctHi.buildings.length;j++){
      const a=ctHi.buildings[i],b=ctHi.buildings[j];
      assert.ok(a.maxOff<=b.minOff||b.maxOff<=a.minOff||a.maxZ<=b.minZ||b.maxZ<=a.minZ, 'town lots overlap on '+id);
    }
    // Vegetation & boulder exclusion inside town buildings/sidewalk.
    // Only intentional sidewalk street trees (o ≈ 11.55) sit inside the town strip.
    for (const p of tHi.plants) {
      const o = p[1] - m.roadX(p[3]);
      if (o > 7.5 && isTownReserved(o, p[3])) {
        const plannedBranchShrub=id===-20&&ctHi.branchFurniture.some(f=>f.kind==="shrub"&&Math.hypot(f.x-p[1],f.z-p[3])<1e-7&&p[0]===5);
        assert.ok(plannedBranchShrub||(Math.abs(o - 11.55) < 0.05 && p[0] < 3), `unexpected wild plant in town ${id} at o=${o}, z=${p[3]}`);
        assert.ok(o - p[4] * 0.52 > 8.15, `street tree clears asphalt on ${id}`);
      }
    }
    for (const r of tHi.rocks) {
      const o = r[0] - m.roadX(r[2]);
      assert.ok(!isTownReserved(o, r[2], 1.35 * Math.max(r[3], r[5])), `boulder intrudes town ${id} at o=${o}`);
    }

    assert.equal(ctLo.branchFurniture.length,0,'Low branch furniture unchanged');
    if(id!==-20)assert.equal(ctHi.branchFurniture.length,0,'dressing unique to branch');
    if(id===-20){
      const f=ctHi.branchFurniture;
      assert.ok(f.filter(a=>a.kind==='lamp').length>=4,'branch lamps');
      assert.ok(f.filter(a=>a.kind==='shrub').length>=2,'branch planted shrubs');
      for(const a of f){
        const r=sampleBranchAtZ(a.branchZ);
        assert.ok(r&&[a.x,a.y,a.z,a.radius,a.distance].every(Number.isFinite));
        assert.ok(Math.abs(a.x-(r.x+a.side*a.distance*r.normalX))<1e-7);
        assert.ok(Math.abs(a.z-(r.z+a.side*a.distance*r.normalZ))<1e-7);
        assert.ok(a.distance-a.radius>4.25&&a.o-a.radius>=8.8);
        assert.ok(!ctHi.buildings.some(b=>a.o+a.radius>b.minOff-.25&&a.o-a.radius<b.maxOff+.25&&a.z+a.radius>b.minZ-.25&&a.z-a.radius<b.maxZ+.25));
        if(a.kind==='shrub'){
          assert.equal(isInTownBranchReservedEnvelope(a.o,a.z,a.radius+.15),false);
          assert.equal(tHi.plants.filter(p=>p[0]===5&&Math.hypot(p[1]-a.x,p[3]-a.z)<1e-7&&Math.abs(p[2]-(a.y+.27))<1e-7).length,1);
        }
      }
      console.log('Branch street furniture',f.map(a=>a.kind).join(', '));
    }
    // Chunk -21 keeps legacy olivePress & cottage intact.
    if (id === -21) {
      assert.ok(tHi.olivePress && tHi.cottage && tHi.feature === 'village');
      assert.ok(!tLo.olivePress && tLo.group.children.every(o => !o.geometry.attributes.coastStoneUv));
    }

    summary.high[id] = { buildings: ctHi.buildingCount, triangles: ctHi.triangles, streetTrees: ctHi.streetTreeCount, lamps: ctHi.lampCount };
    summary.low[id] = { buildings: ctLo.buildingCount, triangles: ctLo.triangles };
  } else {
    // Outside chunks must stay completely free of coastal town data.
    assert.equal(tHi.coastalTown, undefined, `outside chunk ${id} must not spawn town`);
    assert.equal(tLo.coastalTown, undefined, `outside low chunk ${id} must not spawn town`);
  }

  // Verify every geometry vertex on the tile is finite.
  for (const child of tHi.group.children) {
    const arr = child.geometry.attributes.position.array;
    for (let i = 0; i < arr.length; i++) assert.ok(Number.isFinite(arr[i]));
  }

  tHi.group.traverse(o => o.geometry?.dispose());
  tLo.group.traverse(o => o.geometry?.dispose());
}

// 4. Confirm old scenic district (-3 village) remains untouched outside [-20,-21,-22].
const oldVillage = m.makeTile(wHigh, -3);
assert.equal(oldVillage.coastalTown, undefined);
assert.equal(oldVillage.feature, 'village');
assert.ok(oldVillage.hamletForecourt && oldVillage.cottage);
oldVillage.group.traverse(o => o.geometry?.dispose());

for (const k of mats) { wHigh[k].dispose(); wLow[k].dispose(); }
console.log(JSON.stringify({ ok: true, region: TOWN_INFO.name, lengthM: TOWN_INFO.length, summary }));
