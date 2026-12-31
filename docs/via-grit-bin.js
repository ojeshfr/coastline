/* Original VIA Craft winter roadside maintenance grit bin (High accelerated quality only).
   Same-origin embedded GLB validated by exact byte count, structure, no external URIs,
   and SHA-256 prior to parsing. Attached to existing scene root (not tile-owned), active
   strictly within <=120m close area, otherwise hidden/unloaded with a predictable weak cache. */
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { roadX, roadSlope } from './road.js';
import { L, WATER, cliffEdge, lookoutWeight } from './offroad-surface.js';

export const GRIT_BIN_TILE_ID = -1;
export const GRIT_BIN_Z = -85;
export const GRIT_BIN_OFFSET = -20.15;
export const GRIT_BIN_ENTER = 116;
export const GRIT_BIN_LEAVE = 120;
export const GRIT_BIN_RELEASE = 180;
export const GRIT_BIN_SNOW_THRESHOLD = 0.025;

export const GRIT_BIN_SPEC = Object.freeze({
  key: 'coastline-via-grit-bin',
  file: 'coastline-via-grit-bin.glb',
  url: new URL('./assets/props/coastline-via-grit-bin.glb', import.meta.url),
  bytes: 148228,
  sha256: 'cad7475b3e2dcff323dd5f9f847a66f3f2bddc77e8d6699a9e2c002bcec9599d',
  triangles: 4980,
  materials: 7,
  maxDraws: 7,
  dimsZUp: Object.freeze([1.06, 0.73, 0.712])
});

const HALF_WIDTH = 0.53;
const HALF_DEPTH = 0.365;
const BASE_BURIAL = 0.008;
const MAX_GRADE_SPREAD = 0.25;
const RAIL_BASE_OFF = 8.38;
const RAIL_EXTRA_OVERLOOK = 10.9;
const RAIL_POST_OUTER_PAD = 0.1625;
const RAIL_INNER_BASE = 8.292;
const RESERVED_SEA_LIMIT = -21.0;

const finite = Number.isFinite;
const BYTE_CACHE = new WeakMap();

function mobilePointer() {
  return typeof matchMedia === 'function' &&
    (matchMedia('(pointer:coarse)').matches || matchMedia('(any-pointer:coarse)').matches);
}

function getCachedBytes(world) {
  const ref = world ? BYTE_CACHE.get(world) : null;
  if (!ref) return null;
  return typeof ref.deref === 'function' ? ref.deref() : null;
}

function setCachedBytes(world, ab) {
  if (world && ab instanceof ArrayBuffer && typeof WeakRef === 'function') {
    BYTE_CACHE.set(world, new WeakRef(ab));
  }
}

function clearCachedBytes(world) {
  if (world) BYTE_CACHE.delete(world);
}

async function digestMatches(ab) {
  const bytes = await globalThis.crypto?.subtle?.digest('SHA-256', ab);
  if (!bytes) return false;
  const hex = Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
  return hex === GRIT_BIN_SPEC.sha256;
}

