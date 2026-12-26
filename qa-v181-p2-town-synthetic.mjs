// V181 furniture-only QA on two controlled support surfaces; exact V180 comparator.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reverseV181StreetDetail,townModuleURL} from './qa-support/v181-street-detail-pin.mjs';
import * as town from './docs/coastal-town.js';
import { roadX, roadY, roadSlope } from './docs/road.js';
import { projectOntoBranch } from './docs/town-route-graph.js';

const townURL=new URL('./docs/coastal-town.js',import.meta.url);
const baseline=await import(townModuleURL(reverseV181StreetDetail(readFileSync(townURL,'utf8')),townURL));

// Same Batch.v/q/face/tri/mappedFace and box() as docs/world.js.
class Batch {
  constructor(masonry = false) { this.p = []; this.c = []; this.u = []; this.i = []; this.stone = masonry ? [] : null; }
  v(p, c, u = null, stone = null) { const i = this.p.length / 3; this.p.push(...p); this.c.push(...c); if (u) this.u.push(...u); if (this.stone) this.stone.push(...(stone || [0, 0, 0])); return i; }
  q(a, b, c, d) { this.i.push(a, b, d, b, c, d); }
  surfaceUV(p, spec) { if (!this.stone || !spec) return null; const { plane, scale, tag } = typeof spec === 'string' ? { plane: spec, scale: 2, tag: 1 } : spec; return plane === 'zy' ? [p[2] / scale, p[1] / scale, tag] : plane === 'xy' ? [p[0] / scale, p[1] / scale, tag] : [p[0] / scale, p[2] / scale, tag]; }
  face(a, b, c, d, col, stonePlane = null) { const uv = p => this.surfaceUV(p, stonePlane); const i = this.v(a, col, null, uv(a)); this.v(b, col, null, uv(b)); this.v(c, col, null, uv(c)); this.v(d, col, null, uv(d)); this.q(i, i + 1, i + 2, i + 3); }
  tri(a, b, c, col, material = null) { const i = this.v(a, col, null, this.surfaceUV(a, material)); this.v(b, col, null, this.surfaceUV(b, material)); this.v(c, col, null, this.surfaceUV(c, material)); this.i.push(i, i + 1, i + 2); }
  mappedFace(points, col, uvs, tag) { const i = this.p.length / 3; for (let j = 0; j < points.length; j++) this.v(points[j], col, null, [...uvs[j], tag]); this.q(i, i + 1, i + 2, i + 3); }
}
const mult = (a, x) => [a[0] * x, a[1] * x, a[2] * x];
const tint = hex => [16, 8, 0].map(s => Math.pow(((hex >> s) & 255) / 255, 2.2));
function box(batch, x, y, z, sx, sy, sz, c, turn = 0, masonry = false) {
  const a = Math.cos(turn), b = Math.sin(turn), p = (dx, dy, dz) => [x + dx * a + dz * b, y + dy, z - dx * b + dz * a], w = sx / 2, d = sz / 2, h = sy / 2;
  const A = p(-w, -h, -d), B = p(w, -h, -d), C = p(w, h, -d), D = p(-w, h, -d), E = p(-w, -h, d), F = p(w, -h, d), G = p(w, h, d), H = p(-w, h, d);
  const faceUV = plane => masonry === true ? plane : masonry === 3 ? { plane, scale: 1, tag: 3 } : masonry === 5 ? { plane, scale: 1, tag: 5 } : null;
  batch.face(D, C, G, H, c, masonry === 3 ? faceUV('xz') : null); batch.face(E, F, G, H, mult(c, .94), faceUV('xy')); batch.face(B, A, D, C, mult(c, .93), faceUV('xy')); batch.face(A, E, H, D, mult(c, .88), faceUV('zy')); batch.face(F, B, C, G, mult(c, .91), faceUV('zy'));
}
const h2 = (a, b, c) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

// Two grounds: level, and graded across and along the street.
const SURFACES = {
  level: (x, z) => roadY(z) + 0.6,
  graded: (x, z) => roadY(z) + 0.6 + 0.035 * (x - roadX(z) - 9) + 0.04 * Math.sin(z * 0.21)
};

function build(module, id, mobile, surface) {
  const tile = { id, mobile, prop: new Batch(!mobile), sign: new Batch(), plants: [], rocks: [] };
  tile.prop.surface = surface;
  const ctx = { roadX, roadSlope, surface, h2, box, tint, mult };
  const stats = module.buildCoastalTown(tile, id, mobile, ctx);
  return { tile, stats, plan: module.planTownChunk(id, ctx) };
}

