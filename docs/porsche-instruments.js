/**
 * Coastline V42 — Original unbranded physical cockpit instrumentation for the
 * private desktop High Porsche 992 Turbo S preview (?porschePreview=1).
 *
 * Mounts directly onto the measured native V5 cover geometry:
 * - Round tachometer/speed/gear gauge on `body_gauge_cover` (`mat_cab_gauge_cover`)
 * - Live navigation display on the verified `id2` wide center component
 *   of `body_screen_cover` (`mat_cab_screen_cover`), strictly below driver eye
 *   level, projecting the actual route from `roadX`/`roadMetric` and real sim
 *   `x`/`z`/`heading` alongside a compact speed/gear/trip companion strip.
 * - Independent angled side wing clusters (`id1` left, `id0` right) on
 *   `body_screen_cover`, matching exact projected component bounds.
 *
 * Maximum 3 new dynamic canvases/draws beyond the V44 round gauge (center, left,
 * right), reusing static artwork canvases with bounded 14 Hz texture updates.
 * No external assets, fonts, network requests, or fake telemetry (no fuel/temp,
 * street names, ETA, or POIs). Reuses authoritative simulation telemetry via
 * `cockpitReadout('apex')` and real route projection via `porsche-nav-map.js`.
 * Never modifies shared GLB material atlases or maps.
 */
import * as THREE from './vendor/three.module.js';
import { cockpitReadout } from './cockpit-instruments.js';
import { instrumentLightTarget, adaptInstrumentLight } from './instrument-lighting.js';
import {
  NAV_DEFAULTS,
  navQuantizedKey,
  clipSegmentToRect,
  projectNavPoint,
  buildPorscheNavMap,
} from './porsche-nav-map.js';

const TAU = Math.PI * 2;
const START_ANGLE = (140 * Math.PI) / 180;
const SWEEP_ANGLE = (260 * Math.PI) / 180;
const GAUGE_RES = 512;
const SCREEN_MAX_W = 512;
const SIDE_MAX_W = 320;
const UPLOAD_HZ_HIGH = 14;
const MAX_NEW_DYNAMIC_CANVASES = 3;
const FRONT_OFFSET_M = 0.0018;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const FALLBACK_REF_X = new THREE.Vector3(1, 0, 0);
const DRIVE_MODE_LABELS = Object.freeze({
  freeroam: 'FREE ROAM',
  drift: 'SPORT DRIFT',
  manual: 'MANUAL',
  assisted: 'ASSISTED',
});

// Existing Coastline apex visual palette (matches cockpit-instruments.js & style.css).
const PALETTE = Object.freeze({
  bgInner: '#141c1f',
  bgMid: '#0c1215',
  bgOuter: '#06090b',
  bezelOuter: '#4c595c',
  bezelInner: '#1e282b',
  track: '#253337',
  tickMajor: '#dce4df',
  tickMinor: '#6b7d80',
  label: '#e5ebe6',
  muted: '#8ea3a4',
  white: '#f2eee6',
  accent: '#e9bc70',
  needle: '#f3b26e',
  needleHot: '#ff7a56',
  redline: '#d95f49',
  redlineDim: '#472723',
  mint: '#c0e2d2',
  panelLine: '#28383c',
  panelFill: '#0e1619',
  font: 'Arial, Helvetica, sans-serif',
});

// Existing apex calibration (matches POWERTRAIN_PROFILES.apex & cockpit-instruments.js).
const APEX_DISPLAY = Object.freeze({
  maxTachK: 10,
  defaultRedline: 8400,
  defaultIdle: 900,
  maxSpeedKmh: 302,
});

// Strict safety envelope for mounting an optional central media screen on a
// connected component of `body_screen_cover` in native -Z-forward vehicle coords.
export const CENTER_SCREEN_GATE = Object.freeze({
  minCenterX: -0.10,
  maxCenterX: 0.30,
  minCenterY: 0.62,
  maxCenterY: 0.96,
  maxTopY: 0.985,
  minCenterZ: -0.60,
  maxCenterZ: -0.18,
  minWidth: 0.13,
  maxWidth: 0.36,
  minHeight: 0.07,
  maxHeight: 0.21,
  minAspect: 1.25,
  maxAspect: 2.9,
  maxThickness: 0.032,
  minNormalZ: 0.60,
  minTriangles: 2,
});

// Narrow verified exception strictly for the measured V5 Porsche 992 Turbo S
// wide central dash display in body-suspension space (id2, 9 tris, aspect ~3.04).
// Leaves CENTER_SCREEN_GATE strictly unchanged for all other components.
export const VERIFIED_CENTER_SCREEN_EXCEPTION = Object.freeze({
  triangles: 9,
  center: Object.freeze([0.0477, 0.2952, -0.4305]),
  centerTolerance: 0.015,
  size: Object.freeze([0.3396, 0.1115, 0.0103]),
  sizeTolerance: 0.012,
  normal: Object.freeze([0.0106, 0.0517, 0.9986]),
  minNormalDot: 0.985,
  maxThickness: 0.012,
  minAspect: 2.9,
  maxAspect: 3.15,
});

// Strict verified envelope for the two independent angled side wing clusters
// flanking the central round tachometer in body-suspension space (id1 left,
// id0 right, 35 tris each, thickness ~0.0001).
export const SIDE_CLUSTER_GATE = Object.freeze({
  triangles: 35,
  centerTolerance: 0.015,
  size: Object.freeze([0.1849, 0.1225, 0.0699]),
  sizeTolerance: 0.012,
  minNormalDot: 0.98,
  maxThickness: 0.004,
  minNormalZ: 0.85,
  minCenterY: 0.62,
  maxCenterY: 0.96,
  maxTopY: 0.985,
  left: Object.freeze({
    side: 'left',
    meshName: 'porsche-instrument-left-cluster',
    center: Object.freeze([-0.4665, 0.3351, -0.4457]),
    normal: Object.freeze([0.3182, 0.0991, 0.9428]),
  }),
  right: Object.freeze({
    side: 'right',
    meshName: 'porsche-instrument-right-cluster',
    center: Object.freeze([-0.2134, 0.3351, -0.4457]),
    normal: Object.freeze([-0.3182, 0.0991, 0.9428]),
  }),
});

export const GAUGE_GATE = Object.freeze({
  minDiameter: 0.06,
  maxDiameter: 0.14,
  targetDiameter: 0.093,
  diameterFill: 0.915,
  minNormalZ: 0.50,
  maxThicknessForExactFront: 0.015,
});

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);

function defaultCanvasFactory(w, h) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(w, h);
  }
  throw new Error('Porsche instruments require a Canvas 2D factory');
}

export function canCreateInstrumentCanvas(canvasFactory) {
  return (
    typeof canvasFactory === 'function' ||
    (typeof document !== 'undefined' && typeof document.createElement === 'function') ||
    typeof OffscreenCanvas !== 'undefined'
  );
}

function makeCanvasTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Symmetric 3x3 Jacobi eigendecomposition. Returns eigenvalues and corresponding
 * orthonormal eigenvectors (columns of V). Used to infer the true plane normal
 * from a mesh's vertex distribution without external math dependencies.
 */
function smallestEigenvector3(cov) {
  const a = [
    [cov[0], cov[1], cov[2]],
    [cov[1], cov[3], cov[4]],
    [cov[2], cov[4], cov[5]],
  ];
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];

  for (let iter = 0; iter < 24; iter++) {
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(a[0][1]);
    if (Math.abs(a[0][2]) > maxOff) { p = 0; q = 2; maxOff = Math.abs(a[0][2]); }
    if (Math.abs(a[1][2]) > maxOff) { p = 1; q = 2; maxOff = Math.abs(a[1][2]); }
    if (maxOff < 1e-12) break;

    const diff = a[q][q] - a[p][p];
    let t;
    if (Math.abs(a[p][q]) < Math.abs(diff) * 1e-18) {
      t = a[p][q] / diff;
    } else {
      const phi = diff / (2 * a[p][q]);
      t = 1 / (Math.abs(phi) + Math.sqrt(phi * phi + 1));
      if (phi < 0) t = -t;
    }
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;
    const tau = s / (1 + c);
    const h = t * a[p][q];

    a[p][p] -= h;
    a[q][q] += h;
    a[p][q] = 0;
    a[q][p] = 0;

    for (let r = 0; r < 3; r++) {
      if (r !== p && r !== q) {
        const arp = a[r][p];
        const arq = a[r][q];
        a[r][p] = arp - s * (arq + tau * arp);
        a[p][r] = a[r][p];
        a[r][q] = arq + s * (arp - tau * arq);
        a[q][r] = a[r][q];
      }
      const vrp = v[r][p];
      const vrq = v[r][q];
      v[r][p] = vrp - s * (vrq + tau * vrp);
      v[r][q] = vrq + s * (vrp - tau * vrq);
    }
  }

  let minIdx = 0;
  if (a[1][1] < a[minIdx][minIdx]) minIdx = 1;
  if (a[2][2] < a[minIdx][minIdx]) minIdx = 2;

  const eig = new THREE.Vector3(v[0][minIdx], v[1][minIdx], v[2][minIdx]);
  if (eig.lengthSq() < 1e-12) return new THREE.Vector3(0, 0, 1);
  return eig.normalize();
}

/**
 * Infer a local orthonormal plane basis (center, right, up, normal) and spans
 * from a list of 3D points. Ensures normal faces eyePos (predominantly +Z).
 */
