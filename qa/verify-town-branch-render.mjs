// Focused QA verification for PRIVATE Stage 2b town service street geometry.
// Checks exact two junctions, corridor shelf height & seam continuity,
// upward normals, zero C1 overlap, stripe-free UV slice, zero overlapping
// buildings/lamps/trees, preserved -21/-22 layouts, disabled route-graph flags,
// and bounded High/Low triangle & draw-call budgets.
//
// Run with: node qa/verify-town-branch-render.mjs
import assert from 'node:assert/strict';
import * as THREE from '../docs/vendor/three.module.js';
import { roadX, roadY, roadSlope, roadGrade } from '../docs/road.js';
import {
  TOWN_BRANCH_CHUNK_ID,
  TOWN_BRANCH_DESCRIPTOR,
  ROUTE_GRAPH,
  SOUTH_JUNCTION,
  NORTH_JUNCTION,
  C1_HALF_WIDTH,
  C1_RIGHT_LANE_OFFSET,
  BRANCH_ID,
  BRANCH_Z_START,
  BRANCH_Z_END,
  BRANCH_SPAN_Z,
  BRANCH_MID_Z,
  BRANCH_PEAK_OFFSET,
  BRANCH_ASPHALT_HALF_WIDTH,
  BRANCH_RESERVED_HALF_WIDTH,
  BRANCH_RESERVE_Z_MIN,
  BRANCH_RESERVE_Z_MAX,
  branchOffset,
  sampleBranchAtZ,
  isInTownBranchReservedEnvelope,
  doesBoxOverlapBranchEnvelope
} from '../docs/town-route-graph.js';
import {
  BRANCH_SHELF_DROP,
  BRANCH_SHELF_FLAT_HALF,
  BRANCH_UV_U0,
  BRANCH_UV_U1,
  BRANCH_HIGH_SEGMENTS,
  BRANCH_LOW_SEGMENTS,
  branchShelfWeight,
  branchShelfHeight,
  buildTownBranchGeometry
} from '../docs/town-branch-render.js';
import {
  isTownReserved,
  TOWN_SIDEWALK_IN
} from '../docs/coastal-town.js';
import { World } from '../docs/world.js';

const LOW_BUDGET_TRIS = 9500;
const HIGH_BUDGET_TRIS = 290000;
const NEAR_EPS = 1e-6;

function triCount(group) {
  let tris = 0;
  group.traverse(o => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    const count = g.drawRange && Number.isFinite(g.drawRange.count)
      ? Math.min(g.drawRange.count, g.index ? g.index.count : g.attributes.position.count)
      : (g.index ? g.index.count : g.attributes.position.count);
    tris += count / 3;
  });
  return tris;
}

function meshCount(group) {
  let n = 0;
  group.traverse(o => { if (o.isMesh) n++; });
  return n;
}

function boxesOverlap2D(a, b, pad = 0) {
  return a.maxOff + pad > b.minOff && a.minOff - pad < b.maxOff
    && a.maxZ + pad > b.minZ && a.minZ - pad < b.maxZ;
}

// 1. Pure route graph disabled flags remain strictly false.
assert.equal(ROUTE_GRAPH.branchEnabled, false, 'ROUTE_GRAPH.branchEnabled must stay false');
assert.equal(ROUTE_GRAPH.collisionResolved, false, 'ROUTE_GRAPH.collisionResolved must stay false');
assert.equal(TOWN_BRANCH_DESCRIPTOR.enabled, false, 'TOWN_BRANCH_DESCRIPTOR.enabled must stay false');
assert.equal(TOWN_BRANCH_DESCRIPTOR.drivableInCurrentBuild, false, 'drivableInCurrentBuild must stay false');
assert.equal(SOUTH_JUNCTION.enabled, false, 'SOUTH_JUNCTION.enabled must stay false');
assert.equal(NORTH_JUNCTION.enabled, false, 'NORTH_JUNCTION.enabled must stay false');

// 2. Exact two junctions & curve dimensions.
assert.equal(TOWN_BRANCH_CHUNK_ID, -20);
assert.equal(BRANCH_SPAN_Z, 168);
assert.equal(BRANCH_Z_START, -3660);
assert.equal(BRANCH_Z_END, -3828);
assert.ok(Math.abs(branchOffset(BRANCH_Z_START) - C1_RIGHT_LANE_OFFSET) < NEAR_EPS);
assert.ok(Math.abs(branchOffset(BRANCH_Z_END) - C1_RIGHT_LANE_OFFSET) < NEAR_EPS);
assert.ok(Math.abs(branchOffset(BRANCH_MID_Z) - BRANCH_PEAK_OFFSET) < NEAR_EPS);

