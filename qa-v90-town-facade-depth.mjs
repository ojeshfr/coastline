import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { roadX, roadSlope, roadY } from './docs/road.js';
import { h2 } from './docs/offroad-surface.js';
import {
  TOWN_CHUNKS,
  TOWN_FACADE_DEPTH_LIMITS,
  townShelfHeight,
  buildCoastalTown
} from './docs/coastal-town.js';

const tint = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
const mult = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

class Batch {
  constructor(masonry = false) {
    this.p = [];
    this.c = [];
    this.u = [];
    this.i = [];
    this.stone = masonry ? [] : null;
  }
  v(p, c, u = null, stone = null) {
    const i = this.p.length / 3;
    this.p.push(p[0], p[1], p[2]);
    this.c.push(c[0], c[1], c[2]);
    if (u) this.u.push(u[0], u[1]);
    if (this.stone) {
      const st = stone || [0, 0, 0];
      this.stone.push(st[0], st[1], st[2]);
    }
    return i;
  }
  q(a, b, c, d) {
    this.i.push(a, b, d, b, c, d);
  }
  surfaceUV(p, spec) {
    if (!this.stone || !spec) return null;
    const { plane, scale, tag } = typeof spec === 'string' ? { plane: spec, scale: 2, tag: 1 } : spec;
    return plane === 'zy' ? [p[2] / scale, p[1] / scale, tag]
      : plane === 'xy' ? [p[0] / scale, p[1] / scale, tag]
      : [p[0] / scale, p[2] / scale, tag];
  }
  face(a, b, c, d, col, stonePlane = null) {
    const uv = (p) => this.surfaceUV(p, stonePlane);
    const i = this.v(a, col, null, uv(a));
    this.v(b, col, null, uv(b));
    this.v(c, col, null, uv(c));
    this.v(d, col, null, uv(d));
    this.q(i, i + 1, i + 2, i + 3);
  }
  tri(a, b, c, col, material = null) {
    const i = this.v(a, col, null, this.surfaceUV(a, material));
    this.v(b, col, null, this.surfaceUV(b, material));
    this.v(c, col, null, this.surfaceUV(c, material));
    this.i.push(i, i + 1, i + 2);
  }
  mappedFace(points, col, uvs, tag) {
    const i = this.p.length / 3;
    for (let j = 0; j < points.length; j++) {
      this.v(points[j], col, null, [uvs[j][0], uvs[j][1], tag]);
    }
    this.q(i, i + 1, i + 2, i + 3);
  }
}

function box(batch, x, y, z, sx, sy, sz, c, turn = 0, masonry = false) {
  const a = Math.cos(turn), b = Math.sin(turn);
  const p = (dx, dy, dz) => [x + dx * a + dz * b, y + dy, z - dx * b + dz * a];
  const w = sx / 2, d = sz / 2, h = sy / 2;
  const A = p(-w, -h, -d), B = p(w, -h, -d), C = p(w, h, -d), D = p(-w, h, -d);
  const E = p(-w, -h, d), F = p(w, -h, d), G = p(w, h, d), H = p(-w, h, d);
  const faceUV = (plane) => masonry === true ? plane
    : masonry === 3 ? { plane, scale: 1, tag: 3 }
    : masonry === 5 ? { plane, scale: 1, tag: 5 }
    : null;
  batch.face(D, C, G, H, c, masonry === 3 ? faceUV('xz') : null);
  batch.face(E, F, G, H, mult(c, 0.94), faceUV('xy'));
  batch.face(B, A, D, C, mult(c, 0.93), faceUV('xy'));
  batch.face(A, E, H, D, mult(c, 0.88), faceUV('zy'));
  batch.face(F, B, C, G, mult(c, 0.91), faceUV('zy'));
}

// Smooth representative coastal town surface matching townShelfHeight over roadY.
function townSurface(x, z) {
  const o = x - roadX(z);
  const ry = roadY(z);
  const base = ry + Math.max(0, o - 8.2) * 0.045;
  return townShelfHeight(o, z, base, ry);
}