export function fitPlaneFromPoints(points, eyePos = null, { fallbackNormal = new THREE.Vector3(0, 0, 1), minNormalZ = 0.5 } = {}) {
  if (!Array.isArray(points) || points.length < 3) return null;

  let sx = 0, sy = 0, sz = 0;
  let validCount = 0;
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
    sx += p.x; sy += p.y; sz += p.z;
    validCount++;
  }
  if (validCount < 3) return null;
  const mean = new THREE.Vector3(sx / validCount, sy / validCount, sz / validCount);

  let cxx = 0, cxy = 0, cxz = 0, cyy = 0, cyz = 0, czz = 0;
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
    const dx = p.x - mean.x;
    const dy = p.y - mean.y;
    const dz = p.z - mean.z;
    cxx += dx * dx; cxy += dx * dy; cxz += dx * dz;
    cyy += dy * dy; cyz += dy * dz; czz += dz * dz;
  }
  const invN = 1 / validCount;
  const normal = smallestEigenvector3([
    cxx * invN, cxy * invN, cxz * invN,
    cyy * invN, cyz * invN, czz * invN,
  ]);

  let usedFallbackNormal = false;
  // Orient normal toward driver eye (or +Z when no eye provided).
  if (eyePos) {
    const toEye = new THREE.Vector3().subVectors(eyePos, mean);
    if (normal.dot(toEye) < 0) normal.negate();
  } else if (normal.z < 0) {
    normal.negate();
  }
  if (!Number.isFinite(normal.z) || normal.z < minNormalZ) {
    normal.copy(fallbackNormal).normalize();
    usedFallbackNormal = true;
  }

  // Construct upright right-handed basis (right ~ +X, up ~ +Y, normal ~ +Z).
  const ref = Math.abs(normal.dot(WORLD_UP)) > 0.96 ? FALLBACK_REF_X : WORLD_UP;
  const right = new THREE.Vector3().crossVectors(ref, normal).normalize();
  const up = new THREE.Vector3().crossVectors(normal, right).normalize();

  let minU = Infinity, maxU = -Infinity;
  let minV = Infinity, maxV = -Infinity;
  let minD = Infinity, maxD = -Infinity;
  const dList = [];
  const tmp = new THREE.Vector3();

  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
    tmp.subVectors(p, mean);
    const u = tmp.dot(right);
    const v = tmp.dot(up);
    const d = tmp.dot(normal);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
    if (d < minD) minD = d;
    if (d > maxD) maxD = d;
    dList.push(d);
  }

  dList.sort((a, b) => a - b);
  const p90 = dList[Math.min(dList.length - 1, Math.floor(dList.length * 0.90))];
  const centerU = (minU + maxU) * 0.5;
  const centerV = (minV + maxV) * 0.5;
  const planeCenter = mean.clone()
    .addScaledVector(right, centerU)
    .addScaledVector(up, centerV);

  const uSpan = maxU - minU;
  const vSpan = maxV - minV;
  const thickness = maxD - minD;

  // Estimate radius from projected in-plane vertices around geometric center.
  let maxRadius = 0;
  for (const p of points) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
    tmp.subVectors(p, planeCenter);
    const u = tmp.dot(right);
    const v = tmp.dot(up);
    const r = Math.hypot(u, v);
    if (r > maxRadius) maxRadius = r;
  }

  const quaternion = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(right, up, normal)
  );

  return {
    mean,
    center: planeCenter,
    right,
    up,
    normal,
    quaternion,
    uSpan,
    vSpan,
    minU: minU - centerU,
    maxU: maxU - centerU,
    minV: minV - centerV,
    maxV: maxV - centerV,
    minD,
    maxD,
    p90D: p90,
    thickness,
    maxRadius,
    usedFallbackNormal,
    vertexCount: validCount,
  };
}

function getMeshLocalPoints(mesh, toHostMatrix) {
  const pos = mesh?.geometry?.attributes?.position;
  if (!pos || pos.count < 3) return [];
  const xform = toHostMatrix.clone().multiply(mesh.matrixWorld);
  const count = pos.count;
  const seen = new Map();
  const points = [];
  const v = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(xform);
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) continue;
    // Quantize to 0.1 mm so split UV/normal seams don't bias the PCA fit.
    const key = `${Math.round(v.x * 10000)},${Math.round(v.y * 10000)},${Math.round(v.z * 10000)}`;
    if (!seen.has(key)) {
      const p = v.clone();
      seen.set(key, p);
      points.push(p);
    }
  }
  return points;
}

/**
 * Extract geometrically connected components from a mesh by welding vertices
 * within 0.1 mm and running Union-Find over triangles.
 */
export function extractConnectedComponents(mesh, toHostMatrix, eyePos = null) {
  const geom = mesh?.geometry;
  const pos = geom?.attributes?.position;
  if (!pos || pos.count < 3) return [];
  const xform = toHostMatrix.clone().multiply(mesh.matrixWorld);
  const index = geom.index;
  const triCount = Math.floor((index ? index.count : pos.count) / 3);
  if (triCount < 1) return [];

  const weldedMap = new Map();
  const weldedPoints = [];
  const vertToWelded = new Int32Array(pos.count);
  const tmp = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    tmp.fromBufferAttribute(pos, i).applyMatrix4(xform);
    if (!Number.isFinite(tmp.x) || !Number.isFinite(tmp.y) || !Number.isFinite(tmp.z)) {
      vertToWelded[i] = -1;
      continue;
    }
    const key = `${Math.round(tmp.x * 10000)},${Math.round(tmp.y * 10000)},${Math.round(tmp.z * 10000)}`;
    let wid = weldedMap.get(key);
    if (wid === undefined) {
      wid = weldedPoints.length;
      weldedMap.set(key, wid);
      weldedPoints.push(tmp.clone());
    }
    vertToWelded[i] = wid;
  }

  const parent = new Int32Array(weldedPoints.length);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = x => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const triRoots = new Int32Array(triCount);
  triRoots.fill(-1);
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const w0 = vertToWelded[i0];
    const w1 = vertToWelded[i1];
    const w2 = vertToWelded[i2];
    if (w0 < 0 || w1 < 0 || w2 < 0) continue;
    union(w0, w1);
    union(w1, w2);
    triRoots[t] = w0;
  }

  const groups = new Map();
  for (let i = 0; i < weldedPoints.length; i++) {
    const r = find(i);
    let g = groups.get(r);
    if (!g) {
      g = { points: [], tris: [], triangles: 0, box: new THREE.Box3() };
      groups.set(r, g);
    }
    g.points.push(weldedPoints[i]);
    g.box.expandByPoint(weldedPoints[i]);
  }
  for (let t = 0; t < triCount; t++) {
    if (triRoots[t] < 0) continue;
    const g = groups.get(find(triRoots[t]));
    if (!g) continue;
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const w0 = vertToWelded[i0];
    const w1 = vertToWelded[i1];
    const w2 = vertToWelded[i2];
    if (w0 >= 0 && w1 >= 0 && w2 >= 0) {
      g.tris.push([weldedPoints[w0], weldedPoints[w1], weldedPoints[w2]]);
    }
    g.triangles++;
  }

  const components = [];
  let compIndex = 0;
  for (const g of groups.values()) {
    if (g.triangles < 1 || g.points.length < 3) continue;
    const size = g.box.getSize(new THREE.Vector3());
    const center = g.box.getCenter(new THREE.Vector3());
    const fit = fitPlaneFromPoints(g.points, eyePos, { minNormalZ: 0.0 });
    components.push({
      id: compIndex++,
      triangles: g.triangles,
      vertexCount: g.points.length,
      box: g.box,
      size,
      center,
      fit,
      points: g.points,
      tris: g.tris,
    });
  }
  components.sort((a, b) => b.triangles - a.triangles || b.size.x * b.size.y - a.size.x * a.size.y);
  return components;
}

function withinVecTol(v, target, tol) {
  return (
    Math.abs(v.x - target[0]) <= tol &&
    Math.abs(v.y - target[1]) <= tol &&
    Math.abs(v.z - target[2]) <= tol
  );
}

function matchesVerifiedCenterException(comp, aspect, isBodySuspension) {
  if (!isBodySuspension || !comp?.fit) return false;
  const ex = VERIFIED_CENTER_SCREEN_EXCEPTION;
  if (comp.triangles !== ex.triangles) return false;
  if (!(aspect > ex.minAspect && aspect <= ex.maxAspect)) return false;
  if (comp.fit.thickness > ex.maxThickness) return false;
  if (!withinVecTol(comp.center, ex.center, ex.centerTolerance)) return false;
  if (!withinVecTol(comp.size, ex.size, ex.sizeTolerance)) return false;
  const expectedNormal = new THREE.Vector3(ex.normal[0], ex.normal[1], ex.normal[2]).normalize();
  return comp.fit.normal.dot(expectedNormal) >= ex.minNormalDot;
}

function classifyCenterScreenComponent(comp, vehicleCenter = new THREE.Vector3(), { isBodySuspension = false } = {}) {
  const g = CENTER_SCREEN_GATE;
  const relX = comp.center.x - vehicleCenter.x;
  const relY = comp.center.y - vehicleCenter.y;
  const relZ = comp.center.z - vehicleCenter.z;
  const topY = comp.box.max.y - vehicleCenter.y;

  if (comp.triangles < g.minTriangles) return { ok: false, reason: 'too-few-tris' };
  if (!comp.fit) return { ok: false, reason: 'plane-fit-failed' };
  if (relY > g.maxCenterY || topY > g.maxTopY) return { ok: false, reason: 'overhead-or-eye-level' };
  if (relY < g.minCenterY) return { ok: false, reason: 'below-dashboard' };
  if (relX < g.minCenterX) return { ok: false, reason: 'driver-left-cluster' };
  if (relX > g.maxCenterX) return { ok: false, reason: 'passenger-side' };
  if (relZ < g.minCenterZ || relZ > g.maxCenterZ) return { ok: false, reason: 'outside-dash-depth' };
  if (comp.fit.normal.z < g.minNormalZ) return { ok: false, reason: 'normal-not-driver-facing' };
  if (comp.fit.thickness > g.maxThickness) return { ok: false, reason: 'non-planar' };

  const w = comp.fit.uSpan;
  const h = comp.fit.vSpan;
  if (w < g.minWidth || w > g.maxWidth) return { ok: false, reason: 'width-out-of-range' };
  if (h < g.minHeight || h > g.maxHeight) return { ok: false, reason: 'height-out-of-range' };
  const aspect = w / Math.max(1e-6, h);
  if (aspect < g.minAspect || aspect > g.maxAspect) {
    if (matchesVerifiedCenterException(comp, aspect, isBodySuspension)) {
      return { ok: true, reason: 'accepted-verified-wide', width: w, height: h, aspect };
    }
    return { ok: false, reason: 'aspect-out-of-range' };
  }

  return { ok: true, reason: 'accepted', width: w, height: h, aspect };
}

