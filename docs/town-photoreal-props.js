/* Genuine CC0 Poly Haven town furniture & planters (potted_plant_01 + outdoor_table_chair_set_01).
   Atomic lazy load near coastal town chunks [-20, -21, -22], High quality only.
   Same-origin static local GLBs, strict header/schema/bounds validation, merged by
   shared material into at most 4 InstancedMesh draw groups. Full procedural fallback
   remains intact on Low, distance, failure, capacity limit, or eviction. */
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { mergeGeometries } from './vendor/utils/BufferGeometryUtils.js';

export const TOWN_PROP_PRELOAD = 650;
export const TOWN_PROP_ENTER = 520;
export const TOWN_PROP_LEAVE = 600;
export const MAX_PLANT_INSTANCES = 6;
export const MAX_CAFE_INSTANCES = 6;
export const MAX_EXTRA_TOWN_TRIANGLES = 55000;

export const TOWN_PROP_SPECS = Object.freeze({
  plant: Object.freeze({
    key: 'plant',
    file: 'town-potted-plant.glb',
    url: new URL('./assets/environment/town-potted-plant.glb', import.meta.url),
    bytes: 630396,
    meshes: 4,
    materials: 2,
    images: 6,
    triangles: 4155,
    maxInstances: MAX_PLANT_INSTANCES,
    requireMaskAlpha: true,
    bounds: Object.freeze({
      minX: -0.34, maxX: 0.34,
      minY: -0.04, maxY: 1.42,
      minZ: -0.36, maxZ: 0.36,
      sizeX: Object.freeze([0.54, 0.64]),
      sizeY: Object.freeze([1.28, 1.42]),
      sizeZ: Object.freeze([0.58, 0.69])
    })
  }),
  cafe: Object.freeze({
    key: 'cafe',
    file: 'town-outdoor-table-chairs.glb',
    url: new URL('./assets/environment/town-outdoor-table-chairs.glb', import.meta.url),
    bytes: 675832,
    meshes: 3,
    materials: 2,
    images: 6,
    triangles: 4900,
    maxInstances: MAX_CAFE_INSTANCES,
    requireMaskAlpha: false,
    bounds: Object.freeze({
      minX: -0.44, maxX: 0.44,
      minY: -0.04, maxY: 0.92,
      minZ: -0.98, maxZ: 0.98,
      sizeX: Object.freeze([0.72, 0.84]),
      sizeY: Object.freeze([0.80, 0.92]),
      sizeZ: Object.freeze([1.76, 1.90])
    })
  })
});

export const TOWN_PROP_SCALE_RANGES = Object.freeze({
  plant: Object.freeze([0.70, 0.74]),
  cafe: Object.freeze([0.90, 0.95])
});

export function validTownPropGLB(ab, spec) {
  if (!spec || !(ab instanceof ArrayBuffer) || ab.byteLength !== spec.bytes) return false;
  if (ab.byteLength < 32) return false;
  const d = new DataView(ab);
  if (d.getUint32(0, true) !== 0x46546c67) return false; // 'glTF'
  if (d.getUint32(4, true) !== 2) return false;
  if (d.getUint32(8, true) !== ab.byteLength) return false;

  const jsonLen = d.getUint32(12, true);
  if (jsonLen < 2 || jsonLen % 4 !== 0 || 20 + jsonLen + 8 > ab.byteLength) return false;
  if (d.getUint32(16, true) !== 0x4e4f534a) return false; // 'JSON'

  const binOffset = 20 + jsonLen;
  const binLen = d.getUint32(binOffset, true);
  if (binLen <= 0 || binLen % 4 !== 0 || binOffset + 8 + binLen > ab.byteLength) return false;
  if (d.getUint32(binOffset + 4, true) !== 0x004e4942) return false; // 'BIN\0'

  let j;
  try {
    j = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 20, jsonLen)));
  } catch {
    return false;
  }
  if (!j || j.asset?.version !== '2.0') return false;
  if (j.animations?.length || j.skins?.length) return false;
  if (j.extensionsRequired?.some(x => x !== 'KHR_mesh_quantization')) return false;
  if (j.meshes?.length !== spec.meshes) return false;
  if (j.materials?.length !== spec.materials) return false;
  if (j.images?.length !== spec.images) return false;
  if (j.buffers?.length !== 1 || j.buffers[0]?.uri != null) return false;
  if (!Number.isInteger(j.buffers[0].byteLength) || j.buffers[0].byteLength <= 0 || j.buffers[0].byteLength > binLen) return false;
  if (!Array.isArray(j.bufferViews) || !j.bufferViews.length) return false;
  if (j.images.some(img => !img || img.uri != null || !Number.isInteger(img.bufferView) || img.bufferView < 0 || img.bufferView >= j.bufferViews.length)) {
    return false;
  }
  if (spec.requireMaskAlpha && !j.materials.some(m => m?.alphaMode === 'MASK')) return false;

  let tris = 0;
  for (const m of j.meshes) {
    if (!Array.isArray(m?.primitives) || !m.primitives.length) return false;
    for (const p of m.primitives) {
      if (p.mode != null && p.mode !== 4) return false;
      if (p.targets?.length) return false;
      if (!Number.isInteger(p.material) || p.material < 0 || p.material >= spec.materials) return false;
      const idxAcc = j.accessors?.[p.indices];
      const c = idxAcc?.count;
      if (!Number.isInteger(c) || c <= 0 || c % 3 !== 0) return false;
      tris += c / 3;
    }
  }
  return tris === spec.triangles;
}

