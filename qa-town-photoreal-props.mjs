// Focused deterministic QA for V89 photoreal town furniture & planters integration
// (genuine CC0 Poly Haven potted_plant_01 + outdoor_table_chair_set_01).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {
  TOWN_PROP_SPECS,
  TOWN_PROP_SCALE_RANGES,
  MAX_PLANT_INSTANCES,
  MAX_CAFE_INSTANCES,
  MAX_EXTRA_TOWN_TRIANGLES,
  validTownPropGLB,
  validTownPlantGLB,
  validTownCafeGLB,
  reorderTownPropIndices,
  prepareTownPropInstanced,
  TownPhotorealProps
} from './docs/town-photoreal-props.js';
import { isTownChunk } from './docs/coastal-town.js';

function toArrayBuffer(buf) {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

function buildTestGLB(jsonObj, targetBytes, { magic = 0x46546c67, version = 2, binMagic = 0x004e4942 } = {}) {
  const enc = new TextEncoder();
  const rawJson = enc.encode(JSON.stringify(jsonObj));
  const paddedJsonLen = Math.ceil(rawJson.length / 4) * 4;
  const binLen = targetBytes - 20 - paddedJsonLen - 8;
  assert.ok(binLen > 0 && binLen % 4 === 0, 'test GLB size must leave aligned BIN chunk');
  const ab = new ArrayBuffer(targetBytes);
  const dv = new DataView(ab);
  dv.setUint32(0, magic, true);
  dv.setUint32(4, version, true);
  dv.setUint32(8, targetBytes, true);
  dv.setUint32(12, paddedJsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  const u8 = new Uint8Array(ab);
  u8.set(rawJson, 20);
  for (let i = rawJson.length; i < paddedJsonLen; i++) u8[20 + i] = 0x20;
  const binOffset = 20 + paddedJsonLen;
  dv.setUint32(binOffset, binLen, true);
  dv.setUint32(binOffset + 4, binMagic, true);
  return ab;
}

function cloneGLBJson(ab) {
  const dv = new DataView(ab);
  const jsonLen = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 20, jsonLen)));
}

// 1. Validate actual local CC0 GLB assets and receipt specs.
const plantBuf = readFileSync(new URL('./docs/assets/environment/town-potted-plant.glb', import.meta.url));
const cafeBuf = readFileSync(new URL('./docs/assets/environment/town-outdoor-table-chairs.glb', import.meta.url));
const plantAB = toArrayBuffer(plantBuf);
const cafeAB = toArrayBuffer(cafeBuf);

assert.equal(plantAB.byteLength, TOWN_PROP_SPECS.plant.bytes);
assert.equal(cafeAB.byteLength, TOWN_PROP_SPECS.cafe.bytes);
assert.equal(validTownPlantGLB(plantAB), true, 'valid plant GLB must pass');
assert.equal(validTownCafeGLB(cafeAB), true, 'valid cafe GLB must pass');
assert.equal(validTownCafeGLB(plantAB), false, 'plant GLB must not pass cafe validator');
assert.equal(validTownPlantGLB(cafeAB), false, 'cafe GLB must not pass plant validator');

// Corrupt/invalid GLB checks.
assert.equal(validTownPlantGLB(null), false);
assert.equal(validTownPlantGLB(plantAB.slice(0, plantAB.byteLength - 4)), false, 'truncated GLB rejected');
assert.equal(validTownPlantGLB(new ArrayBuffer(plantAB.byteLength + 4)), false, 'oversized GLB rejected');

const plantJson = cloneGLBJson(plantAB);
assert.equal(validTownPlantGLB(buildTestGLB(plantJson, TOWN_PROP_SPECS.plant.bytes)), true, 're-packed valid JSON passes');
assert.equal(validTownPlantGLB(buildTestGLB(plantJson, TOWN_PROP_SPECS.plant.bytes, { magic: 0x12345678 })), false, 'bad magic rejected');
assert.equal(validTownPlantGLB(buildTestGLB(plantJson, TOWN_PROP_SPECS.plant.bytes, { version: 1 })), false, 'bad version rejected');
assert.equal(validTownPlantGLB(buildTestGLB(plantJson, TOWN_PROP_SPECS.plant.bytes, { binMagic: 0xdeadbeef })), false, 'bad BIN magic rejected');

