// Focused deterministic QA for the Coastal Town lived-in street-level pass
// (chunks -20, -21, -22, z in [-4224, -3648], including chunk -20 service street).
// Run with: node qa-coastal-town-street-life.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {
  TOWN_CHUNKS,
  TOWN_SIDEWALK_IN,
  TOWN_STREET_LIFE_LIMITS,
  isTownChunk
} from './docs/coastal-town.js';
import { isInTownBranchReservedEnvelope, sampleBranchAtZ } from './docs/town-route-graph.js';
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

const wHigh = makeHost('high');
const wLow = makeHost('low');
const summary = { high: {}, low: {}, totalBuildingsHigh: 0, totalBuildingsLow: 0, totalStreetProps: 0 };

for (const id of TOWN_CHUNKS) {
  assert.equal(isTownChunk(id), true);
  const tHi = m.makeTile(wHigh, id);
  const tLo = m.makeTile(wLow, id);

  // Zero extra draw calls / meshes.
  const expectedHiMeshes = 5; // Shared High storefront sign batch; no extra mesh at existing district entry.
  const expectedLoMeshes = (((id % 5) + 5) % 5 === 0) ? 4 : 3;
  assert.equal(tHi.group.children.length, expectedHiMeshes, `chunk ${id} High mesh count changed`);
  assert.equal(tLo.group.children.length, expectedLoMeshes, `chunk ${id} Low mesh count changed`);

  const ctHi = tHi.coastalTown;
  const ctLo = tLo.coastalTown;
  assert.ok(ctHi && ctLo, `coastalTown metadata missing on chunk ${id}`);

  // High / Low budgets and strict Low policy.
  assert.ok(ctHi.triangles > 500 && ctHi.triangles < 25000, `High tri budget exceeded on ${id}: ${ctHi.triangles}`);
  assert.ok(ctLo.triangles > 100 && ctLo.triangles < 3000, `Low tri budget exceeded on ${id}: ${ctLo.triangles}`);
  assert.equal(ctLo.streetLife.length, 0, `Low mode must have zero streetLife props on ${id}`);
  assert.equal(ctLo.branchFurniture.length, 0, `Low mode must have zero branchFurniture on ${id}`);
  assert.ok(Math.abs(ctHi.buildingCount - ctLo.buildingCount) <= 2, `building parity on ${id}`);

  summary.totalBuildingsHigh += ctHi.buildingCount;
  summary.totalBuildingsLow += ctLo.buildingCount;

  // Bounded street-life counts and multi-category coverage on every town chunk.
  const items = ctHi.streetLife;
  const ground=tHi.group.children.find(o=>o.material===wHigh.landMat);
  assert.ok(ground,"retained High ground");
  const terrainProbe={...tHi,ground:{p:ground.geometry.attributes.position.array}};
  assert.ok(Array.isArray(items) && items.length >= 10, `expected lived-in density on chunk ${id}, got ${items?.length}`);
  assert.ok(items.length <= TOWN_STREET_LIFE_LIMITS.maxPropsPerChunk, `exceeded maxPropsPerChunk on ${id}: ${items.length}`);
  assert.ok((ctHi.streetLifeCounts['cafe-set'] || 0) >= 2, `chunk ${id} must include cafe plaza seating`);
  assert.ok((ctHi.streetLifeCounts.planter || 0) >= 4, `chunk ${id} must include planters`);
  assert.ok((ctHi.streetLifeCounts.crates || 0) >= 2, `chunk ${id} must include crates/utility objects`);
  summary.totalStreetProps += items.length;

  // Determinism check: identical layout and triangle counts across rebuilds.
  const tHi2 = m.makeTile(wHigh, id);
  assert.deepEqual(tHi2.coastalTown.streetLife, items, `streetLife not deterministic on ${id}`);
  assert.deepEqual(tHi2.coastalTown.branchFurniture, ctHi.branchFurniture, `branchFurniture not deterministic on ${id}`);
  assert.equal(tHi2.coastalTown.triangles, ctHi.triangles, `triangles not deterministic on ${id}`);
  tHi2.group.traverse(o => o.geometry?.dispose());

  // Validate every street-life footprint, clearance, grounding, slope, and non-overlap.
  const pad = TOWN_STREET_LIFE_LIMITS.minBuildingPad;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    assert.ok([it.x, it.y, it.z, it.o, it.radius, it.terrainY, it.slopeX, it.slopeZ, it.angle].every(Number.isFinite),
      `non-finite prop field on ${id}`);
    assert.ok(it.o - it.radius >= TOWN_STREET_LIFE_LIMITS.minClearFromC1Asphalt - 1e-9,
      `prop ${it.kind} intrudes C1 road clearance on ${id}: o-r=${it.o - it.radius}`);
    assert.ok(it.slopeX <= TOWN_STREET_LIFE_LIMITS.maxSlopeDelta && it.slopeZ <= TOWN_STREET_LIFE_LIMITS.maxSlopeDelta,
      `prop ${it.kind} placed on steep slope on ${id}: (${it.slopeX}, ${it.slopeZ})`);
    assert.ok(Number.isFinite(it.foundationMin)&&Number.isFinite(it.foundationMax));
    assert.ok(it.foundationMax-it.foundationMin <= (it.kind==='cafe-set'?.28:.35)+1e-6,'full base slope');
    assert.ok(Math.abs(it.y-(it.kind==='cafe-set'?it.foundationMax+.025:it.foundationMin))<1e-6,'actual supported base altitude');
    for(let k=0;k<16;k++){
      const a=k/16*2*Math.PI, xx=it.x+it.radius*Math.cos(a),zz=it.z+it.radius*Math.sin(a),o=xx-m.roadX(zz);
      assert.ok(o>=TOWN_STREET_LIFE_LIMITS.minClearFromC1Asphalt-1e-6);
      if(id===-20)assert.equal(isInTownBranchReservedEnvelope(o,zz,.2),false);
    }
    // Independent check using retained terrain triangles: the planned support
    // must lie between the actual triangle surface and the 12cm sidewalk top.
    const co=Math.cos(it.angle),si=Math.sin(it.angle),hw=it.kind==='cafe-set'?.48:it.radius*.60,hd=it.kind==='cafe-set'?.91:it.radius*.60;
    const actual=[];
    for(const u of [-hw,0,hw])for(const v of [-hd,0,hd])actual.push(m.tileSurface(terrainProbe,id*192,it.x+u*co+v*si,it.z-u*si+v*co));
    assert.ok(actual.every(Number.isFinite));
    assert.ok(it.foundationMin>=Math.min(...actual)-.001&&it.foundationMin<=Math.min(...actual)+.121,'ground support lower bound');
    assert.ok(it.foundationMax>=Math.max(...actual)-.001&&it.foundationMax<=Math.max(...actual)+.121,'ground support upper bound');
    // Clear of all building lots.
    for (const b of ctHi.buildings) {
      const hits = it.o + it.radius > b.minOff - pad && it.o - it.radius < b.maxOff + pad &&
        it.z + it.radius > b.minZ - pad && it.z - it.radius < b.maxZ + pad;
      assert.equal(hits, false, `prop ${it.kind} overlaps building on ${id}`);
    }
    // Clear of branch reserved envelope on chunk -20.
    if (id === -20) {
      assert.equal(isInTownBranchReservedEnvelope(it.o, it.z, it.radius + 0.25), false,
        `C1 street prop ${it.kind} intrudes branch envelope on -20`);
    }
    // Non-overlapping with other street-life props.
    for (let j = i + 1; j < items.length; j++) {
      const other = items[j];
      const dist = Math.hypot(it.x - other.x, it.z - other.z);
      assert.ok(dist >= it.radius + other.radius + 0.35, `props overlap on ${id}: ${it.kind} vs ${other.kind} (${dist})`);
    }
    // Non-overlapping with branch furniture.
    for (const f of ctHi.branchFurniture) {
      const dist = Math.hypot(it.x - f.x, it.z - f.z);
      assert.ok(dist >= it.radius + f.radius + 0.35, `street prop overlaps branch furniture on ${id}`);
    }
  }

  // Validate chunk -20 service-street branch furniture invariants.
  if (id === -20) {
    const f = ctHi.branchFurniture;
    assert.ok(f.filter(a => a.kind === 'lamp').length >= 4, 'branch keeps >=4 lamps');
    assert.ok(f.filter(a => a.kind === 'shrub').length >= 2, 'branch keeps >=2 shrubs');
    assert.ok(f.filter(a => a.kind === 'planter').length >= 2, 'branch gains planters');
    for (const a of f) {
      const r = sampleBranchAtZ(a.branchZ);
      assert.ok(r && a.distance - a.radius > 4.25 && a.o - a.radius >= 8.8, `branch furniture clearance failed: ${a.kind}`);
    }
  }

  // Only valid existing coastStoneUv surface tags [0..6].
  for (const child of tHi.group.children) {
    const uv = child.geometry.attributes.coastStoneUv;
    if (!uv) continue;
    for (let i = 0; i < uv.count; i++) {
      const tag = uv.getZ(i);
      assert.ok(Number.isInteger(tag) && tag >= 0 && tag <= 6, `invalid coastStoneUv tag ${tag} on ${id}`);
    }
  }

  summary.high[id] = {
    buildings: ctHi.buildingCount,
    triangles: ctHi.triangles,
    streetLifeCounts: ctHi.streetLifeCounts,
    branchCount: ctHi.branchFurniture.length
  };
  summary.low[id] = { buildings: ctLo.buildingCount, triangles: ctLo.triangles };

  tHi.group.traverse(o => o.geometry?.dispose());
  tLo.group.traverse(o => o.geometry?.dispose());
}

// Retain all 34 buildings across the 3 Coastal Town chunks.
assert.ok(summary.totalBuildingsHigh >= 34, `expected >= 34 buildings, got ${summary.totalBuildingsHigh}`);

for (const k of mats) { wHigh[k].dispose(); wLow[k].dispose(); }
console.log(JSON.stringify({ ok: true, summary }));