export function validTownPlantGLB(ab) {
  return validTownPropGLB(ab, TOWN_PROP_SPECS.plant);
}

export function validTownCafeGLB(ab) {
  return validTownPropGLB(ab, TOWN_PROP_SPECS.cafe);
}

/**
 * Reorder selected fallback index ranges into a contiguous tail.
 * If padCount > 0 (e.g. chunk -21 cottage footing pad), the tail sits immediately
 * before the pad so the pad remains untouched at the very end of the buffer.
 * Preserves every index and all nonselected triangles in their original order.
 */
export function reorderTownPropIndices(indices, ranges, padCount = 0) {
  if (!Array.isArray(ranges) || !ranges.length) return null;
  const total = indices.length;
  if (total % 3 !== 0 || !Number.isInteger(padCount) || padCount < 0 || padCount % 3 !== 0 || padCount > total) {
    throw new Error('Invalid town prop index buffer');
  }
  const limit = total - padCount;
  const sorted = ranges
    .map(r => ({ start: r.start, count: r.count }))
    .sort((a, b) => a.start - b.start);
  let prevEnd = 0;
  for (const r of sorted) {
    if (!Number.isInteger(r.start) || !Number.isInteger(r.count) ||
        r.start < prevEnd || r.count <= 0 || r.start + r.count > limit ||
        r.start % 3 !== 0 || r.count % 3 !== 0) {
      throw new Error('Invalid town prop fallback range');
    }
    prevEnd = r.start + r.count;
  }
  const common = [];
  const fallback = [];
  let cursor = 0;
  for (const r of sorted) {
    for (let i = cursor; i < r.start; i++) common.push(indices[i]);
    for (let i = r.start; i < r.start + r.count; i++) fallback.push(indices[i]);
    cursor = r.start + r.count;
  }
  for (let i = cursor; i < limit; i++) common.push(indices[i]);
  const pad = padCount > 0 ? indices.slice(limit) : [];
  const reordered = common.concat(fallback, pad);
  return {
    indices: reordered,
    commonCount: common.length,
    fallbackCount: fallback.length,
    fullCount: common.length + fallback.length,
    totalCount: reordered.length
  };
}

function toFloatAttr(attr) {
  const arr = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) {
    for (let k = 0; k < attr.itemSize; k++) arr[i * attr.itemSize + k] = attr.getComponent(i, k);
  }
  return new THREE.BufferAttribute(arr, attr.itemSize);
}

function disposeObjects(objects) {
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();
  const imgs = new Set();
  for (const root of Array.isArray(objects) ? objects : [objects]) {
    root?.traverse?.(o => {
      if (o.geometry) geos.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
        mats.add(m);
        for (const v of Object.values(m)) {
          if (v?.isTexture) texs.add(v);
        }
      }
      if (o.isInstancedMesh) o.dispose();
    });
  }
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  for (const t of texs) {
    if (t.image?.close) imgs.add(t.image);
    t.dispose();
  }
  for (const im of imgs) im.close();
}

function hasAllFinite(arr) {
  for (let i = 0; i < arr.length; i++) {
    if (!Number.isFinite(arr[i])) return false;
  }
  return true;
}

/**
 * Validate parsed scene meshes, bake actual node matrixWorld transforms into
 * geometry copies, merge by shared material, and return one InstancedMesh per
 * material (exact 2 draw groups per model, max 4 total).
 */