function disposeScene(root) {
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();
  const imgs = new Set();
  root?.traverse?.(o => {
    if (o.geometry) geos.add(o.geometry);
    if (o.isInstancedMesh) o.dispose();
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      mats.add(m);
      for (const v of Object.values(m)) {
        if (v?.isTexture) texs.add(v);
      }
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
  for (const t of texs) {
    if (t.image?.close) imgs.add(t.image);
    t.dispose();
  }
  for (const im of imgs) im.close();
}

export function validateGritBinGLB(ab) {
  if (!(ab instanceof ArrayBuffer) || ab.byteLength !== GRIT_BIN_SPEC.bytes) return false;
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
  if (j.materials?.length !== GRIT_BIN_SPEC.materials) return false;
  if (!Array.isArray(j.meshes) || !j.meshes.length) return false;
  if (j.buffers?.length !== 1 || j.buffers[0]?.uri != null) return false;
  if (!Number.isInteger(j.buffers[0].byteLength) || j.buffers[0].byteLength <= 0 || j.buffers[0].byteLength > binLen) {
    return false;
  }
  if (!Array.isArray(j.bufferViews) || !j.bufferViews.length) return false;
  if (j.bufferViews.some(v => !v || v.buffer !== 0 || (v.byteOffset || 0) < 0 ||
      !Number.isInteger(v.byteLength) || v.byteLength < 1 || (v.byteOffset || 0) + v.byteLength > j.buffers[0].byteLength)) {
    return false;
  }
  if (Array.isArray(j.images) && j.images.some(img =>
    !img || img.uri != null || !Number.isInteger(img.bufferView) ||
    img.bufferView < 0 || img.bufferView >= j.bufferViews.length)) {
    return false;
  }

  let tris = 0;
  for (const m of j.meshes) {
    if (!Array.isArray(m?.primitives) || !m.primitives.length) return false;
    for (const p of m.primitives) {
      if (p.mode != null && p.mode !== 4) return false;
      if (p.targets?.length) return false;
      if (!Number.isInteger(p.material) || p.material < 0 || p.material >= GRIT_BIN_SPEC.materials) return false;
      const count = p.indices != null
        ? j.accessors?.[p.indices]?.count
        : j.accessors?.[p.attributes?.POSITION]?.count;
      if (!Number.isInteger(count) || count <= 0 || count % 3 !== 0) return false;
      tris += count / 3;
    }
  }
  return tris === GRIT_BIN_SPEC.triangles;
}

export async function readGritBinBounded(res) {
  const len = res.headers?.get('content-length');
  const encoding = res.headers?.get('content-encoding');
  const compressed = encoding != null && encoding.toLowerCase() !== 'identity';
  if (len != null && (!/^\d+$/.test(len) || Number(len) <= 0 || Number(len) > GRIT_BIN_SPEC.bytes ||
      (!compressed && Number(len) !== GRIT_BIN_SPEC.bytes))) {
    throw Error('grit bin byte count');
  }
  if (res.body?.getReader) {
    const reader = res.body.getReader();
    const out = new Uint8Array(GRIT_BIN_SPEC.bytes);
    let used = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!(value instanceof Uint8Array) || used + value.length > out.length) {
          throw Error('grit bin oversized');
        }
        out.set(value, used);
        used += value.length;
      }
      if (used !== out.length) throw Error('grit bin truncated');
      return out.buffer;
    } catch (e) {
      try { await reader.cancel(); } catch {}
      throw e;
    } finally {
      reader.releaseLock?.();
    }
  }
  if (compressed || Number(len) !== GRIT_BIN_SPEC.bytes) throw Error('grit bin unbounded response');
  const ab = await res.arrayBuffer();
  if (!(ab instanceof ArrayBuffer) || ab.byteLength !== GRIT_BIN_SPEC.bytes) {
    throw Error('grit bin byte count');
  }
  return ab;
}

function hasAllFinite(arr) {
  for (let i = 0; i < arr.length; i++) {
    if (!finite(arr[i])) return false;
  }
  return true;
}