function runChunk(id, mobile) {
  const tile = { prop: new Batch(!mobile), plants: [] };
  const result = buildCoastalTown(tile, id, mobile, {
    roadX,
    roadSlope,
    surface: townSurface,
    h2,
    box,
    tint,
    mult
  });
  return { tile, result };
}

function countTags(batch) {
  const counts = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  if (!batch.stone) return counts;
  for (let i = 2; i < batch.stone.length; i += 3) {
    const tag = Math.round(batch.stone[i]);
    if (tag in counts) counts[tag]++;
  }
  return counts;
}

function assertFiniteBatch(batch, label) {
  for (let i = 0; i < batch.p.length; i++) {
    assert.ok(Number.isFinite(batch.p[i]), `${label}: non-finite vertex at ${i}`);
  }
  for (let i = 0; i < batch.c.length; i++) {
    assert.ok(Number.isFinite(batch.c[i]), `${label}: non-finite color at ${i}`);
  }
  if (batch.stone) {
    for (let i = 0; i < batch.stone.length; i++) {
      assert.ok(Number.isFinite(batch.stone[i]), `${label}: non-finite stone UV at ${i}`);
    }
  }
}

// Pinned from exact V89 public commit 1d0f177 using this identical surface and Batch fixture.
// Compare incremental geometry to its predecessor rather than an obsolete 45k absolute cap.
const baseline = {
 '-20': {high:23146,low:320,lowHash:'190e66947b7db97649ad15d4084d0fee082bdd5bfd785b38618765d7355b99a6',propsHash:'146166eb7f727ab608c743531961cfc208b48ee0ffcccc699688a35ab26a99cc',doorsHash:'e19379514863df5427557ea467a7f9513987b22869c6397fc6ba7de877502b6d',highBuildings:12,lowBuildings:12},
 '-21': {high:21971,low:408,lowHash:'373fbd31f0b3c5de8590ac422336e404203eb3c57165081a3083e2001331d787',propsHash:'1fc4ddc1e01ff100ce3f180e0754accf46fc94743c6824f6d07b7e57dd6ca937',doorsHash:'a8ec24350541a5badb7463ee8a92f95e796be10e41fdaca1a4e24f148a54173d',highBuildings:11,lowBuildings:11},
 '-22': {high:18483,low:406,lowHash:'255e294e24ebf8af14be732e4c4df898fde329dac405786d4d0a99a5eaee25d8',propsHash:'d516fdeda724ea328f4439a39e2d0f32263f338456f8a4bc0a2d2a103793e503',doorsHash:'19e4f2af0b38228d3a01dd5e24e9f7e9e8630ce516e69a5eb35fa84bda65c575',highBuildings:12,lowBuildings:12}
};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const totals = {
  highBuildings: 0,
  lowBuildings: 0,
  highTris: 0,
  lowTris: 0,
  shopDisplays: { cafe: 0, grocer: 0, workshop: 0, total: 0 },
  doorsEnriched: 0,
  awningBrackets: 0,
  balconyCorbels: 0,
  louveredWindows: 0,
  sideWindows: 0,
  gableVents: 0,
  plinthVents: 0,
  quoinedCorners: 0,
  drainpipes: 0,
  eaveDetails: 0,
  litPanes: 0,
  tag3Verts: 0,
  tag5Verts: 0,
  totalHighVerts: 0,
  doorstepLinks: 0
};