export function prepareTownPropInstanced(scene, spec) {
  if (!scene || !spec) return null;
  scene.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(scene);
  const bSpec = spec.bounds;
  const sx = bounds.max.x - bounds.min.x;
  const sy = bounds.max.y - bounds.min.y;
  const sz = bounds.max.z - bounds.min.z;
  if (!hasAllFinite([bounds.min.x, bounds.min.y, bounds.min.z, bounds.max.x, bounds.max.y, bounds.max.z]) ||
      bounds.min.x < bSpec.minX || bounds.max.x > bSpec.maxX ||
      bounds.min.y < bSpec.minY || bounds.max.y > bSpec.maxY ||
      bounds.min.z < bSpec.minZ || bounds.max.z > bSpec.maxZ ||
      sx < bSpec.sizeX[0] || sx > bSpec.sizeX[1] ||
      sy < bSpec.sizeY[0] || sy > bSpec.sizeY[1] ||
      sz < bSpec.sizeZ[0] || sz > bSpec.sizeZ[1]) {
    return null;
  }

  let meshCount = 0;
  let triCount = 0;
  let ok = true;
  const groups = new Map();
  const srcGeos = new Set();

  scene.traverse(o => {
    if (!o.isMesh || !ok) return;
    const g = o.geometry;
    const p = g?.attributes?.position;
    const n = g?.attributes?.normal;
    const ix = g?.index;
    if (!p || !n || !ix || o.isSkinnedMesh || o.morphTargetInfluences?.length ||
        !o.material || Array.isArray(o.material) ||
        !hasAllFinite(p.array) || !hasAllFinite(n.array) ||
        !hasAllFinite(o.matrixWorld.elements)) {
      ok = false;
      return;
    }
    for (let i = 0; i < ix.count; i++) {
      const v = ix.getX(i);
      if (v < 0 || v >= p.count) {
        ok = false;
        return;
      }
    }
    meshCount++;
    triCount += ix.count / 3;
    srcGeos.add(g);

    const copy = new THREE.BufferGeometry();
    copy.setAttribute('position', toFloatAttr(p));
    copy.setAttribute('normal', toFloatAttr(n));
    if (g.attributes.uv) copy.setAttribute('uv', toFloatAttr(g.attributes.uv));
    copy.setIndex(ix.clone());
    copy.applyMatrix4(o.matrixWorld);

    const mat = o.material;
    if (!groups.has(mat)) groups.set(mat, []);
    groups.get(mat).push(copy);
  });

  if (!ok || meshCount !== spec.meshes || triCount !== spec.triangles || groups.size !== spec.materials) {
    for (const list of groups.values()) for (const g of list) g.dispose();
    return null;
  }

  const parts = [];
  let mergedTris = 0;
  let idx = 0;
  for (const [mat, list] of groups) {
    // Ensure consistent attribute set before merging geometries sharing a material.
    const allHaveUv = list.every(g => !!g.attributes.uv);
    if (!allHaveUv) {
      for (const g of list) g.deleteAttribute('uv');
    }
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) {
      disposeObjects(parts);
      return null;
    }
    mergedTris += merged.index.count / 3;
    merged.computeBoundingSphere();

    // Retain MASK alpha cutout for leaves without sorting artifacts.
    const isMaskLeaf = spec.requireMaskAlpha && (mat.alphaTest > 0 || /leaves/i.test(mat.name || ''));
    if (isMaskLeaf) {
      mat.alphaTest = Math.max(mat.alphaTest || 0, 0.43);
      mat.transparent = false;
      mat.depthWrite = true;
      mat.side = THREE.DoubleSide;
      mat.needsUpdate = true;
    }
    for (const v of Object.values(mat)) {
      if (v?.isTexture) {
        v.anisotropy = Math.min(4, v.anisotropy || 4);
        v.needsUpdate = true;
      }
    }

    const im = new THREE.InstancedMesh(merged, mat, spec.maxInstances);
    im.name = `CC0 Poly Haven ${spec.key} #${idx++}`;
    im.count = 0;
    im.visible = false;
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = true;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parts.push(im);
  }

  if (mergedTris !== spec.triangles || parts.length !== spec.materials) {
    disposeObjects(parts);
    return null;
  }

  // Original source geometries are replaced by the baked merged InstancedMesh geometries.
  for (const g of srcGeos) g.dispose();
  return parts;
}

export class TownPhotorealProps {
  constructor(world, {
    browser = typeof document !== 'undefined',
    fetcher = globalThis.fetch?.bind(globalThis),
    loader = () => new GLTFLoader()
  } = {}) {
    this.w = world;
    this.browser = browser;
    this.fetcher = fetcher;
    this.loader = loader;
    this.plantParts = [];
    this.cafeParts = [];
    this.attached = false;
    this.activeTiles = new Set();
    this.generation = 0;
    this.requested = false;
    this.failed = false;
    this.disposed = false;
    this.latestZ = 0;
    this.controller = null;
    this.obj = new THREE.Object3D();
    this._lastSignature = '';
  }

