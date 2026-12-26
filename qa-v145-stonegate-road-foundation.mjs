// Stage A1 QA: Stonegate bypass pure geometry. No world activation, no Three.js.
// Run with: node qa-v145-stonegate-road-foundation.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { stonegateTrafficEnabled } from './docs/stonegate-traffic.js';
import { roadX, roadY, roadSlope, roadGrade } from './docs/road.js';
import * as R from './docs/stonegate-route.js';
import * as G from './docs/stonegate-render.js';
import { BRANCH_RESERVE_Z_MIN, BRANCH_RESERVE_Z_MAX } from './docs/town-route-graph.js';
import { SPUR_RESERVE_Z_MIN, SPUR_RESERVE_Z_MAX, isSpurChunk } from './docs/ridge-spur-route.js';
import { overlookZoneAt } from './docs/offroad-surface.js';

const approx = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: got ${a}, expected ${b}`);
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const Z0 = R.STONEGATE_Z_START, Z1 = R.STONEGATE_Z_END, SPAN = R.STONEGATE_SPAN_Z;
const chordX = z => { const a = Math.floor(z / 6) * 6; return roadX(a) + (roadX(a + 6) - roadX(a)) * (z - a) / 6; };
const offsetPoint = (s, d) => [s.x + s.normalX * d, s.z + s.normalZ * d];

// 1. Purity, non-activation, and the world.js facts this mesh relies on.
const imports = src => [...src.matchAll(/from\s*'([^']+)'/g)].map(m => m[1]);
assert.deepEqual(imports(read('./docs/stonegate-route.js')), ['./road.js']);
assert.deepEqual(imports(read('./docs/stonegate-render.js')), ['./road.js', './stonegate-route.js']);
const world = read('./docs/world.js');
// A149 can import private rendering, but only exact true enables preview.
assert.match(world, /const sg=w\.stonegatePreview===true,bypass=sg&&isStonegateChunk\(id\);/, 'world preview must be explicit opt-in');
assert.doesNotMatch(world, /\b(?:this|w)\.stonegatePreview\s*=(?!=)/, 'world must not enable its own preview');
// V166 adds only an explicitly enabled, northbound existing-actor pilot.
const priorTraffic = execFileSync('git', ['show', '6e7ba24ccde4a45f84ff8609387e7bb435a5adfd:docs/traffic.js']);
assert.equal(createHash('sha256').update(priorTraffic).digest('hex'), '96bfe9348f2b5e3829ca10b32486ef643b524a3442113fd37de9051859540004');
assert.doesNotMatch(priorTraffic.toString('utf8'), /stonegate/i, 'historical V160 had no Stonegate AI');
const traffic = read('./docs/traffic.js');
assert.match(traffic, /const stonegateOn=stonegateTrafficEnabled\(player\);\s*if\(stonegateOn&&dt>0\)this\._assignStonegate\(this\._wetness\);/);
assert.equal((traffic.match(/\b_assignStonegate\s*\(/g)||[]).length, 2, 'only guarded call plus definition');
for (const stonegateEnabled of [undefined,null,false,0,1,'true',true]) {
  for (const freeRoam of [undefined,null,false,0,1,'true',true]) {
    assert.equal(stonegateTrafficEnabled({stonegateEnabled,freeRoam}), stonegateEnabled===true&&freeRoam===true);
  }
}
assert.equal(stonegateTrafficEnabled(undefined),false);
assert.match(read('./docs/main.js'), /traffic\.update\(sim,dt,driveSurface,true\)/);
assert.match(read('./docs/driving.js'), /const stonegate=!town&&!ridge&&sim\.stonegateEnabled===true&&inStonegateWindow\(z\)/, 'physics requires exact true and isolated window');
assert.match(read('./docs/main.js'), /sim\.stonegateEnabled=!fallback;/, 'WebGL host gate');
assert.match(read('./docs/main.js'), /if\(!fallback\)world\.stonegatePreview=sim\.stonegateEnabled;/, 'geometry follows the same gate');
for (const name of ['stonegate-route.js', 'stonegate-render.js', 'stonegate-terrain.js', 'stonegate-physics.js', 'stonegate-traffic.js']) {
  assert.doesNotMatch(read('./docs/' + name), /\b(?:fetch|XMLHttpRequest|loadAsync)\s*\(/, name + ' must not request assets');
}
assert.ok(world.includes('this.i.push(a,b,d,b,c,d)'), 'Batch.q diagonal changed');
assert.ok(world.includes('for(let j=0;j<=32;j++){const z=z0+L*j/32'), 'C1 road stations changed');

// 2. Constants, joins, profile, derivatives, curvature, grade, length.
assert.equal(SPAN, 336);
assert.equal((Z0 + Z1) / 2, R.STONEGATE_SEAM_Z);
assert.equal(R.STONEGATE_ASPHALT_HALF_WIDTH * 2, 6.5);
assert.equal(R.STONEGATE_SHOULDER_WIDTH, 0.75);
assert.equal(R.STONEGATE_RESERVED_HALF_WIDTH - R.STONEGATE_CORRIDOR_HALF_WIDTH, 1.5);
for (let id = -50; id <= 10; id++) assert.equal(R.isStonegateChunk(id), id === -36 || id === -35);
for (const j of [R.STONEGATE_SOUTH_JUNCTION, R.STONEGATE_NORTH_JUNCTION]) {
  approx(j.offset, 5.25, 1e-12, 'join offset');
  approx(j.x, roadX(j.z) + 5.25, 1e-12, 'join x');
  approx(j.y, roadY(j.z), 1e-12, 'join y');
  approx(j.dxDz, roadSlope(j.z), 1e-12, 'join tangent');
  approx(j.dyDz, roadGrade(j.z), 1e-12, 'join grade');
  assert.equal(j.enabled || j.drivableInCurrentBuild || j.physicsActivated || j.aiEnabled, false);
}
approx(R.stonegateOffset(R.STONEGATE_SEAM_Z), 24, 1e-12, 'peak');
for (const bad of [Z0 + 0.01, Z1 - 0.01, NaN, Infinity]) assert.equal(R.sampleStonegateAtZ(bad), null);
assert.equal(R.sampleStonegateByU(-0.01), null);

let minRadius = Infinity, maxGrade = 0, maxOffset = 0;
for (let i = 0; i <= SPAN * 4; i++) {
  const s = R.sampleStonegateAtZ(Z1 + i / 4);
  assert.ok(Object.values(s).every(v => typeof v !== 'number' || Number.isFinite(v) || v === Infinity));
  minRadius = Math.min(minRadius, s.radiusXZ);
  maxGrade = Math.max(maxGrade, s.absGrade);
  maxOffset = Math.max(maxOffset, s.offset);
  approx(s.y, roadY(s.z), 1e-12, 'shared roadY');
}
assert.ok(minRadius > 170 && minRadius < 178, `min radius ${minRadius}`);
assert.ok(maxGrade > 0.023 && maxGrade < 0.026, `max grade ${maxGrade}`);
approx(maxOffset, 24, 1e-12, 'max offset');
assert.ok(R.STONEGATE_ARC_LENGTH_XZ > 347 && R.STONEGATE_ARC_LENGTH_XZ < 355, `arc ${R.STONEGATE_ARC_LENGTH_XZ}`);
assert.ok(R.STONEGATE_ARC_LENGTH_3D >= R.STONEGATE_ARC_LENGTH_XZ);
for (let i = 1; i < 60; i++) {
  const z = Z1 + SPAN * i / 60, h = 0.02;
  approx(R.stonegateOffsetDeriv(z), (R.stonegateOffset(z + h) - R.stonegateOffset(z - h)) / (2 * h), 1e-7, 'd1');
  approx(R.stonegateOffsetSecondDeriv(z), (R.stonegateOffsetDeriv(z + h) - R.stonegateOffsetDeriv(z - h)) / (2 * h), 1e-7, 'd2');
}

// 3. Projection.
for (let i = 1; i < 20; i++) {
  const s = R.sampleStonegateByU(i / 20);
  for (const d of [-3, 0, 3, 8]) {
    const p = R.projectStonegate(...offsetPoint(s, d));
    approx(p.z, s.z, 1e-4, 'projected z');
    approx(p.lateral, d, 1e-4, 'projected lateral');
    assert.equal(p.endClamped, false);
  }
}
assert.equal(R.projectStonegate(roadX(Z0 + 20) + 5.25, Z0 + 20).endClamped, true);
assert.equal(R.projectStonegate(NaN, 0), null);

// 4. Appended mesh, through a mock of world.js Batch.
const batch = () => ({
  p: [], uv: [], i: [],
  v(p, c, uv) { this.p.push(p); this.uv.push(uv); return this.p.length - 1; },
  q(a, b, c, d) { this.i.push(a, b, d, b, c, d); }
});
const emitted = [], built = new Map();
let clipped = 0;
for (const id of R.STONEGATE_CHUNK_IDS) {
  const hi = batch();
  const mh = G.buildStonegateGeometry({ road: hi }, id, false);
  const mesh = G.stonegateChunkMesh(id);
  assert.deepEqual(hi.i, [...mesh.indices], 'appended triangles match cached mesh');
  assert.equal(mh.segments, mesh.stations.length - 1);
  assert.equal(mh.asphaltTriangles, 2 * mh.segments - 1); // one zero-area mouth triangle omitted per chunk
  assert.equal(mh.asphaltVertices, 2 * mesh.stations.length);
  assert.ok(Object.isFrozen(mesh.stations));
  assert.equal(mesh.stations.length, 97); // 85 base stations plus exact trim and C1-chord breaks
  for (let j = 0; j <= 84; j++) assert.ok(mesh.stations.includes(mesh.zMinStation + 2 * j), "original 2m station missing");
  for (let j = 1; j < mesh.stations.length; j++) assert.ok(mesh.stations[j] > mesh.stations[j-1] && mesh.stations[j] - mesh.stations[j-1] <= 2);
  clipped += mh.clippedSamples;
  built.set(id, hi);
  for (let t = 0; t < hi.i.length; t += 3) emitted.push([0, 1, 2].map(k => hi.p[hi.i[t + k]]));
}
// High/Low parity, compared on independent builds.
for (const id of R.STONEGATE_CHUNK_IDS) {
  const lo = batch();
  G.buildStonegateGeometry({ road: lo }, id, true);
  assert.deepEqual([lo.p, lo.uv, lo.i], [built.get(id).p, built.get(id).uv, built.get(id).i], 'High/Low parity');
}
assert.equal(G.buildStonegateGeometry({ road: batch() }, -34, false), null);
assert.equal(clipped, 86);
// Seam rows are bit-identical and stations are contiguous.
assert.deepEqual(built.get(-35).p.slice(0, 2), built.get(-36).p.slice(-2));
assert.deepEqual(built.get(-35).uv.slice(0, 2), built.get(-36).uv.slice(-2));
assert.equal(G.stonegateChunkMesh(-36).zMaxStation, -6720);
assert.equal(G.stonegateChunkMesh(-35).zMinStation, -6720);

for (const [a, b, c] of emitted) {
  assert.ok((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0, 'triangle faces +Y');
  for (const [x, y, z] of [a, b, c]) {
    assert.ok([x, y, z].every(Number.isFinite));
    assert.ok(x - chordX(z) >= 7.5, `vertex overlaps C1 at z=${z}`);
    approx(y, roadY(z), 0.002, 'vertex height');
  }
  for (const [p, q] of [[a, b], [b, c], [c, a]]) {
    const x = (p[0] + q[0]) / 2, z = (p[2] + q[2]) / 2;
    assert.ok(x - chordX(z) >= 7.488, `edge overlaps C1 at z=${z}`);
  }
}
for (const mesh of R.STONEGATE_CHUNK_IDS.map(G.stonegateChunkMesh)) {
  for (let i = 0; i < mesh.positions.length; i += 2) {
    const [L, Rr] = [mesh.positions[i], mesh.positions[i + 1]];
    const w = Math.hypot(Rr[0] - L[0], Rr[2] - L[2]);
    assert.ok(w >= 0 && w < 6.501, `row width ${w}`);
  }
  assert.ok(mesh.shoulders.indices.length > 0);
  for (const i of mesh.shoulders.indices) {
    const [x, , z] = mesh.shoulders.positions[i];
    assert.ok(x - chordX(z) >= 7.5, 'shoulder overlaps C1');
  }
}

// 4b. Mouth taper: every row against an independently solved C1 edge and width law.
const TAPER = 16;
assert.equal(G.STONEGATE_TAPER_LENGTH, TAPER);
assert.equal(emitted.length, R.STONEGATE_CHUNK_IDS.reduce((sum, id) => sum + 2 * (G.stonegateChunkMesh(id).stations.length - 1) - 1, 0));
const mouthDist = z => Math.min(Z0 - z, z - Z1);
const widthLaw = z => { const u = Math.min(1, Math.max(0, mouthDist(z) / TAPER)); return u * u * (3 - 2 * u); };
const offC1 = (x, z) => x - chordX(z);
// Exact extrema of offC1 along a triangle edge occur at its endpoints or
// a C1 chord corner. These are independent of the containment predicate.
const edgeGap = (a, b) => {
  const ts = [0, 1], lo = Math.min(a[2], b[2]), hi = Math.max(a[2], b[2]);
  for (let z = Math.ceil(lo / 6) * 6; z < hi; z += 6) if (z > lo) ts.push((z-a[2])/(b[2]-a[2]));
  return ts.map(t => offC1(a[0]+(b[0]-a[0])*t, a[2]+(b[2]-a[2])*t) - 7.5);
};
let minEdgeGap = Infinity, minDoubledArea = Infinity;
for (const [a,b,c] of emitted) {
  minDoubledArea = Math.min(minDoubledArea, (b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]));
  for (const [p,q] of [[a,b],[b,c],[c,a]]) minEdgeGap = Math.min(minEdgeGap, ...edgeGap(p,q));
}
assert.ok(minEdgeGap >= 0, `asphalt overlaps actual C1 chord by ${-minEdgeGap} m`);
assert.ok(minDoubledArea > 1e-10, 'all Float32 asphalt triangles are nondegenerate');
function c1Lateral(s) {
  const f = d => { const [x, z] = offsetPoint(s, d); return offC1(x, z) - 7.50035; };
  if (f(-3.25) >= 0) return -3.25;
  let lo = -3.25, hi = 3.25;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; }
  return hi;
}
const near = (v, [x, z], msg) => { approx(v[0], x, 0.001, `${msg} x`); approx(v[2], z, 0.001, `${msg} z`); };
let tips = 0;
for (const id of R.STONEGATE_CHUNK_IDS) {
  const mesh = G.stonegateChunkMesh(id);
  const shoulderBase = 2 * mesh.stations.length;
  for (let j = 0; j < mesh.stations.length; j++) {
    const z = mesh.stations[j], s = R.sampleStonegateAtZ(z), w = widthLaw(z);
    const edge = c1Lateral(s), right = edge + (3.25 - edge) * w;
    near(mesh.positions[2 * j], offsetPoint(s, edge), `left edge z=${z}`);
    near(mesh.positions[2 * j + 1], offsetPoint(s, right), `right edge z=${z}`);
    near(mesh.shoulders.positions[shoulderBase + 2 * j], offsetPoint(s, right), `shoulder inner z=${z}`);
    near(mesh.shoulders.positions[shoulderBase + 2 * j + 1], offsetPoint(s, right + 0.75 * w), `shoulder outer z=${z}`);
    if (mouthDist(z) === 0) {
      tips++;
      assert.deepEqual(mesh.positions[2 * j], mesh.positions[2 * j + 1], 'asphalt tip has zero width');
      assert.deepEqual(mesh.shoulders.positions[shoulderBase + 2 * j], mesh.shoulders.positions[shoulderBase + 2 * j + 1], 'shoulder tip has zero width');
    }
  }
  for (const list of [[mesh.positions, mesh.indices], [mesh.shoulders.positions, mesh.shoulders.indices]]) {
    for (let t = 0; t < list[1].length; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => list[0][list[1][t + k]]);
      assert.ok((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 1e-10, 'no degenerate or flipped triangle');
    }
  }
}
assert.equal(tips, 2);
let switchCount = 0, minClipGap = Infinity, maxClipGap = -Infinity;
const trimSwitches = [];
const nominalGap = z => { const [x, pz] = offsetPoint(R.sampleStonegateAtZ(z), -3.25); return offC1(x, pz) - 7.50035; };
for (const id of R.STONEGATE_CHUNK_IDS) {
  const mesh = G.stonegateChunkMesh(id);
  for (let j = 0; j < 84; j++) {
    let lo = mesh.zMinStation + 2 * j, hi = lo + 2;
    const sign = Math.sign(nominalGap(lo));
    if (sign === Math.sign(nominalGap(hi))) continue;
    for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (Math.sign(nominalGap(mid)) === sign) lo = mid; else hi = mid; }
    const root = (lo + hi) / 2;
    assert.ok(mesh.stations.some(z => Math.abs(z - root) < 1e-6), `missing trim-switch station ${root}`);
    switchCount++; trimSwitches.push(root);
  }
  for (let j = 0; j < mesh.stations.length - 1; j++) {
    const a = mesh.positions[2*j], b = mesh.positions[2*j+2];
    if (nominalGap((mesh.stations[j] + mesh.stations[j+1]) / 2) >= 0) continue;
    const lo = Math.min(a[2], b[2]), hi = Math.max(a[2], b[2]);
    for (let z = Math.ceil(lo / 6) * 6; z < hi; z += 6) assert.ok(z <= lo + .001 || z >= hi - .001, `clipped edge spans C1 chord break ${z}`);
    const gaps = edgeGap(a,b); minClipGap = Math.min(minClipGap,...gaps); maxClipGap = Math.max(maxClipGap,...gaps);
  }
}
assert.equal(switchCount, 2);
assert.ok(minClipGap >= 0 && maxClipGap < .001, `actual C1 join gap ${minClipGap}..${maxClipGap}`);

// 5. Coverage: predicate agrees with the emitted triangles, and covers the road.
const inside = (x, z) => emitted.some(([a, b, c]) => {
  const side = (p, q) => ((q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0])) / Math.hypot(q[0] - p[0], q[2] - p[2]);
  const s = [side(a, b), side(b, c), side(c, a)];
  return s.every(v => v >= -0.0005) || s.every(v => v <= 0.0005);
});
let covered = 0;
for (let i = 1; i < 670; i++) {
  const s = R.sampleStonegateByU(i / 670);
  // Nominal full width applies beyond the taper; the mouths are covered below.
  for (const d of mouthDist(s.z) >= 18 ? [-3.23, -2, 0, 2, 3.23] : []) {
    const [x, z] = offsetPoint(s, d);
    assert.ok(G.renderedStonegatePavementContains(x, z), `hole at u=${s.u}, d=${d}`);
    if (x - chordX(z) > 7.53) { assert.ok(inside(x, z) && G.stonegateRibbonContains(x, z)); covered++; }
  }
  for (const d of [-3.35, 3.35]) {
    const [x, z] = offsetPoint(s, d);
    if (x - chordX(z) > 7.6) {
      assert.equal(G.renderedStonegatePavementContains(x, z), false, `leak at u=${s.u}, d=${d}`);
      assert.equal(inside(x, z), false);
    }
  }
}
assert.ok(covered > 2000);
// Dense independent coverage, including the previously lost triangular pieces.
let denseCoverage = 0, switchCoverage = 0;
const checkNominal = (s,d) => {
  const [x,z] = offsetPoint(s,d);
  assert.ok(G.renderedStonegatePavementContains(x,z), `dense nominal hole z=${z} d=${d}`);
  if (offC1(x,z)>7.53) assert.ok(inside(x,z), `actual mesh misses nominal pavement z=${z} d=${d}`);
};
for (let z=Z1+18; z<=Z0-18; z+=.05) {
  const s=R.sampleStonegateAtZ(z);
  for (const d of [-3.23,-2,0,2,3.23]) { checkNominal(s,d); denseCoverage++; }
}
for (const root of trimSwitches) for (let z=root-4; z<=root+4; z+=.005) {
  checkNominal(R.sampleStonegateAtZ(z),-3.23); switchCoverage++;
}
assert.ok(denseCoverage>=30000 && switchCoverage>=3200);

// No z gaps beside C1 through either merge; median stays unpaved.
for (let k = 0; k <= 530; k++) {
  for (const z of [Z0 - 0.2 - k * 0.1, Z1 + 1.5 + k * 0.1]) {
    assert.ok(G.renderedStonegatePavementContains(roadX(z) + 7.5, z), `C1 edge z=${z}`);
    if (mouthDist(z) < 18) continue;
    for (const o of [7.56, 8.2]) assert.ok(G.renderedStonegatePavementContains(roadX(z) + o, z), `merge gap z=${z}, o=${o}`);
  }
}
// The old blunt cap area is no longer pavement.
for (const z of [Z0 - 3, Z1 + 3]) assert.equal(G.renderedStonegatePavementContains(roadX(z) + 8.2, z), false, `cap z=${z}`);

// 5b. Every segment (both tips, transitions, interior, seam): interior, C1 join,
// outer edge, and binned predicate against a linear scan of the same triangles.
const linear = (x, z) => emitted.some(([a, b, c]) => {
  if (z < Math.min(a[2], b[2], c[2]) - 0.001 || z > Math.max(a[2], b[2], c[2]) + 0.001) return false;
  const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
  if (Math.abs(d) < 1e-10) return false;
  const s = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
  const t = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
  return s >= -0.0001 && t >= -0.0001 && s + t <= 1.0001;
});
const parity = (x, z) => assert.equal(G.stonegateRibbonContains(x, z), linear(x, z), `bin parity x=${x}, z=${z}`);
const lerp = (p, q, f) => [p[0] + (q[0] - p[0]) * f, p[2] + (q[2] - p[2]) * f];
for (const id of R.STONEGATE_CHUNK_IDS) {
  const mesh = G.stonegateChunkMesh(id);
  for (let j = 0; j < mesh.stations.length - 1; j++) {
    const [L0, R0, L1, R1] = mesh.positions.slice(2 * j, 2 * j + 4);
    const onEdge = [L0, L1].every(p => offC1(p[0], p[2]) < 7.502);
    for (const f of [0.03, 0.25, 0.5, 0.75, 0.97]) {
      const [lx, lz] = lerp(L0, L1, f), [rx, rz] = lerp(R0, R1, f);
      const join = offC1(lx, lz);
      assert.ok(join >= 7.488 && (!onEdge || join <= 7.512), `C1 join ${join} at z=${lz}`);
      assert.ok(G.renderedStonegatePavementContains(lx, lz), `join hole z=${lz}`);
      for (const a of [0.03, 0.5, 0.97]) {
        const x = lx + (rx - lx) * a, z = lz + (rz - lz) * a;
        assert.ok(inside(x, z) && G.stonegateRibbonContains(x, z), `segment hole z=${z}`);
        assert.ok(G.renderedStonegatePavementContains(x, z));
        parity(x, z);
      }
      const s = R.sampleStonegateAtZ(mesh.stations[j] + (mesh.stations[j + 1] - mesh.stations[j]) * f);
      const x = rx + s.normalX * 0.04, z = rz + s.normalZ * 0.04;
      assert.equal(inside(x, z), false, `outer leak z=${z}`);
      assert.equal(G.renderedStonegatePavementContains(x, z), false, `outer predicate leak z=${z}`);
      parity(x, z);
    }
  }
}
for (let z = Math.ceil((Z1 - 8) / 8) * 8; z <= Z0 + 8; z += 8) {
  for (const dz of [-0.0005, 0, 0.0005]) for (let o = 7.4; o <= 28; o += 0.2) parity(roadX(z + dz) + o, z + dz);
}
assert.equal(G.renderedStonegatePavementContains(roadX(-6720) + 12, -6720), false);
// Mouth ends and invalid input.
assert.equal(G.renderedStonegatePavementContains(roadX(Z0 + 0.5) + 8.2, Z0 + 0.5), false);
assert.equal(G.renderedStonegatePavementContains(roadX(Z1 - 1.5) + 8.2, Z1 - 1.5), false);
assert.equal(G.renderedStonegatePavementContains(NaN, -6720), false);

// 6. No overlap with existing physical routes or pull-offs.
const disjoint = (a, b) => R.STONEGATE_RESERVE_Z_MAX < a || R.STONEGATE_RESERVE_Z_MIN > b;
assert.ok(disjoint(BRANCH_RESERVE_Z_MIN, BRANCH_RESERVE_Z_MAX), 'town branch');
assert.ok(disjoint(SPUR_RESERVE_Z_MIN, SPUR_RESERVE_Z_MAX), 'ridge spur');
assert.ok(!isSpurChunk(-35) && !isSpurChunk(-36));
for (let z = R.STONEGATE_RESERVE_Z_MIN; z <= R.STONEGATE_RESERVE_Z_MAX; z++) assert.equal(overlookZoneAt(z), null);

console.log(JSON.stringify({
  ok: true, stage: R.STONEGATE_STAGE, arcXZ: R.STONEGATE_ARC_LENGTH_XZ, arc3D: R.STONEGATE_ARC_LENGTH_3D,
  minRadius, maxGrade, clippedRows: clipped, triangles: emitted.length, coveredSamples: covered,
  denseCoverage, switchCoverage, minClipGap, maxClipGap, minEdgeGap, minDoubledArea
}));