for (const id of TOWN_CHUNKS) {
  // 1. Determinism check for High mode
  const a = runChunk(id, false);
  const b = runChunk(id, false);
  assert.deepEqual(a.result.facadeDepth, b.result.facadeDepth, `chunk ${id} facadeDepth must be deterministic`);
  assert.equal(a.tile.prop.i.length, b.tile.prop.i.length, `chunk ${id} index count must be deterministic`);
  assert.equal(a.tile.prop.p.length, b.tile.prop.p.length, `chunk ${id} vertex count must be deterministic`);
  assert.deepEqual(a.tile.prop.p, b.tile.prop.p, `chunk ${id} vertex positions must be identical`);
  assertFiniteBatch(a.tile.prop, `high chunk ${id}`);

  // 2. Low mode invariance check (no V90 facade depth metadata or stone UVs)
  const low = runChunk(id, true);
  assert.equal(low.result.facadeDepth, null, `low chunk ${id} must not emit V90 facadeDepth`);
  assert.equal(low.tile.prop.stone, null, `low chunk ${id} must not allocate stone UV buffer`);
  assertFiniteBatch(low.tile.prop, `low chunk ${id}`);

  const pre=baseline[id];
  assert.equal(low.result.triangles,pre.low);
  assert.equal(hash([low.tile.prop.p,low.tile.prop.c,low.tile.prop.i]),pre.lowHash,`chunk ${id} exact Low geometry preserved`);
  assert.equal(hash(a.result.photorealPlacements),pre.propsHash,`chunk ${id} exact V89 placements preserved`);
  assert.equal(hash(a.result.doorstepAccess),pre.doorsHash,`chunk ${id} exact V88 links preserved`);
  assert.equal(a.result.buildingCount,pre.highBuildings);assert.equal(low.result.buildingCount,pre.lowBuildings);
  assert.ok(a.result.triangles>=pre.high && a.result.triangles-pre.high<=TOWN_FACADE_DEPTH_LIMITS.maxIncrementalTrianglesPerChunk,`chunk ${id} incremental triangle budget`);

  // 3. Building extent sanity: grounded, finite, clear of C1 asphalt
  for (const bld of a.result.buildings) {
    assert.ok(bld.minOff >= 12.8, `chunk ${id} building too close to road: ${bld.minOff}`);
    assert.ok(bld.minBurial >= 0.35, `chunk ${id} building under-buried: ${bld.minBurial}`);
    assert.ok(bld.yFloor > bld.yBase, `chunk ${id} building floor must sit above base`);
  }

  // 4. V89 photoreal prop placement metadata retained
  assert.ok(a.result.photorealPropCount >= 0, `chunk ${id} must expose photorealPropCount`);

  // 5. Accumulate metadata counts & UV tags
  const fd = a.result.facadeDepth;
  assert.ok(fd, `high chunk ${id} must emit facadeDepth metadata`);
  totals.highBuildings += a.result.buildingCount;
  totals.lowBuildings += low.result.buildingCount;
  totals.highTris += a.result.triangles;
  totals.lowTris += low.result.triangles;
  totals.doorstepLinks += a.result.doorstepAccessCount;
  totals.shopDisplays.cafe += fd.shopDisplays.cafe;
  totals.shopDisplays.grocer += fd.shopDisplays.grocer;
  totals.shopDisplays.workshop += fd.shopDisplays.workshop;
  totals.shopDisplays.total += fd.shopDisplays.total;
  totals.doorsEnriched += fd.doorsEnriched;
  totals.awningBrackets += fd.awningBrackets;
  totals.balconyCorbels += fd.balconyCorbels;
  totals.louveredWindows += fd.louveredWindows;
  totals.sideWindows += fd.sideWindows;
  totals.gableVents += fd.gableVents;
  totals.plinthVents += fd.plinthVents;
  totals.quoinedCorners += fd.quoinedCorners;
  totals.drainpipes += fd.drainpipes;
  totals.eaveDetails += fd.eaveDetails;
  totals.litPanes += fd.litPanes;

  const tags = countTags(a.tile.prop);
  totals.tag3Verts += tags[3];
  totals.tag5Verts += tags[5];
  totals.totalHighVerts += a.tile.prop.p.length / 3;
}

// Cohesive architectural detail thresholds across the 3 town chunks
assert.ok(totals.shopDisplays.cafe > 0, 'expected cafe shop window displays');
assert.ok(totals.shopDisplays.grocer > 0, 'expected grocer shop window displays');
assert.ok(totals.shopDisplays.workshop > 0, 'expected workshop shop window displays');
assert.ok(totals.shopDisplays.total >= TOWN_FACADE_DEPTH_LIMITS.minShopDisplaysTotal,
  `expected >= ${TOWN_FACADE_DEPTH_LIMITS.minShopDisplaysTotal} shop displays, got ${totals.shopDisplays.total}`);