  get drawGroupCount() {
    return this.plantParts.length + this.cafeParts.length;
  }

  _restoreTile(s) {
    if (!s?.geometry) return;
    const isCottageActive = s.cottageRef && this.w._cottage?.active === s.cottageRef;
    if (!isCottageActive) {
      s.geometry.setDrawRange(0, s.fullCount);
    }
    this.activeTiles.delete(s);
  }

  _restoreAll() {
    if (this.activeTiles.size) {
      for (const s of [...this.activeTiles]) this._restoreTile(s);
    }
    for (const p of this.plantParts) {
      if (p.count || p.visible) {
        p.count = 0;
        p.visible = false;
        p.instanceMatrix.needsUpdate = true;
      }
    }
    for (const p of this.cafeParts) {
      if (p.count || p.visible) {
        p.count = 0;
        p.visible = false;
        p.instanceMatrix.needsUpdate = true;
      }
    }
    this._lastSignature = '';
  }

  beforeEvict(tile) {
    const s = tile?.townProps;
    if (s && this.activeTiles.has(s)) {
      this._restoreTile(s);
      this._lastSignature = '';
    }
  }

  suspend() {
    this.generation++;
    this.controller?.abort();
    this.controller = null;
    this.requested = false;
    this._restoreAll();
    const all = this.plantParts.concat(this.cafeParts);
    for (const p of all) this.w.root?.remove?.(p);
    if (all.length) disposeObjects(all);
    this.plantParts = [];
    this.cafeParts = [];
    this.attached = false;
    this._lastSignature = '';
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.suspend();
  }

  attachBoth(plantScene, cafeScene) {
    if (this.disposed || this.w.quality !== 'high' || this.attached) {
      disposeObjects([plantScene, cafeScene]);
      return false;
    }
    const plantParts = prepareTownPropInstanced(plantScene, TOWN_PROP_SPECS.plant);
    if (!plantParts) {
      disposeObjects([plantScene, cafeScene]);
      return false;
    }
    const cafeParts = prepareTownPropInstanced(cafeScene, TOWN_PROP_SPECS.cafe);
    if (!cafeParts) {
      disposeObjects(plantParts);
      disposeObjects(cafeScene);
      return false;
    }
    if (plantParts.length + cafeParts.length > 4) {
      disposeObjects(plantParts.concat(cafeParts));
      return false;
    }
    this.plantParts = plantParts;
    this.cafeParts = cafeParts;
    this.attached = true;
    for (const p of plantParts) this.w.root.add(p);
    for (const p of cafeParts) this.w.root.add(p);
    this._lastSignature = '';
    this.sync(this.latestZ);
    return true;
  }

  _parseGLB(ab, loader) {
    return new Promise((resolve, reject) => {
      loader.parse(ab, '', v => resolve(v.scene), err => reject(err || new Error('GLB parse failed')));
    });
  }

  async request() {
    if (!this.browser || !this.fetcher || this.requested || this.failed || this.disposed || this.attached || this.w.quality !== 'high') {
      return;
    }
    this.requested = true;
    const token = ++this.generation;
    const ct = this.controller = new AbortController();
    const fetchOne = async spec => {
      const r = await this.fetcher(spec.url.href, {
        signal: ct.signal,
        mode: 'same-origin',
        credentials: 'same-origin'
      });
      if (token !== this.generation || this.disposed) return null;
      const cl = Number(r.headers?.get?.('Content-Length') || 0);
      if (!r.ok || (cl > 0 && cl !== spec.bytes)) throw new Error(`unavailable ${spec.file}`);
      const ab = await r.arrayBuffer();
      if (token !== this.generation || this.disposed) return null;
      if (!validTownPropGLB(ab, spec)) throw new Error(`invalid ${spec.file}`);
      return ab;
    };

    try {
      const [plantAB, cafeAB] = await Promise.all([
        fetchOne(TOWN_PROP_SPECS.plant),
        fetchOne(TOWN_PROP_SPECS.cafe)
      ]);
      if (token !== this.generation || this.disposed || this.w.quality !== 'high') return;
      if (!plantAB || !cafeAB) throw new Error('incomplete town props');

      const loader = this.loader();
      // Wait for both parsers even if one fails, so the successful sibling is disposed.
      const parsed = await Promise.allSettled([
        this._parseGLB(plantAB, loader),
        this._parseGLB(cafeAB, loader)
      ]);
      if (parsed.some(v => v.status === 'rejected')) {
        disposeObjects(parsed.filter(v => v.status === 'fulfilled').map(v => v.value));
        throw new Error('Incomplete town prop parse');
      }
      const [plantScene, cafeScene] = parsed.map(v => v.value);
      if (token !== this.generation || this.disposed || this.w.quality !== 'high') {
        disposeObjects([plantScene, cafeScene]);
        return;
      }
      if (!this.attachBoth(plantScene, cafeScene)) {
        this.failed = true;
        this._restoreAll();
      }
    } catch (e) {
      if (token === this.generation && !this.disposed && e?.name !== 'AbortError') {
        this.failed = true;
        this._restoreAll();
      }
    } finally {
      if (this.controller === ct) this.controller = null;
    }
  }

