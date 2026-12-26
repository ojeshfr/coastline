// V147 chunk -20 stepped grocer courtyard: support, clearance, budgets, determinism.
// Run with: node qa-v147-town-terraced-courtyard.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import { TOWN_COURTYARD as C } from './docs/coastal-town.js';
import { doesBoxOverlapBranchEnvelope, isInTownBranchReservedEnvelope } from './docs/town-route-graph.js';

const url = new URL('./docs/world.js', import.meta.url);
const src = readFileSync(url, 'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + new URL(p, url).href + b)
  .replaceAll('import.meta.url', JSON.stringify(url.href));
const m = await import('data:text/javascript;base64,' + Buffer.from(
  src + '\nexport {makeTile,tileSurface,roadX};'
).toString('base64'));

const mats = ['foamMat', 'landMat', 'landMatLow', 'roadMat', 'propMat', 'propMatHigh', 'signMat', 'signMatHigh'];
const summary = {};
const EPS = 0.003;

for (const quality of ['high', 'low']) {
  const mobile = quality === 'low';
  const host = { quality, _cottage: { variant: 'sculta' }, ...Object.fromEntries(mats.map(k => [k, new T.MeshLambertMaterial()])) };
  const tile = m.makeTile(host, -20);
  const town = tile.coastalTown, yard = town.courtyard;
  assert.ok(yard, `${quality}: courtyard was rejected by the planner`);
  assert.equal(tile.group.children.length, mobile ? 4 : 5, 'no new draw');
  assert.ok(yard.triangles <= (mobile ? 220 : 1200), `${quality} increment ${yard.triangles}`);
  assert.ok(town.triangles < (mobile ? 3000 : 25000), `${quality} chunk total ${town.triangles}`);
  assert.equal(town.buildingCount, mobile ? 9 : 11, 'buildings preserved');

  const again = m.makeTile(host, -20);
  assert.deepEqual(again.coastalTown.courtyard, yard, 'deterministic plan');

  const prop = tile.group.children.find(o => o.material === (mobile ? host.propMat : host.propMatHigh));
  const ground = tile.group.children.find(o => o.material === (mobile ? host.landMatLow : host.landMat));
  assert.ok(prop && ground);
  const probe = { ...tile, ground: { p: ground.geometry.attributes.position.array } };
  const groundAt = (o, z) => m.tileSurface(probe, -20 * 192, m.roadX(z) + o, z);

  // Full object envelope from the emitted vertices.
  const pos = prop.geometry.attributes.position;
  for (let i = yard.vertexStart; i < yard.vertexStart + yard.vertexCount; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), o = x - m.roadX(z);
    assert.ok([x, y, z].every(Number.isFinite));
    assert.ok(o >= C.oMin - EPS && o <= C.oMax + EPS && z >= C.zMin - EPS && z <= C.zMax + EPS,
      `vertex outside envelope o=${o} z=${z}`);
    assert.equal(isInTownBranchReservedEnvelope(o, z, 0.34), false);
  }

  // Both slabs: top clear of the rendered ground, skirt bottom buried in it.
  assert.equal(yard.levels.length, 2);
  assert.ok(Math.abs(yard.levels[0].top - yard.levels[1].top) >= C.minStep - 1e-9, 'two distinct levels');
  for (const l of yard.levels) {
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 80; j++) {
      const o = l.o0 + (l.o1 - l.o0) * i / 40, z = l.z0 + (l.z1 - l.z0) * j / 80, y = groundAt(o, z);
      assert.ok(l.top >= y, `${quality}: ground pokes through slab at o=${o} z=${z}`);
      assert.ok(l.bottom <= y - 0.05, `${quality}: floating skirt at o=${o} z=${z}`);
    }
  }

  // Every freestanding object rests on exactly one level, without overlaps.
  for (const it of yard.items) {
    const level = yard.levels.find(l => it.o0 >= l.o0 && it.o1 <= l.o1 && it.z0 >= l.z0 && it.z1 <= l.z1);
    assert.ok(level, `${it.name} straddles levels`);
    assert.equal(it.base, level.top, `${it.name} floats`);
  }
  for (let i = 0; i < yard.items.length; i++) for (let j = i + 1; j < yard.items.length; j++) {
    const a = yard.items[i], b = yard.items[j];
    assert.ok(a.o1 <= b.o0 || b.o1 <= a.o0 || a.z1 <= b.z0 || b.z1 <= a.z0, `${a.name} overlaps ${b.name}`);
  }

  // Clearance against existing content.
  assert.equal(doesBoxOverlapBranchEnvelope(C.oMin, C.oMax, C.zMin, C.zMax, 0.35), false);
  for (const b of town.buildings) {
    assert.equal(C.oMax > b.minOff - 0.3 && C.oMin < b.maxOff + 0.3 && C.zMax > b.minZ - 0.3 && C.zMin < b.maxZ + 0.3,
      false, 'building overlap');
  }
  for (const it of [...town.branchFurniture, ...town.streetLife, ...town.people]) {
    const o = it.x - m.roadX(it.z);
    const gap = Math.hypot(Math.max(C.oMin - o, 0, o - C.oMax), Math.max(C.zMin - it.z, 0, it.z - C.zMax));
    assert.ok(gap >= it.radius + 0.1, 'existing prop or person overlap');
  }

  summary[quality] = { increment: yard.triangles, total: town.triangles, split: yard.split,
    grade: +yard.grade.toFixed(3), levels: yard.levels.map(l => +l.top.toFixed(3)) };
  for (const t of [tile, again]) t.group.traverse(o => o.geometry?.dispose());
}
console.log(JSON.stringify({ ok: true, ...summary }, null, 2));
