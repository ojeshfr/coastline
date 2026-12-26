// V142 Ridge Market street-market pass: actual emitted geometry, clearance,
// grounding, Low invariance and budgets. Run: node qa-v142-ridge-market-district.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {
  RIDGE_MARKET_CHUNKS,
  RIDGE_MARKET_HIGH_CHUNK_TRIANGLES,
  RIDGE_MARKET_LANDMARK_RESERVES,
  buildRidgeMarket,
  doesBoxOverlapFutureCorridor
} from './docs/ridge-market.js';

const url = new URL('./docs/world.js', import.meta.url);
const src = readFileSync(url, 'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + new URL(p, url).href + b)
  .replaceAll('import.meta.url', JSON.stringify(url.href));
const m = await import('data:text/javascript;base64,' + Buffer.from(
  src + '\nexport {Batch,box,tint,mult,h2,makeTile,tileSurface,roadX,roadSlope};'
).toString('base64'));

const mats = ['foamMat', 'landMat', 'landMatLow', 'roadMat', 'propMat', 'propMatHigh', 'signMat', 'signMatHigh'];
const kinds = new Set();
const summary = {};

for (const quality of ['high', 'low']) {
  const mobile = quality === 'low';
  const host = { quality, _cottage: { variant: 'sculta' },
    ...Object.fromEntries(mats.map(k => [k, new T.MeshLambertMaterial()])) };

  for (const id of RIDGE_MARKET_CHUNKS) {
    const tile = m.makeTile(host, id);
    const ground = tile.group.children.find(o => o.material === (mobile ? host.landMatLow : host.landMat));
    assert.ok(ground, 'rendered ground mesh exists');
    const probe = { ...tile, ground: { p: ground.geometry.attributes.position.array } };
    const surface = (x, z) => m.tileSurface(probe, id * 192, x, z);
    const build = () => {
      const scratch = { prop: new m.Batch(true), plants: [] };
      const info = buildRidgeMarket(scratch, id, mobile, {
        roadX: m.roadX, roadSlope: m.roadSlope, surface, h2: m.h2, box: m.box, tint: m.tint, mult: m.mult
      });
      return { info, batch: scratch.prop };
    };
    const { info, batch } = build();
    const again = build();
    assert.deepEqual(again.batch.p, batch.p, 'deterministic positions');
    assert.deepEqual(again.batch.c, batch.c, 'deterministic colours');
    assert.deepEqual(again.batch.i, batch.i, 'deterministic indices');
    assert.ok(batch.p.every(Number.isFinite) && batch.c.every(Number.isFinite), 'finite geometry');
    assert.equal(info.triangles, batch.i.length / 3);

    if (mobile) {
      // Low is exactly the V135 recipe: lot shells plus two faces per paving strip.
      assert.equal(info.furnishingCount, 0);
      assert.equal(info.furnishingTriangles, 0);
      const shells = info.buildings.reduce((n, b) => n + (b.roofType === 'flat' ? 20 : 16), 0);
      assert.equal(info.triangles, shells + 4 * info.courtyardSegments, `low chunk ${id} geometry changed`);
      summary[`low ${id}`] = { triangles: info.triangles };
    } else {
      assert.ok(info.triangles <= RIDGE_MARKET_HIGH_CHUNK_TRIANGLES && info.triangles < 20000,
        `high chunk ${id} over cap: ${info.triangles}`);
      assert.equal(info.furnishingCount, info.furnishingPlanned, `budget guard dropped items on ${id}`);
      assert.ok(info.furnishingCount >= (id === -23 ? 6 : 3), `too few furnishings on ${id}: ${info.furnishingCount}`);

      for (const f of info.furnishings) {
        kinds.add(f.kind);
        const label = `${f.kind} at chunk ${id} dz=${f.dz}`;
        assert.ok(f.triangles > 0 && f.triangles <= 180, `${label}: ${f.triangles} triangles`);
        let minY = Infinity, maxY = -Infinity, foundationVertices = 0;
        for (let v = f.v0; v < f.v1; v++) {
          const x = batch.p[v * 3], y = batch.p[v * 3 + 1], z = batch.p[v * 3 + 2];
          const o = x - m.roadX(z);
          assert.ok(o >= f.minO - 1e-7 && o <= f.maxO + 1e-7, `${label}: vertex o=${o} outside envelope`);
          assert.ok(z >= f.minZ - 1e-7 && z <= f.maxZ + 1e-7, `${label}: vertex z=${z} outside envelope`);
          assert.ok(info.courtyardFootprints.some(c => z >= c.z0 - 1e-7 && z <= c.z1 + 1e-7 && o >= c.lo - 1e-7 && o <= c.hi + 1e-7), `${label}: emitted vertex off accepted paving`);
          if (Math.abs(y - f.foot) < 1e-7) {
            foundationVertices++;
            assert.ok(y < surface(x, z), `${label}: foundation vertex floats above support`);
          }
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
        assert.ok(foundationVertices > 0 && minY < surface(f.x, f.z), `${label}: missing/floating foundation`);
        assert.ok(maxY - f.base <= 2.7, `${label}: implausible height ${maxY - f.base}`);
        // Clear walk between the paving edge (9.25) and the street furniture.
        assert.ok(f.minO >= 11.4, `${label}: blocks the walkway`);
        let covered = f.minZ;
        for (const c of info.courtyardFootprints) {
          if (c.z1 <= covered || c.lo > f.minO || c.hi < f.maxO || c.z0 > covered + 1e-8) continue;
          covered = Math.max(covered, c.z1);
        }
        assert.ok(covered >= f.maxZ, `${label}: full rotated envelope not continuously paved`);
        for (const b of info.buildings) {
          assert.ok(f.maxO <= b.minOff - 0.75 || f.minO >= b.maxOff || f.maxZ <= b.minZ || f.minZ >= b.maxZ,
            `${label}: intrudes a lot`);
        }
        for (const r of RIDGE_MARKET_LANDMARK_RESERVES) {
          if (r.id !== id) continue;
          assert.ok(f.maxO <= r.oMin || f.minO >= r.oMax || f.maxZ <= r.zMin || f.minZ >= r.zMax,
            `${label}: inside ${r.name} reserve`);
        }
        if (id === -24) {
          assert.equal(doesBoxOverlapFutureCorridor(f.minO, f.maxO, f.minZ, f.maxZ, 0), false, `${label}: in spur corridor`);
        }
      }
      for (let i = 1; i < info.furnishings.length; i++) {
        for (let j = 0; j < i; j++) {
          const a = info.furnishings[i], b = info.furnishings[j];
          assert.ok(a.maxZ <= b.minZ || b.maxZ <= a.minZ, `furnishings overlap on ${id}: dz ${a.dz}/${b.dz}`);
        }
      }
      summary[`high ${id}`] = {
        triangles: info.triangles,
        furnishings: info.furnishingCount,
        furnishingTriangles: info.furnishingTriangles
      };
    }
    tile.group.traverse(o => o.geometry?.dispose());
  }
  for (const k of mats) host[k].dispose();
}
assert.ok(kinds.size >= 4, `not enough variety: ${[...kinds]}`);

// Whole-scene streaming budgets through the district, existing caps.
for (const [quality, triBudget, meshBudget] of [['low', 9500, 29], ['high', 290000, 59]]) {
  const scene = new T.Scene();
  const world = new m.World(scene, quality);
  for (const id of [-22, -23, -24, -25]) {
    world.update((id + 0.5) * 192, 1 / 60, 0.57);
    let tris = 0, meshes = 0;
    scene.traverse(o => {
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry;
      tris += (g.index?.count || g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    });
    assert.ok(tris <= triBudget, `${quality} chunk ${id} triangles ${tris} > ${triBudget}`);
    assert.ok(meshes <= meshBudget, `${quality} chunk ${id} meshes ${meshes} > ${meshBudget}`);
  }
  world.dispose();
}
console.log(JSON.stringify({ ok: true, kinds: [...kinds], summary }));