function classifySideClusterComponent(comp, vehicleCenter = new THREE.Vector3(), { isBodySuspension = false } = {}) {
  const g = SIDE_CLUSTER_GATE;
  const relY = comp.center.y - vehicleCenter.y;
  const topY = comp.box.max.y - vehicleCenter.y;

  if (!comp.fit) return { ok: false, reason: 'plane-fit-failed' };
  if (relY > g.maxCenterY || topY > g.maxTopY) return { ok: false, reason: 'overhead-or-eye-level' };
  if (relY < g.minCenterY) return { ok: false, reason: 'below-dashboard' };
  if (!isBodySuspension) return { ok: false, reason: 'not-body-suspension' };
  if (comp.triangles !== g.triangles) return { ok: false, reason: 'tri-count-mismatch' };
  if (comp.fit.thickness > g.maxThickness) return { ok: false, reason: 'non-planar' };
  if (comp.fit.normal.z < g.minNormalZ) return { ok: false, reason: 'normal-not-driver-facing' };
  if (!withinVecTol(comp.size, g.size, g.sizeTolerance)) return { ok: false, reason: 'size-mismatch' };

  for (const spec of [g.left, g.right]) {
    if (!withinVecTol(comp.center, spec.center, g.centerTolerance)) continue;
    const expectedNormal = new THREE.Vector3(spec.normal[0], spec.normal[1], spec.normal[2]).normalize();
    const dot = comp.fit.normal.dot(expectedNormal);
    if (dot < g.minNormalDot) {
      return { ok: false, reason: 'angle-mismatch' };
    }
    return {
      ok: true,
      reason: `accepted-side-${spec.side}`,
      side: spec.side,
      meshName: spec.meshName,
      width: comp.fit.uSpan,
      height: comp.fit.vSpan,
      aspect: comp.fit.uSpan / Math.max(1e-6, comp.fit.vSpan),
      normalDot: dot,
    };
  }
  return { ok: false, reason: 'center-mismatch' };
}

/**
 * Project a connected component's actual planar triangles onto its fitted
 * display plane in local (u, v, 0) coordinates with normalized UVs in [0, 1].
 * Preserves curved/cutout silhouettes, ensures driver-facing CCW winding,
 * skips perpendicular bevel walls and deduplicates front/back pairs.
 */