  _tileDistance(tileId, z) {
    const z0 = tileId * 192;
    const z1 = z0 + 192;
    if (z < z0) return z0 - z;
    if (z > z1) return z - z1;
    return 0;
  }

  sync(z) {
    if (this.disposed) return;
    this.latestZ = Number.isFinite(z) ? z : 0;

    if (this.w.quality !== 'high') {
      if (this.attached || this.requested || this.activeTiles.size) this.suspend();
      return;
    }

    let minGap = Infinity;
    const candidates = [];
    for (const [id, tile] of this.w.tiles) {
      const s = tile?.townProps;
      if (!s?.geometry || !Array.isArray(s.placements) || !s.placements.length) continue;
      const gap = this._tileDistance(id, this.latestZ);
      if (gap < minGap) minGap = gap;
      candidates.push({ id, tile, s, gap });
    }

    if (minGap <= TOWN_PROP_PRELOAD && !this.attached && !this.requested && !this.failed) {
      this.request();
    }

    const limit = this.activeTiles.size ? TOWN_PROP_LEAVE : TOWN_PROP_ENTER;
    if (!this.attached || this.plantParts.length !== 2 || this.cafeParts.length !== 2 || minGap > limit) {
      if (this.activeTiles.size) this._restoreAll();
      return;
    }

    // Build deterministic list of eligible tiles (skip chunk -21 while cottage hero owns its drawRange).
    candidates.sort((a, b) => a.gap - b.gap || a.id - b.id);
    const chosen = [];
    let plantCount = 0;
    let cafeCount = 0;
    let sig = '';

    for (const c of candidates) {
      if (c.gap > limit) continue;
      const cottageActive = !!(c.tile.cottage && this.w._cottage?.active === c.tile.cottage);
      if (cottageActive) {
        sig += `${c.id}:C|`;
        continue;
      }
      let pAdd = 0;
      let kAdd = 0;
      for (const pl of c.s.placements) {
        if (pl.kind === 'plant') pAdd++;
        else if (pl.kind === 'cafe') kAdd++;
      }
      if (plantCount + pAdd > MAX_PLANT_INSTANCES || cafeCount + kAdd > MAX_CAFE_INSTANCES) {
        // Capacity guard: never hide fallback props if instances cannot be emitted.
        sig += `${c.id}:X|`;
        continue;
      }
      plantCount += pAdd;
      cafeCount += kAdd;
      chosen.push(c);
      sig += `${c.id}:${c.s.commonCount}:${pAdd}:${kAdd}|`;
    }

    if (sig === this._lastSignature) return;

    // Restore any previously active tile that is no longer chosen.
    const nextSet = new Set(chosen.map(c => c.s));
    for (const prev of [...this.activeTiles]) {
      if (!nextSet.has(prev)) this._restoreTile(prev);
    }

    let pIdx = 0;
    let kIdx = 0;
    const obj = this.obj;
    for (const c of chosen) {
      for (const pl of c.s.placements) {
        obj.position.set(pl.x, pl.y, pl.z);
        obj.rotation.set(0, pl.angle, 0);
        obj.scale.setScalar(pl.scale);
        obj.updateMatrix();
        if (pl.kind === 'plant') {
          for (const part of this.plantParts) part.setMatrixAt(pIdx, obj.matrix);
          pIdx++;
        } else if (pl.kind === 'cafe') {
          for (const part of this.cafeParts) part.setMatrixAt(kIdx, obj.matrix);
          kIdx++;
        }
      }
      c.s.geometry.setDrawRange(0, c.s.commonCount);
      this.activeTiles.add(c.s);
    }

    for (const part of this.plantParts) {
      part.count = pIdx;
      part.visible = pIdx > 0;
      part.instanceMatrix.needsUpdate = true;
    }
    for (const part of this.cafeParts) {
      part.count = kIdx;
      part.visible = kIdx > 0;
      part.instanceMatrix.needsUpdate = true;
    }
    this._lastSignature = sig;
  }
}