const vertex = (b, i) => [b.p[i * 3], b.p[i * 3 + 1], b.p[i * 3 + 2]];
function local(v, at) {
  const co = Math.cos(at.angle), si = Math.sin(at.angle), dx = v[0] - at.x, dz = v[2] - at.z;
  return [dx * co - dz * si, v[1] - at.y, dx * si + dz * co];
}
const E = 1e-6;
const within = (v, lo, hi) => v >= lo - E && v <= hi + E;
// Original prop envelopes in prop-local space.
const INSIDE = {
  crates: ([x, y, z]) => within(x, -0.45, 0.56) && within(y, 0, 0.87) && within(z, -0.41, 0.46),
  cafe: ([x, y, z]) => within(x, -0.39, 0.39) && within(y, 0, 0.88) && within(z, -0.81, 0.81),
  bollard: ([x, y, z]) => within(x, -0.13, 0.13) && within(y, 0, 0.75) && within(z, -0.13, 0.13)
};

function props({ stats, plan }) {
  const cafes = stats.streetLife.filter(it => it.kind === 'cafe-set');
  const swapped = stats.photorealPlacements.filter(p => p.kind === 'cafe');
  const isSwapped = it => swapped.some(p => Math.hypot(p.x - it.x, p.z - it.z) < 1e-6);
  const of = (type, list) => list.map(it => ({ type, at: it }));
  return {
    detailed: [
      ...of('crates', [...stats.streetLife, ...stats.branchFurniture].filter(it => it.kind === 'crates')),
      ...of('cafe', cafes.filter(it => !isSwapped(it))),
      ...of('bollard', stats.streetLife.filter(it => it.kind === 'bollard'))
    ],
    swapped: cafes.filter(isSwapped)
  };
}

const ownerOf = (v, list) => list.find(({ type, at }) => INSIDE[type](local(v, at)));

function checkNormals(b, firstTriangleIndex, label) {
  const n = new Float64Array(b.p.length);
  for (let k = 0; k < b.i.length; k += 3) {
    const ids = [b.i[k], b.i[k + 1], b.i[k + 2]];
    const [a, c, d] = ids.map(i => vertex(b, i));
    const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    assert.ok(face.every(Number.isFinite), `${label}: non-finite face at index ${k}`);
    if (k >= firstTriangleIndex) assert.ok(Math.hypot(...face) > 1e-7, `${label}: degenerate detail triangle at index ${k}`);
    for (const i of ids) for (let j = 0; j < 3; j++) n[i * 3 + j] += face[j];
  }
  for (const i of new Set(b.i.slice(firstTriangleIndex))) {
    const length = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
    assert.ok(Number.isFinite(length) && length > 0, `${label}: bad vertex normal ${i}`);
  }
}

let total = 0, protectedCafes = 0;
const seen = { bollard: 0, crates: 0, cafe: 0 };