const badExtBuf = structuredClone(plantJson);
badExtBuf.buffers[0].uri = 'external.bin';
assert.equal(validTownPlantGLB(buildTestGLB(badExtBuf, TOWN_PROP_SPECS.plant.bytes)), false, 'external buffer URI rejected');

const badExtImg = structuredClone(plantJson);
badExtImg.images[0].uri = 'https://example.com/tex.jpg';
assert.equal(validTownPlantGLB(buildTestGLB(badExtImg, TOWN_PROP_SPECS.plant.bytes)), false, 'external image URI rejected');

const badAnim = structuredClone(plantJson);
badAnim.animations = [{ channels: [], samplers: [] }];
assert.equal(validTownPlantGLB(buildTestGLB(badAnim, TOWN_PROP_SPECS.plant.bytes)), false, 'animations rejected');

const badSkin = structuredClone(plantJson);
badSkin.skins = [{ joints: [0] }];
assert.equal(validTownPlantGLB(buildTestGLB(badSkin, TOWN_PROP_SPECS.plant.bytes)), false, 'skins rejected');

const badTris = structuredClone(plantJson);
badTris.accessors[badTris.meshes[0].primitives[0].indices].count += 3;
assert.equal(validTownPlantGLB(buildTestGLB(badTris, TOWN_PROP_SPECS.plant.bytes)), false, 'wrong triangle count rejected');

const badAlpha = structuredClone(plantJson);
for (const m of badAlpha.materials) m.alphaMode = 'OPAQUE';
assert.equal(validTownPlantGLB(buildTestGLB(badAlpha, TOWN_PROP_SPECS.plant.bytes)), false, 'plant missing MASK alpha rejected');

const badExtReq = structuredClone(plantJson);
badExtReq.extensionsRequired = ['KHR_draco_mesh_compression'];
assert.equal(validTownPlantGLB(buildTestGLB(badExtReq, TOWN_PROP_SPECS.plant.bytes)), false, 'unsupported required extension rejected');

const badCorruptJson = plantAB.slice(0);
new Uint8Array(badCorruptJson)[20] = 0x7b;
new Uint8Array(badCorruptJson)[21] = 0x00;
assert.equal(validTownPlantGLB(badCorruptJson), false, 'corrupt JSON rejected');

// Ensure receipt triangle budget holds.
const maxExtraTris = MAX_PLANT_INSTANCES * TOWN_PROP_SPECS.plant.triangles +
  MAX_CAFE_INSTANCES * TOWN_PROP_SPECS.cafe.triangles;
assert.ok(maxExtraTris <= MAX_EXTRA_TOWN_TRIANGLES, `max extra tris ${maxExtraTris} must be <= ${MAX_EXTRA_TOWN_TRIANGLES}`);

// 2. Unit tests for reorderTownPropIndices.
const sampleIndices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const reord = reorderTownPropIndices(sampleIndices, [{ start: 3, count: 3 }, { start: 9, count: 3 }], 0);
assert.deepEqual(reord.indices, [0, 1, 2, 6, 7, 8, 12, 13, 14, 3, 4, 5, 9, 10, 11]);
assert.equal(reord.commonCount, 9);
assert.equal(reord.fallbackCount, 6);
assert.equal(reord.fullCount, 15);
assert.equal(reord.totalCount, 15);

const reordWithPad = reorderTownPropIndices(sampleIndices, [{ start: 3, count: 3 }], 3);
assert.deepEqual(reordWithPad.indices, [0, 1, 2, 6, 7, 8, 9, 10, 11, 3, 4, 5, 12, 13, 14]);
assert.equal(reordWithPad.commonCount, 9);
assert.equal(reordWithPad.fallbackCount, 3);
assert.equal(reordWithPad.fullCount, 12);
assert.equal(reordWithPad.totalCount, 15);