export function prepareGritBin(scene) {
  if (!scene?.isObject3D) return null;
  scene.updateMatrixWorld(true);

  const meshes = [];
  const materials = new Set();
  let tris = 0;
  let draws = 0;
  let ok = true;

  scene.traverse(o => {
    if (!o.isMesh || !ok) return;
    const g = o.geometry;
    const p = g?.attributes?.position;
    const n = g?.attributes?.normal;
    const ix = g?.index;
    const matList = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    if (o.isSkinnedMesh || o.morphTargetInfluences?.length || !p || !n || !matList.length ||
        !hasAllFinite(p.array) || !hasAllFinite(n.array) || !hasAllFinite(o.matrixWorld.elements)) {
      ok = false;
      return;
    }
    if (ix) {
      for (let i = 0; i < ix.count; i++) {
        const v = ix.getX(i);
        if (v < 0 || v >= p.count) { ok = false; return; }
      }
      if (ix.count <= 0 || ix.count % 3 !== 0) { ok = false; return; }
      tris += ix.count / 3;
    } else {
      if (p.count <= 0 || p.count % 3 !== 0) { ok = false; return; }
      tris += p.count / 3;
    }
    for (const m of matList) {
      if (!m) { ok = false; return; }
      materials.add(m);
    }
    draws += matList.length;
    o.castShadow = false;
    o.receiveShadow = true;
    meshes.push(o);
  });

  if (!ok || !meshes.length || tris !== GRIT_BIN_SPEC.triangles ||
      materials.size !== GRIT_BIN_SPEC.materials || draws > GRIT_BIN_SPEC.maxDraws) {
    return null;
  }

  const rawBox = new THREE.Box3().setFromObject(scene);
  const rawSize = rawBox.getSize(new THREE.Vector3());
  if (!hasAllFinite([rawBox.min.x, rawBox.min.y, rawBox.min.z, rawBox.max.x, rawBox.max.y, rawBox.max.z]) ||
      rawSize.x < 0.96 || rawSize.x > 1.16 ||
      rawSize.y < 0.64 || rawSize.y > 0.82 ||
      rawSize.z < 0.62 || rawSize.z > 0.80) {
    return null;
  }

  // VIA Craft asset is authored Z-up (1.06 x 0.73 x 0.712m, front -Y).
  // Rotate -PI/2 around X to Y-up so +Y is up and +Z is front.
  const pivot = new THREE.Group();
  pivot.name = 'VIA winter maintenance grit bin';
  pivot.visible = false;
  pivot.matrixAutoUpdate = false;
  scene.rotation.set(-Math.PI / 2, 0, 0);
  scene.position.set(0, 0, 0);
  pivot.add(scene);
  pivot.updateMatrix();
  pivot.updateMatrixWorld(true);

  const yUpBox = new THREE.Box3().setFromObject(pivot);
  const yUpSize = yUpBox.getSize(new THREE.Vector3());
  if (!hasAllFinite([yUpBox.min.x, yUpBox.min.y, yUpBox.min.z, yUpBox.max.x, yUpBox.max.y, yUpBox.max.z]) ||
      yUpSize.x < 0.96 || yUpSize.x > 1.16 ||
      yUpSize.y < 0.62 || yUpSize.y > 0.80 ||
      yUpSize.z < 0.64 || yUpSize.z > 0.82) {
    return null;
  }

  // Seat base at y = 0 and center horizontal footprint at (0, 0) in pivot local space.
  scene.position.set(
    -(yUpBox.min.x + yUpBox.max.x) * 0.5,
    -yUpBox.min.y,
    -(yUpBox.min.z + yUpBox.max.z) * 0.5
  );
  pivot.updateMatrixWorld(true);

  const settledBox = new THREE.Box3().setFromObject(pivot);
  const totalH = settledBox.max.y - settledBox.min.y;
  const snowMeshes = [];
  const entries = [];
  for (const o of meshes) {
    const matList = Array.isArray(o.material) ? o.material : [o.material];
    const label = `${o.name || ''} ${matList.map(m => m?.name || '').join(' ')}`.toLowerCase();
    const mBox = new THREE.Box3().setFromObject(o);
    entries.push({ mesh: o, matList, mBox });
    if (label.includes('snow') || label.includes('frost') || label.includes('rime')) {
      snowMeshes.push(o);
    }
  }
  if (!snowMeshes.length) {
    for (const { mesh, matList, mBox } of entries) {
      if (mBox.min.y < settledBox.min.y + totalH * 0.45 || mBox.max.y < settledBox.min.y + totalH * 0.80) continue;
      const snowPalette = matList.every(m => {
        const c = m?.color;
        if (!c?.isColor) return false;
        const maxC = Math.max(c.r, c.g, c.b);
        const minC = Math.min(c.r, c.g, c.b);
        return c.r > 0.50 && c.g > 0.50 && c.b > 0.54 && (maxC - minC) < 0.20;
      });
      if (snowPalette) snowMeshes.push(mesh);
    }
  }
  for (const m of snowMeshes) m.visible = false;

  return {
    pivot,
    scene,
    meshes,
    snowMeshes,
    draws,
    triangles: tris,
    materials: materials.size,
    size: [yUpSize.x, yUpSize.y, yUpSize.z]
  };
}

/**
 * Numerically verify and ground the grit bin behind the existing seaward guardrail
 * on the first coastal overlook (tile -1, z = -85m, o = -20.15m) using the tile's
 * actual streamed triangle surface. Returns null if any boundary check fails.
 */