function buildPlanarComponentGeometry(comp, fit) {
  if (!Array.isArray(comp?.tris) || !comp.tris.length || !fit) return null;
  const uSpan = fit.uSpan;
  const vSpan = fit.vSpan;
  if (!Number.isFinite(uSpan) || !Number.isFinite(vSpan) || uSpan < 1e-4 || vSpan < 1e-4) {
    return null;
  }

  const r0 = new THREE.Vector3();
  const r1 = new THREE.Vector3();
  const r2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const tn = new THREE.Vector3();
  const candidates = [];

  for (const tri of comp.tris) {
    const [p0, p1, p2] = tri;
    if (!p0 || !p1 || !p2) continue;
    e1.subVectors(p1, p0);
    e2.subVectors(p2, p0);
    tn.crossVectors(e1, e2);
    const len = tn.length();
    if (len < 1e-10) continue;
    tn.divideScalar(len);
    if (Math.abs(tn.dot(fit.normal)) < 0.35) continue;

    r0.subVectors(p0, fit.center);
    r1.subVectors(p1, fit.center);
    r2.subVectors(p2, fit.center);
    let u0 = r0.dot(fit.right), v0 = r0.dot(fit.up), d0 = r0.dot(fit.normal);
    let u1 = r1.dot(fit.right), v1 = r1.dot(fit.up), d1 = r1.dot(fit.normal);
    let u2 = r2.dot(fit.right), v2 = r2.dot(fit.up), d2 = r2.dot(fit.normal);
    const cross = (u1 - u0) * (v2 - v0) - (v1 - v0) * (u2 - u0);
    if (Math.abs(cross) < 1e-8) continue;

    // Enforce CCW front-facing winding toward +Z (driver eye).
    if (cross < 0) {
      const tu = u1; u1 = u2; u2 = tu;
      const tv = v1; v1 = v2; v2 = tv;
      const td = d1; d1 = d2; d2 = td;
    }

    candidates.push({
      u0, v0, u1, v1, u2, v2,
      avgD: (d0 + d1 + d2) / 3,
      cu: (u0 + u1 + u2) / 3,
      cv: (v0 + v1 + v2) / 3,
      areaKey: Math.round(Math.abs(cross) * 1e7),
    });
  }

  if (!candidates.length) return null;
  // Prefer driver-facing triangles first when deduplicating thin double-walled panes.
  candidates.sort((a, b) => b.avgD - a.avgD);

  const seen = new Set();
  const positions = [];
  const normals = [];
  const uvs = [];
  const invU = 1 / uSpan;
  const invV = 1 / vSpan;

  for (const t of candidates) {
    const key = `${Math.round(t.cu * 5000)},${Math.round(t.cv * 5000)},${t.areaKey}`;
    if (seen.has(key)) continue;
    seen.add(key);

    positions.push(t.u0, t.v0, 0, t.u1, t.v1, 0, t.u2, t.v2, 0);
    normals.push(0, 0, 1, 0, 0, 1, 0, 0, 1);
    uvs.push(
      clamp(t.u0 * invU + 0.5, 0, 1), clamp(t.v0 * invV + 0.5, 0, 1),
      clamp(t.u1 * invU + 0.5, 0, 1), clamp(t.v1 * invV + 0.5, 0, 1),
      clamp(t.u2 * invU + 0.5, 0, 1), clamp(t.v2 * invV + 0.5, 0, 1),
    );
  }

  if (!positions.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function findCoverMesh(model, exactName, matName) {
  let byName = null;
  let byMat = null;
  model.traverse(node => {
    if (!node.isMesh || !node.geometry?.attributes?.position) return;
    if (node.name === exactName && !byName) byName = node;
    if (!byMat && node.material) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      if (mats.some(m => String(m?.name || '') === matName)) byMat = node;
    }
  });
  return byName || byMat;
}

function containsNode(ancestor, target) {
  let cur = target;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

function polar(cx, cy, r, angle) {
  return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
}

function strokeLine(ctx, a, b, color, width) {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

function strokeArc(ctx, cx, cy, r, a0, a1, color, width, cap = 'butt') {
  ctx.beginPath();
  ctx.arc(cx, cy, r, a0, a1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = cap;
  ctx.stroke();
}

function roundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawText(ctx, value, x, y, { size = 24, weight = 600, color = PALETTE.white, align = 'center', baseline = 'alphabetic' } = {}) {
  ctx.font = `${weight} ${size}px ${PALETTE.font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(String(value), x, y);
}

/** Pre-render static metallic bezel, obsidian dish, tick ring and numerals. */
function paintRoundGaugeStatic(canvas, redlineRpm = APEX_DISPLAY.defaultRedline) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Porsche round gauge requires Canvas 2D');
  const s = canvas.width;
  const cx = s * 0.5;
  const cy = s * 0.5;
  const outer = s * 0.495;
  const scale = s / GAUGE_RES;
  const maxK = APEX_DISPLAY.maxTachK;
  const redFrac = clamp(redlineRpm / (maxK * 1000), 0.5, 0.96);

  ctx.clearRect(0, 0, s, s);

  // Outer machined bezel ring.
  ctx.beginPath();
  ctx.arc(cx, cy, outer, 0, TAU);
  ctx.fillStyle = PALETTE.bezelOuter;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, outer - 6 * scale, 0, TAU);
  ctx.fillStyle = PALETTE.bezelInner;
  ctx.fill();

  // Deep obsidian dial substrate (subtle radial depth, never flat dead black).
  const dish = ctx.createRadialGradient(cx, cy - 16 * scale, 18 * scale, cx, cy, outer - 12 * scale);
  dish.addColorStop(0, PALETTE.bgInner);
  dish.addColorStop(0.68, PALETTE.bgMid);
  dish.addColorStop(1, PALETTE.bgOuter);
  ctx.beginPath();
  ctx.arc(cx, cy, outer - 13 * scale, 0, TAU);
  ctx.fillStyle = dish;
  ctx.fill();

  // Fine inner machined bevel ring.
  strokeArc(ctx, cx, cy, outer - 16 * scale, 0, TAU, '#364548', 2.5 * scale);

  // Tach base arc and redline arc.
  const arcR = 204 * scale;
  strokeArc(ctx, cx, cy, arcR, START_ANGLE, START_ANGLE + SWEEP_ANGLE, PALETTE.track, 13 * scale);
  strokeArc(ctx, cx, cy, arcR, START_ANGLE + SWEEP_ANGLE * redFrac, START_ANGLE + SWEEP_ANGLE, PALETTE.redlineDim, 13 * scale);

  // Ticks every 500 rpm; bold major ticks and legible numerals every 1000 rpm.
  const totalSteps = maxK * 2;
  for (let i = 0; i <= totalSteps; i++) {
    const f = i / totalSteps;
    const angle = START_ANGLE + SWEEP_ANGLE * f;
    const major = i % 2 === 0;
    const isRed = f >= redFrac;
    const innerR = (major ? 171 : 184) * scale;
    const outerR = 213 * scale;
    const col = isRed ? (major ? '#ef7f6b' : '#b85341') : (major ? PALETTE.tickMajor : PALETTE.tickMinor);
    strokeLine(ctx, polar(cx, cy, innerR, angle), polar(cx, cy, outerR, angle), col, (major ? 6.5 : 3.2) * scale);

    if (major) {
      const [tx, ty] = polar(cx, cy, 138 * scale, angle);
      drawText(ctx, i / 2, tx, ty + 1 * scale, {
        size: Math.round(35 * scale),
        weight: 700,
        color: isRed ? '#f59c8b' : PALETTE.label,
        baseline: 'middle',
      });
    }
  }

  // Subtle recessed center hub backing for crisp digital speed contrast.
  ctx.beginPath();
  ctx.arc(cx, cy, 98 * scale, 0, TAU);
  ctx.fillStyle = '#091013';
  ctx.fill();
  strokeArc(ctx, cx, cy, 98 * scale, 0, TAU, '#233236', 2.5 * scale);

  // Unbranded RPM micro-legend near 12 o'clock.
  drawText(ctx, '×1000', cx, cy - 64 * scale, {
    size: Math.round(17 * scale),
    weight: 600,
    color: PALETTE.muted,
    baseline: 'middle',
  });

  // Lower gear housing recess in the bottom sweep opening.
  roundedRect(ctx, cx - 50 * scale, cy + 128 * scale, 100 * scale, 64 * scale, 12 * scale);
  ctx.fillStyle = '#111b1e';
  ctx.fill();
  ctx.lineWidth = 2.5 * scale;
  ctx.strokeStyle = '#334549';
  ctx.stroke();

  // Gentle anti-reflective glass sheen along top-left rim.
  const sheen = ctx.createLinearGradient(0, 0, s * 0.72, s * 0.72);
  sheen.addColorStop(0, 'rgba(220, 238, 240, 0.06)');
  sheen.addColorStop(0.45, 'rgba(220, 238, 240, 0.015)');
  sheen.addColorStop(1, 'rgba(220, 238, 240, 0)');
  ctx.beginPath();
  ctx.arc(cx, cy, outer - 14 * scale, 0, TAU);
  ctx.fillStyle = sheen;
  ctx.fill();
}

/** Paint dynamic needle, swept RPM band, shift glow, speed km/h and gear. */
function paintRoundGaugeDynamic(canvas, staticCanvas, readout, { redlineRpm = APEX_DISPLAY.defaultRedline, shifting = false } = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const s = canvas.width;
  const cx = s * 0.5;
  const cy = s * 0.5;
  const scale = s / GAUGE_RES;
  const maxK = APEX_DISPLAY.maxTachK;
  const redFrac = clamp(redlineRpm / (maxK * 1000), 0.5, 0.96);
  const rpmFrac = clamp(readout.rpmFraction, 0, 1);
  const nearRed = rpmFrac >= redFrac * 0.92;
  const hot = shifting || nearRed;

  ctx.clearRect(0, 0, s, s);
  ctx.drawImage(staticCanvas, 0, 0, s, s);

  // Illuminated RPM sweep ring up to live engine speed.
  const arcR = 204 * scale;
  if (rpmFrac > 0.005) {
    const endA = START_ANGLE + SWEEP_ANGLE * Math.min(rpmFrac, redFrac);
    strokeArc(ctx, cx, cy, arcR, START_ANGLE, endA, hot ? PALETTE.needleHot : PALETTE.accent, 11 * scale);
    if (rpmFrac > redFrac) {
      strokeArc(ctx, cx, cy, arcR, START_ANGLE + SWEEP_ANGLE * redFrac, START_ANGLE + SWEEP_ANGLE * rpmFrac, '#ff6d50', 13 * scale);
    }
  }

  // Swept needle pointer riding outside the central digital speed disc so it
  // never covers the speed numerals at any RPM.
  const needleA = START_ANGLE + SWEEP_ANGLE * rpmFrac;
  const cos = Math.cos(needleA);
  const sin = Math.sin(needleA);
  const px = -sin;
  const py = cos;
  const innerN = 100 * scale;
  const outerN = 216 * scale;
  const halfBase = 8 * scale;
  const halfTip = 3 * scale;

  ctx.beginPath();
  ctx.moveTo(cx + cos * innerN - px * halfBase, cy + sin * innerN - py * halfBase);
  ctx.lineTo(cx + cos * outerN - px * halfTip, cy + sin * outerN - py * halfTip);
  ctx.lineTo(cx + cos * (outerN + 6 * scale), cy + sin * (outerN + 6 * scale));
  ctx.lineTo(cx + cos * outerN + px * halfTip, cy + sin * outerN + py * halfTip);
  ctx.lineTo(cx + cos * innerN + px * halfBase, cy + sin * innerN + py * halfBase);
  ctx.closePath();
  ctx.fillStyle = hot ? PALETTE.needleHot : PALETTE.needle;
  ctx.fill();

  // Digital speed readout centered inside hub disc (authoritative km/h).
  drawText(ctx, readout.kmh, cx, cy + 4 * scale, {
    size: Math.round(94 * scale),
    weight: 700,
    color: PALETTE.white,
    baseline: 'middle',
  });
  drawText(ctx, 'km/h', cx, cy + 56 * scale, {
    size: Math.round(23 * scale),
    weight: 600,
    color: PALETTE.muted,
    baseline: 'middle',
  });

  // Shift flash border highlight on gear pill.
  if (hot) {
    roundedRect(ctx, cx - 50 * scale, cy + 128 * scale, 100 * scale, 64 * scale, 12 * scale);
    ctx.lineWidth = 4 * scale;
    ctx.strokeStyle = shifting ? '#ffbe82' : PALETTE.needleHot;
    ctx.stroke();
  }

  // Engaged gear readout (R / N / 1..7) synced with HUD & powertrain.
  drawText(ctx, readout.gear, cx, cy + 162 * scale, {
    size: Math.round(52 * scale),
    weight: 700,
    color: hot ? '#ffd4a2' : PALETTE.accent,
    baseline: 'middle',
  });
}

function formatDriveModeLabel(driveMode) {
  return DRIVE_MODE_LABELS[String(driveMode || '').toLowerCase()] || '';
}

function addGlassSheen(ctx, x, y, rw, rh, r) {
  const sheen = ctx.createLinearGradient(x, y, x + rw * 0.68, y + rh * 0.72);
  sheen.addColorStop(0, 'rgba(220, 238, 240, 0.055)');
  sheen.addColorStop(0.45, 'rgba(220, 238, 240, 0.015)');
  sheen.addColorStop(1, 'rgba(220, 238, 240, 0)');
  if (r > 0) {
    roundedRect(ctx, x, y, rw, rh, r);
    ctx.fillStyle = sheen;
    ctx.fill();
  } else {
    ctx.fillStyle = sheen;
    ctx.fillRect(x, y, rw, rh);
  }
}

/**
 * Paint static chrome for the authentic wide central dashboard navigation
 * display (native ~3:1 layout matching verified V5 id2 at 512 x ~168).
 */
function paintCenterScreenStatic(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Porsche center screen requires Canvas 2D');
  const w = canvas.width;
  const h = canvas.height;
  const sx = w / 512;
  const sy = h / 168;
  const fs = Math.min(sx, sy);

  ctx.clearRect(0, 0, w, h);

  // Dark matte automotive glass background spanning full projected plane.
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#121b1f');
  bg.addColorStop(0.55, '#0a1013');
  bg.addColorStop(1, '#070c0f');
  roundedRect(ctx, 2 * sx, 2 * sy, w - 4 * sx, h - 4 * sy, 12 * fs);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 2 * fs;
  ctx.strokeStyle = '#334549';
  ctx.stroke();

  // Slim header bar hairline divider.
  strokeLine(ctx, [14 * sx, 26 * sy], [w - 14 * sx, 26 * sy], PALETTE.panelLine, 1.4 * fs);

  drawText(ctx, 'NAV', 16 * sx, 15 * sy, {
    size: Math.round(12 * fs),
    weight: 700,
    color: PALETTE.accent,
    align: 'left',
    baseline: 'middle',
  });

  // Dominant real navigation map frame (~75% width, full body height).
  roundedRect(ctx, 12 * sx, 31 * sy, 382 * sx, 127 * sy, 8 * fs);
  ctx.fillStyle = '#070d10';
  ctx.fill();
  ctx.lineWidth = 1.5 * fs;
  ctx.strokeStyle = '#2a3c40';
  ctx.stroke();

  // Compact right-side companion readout pod (speed / gear / real trip km).
  roundedRect(ctx, 404 * sx, 31 * sy, 96 * sx, 127 * sy, 8 * fs);
  ctx.fillStyle = PALETTE.panelFill;
  ctx.fill();
  ctx.lineWidth = 1.5 * fs;
  ctx.strokeStyle = PALETTE.panelLine;
  ctx.stroke();

  drawText(ctx, 'KM/H', 452 * sx, 43 * sy, {
    size: Math.round(10 * fs),
    weight: 600,
    color: PALETTE.muted,
    baseline: 'middle',
  });

  // Recessed gear pill inside companion pod.
  roundedRect(ctx, 423 * sx, 92 * sy, 58 * sx, 38 * sy, 8 * fs);
  ctx.fillStyle = '#111b1e';
  ctx.fill();
  ctx.lineWidth = 1.8 * fs;
  ctx.strokeStyle = '#334549';
  ctx.stroke();

  addGlassSheen(ctx, 3 * sx, 3 * sy, w - 6 * sx, h - 6 * sy, 11 * fs);
}

function strokeClippedPolyline(ctx, pts, layout, clip, color, width) {
  if (!Array.isArray(pts) || pts.length < 2) return;
  let drew = false;
  ctx.beginPath();
  for (let i = 0; i < pts.length - 1; i++) {
    const a = projectNavPoint(pts[i], layout);
    const b = projectNavPoint(pts[i + 1], layout);
    const seg = clipSegmentToRect(a[0], a[1], b[0], b[1], clip.left, clip.top, clip.right, clip.bottom);
    if (!seg) continue;
    ctx.moveTo(seg[0], seg[1]);
    ctx.lineTo(seg[2], seg[3]);
    drew = true;
  }
  if (!drew) return;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawNavArrow(ctx, x, y, angleRad, fs) {
  const fx = Math.sin(angleRad);
  const fy = -Math.cos(angleRad);
  const rx = Math.cos(angleRad);
  const ry = Math.sin(angleRad);
  const pt = (r, f) => [
    x + (r * rx + f * fx) * fs,
    y + (r * ry + f * fy) * fs,
  ];
  const tip = pt(0, 9.5);
  const rightWing = pt(6.8, -6.5);
  const notch = pt(0, -3.2);
  const leftWing = pt(-6.8, -6.5);

  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  ctx.lineTo(rightWing[0], rightWing[1]);
  ctx.lineTo(notch[0], notch[1]);
  ctx.lineTo(leftWing[0], leftWing[1]);
  ctx.closePath();
  ctx.strokeStyle = '#060a0d';
  ctx.lineWidth = 3 * fs;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.fillStyle = PALETTE.accent;
  ctx.fill();
}

function paintCenterScreenDynamic(canvas, staticCanvas, readout, {
  redlineRpm = APEX_DISPLAY.defaultRedline,
  shifting = false,
  statusTag = '',
  driveTag = '',
  tripKm = null,
  navModel = null,
} = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const sx = w / 512;
  const sy = h / 168;
  const fs = Math.min(sx, sy);

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(staticCanvas, 0, 0, w, h);

  // Header metadata: real drive mode, optional REV badge, real compass, weather.
  if (driveTag) {
    drawText(ctx, driveTag, 56 * sx, 15 * sy, {
      size: Math.round(10 * fs),
      weight: 600,
      color: PALETTE.muted,
      align: 'left',
      baseline: 'middle',
    });
  }
  const showRev = !!(navModel?.reversing || readout.gear === 'R');
  if (showRev) {
    drawText(ctx, 'REV', 258 * sx, 15 * sy, {
      size: Math.round(10 * fs),
      weight: 700,
      color: PALETTE.needleHot,
      align: 'center',
      baseline: 'middle',
    });
  }
  if (navModel?.compass) {
    const degText = String(navModel.compass.degrees).padStart(3, '0');
    drawText(ctx, `${navModel.compass.cardinal} ${degText}°`, 392 * sx, 15 * sy, {
      size: Math.round(11 * fs),
      weight: 600,
      color: PALETTE.tickMajor,
      align: 'right',
      baseline: 'middle',
    });
  }
  if (statusTag) {
    drawText(ctx, statusTag.toUpperCase(), 496 * sx, 15 * sy, {
      size: Math.round(10 * fs),
      weight: 600,
      color: PALETTE.muted,
      align: 'right',
      baseline: 'middle',
    });
  }

  // Real navigation map viewport (or explicit unavailable state — never synthetic).
  const mapX = 12 * sx;
  const mapY = 31 * sy;
  const mapW = 382 * sx;
  const mapH = 127 * sy;
  const clip = {
    left: mapX + 2 * fs,
    top: mapY + 2 * fs,
    right: mapX + mapW - 2 * fs,
    bottom: mapY + mapH - 2 * fs,
  };

  if (!navModel) {
    const cx = mapX + mapW * 0.5;
    const cy = mapY + mapH * 0.5;
    strokeLine(ctx, [cx - 10 * fs, cy], [cx + 10 * fs, cy], '#24353a', 1.2 * fs);
    strokeLine(ctx, [cx, cy - 10 * fs], [cx, cy + 10 * fs], '#24353a', 1.2 * fs);
    drawText(ctx, 'NAVIGATION UNAVAILABLE', cx, cy - 9 * sy, {
      size: Math.round(12 * fs),
      weight: 700,
      color: '#9db1b2',
      baseline: 'middle',
    });
    drawText(ctx, 'AWAITING POSITION', cx, cy + 11 * sy, {
      size: Math.round(10 * fs),
      weight: 600,
      color: '#6b7d80',
      baseline: 'middle',
    });
  } else {
    const scale = NAV_DEFAULTS.scalePxPerM * fs;
    const layout = {
      originX: mapX + mapW * 0.5,
      originY: mapY + mapH - 27 * sy,
      scale,
    };

    // Subtle range gridlines tied strictly to isotropic metric scale.
    for (const rangeM of [50, 100, 150]) {
      const gy = layout.originY - rangeM * scale;
      if (gy > clip.top && gy < clip.bottom) {
        strokeLine(ctx, [clip.left, gy], [clip.right, gy], '#122126', 1 * fs);
      }
    }
    strokeLine(ctx, [layout.originX, clip.top], [layout.originX, clip.bottom], '#0f1c20', 1 * fs);

    // Projected real road ribbon: muted behind driver, bright ahead.
    const roadWidthPx = Math.max(8 * fs, navModel.roadWidthM * scale);
    strokeClippedPolyline(ctx, navModel.behind, layout, clip, '#1f2e32', roadWidthPx + 2.4 * fs);
    strokeClippedPolyline(ctx, navModel.behind, layout, clip, '#334a50', roadWidthPx);
    strokeClippedPolyline(ctx, navModel.behind, layout, clip, '#5f7d82', 1.5 * fs);

    strokeClippedPolyline(ctx, navModel.ahead, layout, clip, '#213a3b', roadWidthPx + 2.8 * fs);
    strokeClippedPolyline(ctx, navModel.ahead, layout, clip, '#466c72', roadWidthPx);
    strokeClippedPolyline(ctx, navModel.ahead, layout, clip, PALETTE.mint, 1.9 * fs);

    // Actual driver heading arrow at local tangent origin.
    drawNavArrow(ctx, layout.originX, layout.originY, navModel.arrowRotationRad, fs);

    // Crisp metric scale mark in bottom-left corner of map viewport.
    const barPx = NAV_DEFAULTS.scaleBarM * scale;
    const bx0 = mapX + 10 * sx;
    const bx1 = bx0 + barPx;
    const by = mapY + mapH - 10 * sy;
    strokeLine(ctx, [bx0, by], [bx1, by], '#a9bfc1', 1.6 * fs);
    strokeLine(ctx, [bx0, by - 4 * sy], [bx0, by], '#a9bfc1', 1.4 * fs);
    strokeLine(ctx, [bx1, by - 4 * sy], [bx1, by], '#a9bfc1', 1.4 * fs);
    drawText(ctx, `${NAV_DEFAULTS.scaleBarM} m`, (bx0 + bx1) * 0.5, by - 8 * sy, {
      size: Math.round(9 * fs),
      weight: 600,
      color: '#a9bfc1',
      baseline: 'middle',
    });
  }

  // Compact right-side speed, gear and real trip readout (authoritative telemetry).
  drawText(ctx, readout.kmh, 452 * sx, 68 * sy, {
    size: Math.round(36 * fs),
    weight: 700,
    color: PALETTE.white,
    baseline: 'middle',
  });

  const redFrac = clamp(redlineRpm / (APEX_DISPLAY.maxTachK * 1000), 0.5, 0.96);
  const hot = shifting || readout.rpmFraction >= redFrac * 0.92;
  if (hot) {
    roundedRect(ctx, 423 * sx, 92 * sy, 58 * sx, 38 * sy, 8 * fs);
    ctx.lineWidth = 2.6 * fs;
    ctx.strokeStyle = shifting ? '#ffbe82' : PALETTE.needleHot;
    ctx.stroke();
  }
  drawText(ctx, readout.gear, 452 * sx, 111 * sy, {
    size: Math.round(26 * fs),
    weight: 700,
    color: hot ? '#ffd4a2' : PALETTE.accent,
    baseline: 'middle',
  });

  if (tripKm !== null) {
    drawText(ctx, `${tripKm.toFixed(2)} KM`, 452 * sx, 145 * sy, {
      size: Math.round(10 * fs),
      weight: 600,
      color: PALETTE.mint,
      baseline: 'middle',
    });
  }
}

/**
 * Paint static chrome for an angled side wing cluster (`left` or `right`).
 * Primary content sits in the outer ~70% safe zone away from the inner edge
 * where the central round tachometer bezel overlaps in depth.
 */
function paintSideClusterStatic(canvas, side) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(`Porsche ${side} side cluster requires Canvas 2D`);
  const w = canvas.width;
  const h = canvas.height;
  const sx = w / 320;
  const sy = h / 210;
  const fs = Math.min(sx, sy);

  ctx.clearRect(0, 0, w, h);

  // Full obsidian glass substrate with soft radial warmth toward outer pod.
  const cx = side === 'left' ? w * 0.34 : w * 0.66;
  const bg = ctx.createRadialGradient(cx, h * 0.45, 16 * fs, cx, h * 0.5, w * 0.72);
  bg.addColorStop(0, '#131d21');
  bg.addColorStop(0.65, '#0b1215');
  bg.addColorStop(1, '#060a0d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal hairline bands framing the safe telemetry pod.
  const x0 = side === 'left' ? 30 * sx : 82 * sx;
  const x1 = side === 'left' ? 236 * sx : 290 * sx;

  strokeLine(ctx, [x0, 32 * sy], [x1, 32 * sy], '#2a3c40', 2 * fs);
  strokeLine(ctx, [x0, 178 * sy], [x1, 178 * sy], '#243438', 1.5 * fs);

  if (side === 'left') {
    drawText(ctx, 'SPEED', x0, 50 * sy, {
      size: Math.round(14 * fs),
      weight: 700,
      color: PALETTE.accent,
      align: 'left',
      baseline: 'middle',
    });
    drawText(ctx, 'KM/H', x1, 50 * sy, {
      size: Math.round(13 * fs),
      weight: 600,
      color: PALETTE.muted,
      align: 'right',
      baseline: 'middle',
    });
    drawText(ctx, 'THR', x0, 152 * sy, {
      size: Math.round(12 * fs),
      weight: 600,
      color: PALETTE.muted,
      align: 'left',
      baseline: 'middle',
    });
  } else {
    drawText(ctx, 'ENGINE', x0, 50 * sy, {
      size: Math.round(14 * fs),
      weight: 700,
      color: PALETTE.accent,
      align: 'left',
      baseline: 'middle',
    });
    drawText(ctx, 'GEAR', x1, 50 * sy, {
      size: Math.round(13 * fs),
      weight: 600,
      color: PALETTE.muted,
      align: 'right',
      baseline: 'middle',
    });
    roundedRect(ctx, x1 - 54 * sx, 68 * sy, 54 * sx, 54 * sy, 10 * fs);
    ctx.fillStyle = '#111b1e';
    ctx.fill();
    ctx.lineWidth = 2 * fs;
    ctx.strokeStyle = '#334549';
    ctx.stroke();
    strokeLine(ctx, [x0, 146 * sy], [x1, 146 * sy], '#203034', 1.2 * fs);
  }

  addGlassSheen(ctx, 0, 0, w, h, 0);
}

function paintSideClusterDynamic(canvas, staticCanvas, side, readout, {
  redlineRpm = APEX_DISPLAY.defaultRedline,
  shifting = false,
  throttle = null,
  tripKm = null,
  driveTag = '',
} = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const sx = w / 320;
  const sy = h / 210;
  const fs = Math.min(sx, sy);

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(staticCanvas, 0, 0, w, h);

  const x0 = side === 'left' ? 30 * sx : 82 * sx;
  const x1 = side === 'left' ? 236 * sx : 290 * sx;
  const span = x1 - x0;
  const redFrac = clamp(redlineRpm / (APEX_DISPLAY.maxTachK * 1000), 0.5, 0.96);
  const hot = shifting || readout.rpmFraction >= redFrac * 0.92;

  if (side === 'left') {
    drawText(ctx, readout.kmh, x0 + span * 0.5, 95 * sy, {
      size: Math.round(62 * fs),
      weight: 700,
      color: PALETTE.white,
      baseline: 'middle',
    });

    const barY = 128 * sy;
    const barH = 10 * sy;
    const spdFrac = clamp(readout.kmh / APEX_DISPLAY.maxSpeedKmh, 0, 1);
    roundedRect(ctx, x0, barY, span, barH, 5 * fs);
    ctx.fillStyle = '#1f2e32';
    ctx.fill();
    if (spdFrac > 0.005) {
      roundedRect(ctx, x0, barY, Math.max(8 * fs, span * spdFrac), barH, 5 * fs);
      ctx.fillStyle = PALETTE.mint;
      ctx.fill();
    }

    if (throttle !== null) {
      const tx = x0 + 38 * sx;
      const tw = span - 82 * sx;
      const ty = 148 * sy;
      const th = 8 * sy;
      roundedRect(ctx, tx, ty, tw, th, 4 * fs);
      ctx.fillStyle = '#1c2a2e';
      ctx.fill();
      if (throttle > 0.01) {
        roundedRect(ctx, tx, ty, Math.max(6 * fs, tw * throttle), th, 4 * fs);
        ctx.fillStyle = hot ? PALETTE.needleHot : PALETTE.accent;
        ctx.fill();
      }
      drawText(ctx, `${Math.round(throttle * 100)}%`, x1, 152 * sy, {
        size: Math.round(12 * fs),
        weight: 600,
        color: throttle > 0.01 ? PALETTE.label : PALETTE.muted,
        align: 'right',
        baseline: 'middle',
      });
    }
  } else {
    drawText(ctx, readout.rpm, x0, 86 * sy, {
      size: Math.round(36 * fs),
      weight: 700,
      color: hot ? '#ffd4a2' : PALETTE.white,
      align: 'left',
      baseline: 'middle',
    });
    drawText(ctx, 'RPM', x0, 110 * sy, {
      size: Math.round(12 * fs),
      weight: 600,
      color: PALETTE.muted,
      align: 'left',
      baseline: 'middle',
    });

    const pillX = x1 - 54 * sx;
    if (hot) {
      roundedRect(ctx, pillX, 68 * sy, 54 * sx, 54 * sx, 10 * fs);
      ctx.lineWidth = 3 * fs;
      ctx.strokeStyle = shifting ? '#ffbe82' : PALETTE.needleHot;
      ctx.stroke();
    }
    drawText(ctx, readout.gear, pillX + 27 * sx, 96 * sy, {
      size: Math.round(38 * fs),
      weight: 700,
      color: hot ? '#ffd4a2' : PALETTE.accent,
      baseline: 'middle',
    });

    const segs = 8;
    const by = 128 * sy;
    const bh = 11 * sy;
    const step = span / segs;
    for (let i = 0; i < segs; i++) {
      const f = (i + 0.5) / segs;
      const on = f <= readout.rpmFraction;
      const isRed = f >= redFrac;
      ctx.fillStyle = on ? (isRed ? PALETTE.needleHot : PALETTE.accent) : (isRed ? '#3c2522' : '#1d2c30');
      ctx.fillRect(x0 + i * step + 1.5 * sx, by, Math.max(2 * sx, step - 3 * sx), bh);
    }

    if (shifting) {
      drawText(ctx, 'SHIFT', x0, 162 * sy, {
        size: Math.round(13 * fs),
        weight: 700,
        color: PALETTE.needleHot,
        align: 'left',
        baseline: 'middle',
      });
    } else if (driveTag) {
      drawText(ctx, driveTag, x0, 162 * sy, {
        size: Math.round(11 * fs),
        weight: 600,
        color: PALETTE.muted,
        align: 'left',
        baseline: 'middle',
      });
    }
    if (tripKm !== null) {
      drawText(ctx, `${tripKm.toFixed(2)} KM`, x1, 162 * sy, {
        size: Math.round(12 * fs),
        weight: 600,
        color: PALETTE.mint,
        align: 'right',
        baseline: 'middle',
      });
    }
  }
}

function makeInstrumentMaterial(texture) {
  return new THREE.MeshBasicMaterial({
    map: texture,
    toneMapped: false,
    fog: false,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

function buildRoundGaugeDisplay(model, bodyGroup, eyePosInRoot, canvasFactory, profileRedline) {
  const coverMesh = findCoverMesh(model, 'body_gauge_cover', 'mat_cab_gauge_cover');
  if (!coverMesh) {
    return { ok: false, reason: 'gauge-cover-mesh-missing', mount: null };
  }

  const mountHost = bodyGroup && containsNode(bodyGroup, coverMesh) ? bodyGroup : model;
  const toHost = mountHost.matrixWorld.clone().invert();
  const points = getMeshLocalPoints(coverMesh, toHost);
  if (points.length < 3) {
    return { ok: false, reason: 'gauge-cover-no-vertices', mount: null };
  }

  const eyeInHost = eyePosInRoot.clone();
  model.localToWorld(eyeInHost);
  mountHost.worldToLocal(eyeInHost);

  const fit = fitPlaneFromPoints(points, eyeInHost, { minNormalZ: GAUGE_GATE.minNormalZ });
  if (!fit) {
    return { ok: false, reason: 'gauge-plane-fit-failed', mount: null };
  }

  const measuredDiameter = Math.min(fit.uSpan, fit.vSpan);
  if (!Number.isFinite(measuredDiameter) || measuredDiameter < GAUGE_GATE.minDiameter || measuredDiameter > GAUGE_GATE.maxDiameter) {
    return { ok: false, reason: 'gauge-diameter-out-of-range', mount: null };
  }

  // Place gauge face cleanly in front of the cover face (toward driver +Z) to avoid clipping.
  const radius = clamp(
    measuredDiameter * 0.5 * GAUGE_GATE.diameterFill,
    0.032,
    GAUGE_GATE.targetDiameter * 0.5 + 0.002
  );
  // Check frontmost vertex inside the actual face disc region.
  const tmp = new THREE.Vector3();
  let faceMaxD = -Infinity;
  for (const p of points) {
    tmp.subVectors(p, fit.center);
    if (Math.hypot(tmp.dot(fit.right), tmp.dot(fit.up)) <= radius * 1.05) {
      faceMaxD = Math.max(faceMaxD, tmp.dot(fit.normal));
    }
  }
  const refD = Number.isFinite(faceMaxD)
    ? (fit.thickness <= GAUGE_GATE.maxThicknessForExactFront ? faceMaxD : Math.min(faceMaxD, fit.p90D))
    : fit.maxD;
  const offsetD = refD + FRONT_OFFSET_M;

  const facePos = fit.center.clone().addScaledVector(fit.normal, offsetD);
  const staticCanvas = canvasFactory(GAUGE_RES, GAUGE_RES);
  paintRoundGaugeStatic(staticCanvas, profileRedline);
  const dynamicCanvas = canvasFactory(GAUGE_RES, GAUGE_RES);
  const texture = makeCanvasTexture(dynamicCanvas);
  const geometry = new THREE.CircleGeometry(radius, 48);
  const material = makeInstrumentMaterial(texture);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'porsche-instrument-round-tach';
  mesh.position.copy(facePos);
  mesh.quaternion.copy(fit.quaternion);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = true;

  return {
    ok: true,
    reason: 'mounted',
    mountHost,
    mesh,
    geometry,
    material,
    texture,
    staticCanvas,
    dynamicCanvas,
    info: {
      coverMesh: coverMesh.name,
      hostName: mountHost.name || '(model)',
      center: facePos.toArray().map(n => Number(n.toFixed(4))),
      normal: fit.normal.toArray().map(n => Number(n.toFixed(4))),
      diameter: Number((radius * 2).toFixed(4)),
      measuredDiameter: Number(measuredDiameter.toFixed(4)),
      coverThickness: Number(fit.thickness.toFixed(4)),
      frontOffset: FRONT_OFFSET_M,
      usedFallbackNormal: fit.usedFallbackNormal,
      vertexCount: fit.vertexCount,
    },
  };
}

function buildScreenCoverDisplays(model, bodyGroup, eyePosInRoot, vehicleCenterInModel, canvasFactory) {
  const coverMesh = findCoverMesh(model, 'body_screen_cover', 'mat_cab_screen_cover');
  if (!coverMesh) {
    return {
      centerOk: false,
      centerReason: 'screen-cover-mesh-missing',
      centerComponents: [],
      centerDisplay: null,
      sideComponents: [],
      leftDisplay: null,
      rightDisplay: null,
    };
  }

  const isBodySuspension = !!(bodyGroup && bodyGroup.name === 'coastline-body-suspension' && containsNode(bodyGroup, coverMesh));
  const mountHost = bodyGroup && containsNode(bodyGroup, coverMesh) ? bodyGroup : model;
  const toHost = mountHost.matrixWorld.clone().invert();
  const eyeInHost = eyePosInRoot.clone();
  model.localToWorld(eyeInHost);
  mountHost.worldToLocal(eyeInHost);

  const centerInHost = vehicleCenterInModel.clone();
  model.localToWorld(centerInHost);
  mountHost.worldToLocal(centerInHost);

  const components = extractConnectedComponents(coverMesh, toHost, eyeInHost);
  const centerReport = [];
  const centerAccepted = [];

  for (const comp of components) {
    const verdict = classifyCenterScreenComponent(comp, centerInHost, { isBodySuspension });
    centerReport.push({
      id: comp.id,
      tris: comp.triangles,
      center: comp.center.toArray().map(n => Number(n.toFixed(4))),
      size: comp.size.toArray().map(n => Number(n.toFixed(4))),
      normal: comp.fit ? comp.fit.normal.toArray().map(n => Number(n.toFixed(4))) : null,
      thickness: comp.fit ? Number(comp.fit.thickness.toFixed(4)) : null,
      ok: verdict.ok,
      reason: verdict.reason,
    });
    if (verdict.ok) centerAccepted.push({ comp, verdict });
  }

  let centerDisplay = null;
  let centerReason = 'no-safe-center-component';
  let chosenCenterComp = null;

  if (centerAccepted.length) {
    centerAccepted.sort((a, b) => (b.verdict.width * b.verdict.height) - (a.verdict.width * a.verdict.height));
    const best = centerAccepted[0];
    const fit = best.comp.fit;
    const geometry = buildPlanarComponentGeometry(best.comp, fit);
    if (geometry) {
      const screenW = best.verdict.width;
      const screenH = best.verdict.height;
      const canvasW = SCREEN_MAX_W;
      const canvasH = Math.max(128, Math.round(canvasW * (screenH / screenW)));

      const facePos = fit.center.clone().addScaledVector(fit.normal, fit.maxD + FRONT_OFFSET_M);
      const staticCanvas = canvasFactory(canvasW, canvasH);
      paintCenterScreenStatic(staticCanvas);
      const dynamicCanvas = canvasFactory(canvasW, canvasH);
      const texture = makeCanvasTexture(dynamicCanvas);
      const material = makeInstrumentMaterial(texture);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'porsche-instrument-center-screen';
      mesh.position.copy(facePos);
      mesh.quaternion.copy(fit.quaternion);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = true;

      chosenCenterComp = best.comp;
      centerReason = 'mounted';
      centerDisplay = {
        mountHost,
        mesh,
        geometry,
        material,
        texture,
        staticCanvas,
        dynamicCanvas,
        info: {
          coverMesh: coverMesh.name,
          hostName: mountHost.name || '(model)',
          componentId: best.comp.id,
          componentTris: best.comp.triangles,
          gateReason: best.verdict.reason,
          center: facePos.toArray().map(n => Number(n.toFixed(4))),
          normal: fit.normal.toArray().map(n => Number(n.toFixed(4))),
          width: Number(screenW.toFixed(4)),
          height: Number(screenH.toFixed(4)),
          aspect: Number(best.verdict.aspect.toFixed(4)),
          coverThickness: Number(fit.thickness.toFixed(4)),
          frontOffset: FRONT_OFFSET_M,
          canvasSize: [canvasW, canvasH],
        },
      };
    } else {
      centerReason = 'center-geometry-failed';
    }
  }

  // Classify independent angled side wing clusters (disjoint from center screen).
  const sideReport = [];
  const sideBest = { left: null, right: null };
  for (const comp of components) {
    if (comp === chosenCenterComp) {
      sideReport.push({ id: comp.id, tris: comp.triangles, ok: false, reason: 'claimed-by-center' });
      continue;
    }
    const verdict = classifySideClusterComponent(comp, centerInHost, { isBodySuspension });
    sideReport.push({
      id: comp.id,
      tris: comp.triangles,
      center: comp.center.toArray().map(n => Number(n.toFixed(4))),
      size: comp.size.toArray().map(n => Number(n.toFixed(4))),
      normal: comp.fit ? comp.fit.normal.toArray().map(n => Number(n.toFixed(4))) : null,
      thickness: comp.fit ? Number(comp.fit.thickness.toFixed(4)) : null,
      ok: verdict.ok,
      reason: verdict.reason,
      side: verdict.side || null,
    });
    if (verdict.ok && verdict.side) {
      const prev = sideBest[verdict.side];
      if (!prev || verdict.normalDot > prev.verdict.normalDot) {
        sideBest[verdict.side] = { comp, verdict };
      }
    }
  }

  const buildSide = (slot) => {
    const entry = sideBest[slot];
    if (!entry) return null;
    const { comp, verdict } = entry;
    const fit = comp.fit;
    const geometry = buildPlanarComponentGeometry(comp, fit);
    if (!geometry) return null;

    const panelW = verdict.width;
    const panelH = verdict.height;
    const canvasW = SIDE_MAX_W;
    const canvasH = Math.max(128, Math.round(canvasW * (panelH / panelW)));
    const facePos = fit.center.clone().addScaledVector(fit.normal, fit.maxD + FRONT_OFFSET_M);
    const staticCanvas = canvasFactory(canvasW, canvasH);
    paintSideClusterStatic(staticCanvas, slot);
    const dynamicCanvas = canvasFactory(canvasW, canvasH);
    const texture = makeCanvasTexture(dynamicCanvas);
    const material = makeInstrumentMaterial(texture);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = verdict.meshName;
    mesh.position.copy(facePos);
    mesh.quaternion.copy(fit.quaternion);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;

    return {
      side: slot,
      mountHost,
      mesh,
      geometry,
      material,
      texture,
      staticCanvas,
      dynamicCanvas,
      info: {
        coverMesh: coverMesh.name,
        hostName: mountHost.name || '(model)',
        componentId: comp.id,
        componentTris: comp.triangles,
        gateReason: verdict.reason,
        side: slot,
        center: facePos.toArray().map(n => Number(n.toFixed(4))),
        normal: fit.normal.toArray().map(n => Number(n.toFixed(4))),
        width: Number(panelW.toFixed(4)),
        height: Number(panelH.toFixed(4)),
        aspect: Number(verdict.aspect.toFixed(4)),
        coverThickness: Number(fit.thickness.toFixed(4)),
        frontOffset: FRONT_OFFSET_M,
        canvasSize: [canvasW, canvasH],
      },
    };
  };

  return {
    centerOk: !!centerDisplay,
    centerReason,
    centerComponents: centerReport,
    centerDisplay,
    sideComponents: sideReport,
    leftDisplay: buildSide('left'),
    rightDisplay: buildSide('right'),
  };
}

/**
 * Inspect the normalized Porsche model and mount live CanvasTexture physical
 * instruments onto `body_gauge_cover` and verified `body_screen_cover`
 * components (center wide display id2, left/right angled side pods id1/id0).
 * Maximum 3 new dynamic canvases/draws beyond the V44 round gauge.
 * Returns cleanly when Canvas 2D is unavailable (e.g. headless Node without factory).
 */
export function buildPorscheInstruments(model, {
  bodyGroup = null,
  eyeLocalInModel = new THREE.Vector3(-0.3399, 1.0505, 0.2775),
  vehicleCenterInModel = new THREE.Vector3(0, 0, 0),
  canvasFactory,
  carType = 'apex',
} = {}) {
  const instrumentCar=carType==='porsche'?'porsche':'apex';
  const profileRedline=instrumentCar==='porsche'?7600:APEX_DISPLAY.defaultRedline;
  const profileIdle=instrumentCar==='porsche'?850:APEX_DISPLAY.defaultIdle;
  const hasCanvas = canCreateInstrumentCanvas(canvasFactory);
  const factory = canvasFactory || defaultCanvasFactory;
  model.updateMatrixWorld(true);
  bodyGroup?.updateMatrixWorld(true);

  if (!hasCanvas) {
    return {
      carType: instrumentCar,
      profileRedline,
      mounted: false,
      gaugeMounted: false,
      centerScreenMounted: false,
      leftClusterMounted: false,
      rightClusterMounted: false,
      sideClustersMounted: false,
      newDynamicCanvasCount: 0,
      reason: 'canvas-unavailable',
      gauge: null,
      screen: null,
      leftCluster: null,
      rightCluster: null,
      centerScreenReason: 'canvas-unavailable',
      components: [],
      sideClusterComponents: [],
      meshes: [],
      ownedGeometries: [],
      ownedMaterials: [],
      ownedTextures: [],
      active: false,
      lightValue: 0,
      elapsed: 1e4,
      screenElapsed: 1e4,
      leftElapsed: 1e4,
      rightElapsed: 1e4,
      stamp: '',
      screenStamp: '',
      leftStamp: '',
      rightStamp: '',
      navKey: '',
      navRoadX: null,
      navRoadMetric: null,
      navModel: null,
      paintCount: 0,
      screenPaintCount: 0,
      leftClusterPaintCount: 0,
      rightClusterPaintCount: 0,
      readout: null,
      paintedReadout: null,
      disposed: false,
    };
  }

  const gaugeRes = buildRoundGaugeDisplay(model, bodyGroup, eyeLocalInModel, factory, profileRedline);
  const screenCoverRes = buildScreenCoverDisplays(model, bodyGroup, eyeLocalInModel, vehicleCenterInModel, factory);

  const ownedGeometries = [];
  const ownedMaterials = [];
  const ownedTextures = [];
  const meshes = [];
  let newDynamicCanvasCount = 0;

  if (gaugeRes.ok) {
    gaugeRes.mountHost.add(gaugeRes.mesh);
    gaugeRes.mesh.visible = false;
    ownedGeometries.push(gaugeRes.geometry);
    ownedMaterials.push(gaugeRes.material);
    ownedTextures.push(gaugeRes.texture);
    meshes.push(gaugeRes.mesh);
  }

  const registerNewPanel = (panel) => {
    if (!panel) return false;
    if (newDynamicCanvasCount >= MAX_NEW_DYNAMIC_CANVASES) {
      panel.texture.dispose?.();
      panel.material.dispose?.();
      panel.geometry.dispose?.();
      return false;
    }
    panel.mountHost.add(panel.mesh);
    panel.mesh.visible = false;
    ownedGeometries.push(panel.geometry);
    ownedMaterials.push(panel.material);
    ownedTextures.push(panel.texture);
    meshes.push(panel.mesh);
    newDynamicCanvasCount++;
    return true;
  };

  const centerMounted = registerNewPanel(screenCoverRes.centerDisplay);
  const leftMounted = registerNewPanel(screenCoverRes.leftDisplay);
  const rightMounted = registerNewPanel(screenCoverRes.rightDisplay);

  const state = {
    carType: instrumentCar,
    profileRedline,
    mounted: !!(gaugeRes.ok || centerMounted || leftMounted || rightMounted),
    gaugeMounted: !!gaugeRes.ok,
    centerScreenMounted: centerMounted,
    leftClusterMounted: leftMounted,
    rightClusterMounted: rightMounted,
    sideClustersMounted: leftMounted && rightMounted,
    newDynamicCanvasCount,
    reason: gaugeRes.ok ? 'mounted' : gaugeRes.reason,
    centerScreenReason: screenCoverRes.centerReason,
    gauge: gaugeRes.ok ? gaugeRes : null,
    screen: centerMounted ? screenCoverRes.centerDisplay : null,
    leftCluster: leftMounted ? screenCoverRes.leftDisplay : null,
    rightCluster: rightMounted ? screenCoverRes.rightDisplay : null,
    components: screenCoverRes.centerComponents || [],
    sideClusterComponents: screenCoverRes.sideComponents || [],
    meshes,
    ownedGeometries,
    ownedMaterials,
    ownedTextures,
    active: false,
    lightValue: 0,
    elapsed: 1e4,
    screenElapsed: 1e4,
    leftElapsed: 1e4,
    rightElapsed: 1e4,
    stamp: '',
    screenStamp: '',
    leftStamp: '',
    rightStamp: '',
    navKey: '',
    navRoadX: null,
    navRoadMetric: null,
    navModel: null,
    paintCount: 0,
    screenPaintCount: 0,
    leftClusterPaintCount: 0,
    rightClusterPaintCount: 0,
    readout: null,
    paintedReadout: null,
    disposed: false,
  };

  if (state.mounted) {
    updatePorscheInstruments(state, { speed: 0, gear: 'N', rpm: profileIdle, redline: profileRedline, dt: 1, force: true, active: false });
  }
  return state;
}

/**
 * Update the Porsche cockpit CanvasTexture instruments with live powertrain
 * telemetry. Redraws/uploads each panel independently only when its own
 * readings change and capped at 14 Hz. Zero per-frame geometry, material, or
 * texture allocations.
 */
export function updatePorscheInstruments(state, {
  speed = 0,
  gear,
  rpm,
  redline,
  shifting = false,
  throttle,
  distance,
  driveMode = '',
  weatherLabel = '',
  x,
  z,
  heading,
  freeRoam = false,
  reversing = false,
  roadX,
  roadMetric,
  phase = 0.5,
  atmosphereNight,
  cloudCover = 0,
  dt = 1 / 60,
  force = false,
  forceDisplay = false,
  active = true,
  quality = 'high',
} = {}) {
  if (!state || state.disposed || !state.mounted) return null;

  const wasActive = state.active;
  const isVisible = active === true && quality === 'high';
  state.active = isVisible;
  for (const m of state.meshes) m.visible = isVisible;

  const hasThrottle = Number.isFinite(throttle);
  const safeThrottle = hasThrottle ? clamp(throttle, 0, 1) : null;
  const hasDistance = Number.isFinite(distance) && distance >= 0;
  const tripKm = hasDistance ? distance / 1000 : null;
  const driveTag = formatDriveModeLabel(driveMode);
  const statusTag = weatherLabel ? String(weatherLabel).slice(0, 14) : '';

  const modelReadout = cockpitReadout(state.carType==='porsche'?'porsche':'apex', { speed, gear, rpm, throttle: safeThrottle ?? 0 });
  // Physical desktop tachometer uses a fixed 10k face for both vehicle tunes.
  const readout = { ...modelReadout, rpmFraction: clamp(modelReadout.rpm/(APEX_DISPLAY.maxTachK*1000),0,1) };
  state.readout = readout;

  // Skip canvas work completely when hidden (chase view, garage, or non-High).
  if (!isVisible && !force) return readout;

  // Backlight adaptation follows existing day/night phase semantics.
  const sunlight = Math.sin((finite(phase, 0.5) - 0.25) * TAU);
  const phaseNight = 1 - clamp((sunlight + 0.14) / 0.38, 0, 1);
  const nightness = clamp(finite(atmosphereNight, phaseNight), 0, 1);
  state.lightValue = adaptInstrumentLight(state.lightValue, instrumentLightTarget(nightness, cloudCover), dt, force);
  const gain = 1 - 0.22 * state.lightValue;
  for (const mat of state.ownedMaterials) mat.color.setScalar(gain);

  const safeRedline = clamp(finite(redline, state.profileRedline??APEX_DISPLAY.defaultRedline), 3000, 10000);
  const isShifting = shifting === true;
  const isReversing = reversing === true;
  const rpmBucket = Math.round(readout.rpm / 25);
  const thrBucket = safeThrottle !== null ? Math.round(safeThrottle * 20) : -1;
  const tripHundredths = tripKm !== null ? Math.round(tripKm * 100) : -1;
  const redFrac = clamp(safeRedline / (APEX_DISPLAY.maxTachK * 1000), 0.5, 0.96);
  const isHot = isShifting || readout.rpmFraction >= redFrac * 0.92;
  const hasRouteFn = typeof roadX === 'function';
  const navKey = hasRouteFn
    ? navQuantizedKey({ x, z, heading, freeRoam, reversing: isReversing })
    : 'invalid';

  const stamp = `${readout.kmh}/${readout.gear}/${rpmBucket}/${isShifting ? 1 : 0}`;
  const navChanged = navKey !== state.navKey || roadX !== state.navRoadX || roadMetric !== state.navRoadMetric;
  const screenStamp = `${readout.kmh}/${readout.gear}/${isHot ? 1 : 0}/${isShifting ? 1 : 0}/${isReversing ? 1 : 0}/${driveTag}/${statusTag}/${tripHundredths}/${navKey}`;
  const leftStamp = `${readout.kmh}/${thrBucket}/${isShifting ? 1 : 0}`;
  const rightStamp = `${readout.gear}/${rpmBucket}/${isShifting ? 1 : 0}/${driveTag}/${tripHundredths}`;

  const safeDt = clamp(finite(dt, 1 / 60), 0, 1);
  state.elapsed += safeDt;
  state.screenElapsed += safeDt;
  state.leftElapsed += safeDt;
  state.rightElapsed += safeDt;

  const minInterval = 1 / UPLOAD_HZ_HIGH;
  const enteringCockpit = !wasActive && isVisible;
  const immediate = force || forceDisplay || enteringCockpit;

  const gaugeDue = state.gaugeMounted && state.gauge && (force || (stamp !== state.stamp && (immediate || state.elapsed >= minInterval)));
  const screenDue = state.centerScreenMounted && state.screen && (force || ((screenStamp !== state.screenStamp || navChanged) && (immediate || state.screenElapsed >= minInterval)));
  const leftDue = state.leftClusterMounted && state.leftCluster && (force || (leftStamp !== state.leftStamp && (immediate || state.leftElapsed >= minInterval)));
  const rightDue = state.rightClusterMounted && state.rightCluster && (force || (rightStamp !== state.rightStamp && (immediate || state.rightElapsed >= minInterval)));

  if (gaugeDue) {
    paintRoundGaugeDynamic(state.gauge.dynamicCanvas, state.gauge.staticCanvas, readout, {
      redlineRpm: safeRedline,
      shifting: isShifting,
    });
    state.gauge.texture.needsUpdate = true;
    state.paintCount++;
    state.stamp = stamp;
    state.elapsed = 0;
  }

  if (screenDue) {
    if (navChanged || force) {
      state.navModel = navKey === 'invalid'
        ? null
        : buildPorscheNavMap({ x, z, heading, freeRoam, reversing: isReversing, roadX, roadMetric });
      state.navKey = navKey;
      state.navRoadX = hasRouteFn ? roadX : null;
      state.navRoadMetric = typeof roadMetric === 'function' ? roadMetric : null;
    }
    paintCenterScreenDynamic(state.screen.dynamicCanvas, state.screen.staticCanvas, readout, {
      redlineRpm: safeRedline,
      shifting: isShifting,
      statusTag,
      driveTag,
      tripKm,
      navModel: state.navModel,
    });
    state.screen.texture.needsUpdate = true;
    state.screenPaintCount++;
    state.screenStamp = screenStamp;
    state.screenElapsed = 0;
  }

  if (leftDue) {
    paintSideClusterDynamic(state.leftCluster.dynamicCanvas, state.leftCluster.staticCanvas, 'left', readout, {
      redlineRpm: safeRedline,
      shifting: isShifting,
      throttle: safeThrottle,
    });
    state.leftCluster.texture.needsUpdate = true;
    state.leftClusterPaintCount++;
    state.leftStamp = leftStamp;
    state.leftElapsed = 0;
  }

  if (rightDue) {
    paintSideClusterDynamic(state.rightCluster.dynamicCanvas, state.rightCluster.staticCanvas, 'right', readout, {
      redlineRpm: safeRedline,
      shifting: isShifting,
      tripKm,
      driveTag,
    });
    state.rightCluster.texture.needsUpdate = true;
    state.rightClusterPaintCount++;
    state.rightStamp = rightStamp;
    state.rightElapsed = 0;
  }

  if (gaugeDue || screenDue || leftDue || rightDue) {
    state.paintedReadout = Object.freeze({ ...readout, shifting: isShifting });
  }

  return readout;
}

export function getPorschePaintedReadout(state) {
  if (!state || state.disposed || !state.mounted || !state.active) return null;
  return state.paintedReadout || null;
}

export function porscheInstrumentsMeta(state) {
  if (!state) return null;
  return {
    mounted: !!state.mounted,
    gaugeMounted: !!state.gaugeMounted,
    centerScreenMounted: !!state.centerScreenMounted,
    leftClusterMounted: !!state.leftClusterMounted,
    rightClusterMounted: !!state.rightClusterMounted,
    sideClustersMounted: !!state.sideClustersMounted,
    newDynamicCanvasCount: state.newDynamicCanvasCount || 0,
    active: !!state.active,
    reason: state.reason,
    centerScreenReason: state.centerScreenReason,
    gauge: state.gauge?.info || null,
    centerScreen: state.screen?.info || null,
    leftCluster: state.leftCluster?.info || null,
    rightCluster: state.rightCluster?.info || null,
    centerScreenComponents: state.components || [],
    sideClusterComponents: state.sideClusterComponents || [],
    paintCount: state.paintCount || 0,
    screenPaintCount: state.screenPaintCount || 0,
    leftClusterPaintCount: state.leftClusterPaintCount || 0,
    rightClusterPaintCount: state.rightClusterPaintCount || 0,
    nav: {
      available: !!state.navModel,
      sampleCount: state.navModel?.sampleCount || 0,
      sense: state.navModel?.sense ?? null,
      compass: state.navModel?.compass || null,
    },
    totalPaintCount:
      (state.paintCount || 0) +
      (state.screenPaintCount || 0) +
      (state.leftClusterPaintCount || 0) +
      (state.rightClusterPaintCount || 0),
    readout: state.readout || null,
    paintedReadout: state.paintedReadout || null,
  };
}

/** Dispose strictly per-instance owned geometries, materials, and CanvasTextures. */
export function disposePorscheInstruments(state) {
  if (!state || state.disposed) return;
  state.disposed = true;
  state.active = false;
  state.paintedReadout = null;
  state.readout = null;
  state.navModel = null;
  state.navKey = '';
  state.navRoadX = null;
  state.navRoadMetric = null;
  for (const mesh of state.meshes || []) mesh.removeFromParent();
  for (const tex of state.ownedTextures || []) tex.dispose?.();
  for (const mat of state.ownedMaterials || []) mat.dispose?.();
  for (const geo of state.ownedGeometries || []) geo.dispose?.();
  if (state.gauge) {
    state.gauge.staticCanvas = null;
    state.gauge.dynamicCanvas = null;
  }
  if (state.screen) {
    state.screen.staticCanvas = null;
    state.screen.dynamicCanvas = null;
  }
  if (state.leftCluster) {
    state.leftCluster.staticCanvas = null;
    state.leftCluster.dynamicCanvas = null;
  }
  if (state.rightCluster) {
    state.rightCluster.staticCanvas = null;
    state.rightCluster.dynamicCanvas = null;
  }
}
