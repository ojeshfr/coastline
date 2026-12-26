// Private Stonegate world staging: checks the RETAINED terrain and road buffers
// of chunks -36/-35, with the preview flag on and off, in High and Low.
// Run with: node qa-v149-stonegate-terrain-world.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import { roadX, roadY } from './docs/road.js';
import * as R from './docs/stonegate-route.js';
import * as G from './docs/stonegate-render.js';

const url = new URL('./docs/world.js', import.meta.url);
const src = readFileSync(url, 'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + new URL(p, url).href + b)
  .replaceAll('import.meta.url', JSON.stringify(url.href));
const m = await import('data:text/javascript;base64,' + Buffer.from(
  src + '\nexport {makeTile,tileSurface};'
).toString('base64'));

const mats = ['foamMat', 'landMat', 'landMatLow', 'roadMat', 'propMat', 'propMatHigh', 'signMat', 'signMatHigh'];
const C1_INDICES = 32 * 6;

// Independent brute-force distance to the bypass centreline.
const line = [];
for (let z = R.STONEGATE_Z_END; z <= R.STONEGATE_Z_START; z += 0.5) line.push(R.sampleStonegateAtZ(z));
const distance = (x, z) => line.reduce((best, s) => Math.min(best, Math.hypot(s.x - x, s.z - z)), Infinity);
const clearOfRoad = (x, z, label) => {
  if (z < R.STONEGATE_RESERVE_Z_MIN - 6 || z > R.STONEGATE_RESERVE_Z_MAX + 6 || x - roadX(z) <= 7.6) return;
  assert.ok(distance(x, z) >= R.STONEGATE_CORRIDOR_HALF_WIDTH, `${label} in the corridor at z=${z.toFixed(1)}, o=${(x - roadX(z)).toFixed(2)}`);
};

const results = {};
for (const quality of ['high', 'low']) {
  const make = preview => ({ quality, _cottage: { variant: 'sculta' },
    ...(preview ? { stonegatePreview: true } : {}),
    ...Object.fromEntries(mats.map(k => [k, new T.MeshLambertMaterial()])) });
  const load = (host, id) => {
    const tile = m.makeTile(host, id);
    const find = (...list) => tile.group.children.filter(o => list.includes(o.material));
    const [ground] = find(host.landMat, host.landMatLow), [road] = find(host.roadMat);
    assert.ok(ground && road, 'ground and road meshes exist');
    const probe = { ...tile, ground: { p: ground.geometry.attributes.position.array } };
    return { tile, ground, road, probe, scenery: find(host.propMat, host.propMatHigh, host.signMat, host.signMatHigh) };
  };
  const onHost = make(true), offHost = make(false);
  const on = new Map(), off = new Map();
  for (const id of [-37, -36, -35, -34]) { on.set(id, load(onHost, id)); off.set(id, load(offHost, id)); }

  // 1. Off by default; on adds asphalt to the existing road batch only.
  for (const id of on.keys()) {
    const a = on.get(id), b = off.get(id), bypass = id === -36 || id === -35;
    assert.equal(b.tile.stonegate, undefined, 'off by default');
    assert.equal(b.road.geometry.index.count, C1_INDICES, 'default road is C1 only');
    assert.equal(!!a.tile.stonegate, bypass);
    const added = a.road.geometry.index.count - C1_INDICES;
    assert.equal(added, bypass ? G.stonegateChunkMesh(id).indices.length : 0, 'appended asphalt');
    assert.ok(a.tile.group.children.length <= b.tile.group.children.length, 'no extra draw');
    // Suppression of a reserved sign batch can reduce draws, not remove the required land/road/prop batches.
    for (const key of ['foamMat', 'landMat', 'landMatLow', 'roadMat', 'propMat', 'propMatHigh']) {
      const count = (tile, host) => tile.group.children.filter(o => o.material === host[key]).length;
      assert.equal(count(a.tile, onHost), count(b.tile, offHost), key + ' batch count');
    }
    assert.equal(a.tile.terrainStride, b.tile.terrainStride, 'fixed stride');
    assert.equal(a.ground.geometry.index.count, b.ground.geometry.index.count, 'no extra terrain triangles');
  }

  // 2. Rendered ground under every appended asphalt and cached shoulder triangle.
  let samples = 0, minGap = Infinity, maxGap = -Infinity;
  const check = (x, y, z) => {
    const id = Math.floor(z / 192), o = x - roadX(z);
    const g = m.tileSurface(on.get(id).probe, id * 192, x, z), gap = y - g;
    // The bed starts at o = 8.6; allow 10 cm for the 12 m Low chords.
    if (o >= 8.7) {
      assert.ok(gap > 0.045 && gap < 0.075, `${quality}: bed gap ${gap.toFixed(3)} at z=${z.toFixed(2)}, o=${o.toFixed(2)}`);
      minGap = Math.min(minGap, gap); maxGap = Math.max(maxGap, gap);
    } else {
      // C1 verge is deliberately left as it was.
      assert.ok(gap > 0.02 && gap < 0.2, `${quality}: verge gap ${gap.toFixed(3)} at z=${z.toFixed(2)}, o=${o.toFixed(2)}`);
    }
    samples++;
  };
  const sweep = (a, b, c) => {
    const N = 8;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N - i; j++) {
      const u = i / N, v = j / N, w = 1 - u - v;
      check(a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v);
    }
  };
  for (const id of R.STONEGATE_CHUNK_IDS) {
    const { road } = on.get(id), p = road.geometry.attributes.position, ix = road.geometry.index;
    for (let t = C1_INDICES; t < ix.count; t += 3) {
      sweep(...[0, 1, 2].map(k => { const i = ix.getX(t + k); return [p.getX(i), p.getY(i), p.getZ(i)]; }));
    }
    const s = G.stonegateChunkMesh(id).shoulders;
    for (let t = 0; t < s.indices.length; t += 3) sweep(...[0, 1, 2].map(k => s.positions[s.indices[t + k]]));
  }

  // 3. No wall beside the road: 3 m past either shoulder edge stays low.
  let maxBank = -Infinity;
  for (let z = R.STONEGATE_Z_END; z <= R.STONEGATE_Z_START; z += 1) {
    const s = R.sampleStonegateAtZ(z);
    for (const d of [-7, 7]) {
      const x = s.x + s.normalX * d, pz = s.z + s.normalZ * d;
      if (x - roadX(pz) < 8.6) continue;
      const id = Math.floor(pz / 192);
      maxBank = Math.max(maxBank, m.tileSurface(on.get(id).probe, id * 192, x, pz) - roadY(pz));
    }
  }
  assert.ok(maxBank < 2, `${quality}: bank ${maxBank.toFixed(2)} m above road 3 m past the shoulder`);

  // 4. Sea, C1 verge, window ends and neighbouring chunks are unchanged.
  for (const id of on.keys()) {
    const a = on.get(id), b = off.get(id), p = a.probe.ground.p, q = b.probe.ground.p;
    const stride = a.tile.terrainStride;
    for (let j = 0; j <= a.tile.terrainCount; j++) {
      const z = id * 192 + a.tile.terrainStep * j;
      const past = Math.max(0, z - R.STONEGATE_Z_START, R.STONEGATE_Z_END - z);
      for (let n = 0; n < stride; n++) {
        const k = (j * stride + n) * 3;
        if (past < 22 && q[k] - roadX(z) > 8.31) continue;
        for (let c = 0; c < 3; c++) assert.equal(p[k + c], q[k + c], `${quality}: chunk ${id} moved at z=${z}, station ${n}`);
      }
      for (let n = 1; n < stride; n++) assert.ok(p[(j * stride + n) * 3] > p[(j * stride + n - 1) * 3], `${quality}: unordered row ${j}`);
    }
  }

  // 5. Seams between all four chunks, preview on.
  for (const id of [-37, -36, -35]) {
    const a = on.get(id), b = on.get(id + 1), stride = a.tile.terrainStride;
    for (const name of ['position', 'normal']) {
      const u = a.ground.geometry.attributes[name].array, v = b.ground.geometry.attributes[name].array;
      for (let k = 0; k < stride * 3; k++) {
        assert.ok(Math.abs(u[a.tile.terrainCount * stride * 3 + k] - v[k]) <= 1e-4, `${quality}: ${name} seam ${id}/${id + 1}`);
      }
    }
  }

  // 6. Nothing stands on the pavement or shoulder.
  let checked = 0;
  for (const id of R.STONEGATE_CHUNK_IDS) {
    const { tile, scenery } = on.get(id);
    for (const key of ['plants', 'groundcover', 'woodlandCanopy', 'woodlandUnderstory']) {
      for (const p of tile[key] || []) { clearOfRoad(p[1], p[3], key); checked++; }
    }
    for (const p of tile.landmarkGroves?.members || []) { clearOfRoad(p[1], p[3], 'grove'); checked++; }
    for (const key of ['rocks', 'woodlandRocks']) {
      for (const p of tile[key] || []) { clearOfRoad(p[0], p[2], key); checked++; }
    }
    assert.equal(tile.heroes.length, 0, 'no cliff heroes on the bench');
    assert.equal(tile.retainingSite, undefined, 'no retaining wall on the bench');
    for (const mesh of scenery) {
      const p = mesh.geometry.attributes.position;
      // V158 appends only thin paint/repair/gravel overlays to the existing
      // prop batch. Keep the original corridor protection for every legacy
      // prop, every sign, and all new standing posts/grilles. Independently
      // check each declared flat overlay against the canonical road corridor.
      const detail = mesh.material === onHost.propMat || mesh.material === onHost.propMatHigh ? tile.stonegateDetails : null;
      const ranges = detail ? Object.entries(detail.ranges).filter(([name]) => ['paint', 'repair', 'shoulder'].includes(name)) : [];
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        const overlay = ranges.find(([, r]) => i >= r.vertexStart && i < r.vertexStart + r.vertexCount);
        if (!overlay) { clearOfRoad(x, z, 'prop or sign vertex'); continue; }
        assert.ok(x - roadX(z) > 8.0, 'Stonegate overlay on C1');
        if (overlay[0] === 'shoulder') {
          const d = distance(x, z);
          assert.ok(d >= R.STONEGATE_ASPHALT_HALF_WIDTH - 0.02 && d <= R.STONEGATE_CORRIDOR_HALF_WIDTH + 0.035, 'gravel outside canonical shoulder');
        } else assert.ok(G.stonegateRibbonContains(x, z), 'paint/repair outside actual rendered asphalt');
      }
    }
  }

  results[quality] = { samples, minGap, maxGap, maxBank, scenery: checked };
  for (const set of [on, off]) for (const { tile } of set.values()) tile.group.traverse(o => o.geometry?.dispose());
  for (const host of [onHost, offHost]) for (const k of mats) host[k].dispose();
}
console.log(JSON.stringify({ ok: true, ...results }));