for (const [name, surface] of Object.entries(SURFACES)) {
  let surfaceTotal = 0;
  for (const id of town.TOWN_CHUNKS) {
    const label = `${name} chunk ${id}`;
    const high = build(town, id, false, surface);
    const low = build(town, id, true, surface);
    const b = high.tile.prop, detail = high.stats.streetDetail;

    // Low has no detail pass.
    assert.equal(low.stats.streetDetail, undefined, `${label}: Low has no streetDetail`);

    // Budgets, exact cost accounting and tail position.
    const limits = town.TOWN_STREET_DETAIL_LIMITS;
    assert.ok(limits.maxIncrementalTrianglesPerChunk <= 6000 && limits.maxIncrementalTrianglesTotal <= 15000);
    assert.ok(detail.triangles > 0 && detail.triangles <= limits.chunkHeadroom[id], `${label}: budget`);
    assert.equal(detail.triangles, detail.reservedTriangles, `${label}: DETAIL_TRIS matches emitted geometry`);
    assert.equal(detail.indexStart + detail.indexCount, b.i.length, `${label}: detail is the tail`);
    assert.equal(detail.vertexStart + detail.vertexCount, b.p.length / 3);
    for (let k = detail.indexStart; k < b.i.length; k++) assert.ok(b.i[k] >= detail.vertexStart, `${label}: tail self-contained`);
    for (const r of high.tile.townPropCandidate?.ranges ?? []) assert.ok(r.start + r.count <= detail.indexStart);
    for (const kind of Object.keys(seen)) seen[kind] += detail.counts[kind];
    assert.equal(detail.assemblies.length,Object.values(detail.counts).reduce((a,b)=>a+b,0));
    for(const r of detail.assemblies){assert.equal(r.indexCount,r.triangles*3);assert.ok(r.coreVertexStart+r.coreVertexCount<=detail.vertexStart);}

    surfaceTotal += detail.triangles;

    // Every new vertex stays inside an existing furniture envelope.
    const { detailed, swapped } = props(high);
    // Independently observed planner output on both original controlled surfaces:
    // all two café sets per chunk are existing photoreal replacement ranges.
    const cafes = high.stats.streetLife.filter(p=>p.kind==='cafe-set');
    assert.equal(cafes.length,2,label+': exact planner café count');
    assert.equal(swapped.length,cafes.length,label+': all existing cafe sets protected');
    assert.equal(detailed.filter(p=>p.type==='cafe').length,0,label+': no eligible procedural café');
    assert.equal(detail.counts.cafe,0,label+': do not add detail to a protected fallback');
    protectedCafes+=swapped.length;
    for (let i = detail.vertexStart; i < b.p.length / 3; i++) {
      const v = vertex(b, i);
      assert.ok(v.every(Number.isFinite), `${label}: finite position`);
      const o = v[0] - roadX(v[2]);
      const owner = ownerOf(v, detailed);
      assert.ok(owner, `${label}: stray vertex ${i} o=${o} z=${v[2]}`);
      assert.ok(o >= town.TOWN_SIDEWALK_IN - 0.01, `${label}: C1 corridor o=${o}`);
      assert.ok(!swapped.some(it => INSIDE.cafe(local(v, it))), `${label}: detail on a photoreal cafe`);
      if (owner && id === -20) {
        const hit = projectOntoBranch(v[0], v[2], { searchRadius: 16, maxDistance: 14 });
        if (hit.ok) assert.ok(hit.distance > 4.25, `${label}: branch corridor ${hit.distance}`);
      }
    }

    // Exact footprint extents and seat/table/prop heights, old + new geometry.
    for (const { type, at } of detailed) {
      const points = [];
      for (let i = 0; i < b.p.length / 3; i++) {
        const q = local(vertex(b, i), at);
        if (INSIDE[type](q)) points.push(q);
      }
      // A prop the budget left original has no tail vertices to measure.
      let hasDetail = false;
      for (let i = detail.vertexStart; i < b.p.length / 3 && !hasDetail; i++) hasDetail = INSIDE[type](local(vertex(b, i), at));
      if (!hasDetail) continue;
      const max = axis => Math.max(...points.map(q => q[axis]));
      const min = axis => Math.min(...points.map(q => q[axis]));
      const near = (got, want, what) => assert.ok(Math.abs(got - want) < 1e-6, `${label} ${type} ${what}: ${got} != ${want}`);
      if (type === 'crates') {
        near(min(0), -0.45, 'min x'); near(max(0), 0.56, 'max x');
        near(min(2), -0.41, 'min z'); near(max(2), 0.46, 'max z'); near(max(1), 0.87, 'height');
      } else if (type === 'bollard') {
        near(min(0), -0.13, 'min x'); near(max(0), 0.13, 'max x'); near(max(1), 0.75, 'height');
      }
    }
    for (const { type, at } of detailed.filter(p => p.type === 'cafe')) {
      const tail = [];
      for (let i = detail.vertexStart; i < b.p.length / 3; i++) {
        const q = local(vertex(b, i), at);
        if (INSIDE.cafe(q)) tail.push(q);
      }
      if (!tail.length) continue; // left original by the budget
      const table = tail.filter(q => Math.hypot(q[0], q[2]) <= 0.39 + E && q[1] > 0.70);
      assert.ok(Math.abs(Math.max(...table.map(q => q[1])) - 0.77) < E, `${label}: table height`);
      assert.ok(Math.abs(Math.max(...table.map(q => Math.abs(q[0]))) - 0.39) < E, `${label}: table width`);
      const all = [];
      for (let i = 0; i < detail.vertexStart; i++) {
        const q = local(vertex(b, i), at);
        if (INSIDE.cafe(q) && Math.abs(q[2]) > 0.5) all.push(q);
      }
      assert.ok(all.some(q => Math.abs(q[1] - 0.48) < E), `${label}: seat height`);
      assert.ok(all.some(q => Math.abs(q[1] - 0.88) < E && Math.abs(Math.abs(q[2]) - 0.81) < E), `${label}: chair back`);
    }

    // Barrel walls wind outward.
    for (let k = detail.indexStart; k < b.i.length; k += 3) {
      const [a, c, d] = [0, 1, 2].map(j => vertex(b, b.i[k + j]));
      const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const owner = ownerOf(a, detailed);
      assert.ok(owner,'every new triangle belongs to an original furniture prop');
      if (owner.type !== 'crates') continue;
      const q = [a, c, d].map(v => local(v, owner.at));
      const radial = q.map(v => Math.hypot(v[0] - 0.32, v[2] - 0.22));
      if (!radial.every(r => r > 0.185 && r < 0.241)) continue;
      const mid = [(a[0] + c[0] + d[0]) / 3, 0, (a[2] + c[2] + d[2]) / 3];
      const co = Math.cos(owner.at.angle), si = Math.sin(owner.at.angle);
      const cx = owner.at.x + 0.32 * co + 0.22 * si, cz = owner.at.z - 0.32 * si + 0.22 * co;
      if (Math.abs(n[1]) / Math.hypot(...n) < 0.7) assert.ok(n[0] * (mid[0] - cx) + n[2] * (mid[2] - cz) > 0, `${label}: barrel winding`);
    }
    checkNormals(b, detail.indexStart, label);

    const oldHigh = build(baseline, id, false, surface);
    const oldLow = build(baseline, id, true, surface);
    // Low: byte-identical geometry and identical results.
    for (const key of ['p', 'c', 'u', 'i', 'stone']) {
      assert.deepStrictEqual(low.tile.prop[key], oldLow.tile.prop[key], `${label}: Low prop.${key}`);
      assert.deepStrictEqual(low.tile.sign[key], oldLow.tile.sign[key], `${label}: Low sign.${key}`);
    }
    assert.deepStrictEqual(low.tile.plants, oldLow.tile.plants);
    assert.deepStrictEqual(low.stats, oldLow.stats, `${label}: Low stats`);

    // High: the old index buffer is an exact prefix (all recorded ranges hold).
    const old = oldHigh.tile.prop;
    assert.deepStrictEqual(b.i.slice(0, detail.indexStart), old.i, `${label}: index prefix`);
    assert.equal(detail.vertexStart, old.p.length / 3, `${label}: vertex prefix`);
    for (const key of ['townPropCandidate', 'townScanLampSites', 'plants', 'sign']) {
      assert.deepStrictEqual(high.tile[key], oldHigh.tile[key], `${label}: tile.${key}`);
    }
    for (const key of ['buildings', 'facadeDepth', 'balconyLife', 'shopSignage', 'streetLife', 'branchFurniture', 'doorstepAccess', 'people', 'courtyard', 'photorealPlacements']) {
      assert.deepStrictEqual(high.stats[key], oldHigh.stats[key], `${label}: stats.${key}`);
    }
    assert.equal(high.stats.triangles - oldHigh.stats.triangles, detail.triangles, `${label}: triangle delta`);

    // Walk surface (first geometry emitted) and photoreal fallbacks are untouched.
    const same = i => [0, 1, 2].every(j => b.p[i * 3 + j] === old.p[i * 3 + j] && b.c[i * 3 + j] === old.c[i * 3 + j] && b.stone[i * 3 + j] === old.stone[i * 3 + j]);
    for (const r of high.tile.townPropCandidate?.ranges ?? []) {
      for (let k = r.start; k < r.start + r.count; k++) assert.ok(same(b.i[k]), `${label}: photoreal fallback changed`);
    }
    const walkVertices = high.plan.sidewalk.slice(1).filter((p,i)=>Math.abs(p.z-high.plan.sidewalk[i].z)<=3.5).length * 32;
    for (let i = 0; i < Math.min(walkVertices, old.p.length / 3); i++) assert.ok(same(i), `${label}: sidewalk changed`);
    // Any reshaped vertex belongs to a detailed prop, before and after.
    for (let i = 0; i < old.p.length / 3; i++) {
      if (same(i)) continue;
      assert.ok(ownerOf(vertex(old, i), detailed), `${label}: unrelated old vertex ${i} changed`);
      assert.ok(ownerOf(vertex(b, i), detailed), `${label}: reshaped vertex ${i} left its envelope`);
    }
  }
  assert.ok(surfaceTotal <= town.TOWN_STREET_DETAIL_LIMITS.maxIncrementalTrianglesTotal, `${name}: total budget ${surfaceTotal}`);
  total = Math.max(total, surfaceTotal);
}

for (const kind of ['crates','bollard']) assert.ok(seen[kind]>0,'fixture exercised no '+kind+' detail');
assert.equal(seen.cafe,0,'no eligible cafe on either original fixture');
assert.equal(protectedCafes,12,'all six original café fallbacks verified on both surfaces');
console.log('PASS v181 p2 town detail: worst-fixture +'+total+' triangles; all 12 protected cafe instances unchanged across two surfaces; no eligible procedural café.');