export function planGritBinSite(world) {
  const tile = world?.tiles?.get?.(GRIT_BIN_TILE_ID);
  if (!tile || tile.mobile || tile.feature !== 'overlook' || !tile.vergeTerrain) return null;
  if (typeof world.planarSurfaceHeight !== 'function') return null;

  const z = GRIT_BIN_Z;
  const o = GRIT_BIN_OFFSET;
  const x = roadX(z) + o;
  const slope = roadSlope(z);
  const turn = Math.atan(slope);
  // Front (+Z after -PI/2 X rotation) faces +X (toward the road) on seaward side.
  const yaw = Math.PI / 2 + turn;
  const co = Math.cos(yaw);
  const si = Math.sin(yaw);

  let minY = Infinity;
  let maxY = -Infinity;
  let minO = Infinity;
  let maxO = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minRailPostClear = Infinity;
  let minDrivableClear = Infinity;
  let minCliffClear = Infinity;

  for (const lx of [-HALF_WIDTH, 0, HALF_WIDTH]) {
    for (const lz of [-HALF_DEPTH, 0, HALF_DEPTH]) {
      const wx = x + lx * co + lz * si;
      const wz = z - lx * si + lz * co;
      const wo = wx - roadX(wz);
      const look = lookoutWeight(wz);
      if (look <= 0.99 || wz < GRIT_BIN_TILE_ID * L + 6 || wz > (GRIT_BIN_TILE_ID + 1) * L - 6) {
        return null;
      }
      const railPostOuter = -(RAIL_BASE_OFF + RAIL_EXTRA_OVERLOOK * look) - RAIL_POST_OUTER_PAD;
      const railInner = -(RAIL_INNER_BASE + RAIL_EXTRA_OVERLOOK * look);
      const cliffLim = -cliffEdge(wz);
      const postClear = railPostOuter - wo;
      const drivableClear = railInner - wo;
      const cliffClear = wo - cliffLim;
      if (postClear < 0.20 || drivableClear < 0.40 || wo < RESERVED_SEA_LIMIT + 0.25 || cliffClear < 1.50) {
        return null;
      }
      const gy = world.planarSurfaceHeight(wx, wz);
      if (!finite(gy) || gy <= WATER + 1.0) return null;

      minY = Math.min(minY, gy);
      maxY = Math.max(maxY, gy);
      minO = Math.min(minO, wo);
      maxO = Math.max(maxO, wo);
      minZ = Math.min(minZ, wz);
      maxZ = Math.max(maxZ, wz);
      minRailPostClear = Math.min(minRailPostClear, postClear);
      minDrivableClear = Math.min(minDrivableClear, drivableClear);
      minCliffClear = Math.min(minCliffClear, cliffClear);
    }
  }

  if (!finite(minY) || !finite(maxY) || maxY - minY > MAX_GRADE_SPREAD) return null;

  return {
    id: GRIT_BIN_TILE_ID,
    tile,
    x,
    y: minY - BASE_BURIAL,
    z,
    o,
    yaw,
    minY,
    maxY,
    minO,
    maxO,
    minZ,
    maxZ,
    minRailPostClear,
    minDrivableClear,
    minCliffClear
  };
}

export class ViaGritBin {
  constructor(world, {
    browser = typeof document !== 'undefined',
    desktop = !mobilePointer(),
    fetcher = globalThis.fetch?.bind(globalThis),
    loader = () => new GLTFLoader(),
    digest = digestMatches
  } = {}) {
    this.w = world;
    this.browser = browser;
    this.desktop = !!desktop;
    this.fetcher = fetcher;
    this.loader = loader;
    this.digest = digest;
    this.generation = 0;
    this.controller = null;
    this.requested = false;
    this.failed = false;
    this.disposed = false;
    this.model = null;
    this.site = null;
    this.active = false;
    this.snowVisible = null;
    this.latestZ = 0;
    this.latestSnow = 0;
  }

  eligible() {
    return this.browser && this.desktop && !this.disposed && !this.w?._disposed &&
      this.w?.quality === 'high' && this.w?.softwareGL !== true;
  }

  _hasSiteTile() {
    const t = this.w?.tiles?.get?.(GRIT_BIN_TILE_ID);
    return !!t && !t.mobile && t.feature === 'overlook' && !!t.vergeTerrain;
  }

  _hide() {
    if (this.model && this.model.pivot.visible) {
      this.model.pivot.visible = false;
    }
    this.active = false;
  }

  _unload() {
    this._hide();
    if (this.model) {
      this.w?.root?.remove?.(this.model.pivot);
      disposeScene(this.model.pivot);
      this.model = null;
    }
    this.snowVisible = null;
  }

  suspend({ clearCache = true } = {}) {
    this.generation++;
    this.controller?.abort();
    this.controller = null;
    this.requested = false;
    this.site = null;
    this._unload();
    this.failed = false;
    if (clearCache) clearCachedBytes(this.w);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.suspend({ clearCache: true });
  }

  beforeEvict(tile) {
    if (tile?.id === GRIT_BIN_TILE_ID) {
      this.generation++;
      this.controller?.abort();
      this.controller = null;
      this.requested = false;
      this.site = null;
      this._unload();
    }
  }

  syncSnow(snow = this.w?._weather?.snow ?? 0) {
    const s = finite(snow) ? snow : 0;
    this.latestSnow = s;
    if (!this.model) return;
    const want = s > GRIT_BIN_SNOW_THRESHOLD;
    if (this.snowVisible === want) return;
    for (const m of this.model.snowMeshes) m.visible = want;
    this.snowVisible = want;
  }