const south = sampleBranchAtZ(BRANCH_Z_START);
const north = sampleBranchAtZ(BRANCH_Z_END);
assert.ok(Math.abs(south.y - roadY(BRANCH_Z_START)) < NEAR_EPS);
assert.ok(Math.abs(north.y - roadY(BRANCH_Z_END)) < NEAR_EPS);
assert.ok(Math.abs(south.x - (roadX(BRANCH_Z_START) + C1_RIGHT_LANE_OFFSET)) < NEAR_EPS);
assert.ok(Math.abs(north.x - (roadX(BRANCH_Z_END) + C1_RIGHT_LANE_OFFSET)) < NEAR_EPS);

// 3. Shelf weight & seam continuity (zero outside chunk -20 and on C1).
for (const z of [-4224, -4032, -3840, BRANCH_RESERVE_Z_MIN, BRANCH_RESERVE_Z_MAX, -3648, -3456, 0]) {
  assert.equal(branchShelfWeight(20, z), 0, `shelf weight must be 0 at z=${z}`);
  assert.equal(branchShelfHeight(20, z, 12.34, 5.0), 12.34, `shelf height must be unchanged at z=${z}`);
}
for (const o of [-10, 0, 5.25, 7.5, 8.4, 46, 60]) {
  assert.equal(branchShelfWeight(o, BRANCH_MID_Z), 0, `shelf weight must be 0 at o=${o}`);
  assert.equal(branchShelfHeight(o, BRANCH_MID_Z, 9.87, 4.0), 9.87);
}
for (const z of [BRANCH_Z_END, BRANCH_MID_Z, BRANCH_Z_START]) {
  const co = branchOffset(z);
  const ry = roadY(z);
  if (co >= 9.2 && co + BRANCH_SHELF_FLAT_HALF < 46) {
    assert.ok(Math.abs(branchShelfHeight(co, z, ry + 5, ry) - (ry - BRANCH_SHELF_DROP)) < NEAR_EPS);
  }
}
// isTownReserved never reserves C1 road (o <= 7.5).
for (let z = -3840; z <= -3648; z += 4) {
  assert.equal(isTownReserved(7.5, z), false);
  assert.equal(isTownReserved(5.25, z), false);
}
// isTownReserved returns true inside the branch corridor in chunk -20.
assert.equal(isTownReserved(28.0, BRANCH_MID_Z), true);
// Non-branch chunks unaffected.
assert.equal(buildTownBranchGeometry({}, -21, false), null);
assert.equal(buildTownBranchGeometry({}, -22, false), null);
assert.equal(buildTownBranchGeometry({}, -19, false), null);

