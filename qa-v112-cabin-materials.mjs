// V112 cabin finish QA against the exact licensed Porsche GLB.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  PORSCHE_PREVIEW_ASSET,
  PORSCHE_CABIN_FINISH,
  loadPorschePreviewAsset,
  buildPorschePreviewInstance,
  disposePorschePreviewInstance,
} from './docs/porsche-preview.js';

const glb = readFileSync(new URL('./docs/assets/cars/' + PORSCHE_PREVIEW_ASSET.file, import.meta.url));
assert.equal(glb.readUInt32LE(0), 0x46546c67, 'GLB magic');
assert.equal(glb.readUInt32LE(4), 2, 'GLB version');
assert.equal(glb.readUInt32LE(8), glb.length, 'GLB size');
assert.equal(glb.readUInt32LE(16), 0x4e4f534a, 'GLB JSON chunk');
const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8'));
const manifest = {assetSHA256: createHash('sha256').update(glb).digest('hex'), materials: json.materials.flatMap((material, index) => {
  if (!material.name?.startsWith('mat_cab_')) return [];
  const nodes = json.nodes.filter(node => node.mesh !== undefined && json.meshes[node.mesh].primitives.some(primitive => primitive.material === index)).map(node => node.name);
  return [{material, nodes}];
})};
assert.equal(manifest.assetSHA256, PORSCHE_PREVIEW_ASSET.hash, 'manifest must describe the exact asset');
assert.equal(manifest.materials.length, 23);

// Allowlist provenance: every name and node list matches the manifest exactly.
for (const [name, entry] of Object.entries(PORSCHE_CABIN_FINISH)) {
  const found = manifest.materials.find(m => m.material.name === name);
  assert.ok(found, 'not in manifest: ' + name);
  assert.deepEqual([...entry.nodes].sort(), [...found.nodes].sort(), name);
}
for (const name of ['mat_cab_gauge_cover', 'mat_cab_screen_cover', 'mat_cab_inner_mirror_glass']) {
  assert.ok(!Object.hasOwn(PORSCHE_CABIN_FINISH, name), name + ' must not be refined');
}

const actualFetch = globalThis.fetch;
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
globalThis.fetch = async input => {
  const url = new URL(typeof input === 'string' ? input : input?.url || input?.href);
  if (url.protocol === 'blob:') return actualFetch(input);
  assert.equal(url.protocol, 'file:', 'unexpected network request');
  return new Response(readFileSync(fileURLToPath(url)), { status: 200 });
};

const asset = await loadPorschePreviewAsset();

const snapshot = m => ({
  color: m.color.getHex(), map: m.map, normalMap: m.normalMap,
  roughnessMap: m.roughnessMap, metalnessMap: m.metalnessMap,
  roughness: m.roughness, metalness: m.metalness,
  transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite, side: m.side,
});
const meshKey = n => (n.userData?.name || n.name) + ':' + n.material?.name;
const sourceByNode = new Map();
asset.scene.traverse(n => {
  if (n.isMesh) sourceByNode.set(meshKey(n), { material: n.material, before: snapshot(n.material), geometry: n.geometry });
});

const detail = buildPorschePreviewInstance(new (await import('./docs/vendor/three.module.js')).Group(), asset);
const builtByNode = new Map();
detail.root.traverse(n => { if (n.isMesh) builtByNode.set(meshKey(n), n); });

let refined = 0;
for (const { material: { name }, nodes } of manifest.materials) {
  for (const nodeName of nodes) {
    const source = sourceByNode.get(nodeName + ':' + name);
    const built = builtByNode.get(nodeName + ':' + name);
    assert.ok(source && built, 'node missing: ' + nodeName);
    assert.equal(source.material.name, name, nodeName);
    assert.equal(built.material.name, name, nodeName);
    assert.notEqual(built.material, source.material, 'instance must own a clone: ' + nodeName);
    assert.equal(built.geometry, source.geometry, 'geometry must stay shared: ' + nodeName);
    for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) {
      assert.equal(built.material[key], source.before[key], nodeName + ' ' + key);
    }
    assert.equal(built.material.color.getHex(), source.before.color, nodeName + ' colour');
    for (const key of ['transparent', 'opacity', 'depthWrite', 'side']) {
      assert.equal(built.material[key], source.before[key], nodeName + ' ' + key);
    }
    const entry = PORSCHE_CABIN_FINISH[name];
    if (entry) {
      assert.equal(built.material.roughness, entry.values.roughness, nodeName);
      assert.equal(built.material.metalness, entry.values.metalness, nodeName);
      if (name === 'mat_cab_carbon') {
        assert.equal(built.material.clearcoatRoughness, entry.values.clearcoatRoughness);
      }
      refined++;
    }
  }
}
assert.equal(refined, 13, 'expected 13 refined cabin nodes');

// Shared source materials are never mutated.
for (const [nodeName, { material, before }] of sourceByNode) {
  assert.deepEqual(snapshot(material), before, 'source mutated: ' + nodeName);
}

disposePorschePreviewInstance(detail);
console.log('PASS V112 cabin finish: 8 materials, 13 nodes; maps, colours, transparency, geometry and source materials unchanged');