assert.ok(totals.doorsEnriched >= 20, `expected >= 20 enriched doors, got ${totals.doorsEnriched}`);
assert.ok(totals.awningBrackets >= TOWN_FACADE_DEPTH_LIMITS.minAwningBracketsTotal,
  `expected >= ${TOWN_FACADE_DEPTH_LIMITS.minAwningBracketsTotal} awning brackets, got ${totals.awningBrackets}`);
assert.ok(totals.balconyCorbels >= TOWN_FACADE_DEPTH_LIMITS.minBalconyCorbelsTotal,
  `expected >= ${TOWN_FACADE_DEPTH_LIMITS.minBalconyCorbelsTotal} balcony corbels, got ${totals.balconyCorbels}`);
assert.ok(totals.louveredWindows >= TOWN_FACADE_DEPTH_LIMITS.minLouveredWindowsTotal,
  `expected >= ${TOWN_FACADE_DEPTH_LIMITS.minLouveredWindowsTotal} louvered windows, got ${totals.louveredWindows}`);
assert.ok(totals.gableVents >= TOWN_FACADE_DEPTH_LIMITS.minGableVentsTotal,
  `expected >= ${TOWN_FACADE_DEPTH_LIMITS.minGableVentsTotal} gable vents, got ${totals.gableVents}`);
assert.ok(totals.sideWindows > 0, 'expected secondary side windows');
assert.ok(totals.drainpipes > 0, 'expected rainwater drainpipes');
assert.ok(totals.eaveDetails > 0, 'expected pitched roof eave details');
assert.ok(totals.quoinedCorners > 0, 'expected corner stone quoins');

// UV tags: plaster wall tag 3 retained, night-lit tag 5 present and restrained
assert.ok(totals.tag3Verts > 0, 'plaster wall tag 3 must remain populated');
assert.ok(totals.tag5Verts > 0, 'night-lit pane tag 5 must be populated');
const tag5Ratio = totals.tag5Verts / totals.totalHighVerts;
assert.ok(tag5Ratio > 0.01 && tag5Ratio < 0.22, `tag 5 night-lit vertex ratio out of restrained range: ${tag5Ratio.toFixed(4)}`);

// Budget guard: standalone 3-chunk High triangles must stay comfortably inside headroom
const baselineTotal=Object.values(baseline).reduce((sum,q)=>sum+q.high,0);
assert.ok(totals.highTris>baselineTotal && totals.highTris-baselineTotal<=TOWN_FACADE_DEPTH_LIMITS.maxIncrementalTrianglesTotal,
  `3-chunk incremental town prop triangles over budget: ${totals.highTris-baselineTotal}`);
assert.ok(totals.lowTris > 0 && totals.lowTris < 3500,
  `3-chunk low town triangles unexpectedly high: ${totals.lowTris}`);

console.log(JSON.stringify({
  ok: true,
  chunks: TOWN_CHUNKS,
  highBuildings: totals.highBuildings,
  lowBuildings: totals.lowBuildings,
  highTris: totals.highTris,incrementalTris: totals.highTris-baselineTotal,
  lowTris: totals.lowTris,
  doorstepLinks: totals.doorstepLinks,
  shopDisplays: totals.shopDisplays,
  doorsEnriched: totals.doorsEnriched,
  awningBrackets: totals.awningBrackets,
  balconyCorbels: totals.balconyCorbels,
  louveredWindows: totals.louveredWindows,
  sideWindows: totals.sideWindows,
  gableVents: totals.gableVents,
  plinthVents: totals.plinthVents,
  quoinedCorners: totals.quoinedCorners,
  drainpipes: totals.drainpipes,
  eaveDetails: totals.eaveDetails,
  litPanes: totals.litPanes,
  tag3Verts: totals.tag3Verts,
  tag5Verts: totals.tag5Verts,
  tag5Ratio: Number(tag5Ratio.toFixed(4))
}, null, 2));
