import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {decodeCrags, headlandGroundAt, planHeadlandRuin} from './docs/coastal-crags.js';
import {roadX} from './docs/road.js';
import {FIRST_OVERLOOK_ZONE, OVERLOOK_OBSTACLES, overlookRailInnerOffset, queryDrivability} from './docs/offroad-surface.js';

const cragBytes = fs.readFileSync(new URL('./docs/assets/environment/coastal-crags.bin', import.meta.url));
const cragAB = cragBytes.buffer.slice(cragBytes.byteOffset, cragBytes.byteOffset + cragBytes.byteLength);
const cragData = decodeCrags(cragAB);

// 1. Low mode must never request or build CoastalCrags or the headland ruin.
const lowWorld = new World(new T.Scene(), 'low');
lowWorld.update(-96, 0.016, 0.57);
assert.equal(lowWorld._crags.tiles.size, 0);
assert.equal(lowWorld._crags.requested, false);
assert.equal(planHeadlandRuin(lowWorld.tiles.get(-1), null, roadX), null);
lowWorld.dispose();

// 2. High mode on tile -1 (overlook-1) attaches into the existing single crags mesh.
const scene = new T.Scene();
const world = new World(scene, 'high');
world.update(-96, 0.016, 0.57);

const colorTex = new T.Texture();
const normalTex = new T.Texture();
const bedsTex = new T.Texture();
assert.equal(world._crags.attach(cragData, colorTex, normalTex, bedsTex), true);

const tile = world.tiles.get(-1);
assert(tile, 'Expected tile -1 (overlook-1) to be streamed');
assert.equal(tile.feature, 'overlook');

const landMesh = tile.group.children.find(m => m.material === world.landMat);
assert(landMesh, 'Expected land mesh on tile -1');
const host = landMesh.geometry.attributes.position.array;

// Deterministic planner check and non-target tile rejection.
const plan = planHeadlandRuin(tile, host, roadX);
assert(plan, 'Expected safe headland ruin plan on overlook-1');
const planAgain = planHeadlandRuin(tile, host, roadX);
assert.equal(planAgain.centerZ, plan.centerZ);
assert.equal(planAgain.minO, plan.minO);
assert.equal(planAgain.maxO, plan.maxO);
assert.equal(planAgain.minY, plan.minY);
assert.equal(planAgain.maxY, plan.maxY);

const nonOverlook = world.tiles.get(0);
if (nonOverlook) {
  const otherHost = nonOverlook.group.children.find(m => m.material === world.landMat)?.geometry.attributes.position.array;
  assert.equal(planHeadlandRuin(nonOverlook, otherHost, roadX), null);
}

// Verify single mesh (zero extra draw calls beyond CoastalCrags) and shadow budget.
const cragMesh = world._crags.tiles.get(-1);
assert(cragMesh, 'Expected CoastalCrags mesh on tile -1');
assert.equal(cragMesh.castShadow, false);
assert.equal(cragMesh.receiveShadow, true);

const ruin = cragMesh.userData.headlandRuin;
assert(ruin, 'Expected headlandRuin metadata on tile -1 crag mesh');
assert.equal(ruin.id, FIRST_OVERLOOK_ZONE.tileId);
assert.equal(ruin.centerZ, -105);
assert.equal(ruin.blocks, 11);
assert.equal(ruin.quads, 55);
assert.equal(ruin.triangles, 110);
assert(ruin.minFootBurial >= 0.40, `Expected foundation buried >= 0.40m, got ${ruin.minFootBurial}`);
assert(ruin.railClearance >= 1.0, `Expected guardrail clearance >= 1.0m, got ${ruin.railClearance}`);

// Verify fixed-world-X ruin box stays clear of rail and every overlook obstacle across curved Z.
const cx = roadX(ruin.centerZ);
for (let i = 0; i <= 10; i++) {
  const z = ruin.centerZ - 2.5 + 5.0 * (i / 10);
  const rx = roadX(z);
  const oMax = cx + ruin.maxO - rx;
  const railInner = overlookRailInnerOffset(z);
  assert(oMax < railInner - 0.9, `Ruin roadward face ${oMax} too close to guardrail ${railInner} at z=${z}`);
  for (const obs of OVERLOOK_OBSTACLES) {
    const zOverlap = z >= obs.minZ && z <= obs.maxZ;
    const oMin = cx + ruin.minO - rx;
    assert(!(zOverlap && oMax >= obs.minO && oMin <= obs.maxO), `Ruin overlaps obstacle ${obs.id}`);
  }
}

// Verify terrain query agrees inside ruin footprint and attributes are finite / in-bounds.
const midGround = headlandGroundAt(tile, host, cx + (ruin.minO + ruin.maxO) * 0.5, ruin.centerZ);
assert(Number.isFinite(midGround) && midGround > -10.1);

const pos = cragMesh.geometry.attributes.position.array;
const norm = cragMesh.geometry.attributes.normal.array;
const uv = cragMesh.geometry.attributes.uv.array;
const embed = cragMesh.geometry.attributes.coastEmbed.array;
assert(pos.length > 0 && norm.length === pos.length);
assert.equal(embed.length, pos.length / 3);
assert(Number.isInteger(ruin.vertexStart) && ruin.vertexStart >= 0, `Expected non-negative ruin.vertexStart, got ${ruin.vertexStart}`);
assert.equal(ruin.vertexCount, ruin.quads * 4, `Expected ${ruin.quads * 4} ruin vertices, got ${ruin.vertexCount}`);
const ruinEnd = ruin.vertexStart + ruin.vertexCount;
assert(ruinEnd <= embed.length, `Ruin vertex range [${ruin.vertexStart}, ${ruinEnd}) exceeds mesh vertex count ${embed.length}`);
for (let i = ruin.vertexStart; i < ruinEnd; i++) {
  assert.equal(embed[i], 1, `Expected ruin vertex ${i} to have coastEmbed=1, got ${embed[i]}`);
  assert(Number.isFinite(pos[i * 3]) && Number.isFinite(pos[i * 3 + 1]) && Number.isFinite(pos[i * 3 + 2]));
  assert(Number.isFinite(norm[i * 3]) && Number.isFinite(norm[i * 3 + 1]) && Number.isFinite(norm[i * 3 + 2]));
  const u = uv[i * 2], v = uv[i * 2 + 1];
  assert(u >= 0.12 - 1e-6 && u <= 0.88 + 1e-6 && v >= 0.12 - 1e-6 && v <= 0.88 + 1e-6, `Ruin UV out of safe interior: ${u},${v}`);
}

// Verify road and pull-off drivability are untouched.
const roadProbe = queryDrivability(roadX(-105), -105);
assert.equal(roadProbe.drivable, true);
assert.equal(roadProbe.surfaceType, 'asphalt');
const pulloffProbe = queryDrivability(roadX(-105) - 12.0, -105);
assert.equal(pulloffProbe.drivable, true);
assert.equal(pulloffProbe.surfaceType, 'pulloff');

world.dispose();
colorTex.dispose();
normalTex.dispose();
bedsTex.dispose();

console.log(JSON.stringify({
  ok: true,
  tileId: ruin.id,
  centerZ: ruin.centerZ,
  minO: ruin.minO,
  maxO: ruin.maxO,
  baseY: ruin.baseY,
  maxY: ruin.maxY,
  minFootBurial: ruin.minFootBurial,
  railClearance: ruin.railClearance,
  blocks: ruin.blocks,
  quads: ruin.quads,
  triangles: ruin.triangles,
  addedDrawCalls: 0,
  addedShadowCasters: 0,
  lowModeUntouched: true,
}, null, 2));