assert.throws(() => reorderTownPropIndices(sampleIndices, [{ start: 3, count: 6 }, { start: 6, count: 3 }]), 'overlapping rejected');
assert.throws(() => reorderTownPropIndices(sampleIndices, [{ start: 1, count: 3 }]), 'unaligned start rejected');
assert.throws(() => reorderTownPropIndices(sampleIndices, [{ start: 3, count: 12 }], 3), 'range overflowing into pad rejected');

// 3. Real town chunk build & placement checks via world.js.
const worldUrl = new URL('./docs/world.js', import.meta.url);
const src = readFileSync(worldUrl, 'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + new URL(p, worldUrl).href + b)
  .replaceAll('import.meta.url', JSON.stringify(worldUrl.href));
const wm = await import('data:text/javascript;base64,' + Buffer.from(
  src + '\nexport {makeTile};'
).toString('base64'));

const mats = ['foamMat', 'landMat', 'landMatLow', 'roadMat', 'propMat', 'propMatHigh', 'signMat', 'signMatHigh'];
const makeHost = q => ({
  quality: q,
  _cottage: { variant: 'sculta' },
  ...Object.fromEntries(mats.map(k => [k, new T.MeshLambertMaterial()]))
});

const wHigh = makeHost('high');
const wLow = makeHost('low');
let totalPlants = 0;
let totalCafes = 0;
const builtHigh = {};

for (const id of [-22, -21, -20]) {
  assert.equal(isTownChunk(id), true);
  const tHi = wm.makeTile(wHigh, id);
  const tLo = wm.makeTile(wLow, id);
  builtHigh[id] = tHi;

  // Low quality must have zero townProps and unchanged geometry.
  assert.equal(tLo.townProps, undefined, `Low chunk ${id} must not attach townProps`);
  assert.equal(tLo.townPropCandidate, undefined);

  // High quality must produce bounded townProps.
  const tp = tHi.townProps;
  assert.ok(tp && tp.geometry, `High chunk ${id} must record townProps`);
  assert.ok(tp.fallbackCount > 0 && tp.fallbackCount % 3 === 0);
  assert.ok(tp.commonCount > 0 && tp.commonCount % 3 === 0);
  assert.equal(tp.fullCount, tp.commonCount + tp.fallbackCount);
  assert.equal(tp.totalCount, tp.geometry.index.count);

  if (id === -21) {
    assert.ok(tHi.cottage, 'chunk -21 retains cottage metadata');
    assert.equal(tp.padCount, tHi.cottage.padCount);
    assert.equal(tp.fullCount, tHi.cottage.fallbackCount + tHi.cottage.commonCount);
  } else {
    assert.equal(tp.padCount, 0);
    assert.equal(tp.fullCount, tp.totalCount);
    assert.equal(tp.geometry.drawRange.start, 0);
    assert.equal(tp.geometry.drawRange.count, tp.fullCount);
  }

  // Every triangle removed by the actual retained builder index ranges must be a selected prop,
  // never terrain, cottage, building, umbrella or other street furniture.
  const positions=tp.geometry.attributes.position, indices=tp.geometry.index;
  const seenPlacements=new Set();
  for(let i=tp.commonCount;i<tp.fullCount;i++){
    const k=indices.getX(i),x=positions.getX(k),y=positions.getY(k),z=positions.getZ(k);
    const match=tp.placements.find(pl=>{
      const dx=x-pl.x,dz=z-pl.z,dy=y-pl.y;
      if(dy < -.01 || dy > 1.02)return false;
      if(pl.kind==='plant')return Math.hypot(dx,dz)<=.52;
      const c=Math.cos(pl.angle),q=Math.sin(pl.angle),u=dx*c-dz*q,v=dx*q+dz*c;
      return Math.abs(u)<=.43 && Math.abs(v)<=.92;
    });
    assert.ok(match, `chunk ${id} unexpected removed vertex ${x},${y},${z}`);
    seenPlacements.add(match);
  }
  assert.equal(seenPlacements.size,tp.placements.length,`chunk ${id} all selected fallbacks covered`);

  const plants = tp.placements.filter(p => p.kind === 'plant');
  const cafes = tp.placements.filter(p => p.kind === 'cafe');
  assert.ok(plants.length <= 2, `chunk ${id} max 2 plants, got ${plants.length}`);
  assert.ok(cafes.length <= 2, `chunk ${id} max 2 cafes, got ${cafes.length}`);
  totalPlants += plants.length;
  totalCafes += cafes.length;

  if (id === -20) {
    const branchPlants = plants.filter(p => p.source === 'branch');
    const lifePlants = plants.filter(p => p.source === 'life');
    assert.ok(branchPlants.length <= 1 && lifePlants.length <= 2);
    if (tHi.coastalTown.branchFurniture.some(f => f.kind === 'planter')) {
      assert.equal(branchPlants.length, 1, 'chunk -20 prioritizes 1 branch planter');
    }
  }

  for (const p of plants) {
    assert.ok([p.x, p.y, p.z, p.angle, p.scale].every(Number.isFinite));
    assert.ok(p.scale >= TOWN_PROP_SCALE_RANGES.plant[0] && p.scale <= TOWN_PROP_SCALE_RANGES.plant[1]);
  }
  for (const c of cafes) {
    assert.ok([c.x, c.y, c.z, c.angle, c.scale].every(Number.isFinite));
    assert.ok(c.scale >= TOWN_PROP_SCALE_RANGES.cafe[0] && c.scale <= TOWN_PROP_SCALE_RANGES.cafe[1]);
    const scaledX = 0.7760 * c.scale;
    const scaledZ = 1.8310 * c.scale;
    assert.ok(scaledX <= 0.96 && scaledZ <= 1.82, `cafe footprint ${scaledX}x${scaledZ} <= 0.96x1.82`);
    assert.ok(0.5 * Math.hypot(scaledX, scaledZ) <= 1.06, 'cafe radius fits inside existing radius');
  }

  tLo.group.traverse(o => o.geometry?.dispose());
}

assert.ok(totalPlants <= MAX_PLANT_INSTANCES, `total plants ${totalPlants} <= ${MAX_PLANT_INSTANCES}`);
assert.ok(totalCafes <= MAX_CAFE_INSTANCES, `total cafes ${totalCafes} <= ${MAX_CAFE_INSTANCES}`);

// 4. Synthetic scenes matching exact GLB specs for lifecycle & drawGroup tests.
function makeTriGeometry(triCount, minX, maxX, minY, maxY, minZ, maxZ) {
  const pos = new Float32Array([
    minX, minY, minZ,
    maxX, minY, minZ,
    minX, maxY, maxZ,
    maxX, maxY, maxZ
  ]);
  const nrm = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
  const uv = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  const idx = new Uint16Array(triCount * 3);
  for (let i = 0; i < triCount; i++) {
    idx[i * 3] = 0;
    idx[i * 3 + 1] = 1;
    idx[i * 3 + 2] = (i % 2 === 0) ? 2 : 3;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.BufferAttribute(nrm, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setIndex(new T.BufferAttribute(idx, 1));
  return g;
}

function makeFakePlantScene(track = null) {
  const root = new T.Group();
  const leafTex = new T.Texture();
  leafTex.image = { close: () => { if (track) track.closedImages++; } };
  const potMat = new T.MeshStandardMaterial({ name: 'potted_plant_01_pot' });
  const leafMat = new T.MeshStandardMaterial({ name: 'potted_plant_01_leaves', alphaTest: 0.5, map: leafTex });
  const specs = [
    ['stem', 349, potMat, -0.05, 0.05, 0.0, 0.6, -0.05, 0.05],
    ['pebbles', 506, potMat, -0.2, 0.2, 0.3, 0.35, -0.2, 0.2],
    ['pot', 500, potMat, -0.2937, 0.2937, 0.0, 0.4, -0.3168, 0.3168],
    ['leaves', 2800, leafMat, -0.29, 0.29, 0.4, 1.3502, -0.31, 0.31]
  ];
  for (const [name, tris, mat, x0, x1, y0, y1, z0, z1] of specs) {
    const m = new T.Mesh(makeTriGeometry(tris, x0, x1, y0, y1, z0, z1), mat);
    m.name = name;
    root.add(m);
  }
  return root;
}

function makeFakeCafeScene(track = null) {
  const root = new T.Group();
  const tex = new T.Texture();
  tex.image = { close: () => { if (track) track.closedImages++; } };
  const chairMat = new T.MeshStandardMaterial({ name: 'outdoor_table_chair_set_01_chair', map: tex });
  const tableMat = new T.MeshStandardMaterial({ name: 'outdoor_table_chair_set_01_table' });
  const specs = [
    ['chair_01', 1800, chairMat, -0.35, 0.35, 0.0, 0.8586, -0.9155, -0.3],
    ['table', 1300, tableMat, -0.3880, 0.3880, 0.0, 0.75, -0.38, 0.38],
    ['chair_02', 1800, chairMat, -0.35, 0.35, 0.0, 0.8586, 0.3, 0.9155]
  ];
  for (const [name, tris, mat, x0, x1, y0, y1, z0, z1] of specs) {
    const m = new T.Mesh(makeTriGeometry(tris, x0, x1, y0, y1, z0, z1), mat);
    m.name = name;
    root.add(m);
  }
  return root;
}

// Verify prepareTownPropInstanced validates and merges into 2 draw groups per model.
const pParts = prepareTownPropInstanced(makeFakePlantScene(), TOWN_PROP_SPECS.plant);
assert.equal(pParts.length, 2, 'plant merges 4 meshes into 2 material InstancedMeshes');
const leafPart = pParts.find(p => /leaves/i.test(p.material.name));
assert.ok(leafPart && leafPart.material.alphaTest >= 0.43 && leafPart.material.transparent === false && leafPart.material.depthWrite === true);
for (const p of pParts) { p.geometry.dispose(); p.material.dispose(); p.dispose(); }

const cParts = prepareTownPropInstanced(makeFakeCafeScene(), TOWN_PROP_SPECS.cafe);
assert.equal(cParts.length, 2, 'cafe merges 3 meshes into 2 material InstancedMeshes');
for (const p of cParts) { p.geometry.dispose(); p.material.dispose(); p.dispose(); }

// Lifecycle test: far -> preload -> attach -> idempotent sync -> cottage -21 guard -> evict -> dispose.
{
  const fetches = [];
  const track = { closedImages: 0 };
  const fakeWorld = {
    quality: 'high',
    root: new T.Group(),
    _cottage: { active: null },
    tiles: new Map([[-20, builtHigh[-20]], [-21, builtHigh[-21]], [-22, builtHigh[-22]]])
  };
  const props = new TownPhotorealProps(fakeWorld, {
    browser: true,
    fetcher: async (url, opts) => {
      fetches.push({ url, mode: opts.mode, credentials: opts.credentials });
      const isPlant = url.includes('town-potted-plant.glb');
      const ab = isPlant ? plantAB : cafeAB;
      return {
        ok: true,
        headers: { get: () => String(ab.byteLength) },
        arrayBuffer: async () => ab
      };
    },
    loader: () => ({
      parse: (ab, _path, onLoad) => {
        onLoad({ scene: ab.byteLength === plantAB.byteLength ? makeFakePlantScene(track) : makeFakeCafeScene(track) });
      }
    })
  });

  // Far from town: zero fetches.
  props.sync(0);
  assert.equal(fetches.length, 0, 'no fetch far from town');

  // Near town: fetches both atomically once.
  props.sync(-3700);
  props.sync(-3705); // duplicate sync must not double-fetch
  assert.equal(fetches.length, 2, 'exactly 2 fetches (plant + cafe)');
  assert.ok(fetches.every(f => f.mode === 'same-origin' && f.credentials === 'same-origin'));
  await new Promise(r => setTimeout(r, 20));

  assert.equal(props.attached, true);
  assert.equal(props.drawGroupCount, 4, 'max 4 draw groups total');
  assert.equal(builtHigh[-20].townProps.geometry.drawRange.count, builtHigh[-20].townProps.commonCount);
  assert.equal(builtHigh[-22].townProps.geometry.drawRange.count, builtHigh[-22].townProps.commonCount);

  const verBefore = props.plantParts[0].instanceMatrix.version;
  props.sync(-3706); // unchanged tile signature -> zero redundant matrix writes
  assert.equal(props.plantParts[0].instanceMatrix.version, verBefore, 'no redundant per-frame matrix updates');

  // Cottage -21 coexistence: when cottage hero owns -21's drawRange, townProps restores/skips -21.
  fakeWorld._cottage.active = builtHigh[-21].cottage;
  builtHigh[-21].cottage.geometry.setDrawRange(builtHigh[-21].cottage.fallbackCount, builtHigh[-21].cottage.commonCount + builtHigh[-21].cottage.padCount);
  const cRangeStart = builtHigh[-21].cottage.geometry.drawRange.start;
  const cRangeCount = builtHigh[-21].cottage.geometry.drawRange.count;
  props.sync(-3920);
  assert.equal(builtHigh[-21].cottage.geometry.drawRange.start, cRangeStart);
  assert.equal(builtHigh[-21].cottage.geometry.drawRange.count, cRangeCount);
  fakeWorld._cottage.active = null;

  // Evict chunk -20 restores its full drawRange.
  props.beforeEvict(builtHigh[-20]);
  assert.equal(builtHigh[-20].townProps.geometry.drawRange.count, builtHigh[-20].townProps.fullCount);

  // Dispose releases all resources and restores remaining active tiles.
  props.dispose();
  assert.equal(props.attached, false);
  assert.equal(props.drawGroupCount, 0);
  assert.equal(fakeWorld.root.children.length, 0);
  assert.ok(track.closedImages >= 2, 'embedded texture images closed on dispose');
  assert.equal(builtHigh[-22].townProps.geometry.drawRange.count, builtHigh[-22].townProps.fullCount);
}

// Late failure test: atomic fallback if one model fails.
{
  const fakeWorld = {
    quality: 'high',
    root: new T.Group(),
    _cottage: { active: null },
    tiles: new Map([[-20, builtHigh[-20]]])
  };
  const props = new TownPhotorealProps(fakeWorld, {
    browser: true,
    fetcher: async url => {
      if (url.includes('town-outdoor-table-chairs.glb')) return { ok: false, headers: { get: () => '0' } };
      return { ok: true, headers: { get: () => String(plantAB.byteLength) }, arrayBuffer: async () => plantAB };
    },
    loader: () => ({ parse: (_ab, _p, onLoad) => onLoad({ scene: makeFakePlantScene() }) })
  });
  props.sync(-3700);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(props.attached, false, 'partial load must not attach');
  assert.equal(props.failed, true);
  assert.equal(builtHigh[-20].townProps.geometry.drawRange.count, builtHigh[-20].townProps.fullCount);
  props.dispose();
}

// Late Low quality switch during in-flight fetch aborts and ignores stale callback.
{
  let resolvePlant;
  let aborted = false;
  const fakeWorld = {
    quality: 'high',
    root: new T.Group(),
    _cottage: { active: null },
    tiles: new Map([[-20, builtHigh[-20]]])
  };
  const props = new TownPhotorealProps(fakeWorld, {
    browser: true,
    fetcher: (url, opts) => new Promise(resolve => {
      opts.signal.addEventListener('abort', () => { aborted = true; });
      if (url.includes('town-potted-plant.glb')) resolvePlant = () => resolve({ ok: true, headers: { get: () => String(plantAB.byteLength) }, arrayBuffer: async () => plantAB });
      else resolve({ ok: true, headers: { get: () => String(cafeAB.byteLength) }, arrayBuffer: async () => cafeAB });
    }),
    loader: () => ({ parse: (ab, _p, onLoad) => onLoad({ scene: ab.byteLength === plantAB.byteLength ? makeFakePlantScene() : makeFakeCafeScene() }) })
  });
  props.sync(-3700);
  fakeWorld.quality = 'low';
  props.sync(-3700);
  assert.equal(aborted, true, 'in-flight fetch aborted on switch to low');
  if (resolvePlant) resolvePlant();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(props.attached, false, 'stale callback ignored after switch to low');
  assert.equal(builtHigh[-20].townProps.geometry.drawRange.count, builtHigh[-20].townProps.fullCount);
  props.dispose();
}

// Parse failure after a successful sibling must clean up the actual successful scene.
{
  let disposed=0;
  const plant=makeFakePlantScene();plant.traverse(o=>{if(o.geometry)o.geometry.addEventListener('dispose',()=>disposed++);});
  const fakeWorld={quality:'high',root:new T.Group(),_cottage:{active:null},tiles:new Map([[-20,builtHigh[-20]]])};
  const props=new TownPhotorealProps(fakeWorld,{browser:true,fetcher:async url=>({ok:true,headers:{get:()=>null},arrayBuffer:async()=>url.includes('potted-plant')?plantAB:cafeAB}),loader:()=>({parse:(ab,_p,ok,fail)=>ab.byteLength===plantAB.byteLength?ok({scene:plant}):fail(new Error('synthetic parse failure'))})});
  await props.request();assert.equal(props.attached,false);assert.equal(props.failed,true);assert.ok(disposed>0,'successful sibling disposed after parse failure');props.dispose();
}

// Low quality never fetches or attaches.
{
  let fetchCount = 0;
  const fakeWorld = { quality: 'low', root: new T.Group(), tiles: new Map() };
  const props = new TownPhotorealProps(fakeWorld, {
    browser: true,
    fetcher: async () => { fetchCount++; throw new Error('must not fetch on low'); }
  });
  props.sync(-3700);
  assert.equal(fetchCount, 0);
  assert.equal(props.attached, false);
  props.dispose();
}

// Capacity guard: never hide fallback props when capacity would be exceeded.
{
  const makeCapTile = (id, count) => {
    const g = new T.BufferGeometry();
    g.setIndex(new T.BufferAttribute(new Uint16Array(6), 1));
    g.setDrawRange(0, 6);
    return {
      townProps: {
        id,
        geometry: g,
        commonCount: 3,
        fullCount: 6,
        placements: Array.from({ length: count }, (_, i) => ({ kind: 'plant', x: i, y: 0, z: id * 192, angle: 0, scale: 0.72 }))
      }
    };
  };
  const t1 = makeCapTile(-20, 4);
  const t2 = makeCapTile(-21, 4);
  const fakeWorld = {
    quality: 'high',
    root: new T.Group(),
    _cottage: { active: null },
    tiles: new Map([[-20, t1], [-21, t2]])
  };
  const props = new TownPhotorealProps(fakeWorld, { browser: false });
  assert.equal(props.attachBoth(makeFakePlantScene(), makeFakeCafeScene()), true);
  props.sync(-3800);
  assert.equal(t1.townProps.geometry.drawRange.count, 3, 'first tile fits within cap 6');
  assert.equal(t2.townProps.geometry.drawRange.count, 6, 'overflowing tile retains full fallback');
  props.dispose();
  t1.townProps.geometry.dispose();
  t2.townProps.geometry.dispose();
}

for (const id of [-22, -21, -20]) builtHigh[id].group.traverse(o => o.geometry?.dispose());
for (const k of mats) { wHigh[k].dispose(); wLow[k].dispose(); }

console.log(JSON.stringify({
  ok: true,
  totalPlants,
  totalCafes,
  maxExtraTriangles: maxExtraTris,
  drawGroups: 4
}));