  async request() {
    if (!this.eligible() || !this.fetcher || this.requested || this.failed || this.model || !this.site) {
      return;
    }
    this.requested = true;
    const token = ++this.generation;
    const controller = this.controller = new AbortController();
    const current = () => this.eligible() && token === this.generation && this._hasSiteTile();
    let parsedScene = null;
    let prepared = null;
    try {
      let ab = getCachedBytes(this.w);
      if (!(ab instanceof ArrayBuffer)) {
        const res = await this.fetcher(GRIT_BIN_SPEC.url.href, {
          signal: controller.signal,
          mode: 'same-origin',
          credentials: 'same-origin',
          redirect: 'error'
        });
        if (!current()) return;
        if (!res.ok) throw Error('grit bin unavailable');
        ab = await readGritBinBounded(res);
        if (!current()) return;
      }
      if (!validateGritBinGLB(ab) || !await this.digest(ab)) {
        clearCachedBytes(this.w);
        throw Error('grit bin invalid');
      }
      if (!current()) return;
      setCachedBytes(this.w, ab);

      parsedScene = await new Promise((resolve, reject) =>
        this.loader().parse(ab, '', g => resolve(g.scene), reject)
      );
      if (!current()) {
        disposeScene(parsedScene);
        parsedScene = null;
        return;
      }
      prepared = prepareGritBin(parsedScene);
      if (!prepared) {
        disposeScene(parsedScene);
        parsedScene = null;
        throw Error('grit bin geometry invalid');
      }
      if (!current()) {
        disposeScene(prepared.pivot);
        prepared = null;
        return;
      }
      this.model = prepared;
      this.w.root.add(prepared.pivot);
      this.snowVisible = null;
      this.syncSnow(this.latestSnow);
      this.sync(this.latestZ, this.latestSnow);
      parsedScene = null;
      prepared = null;
    } catch (e) {
      if (e?.name === 'AbortError' || !current()) {
        if (parsedScene) disposeScene(parsedScene);
        if (prepared) disposeScene(prepared.pivot);
        return;
      }
      this.failed = true;
      this._unload();
      clearCachedBytes(this.w);
      if (parsedScene) disposeScene(parsedScene);
      if (prepared) disposeScene(prepared.pivot);
    } finally {
      if (this.controller === controller) {
        this.controller = null;
        this.requested = false;
      }
    }
  }

  sync(z, snow = this.w?._weather?.snow ?? 0) {
    if (!finite(z)) return;
    this.latestZ = z;
    this.latestSnow = finite(snow) ? snow : 0;

    if (!this.eligible()) {
      if (this.model || this.requested || this.active || this.site) {
        this.suspend({ clearCache: true });
      }
      return;
    }

    const tile = this.w.tiles?.get?.(GRIT_BIN_TILE_ID);
    if (!tile || tile.mobile || !tile.vergeTerrain) {
      if (this.site || this.model || this.requested) {
        this.site = null;
        this._unload();
      }
      return;
    }

    if (!this.site || this.site.tile !== tile) {
      this.site = planGritBinSite(this.w);
      if (!this.site) {
        this._unload();
        return;
      }
    }

    const dist = Math.hypot(roadX(z) - this.site.x, z - this.site.z);
    if (dist > GRIT_BIN_RELEASE) {
      if (this.model) this._unload();
      return;
    }

    const limit = this.active ? GRIT_BIN_LEAVE : GRIT_BIN_ENTER;
    if (dist > limit) {
      this._hide();
      return;
    }

    if (!this.model) {
      if (!this.requested && !this.failed) void this.request();
      return;
    }

    this.syncSnow(this.latestSnow);
    if (!this.active) {
      const p = this.model.pivot;
      p.position.set(this.site.x, this.site.y, this.site.z);
      p.rotation.set(0, this.site.yaw, 0);
      p.visible = true;
      p.updateMatrix();
      p.updateMatrixWorld(true);
      this.active = true;
    }
  }

  getStatus() {
    return {
      eligible: this.eligible(),
      loaded: !!this.model,
      active: this.active,
      snowVisible: !!this.snowVisible,
      failed: this.failed,
      draws: this.model ? this.model.draws : 0,
      triangles: this.model ? this.model.triangles : 0,
      site: this.site ? {
        x: this.site.x,
        y: this.site.y,
        z: this.site.z,
        o: this.site.o,
        yaw: this.site.yaw,
        minO: this.site.minO,
        maxO: this.site.maxO,
        minZ: this.site.minZ,
        maxZ: this.site.maxZ,
        minRailPostClear: this.site.minRailPostClear,
        minDrivableClear: this.site.minDrivableClear,
        minCliffClear: this.site.minCliffClear
      } : null
    };
  }
}