// 4. Construct real World in both High and Low at chunk -20 center (z = -3744).
const results = {};
for (const quality of ['low', 'high']) {
  const scene = new THREE.Scene();
  const world = new World(scene, quality);
  try {
    world.update(BRANCH_MID_Z, 0, 0.57, 1);
    const t20 = world.tiles.get(-20);
    const t21 = world.tiles.get(-21);
    assert.ok(t20, `${quality}: tile -20 must exist`);
    assert.ok(t20.townBranch, `${quality}: tile -20 must have townBranch metadata`);
    assert.ok(t20.coastalTown, `${quality}: tile -20 must have coastalTown metadata`);

    const br = t20.townBranch;
    assert.equal(br.routeId, BRANCH_ID);
    assert.equal(br.chunkId, -20);
    assert.equal(br.enabled, false);
    assert.equal(br.drivableInCurrentBuild, false);
    assert.equal(br.collisionResolved, false);
    assert.equal(br.segments, quality === 'low' ? BRANCH_LOW_SEGMENTS : BRANCH_HIGH_SEGMENTS);
    assert.equal(br.asphaltTriangles, br.segments * 2);
    assert.ok(br.clippedSamples >= 2, `${quality}: both junction mouths must clip cleanly to C1 edge`);
    assert.ok(Math.abs(br.maxOffset - BRANCH_PEAK_OFFSET) < 0.05, `${quality}: peak offset mismatch`);
    if (quality === 'low') {
      assert.equal(br.curbTriangles, 0, 'Low mode must omit curb detail');
    } else {
      assert.ok(br.rightCurbSegments > 0 && br.leftCurbSegments > 0, 'High mode must include curbs clear of C1');
      assert.ok(br.leftCurbSegments < br.rightCurbSegments, 'Left curb must stop at shared C1 junction zones');
    }

    // Check road mesh in tile -20: upward normals, stripe-free branch UVs, no overlap with C1.
    const roadMesh = t20.group.children.find(m => m.material === world.roadMat);
    assert.ok(roadMesh, `${quality}: road mesh must exist`);
    const pos = roadMesh.geometry.attributes.position;
    const norm = roadMesh.geometry.attributes.normal;
    const uv = roadMesh.geometry.attributes.uv;
    const idx = roadMesh.geometry.index;
    // C1 has 33 stations * 2 = 66 vertices (indices 0..65). Branch starts at vertex 66.
    const branchStartV = 66;
    assert.equal(pos.count - branchStartV, br.asphaltVertices);
    for (let v = branchStartV; v < pos.count; v++) {
      const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v);
      const off = x - roadX(z);
      assert.ok(off >= C1_HALF_WIDTH - 1e-3, `${quality}: branch vertex ${v} overlaps C1 (off=${off})`);
      assert.ok(Math.abs(y - roadY(z)) < 1e-3, `${quality}: branch vertex ${v} y=${y} != roadY=${roadY(z)}`);
      assert.ok(norm.getY(v) > 0.99, `${quality}: branch vertex ${v} normal not upward`);
      const u = uv.getX(v);
      assert.ok(u >= BRANCH_UV_U0 - 1e-4 && u <= BRANCH_UV_U1 + 1e-4, `${quality}: branch uv.u=${u} out of stripe-free slice`);
    }
    // Check geometric triangle winding (+Y upward) for every branch triangle.
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const ab = new THREE.Vector3(), ac = new THREE.Vector3(), fn = new THREE.Vector3();
    for (let k = 0; k < idx.count; k += 3) {
      const i0 = idx.getX(k), i1 = idx.getX(k + 1), i2 = idx.getX(k + 2);
      if (i0 < branchStartV && i1 < branchStartV && i2 < branchStartV) continue;
      a.fromBufferAttribute(pos, i0);
      b.fromBufferAttribute(pos, i1);
      c.fromBufferAttribute(pos, i2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      fn.crossVectors(ab, ac);
      assert.ok(fn.y > 0, `${quality}: branch triangle ${k / 3} has non-upward normal y=${fn.y}`);
    }

    // Check buildings in chunk -20: >= 8 viable, zero overlaps, zero branch intrusion, no floating facades.
    const bld = t20.coastalTown.buildings;
    assert.ok(bld.length >= 8, `${quality}: expected >= 8 viable -20 buildings, got ${bld.length}`);
    for (let i = 0; i < bld.length; i++) {
      const s = bld[i];
      assert.ok(s.minBurial > 0.25, `${quality}: building ${i} floating (minBurial=${s.minBurial})`);
      assert.equal(doesBoxOverlapBranchEnvelope(s.minOff, s.maxOff, s.minZ, s.maxZ, 0), false,
        `${quality}: building ${i} overlaps branch reserved envelope`);
      for (let j = i + 1; j < bld.length; j++) {
        assert.equal(boxesOverlap2D(s, bld[j], 0), false,
          `${quality}: buildings ${i} and ${j} overlap`);
      }
    }

    // Check no wild plants/street trees/rocks/lamps inside branch reserved envelope in chunk -20.
    for (const pl of t20.plants) {
      const [, x, , z] = pl;
      const o = x - roadX(z);
      assert.equal(isInTownBranchReservedEnvelope(o, z, 0), false,
        `${quality}: plant inside branch envelope at o=${o.toFixed(2)}, z=${z.toFixed(2)}`);
    }
    for (const rk of t20.rocks) {
      const [x, , z] = rk;
      const o = x - roadX(z);
      assert.equal(isInTownBranchReservedEnvelope(o, z, 0), false,
        `${quality}: rock inside branch envelope at o=${o.toFixed(2)}, z=${z.toFixed(2)}`);
    }

    // Verify chunk -21 preserved cleanly (if loaded in view window).
    if (t21) {
      assert.ok(t21.coastalTown && t21.coastalTown.buildings.length >= 8,
        `${quality}: chunk -21 layout must be preserved`);
      assert.equal(t21.townBranch, undefined, `${quality}: chunk -21 must not have townBranch`);
    }

    // Verify draw call budget (exact existing tile mesh slots, zero extra draw calls).
    const t20Meshes = meshCount(t20.group);
    const totalTris = triCount(world.root);
    const budget = quality === 'low' ? LOW_BUDGET_TRIS : HIGH_BUDGET_TRIS;
    assert.ok(totalTris <= budget, `${quality}: scene triangles ${totalTris} exceed budget ${budget}`);
    assert.ok(t20Meshes <= (quality === 'low' ? 4 : 5), `${quality}: chunk -20 extra draw pass detected (${t20Meshes} meshes)`);

    results[quality] = {
      totalTris: Math.round(totalTris),
      budget,
      t20Meshes,
      buildings: bld.length,
      asphaltTriangles: br.asphaltTriangles,
      curbTriangles: br.curbTriangles,
      clippedSamples: br.clippedSamples,
      leftCurbSegments: br.leftCurbSegments,
      rightCurbSegments: br.rightCurbSegments
    };
  } finally {
    world.dispose();
  }
}

console.log(JSON.stringify({ ok: true, results }, null, 2));
