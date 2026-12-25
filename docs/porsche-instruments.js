/**
 * Coastline V42 — Original unbranded physical cockpit instrumentation for the
 * private desktop High Porsche 992 Turbo S preview (?porschePreview=1).
 *
 * Mounts directly onto the measured native V5 cover geometry:
 * - Round tachometer/speed/gear gauge on `body_gauge_cover` (`mat_cab_gauge_cover`)
 * - Optional restrained central telemetry display on a safe connected component
 *   of `body_screen_cover` (`mat_cab_screen_cover`), strictly below driver eye level.
 *
 * No external assets, fonts, network requests, or fake telemetry.
 * Reuses authoritative simulation speed / Powertrain telemetry via cockpitReadout('apex').
 * Never modifies shared GLB material atlases or maps.
 */
import * as THREE from './vendor/three.module.js';
import { cockpitReadout } from './cockpit-instruments.js';
import { instrumentLightTarget, adaptInstrumentLight } from './instrument-lighting.js';

const TAU = Math.PI * 2;
const START_ANGLE = (140 * Math.PI) / 180;
const SWEEP_ANGLE = (260 * Math.PI) / 180;
const GAUGE_RES = 512;
const SCREEN_MAX_W = 512;
const UPLOAD_HZ_HIGH = 14;
const FRONT_OFFSET_M = 0.0018;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const FALLBACK_REF_X = new THREE.Vector3(1, 0, 0);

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
      g = { points: [], triangles: 0, box: new THREE.Box3() };
      groups.set(r, g);
    }
    g.points.push(weldedPoints[i]);
    g.box.expandByPoint(weldedPoints[i]);
  }
  for (let t = 0; t < triCount; t++) {
    if (triRoots[t] < 0) continue;
    const g = groups.get(find(triRoots[t]));
    if (g) g.triangles++;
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
    });
  }
  components.sort((a, b) => b.triangles - a.triangles || b.size.x * b.size.y - a.size.x * a.size.y);
  return components;
}

function classifyCenterScreenComponent(comp, vehicleCenter = new THREE.Vector3()) {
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
  if (aspect < g.minAspect || aspect > g.maxAspect) return { ok: false, reason: 'aspect-out-of-range' };

  return { ok: true, reason: 'accepted', width: w, height: h, aspect };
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

/** Paint static chrome for the restrained central dashboard telemetry display. */
function paintCenterScreenStatic(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Porsche center screen requires Canvas 2D');
  const w = canvas.width;
  const h = canvas.height;
  const sx = w / 512;
  const sy = h / 256;
  const fs = Math.min(sx, sy);

  ctx.clearRect(0, 0, w, h);

  // Dark matte automotive glass background.
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#131d21');
  bg.addColorStop(1, '#091013');
  roundedRect(ctx, 2 * sx, 2 * sy, w - 4 * sx, h - 4 * sy, 14 * fs);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 2.5 * fs;
  ctx.strokeStyle = '#334549';
  ctx.stroke();

  // Header strip divider.
  ctx.beginPath();
  ctx.moveTo(22 * sx, 44 * sy);
  ctx.lineTo(w - 22 * sx, 44 * sy);
  ctx.strokeStyle = PALETTE.panelLine;
  ctx.lineWidth = 2 * fs;
  ctx.stroke();

  drawText(ctx, 'DRIVE', 28 * sx, 26 * sy, {
    size: Math.round(16 * fs),
    weight: 700,
    color: PALETTE.accent,
    align: 'left',
    baseline: 'middle',
  });

  // Left card: Speed
  roundedRect(ctx, 22 * sx, 62 * sy, 190 * sx, 166 * sy, 10 * fs);
  ctx.fillStyle = PALETTE.panelFill;
  ctx.fill();
  ctx.lineWidth = 1.5 * fs;
  ctx.strokeStyle = PALETTE.panelLine;
  ctx.stroke();
  drawText(ctx, 'SPEED · KM/H', 40 * sx, 84 * sy, {
    size: Math.round(14 * fs),
    weight: 600,
    color: PALETTE.muted,
    align: 'left',
    baseline: 'middle',
  });

  // Center card: Gear
  roundedRect(ctx, 224 * sx, 62 * sy, 102 * sx, 166 * sy, 10 * fs);
  ctx.fillStyle = PALETTE.panelFill;
  ctx.fill();
  ctx.stroke();
  drawText(ctx, 'GEAR', 275 * sx, 84 * sy, {
    size: Math.round(14 * fs),
    weight: 600,
    color: PALETTE.muted,
    baseline: 'middle',
  });

  // Right card: Engine RPM
  roundedRect(ctx, 338 * sx, 62 * sy, 152 * sx, 166 * sy, 10 * fs);
  ctx.fillStyle = PALETTE.panelFill;
  ctx.fill();
  ctx.stroke();
  drawText(ctx, 'RPM', 354 * sx, 84 * sy, {
    size: Math.round(14 * fs),
    weight: 600,
    color: PALETTE.muted,
    align: 'left',
    baseline: 'middle',
  });
}

function paintCenterScreenDynamic(canvas, staticCanvas, readout, { redlineRpm = APEX_DISPLAY.defaultRedline, shifting = false, statusTag = '' } = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const sx = w / 512;
  const sy = h / 256;
  const fs = Math.min(sx, sy);

  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(staticCanvas, 0, 0, w, h);

  if (statusTag) {
    drawText(ctx, statusTag.toUpperCase(), w - 28 * sx, 26 * sy, {
      size: Math.round(15 * fs),
      weight: 600,
      color: PALETTE.muted,
      align: 'right',
      baseline: 'middle',
    });
  }

  // Authoritative speed + thin progress bar (scaled to apex physics maxSpeed).
  drawText(ctx, readout.kmh, 117 * sx, 146 * sy, {
    size: Math.round(74 * fs),
    weight: 700,
    color: PALETTE.white,
    baseline: 'middle',
  });
  const spdX = 38 * sx;
  const spdW = 158 * sx;
  const spdY = 202 * sy;
  const spdFrac = clamp(readout.kmh / APEX_DISPLAY.maxSpeedKmh, 0, 1);
  roundedRect(ctx, spdX, spdY, spdW, 8 * sy, 4 * fs);
  ctx.fillStyle = '#203034';
  ctx.fill();
  if (spdFrac > 0.005) {
    roundedRect(ctx, spdX, spdY, Math.max(8 * fs, spdW * spdFrac), 8 * sy, 4 * fs);
    ctx.fillStyle = PALETTE.mint;
    ctx.fill();
  }

  // Engaged gear + shift indicator.
  const redFrac = clamp(redlineRpm / (APEX_DISPLAY.maxTachK * 1000), 0.5, 0.96);
  const hot = shifting || readout.rpmFraction >= redFrac * 0.92;
  drawText(ctx, readout.gear, 275 * sx, 152 * sy, {
    size: Math.round(74 * fs),
    weight: 700,
    color: hot ? '#ffd4a2' : PALETTE.accent,
    baseline: 'middle',
  });
  if (shifting) {
    drawText(ctx, 'SHIFT', 275 * sx, 206 * sy, {
      size: Math.round(14 * fs),
      weight: 700,
      color: PALETTE.needleHot,
      baseline: 'middle',
    });
  }

  // Real RPM numeric readout + segmented bar graph.
  drawText(ctx, readout.rpm, 414 * sx, 134 * sy, {
    size: Math.round(38 * fs),
    weight: 700,
    color: hot ? '#ffd4a2' : PALETTE.white,
    baseline: 'middle',
  });
  const segs = 12;
  const bx = 354 * sx;
  const bw = 120 * sx;
  const step = bw / segs;
  const by = 180 * sy;
  const bh = 28 * sy;
  for (let i = 0; i < segs; i++) {
    const f = (i + 0.5) / segs;
    const on = f <= readout.rpmFraction;
    const isRed = f >= redFrac;
    ctx.fillStyle = on ? (isRed ? PALETTE.needleHot : PALETTE.accent) : (isRed ? '#3c2522' : '#1d2c30');
    ctx.fillRect(bx + i * step + 1.5 * sx, by, step - 3 * sx, bh);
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

function buildRoundGaugeDisplay(model, bodyGroup, eyePosInRoot, canvasFactory) {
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
  paintRoundGaugeStatic(staticCanvas, APEX_DISPLAY.defaultRedline);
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

function buildCenterScreenDisplay(model, bodyGroup, eyePosInRoot, vehicleCenterInModel, canvasFactory) {
  const coverMesh = findCoverMesh(model, 'body_screen_cover', 'mat_cab_screen_cover');
  if (!coverMesh) {
    return { ok: false, reason: 'screen-cover-mesh-missing', components: [], display: null };
  }

  const mountHost = bodyGroup && containsNode(bodyGroup, coverMesh) ? bodyGroup : model;
  const toHost = mountHost.matrixWorld.clone().invert();
  const eyeInHost = eyePosInRoot.clone();
  model.localToWorld(eyeInHost);
  mountHost.worldToLocal(eyeInHost);

  const centerInHost = vehicleCenterInModel.clone();
  model.localToWorld(centerInHost);
  mountHost.worldToLocal(centerInHost);

  const components = extractConnectedComponents(coverMesh, toHost, eyeInHost);
  const report = [];
  const accepted = [];

  for (const comp of components) {
    const verdict = classifyCenterScreenComponent(comp, centerInHost);
    report.push({
      id: comp.id,
      tris: comp.triangles,
      center: comp.center.toArray().map(n => Number(n.toFixed(4))),
      size: comp.size.toArray().map(n => Number(n.toFixed(4))),
      normal: comp.fit ? comp.fit.normal.toArray().map(n => Number(n.toFixed(4))) : null,
      thickness: comp.fit ? Number(comp.fit.thickness.toFixed(4)) : null,
      ok: verdict.ok,
      reason: verdict.reason,
    });
    if (verdict.ok) accepted.push({ comp, verdict });
  }

  if (!accepted.length) {
    return { ok: false, reason: 'no-safe-center-component', components: report, display: null };
  }

  accepted.sort((a, b) => (b.verdict.width * b.verdict.height) - (a.verdict.width * a.verdict.height));
  const best = accepted[0];
  const fit = best.comp.fit;
  const screenW = best.verdict.width * 0.93;
  const screenH = best.verdict.height * 0.93;
  const canvasW = SCREEN_MAX_W;
  const canvasH = Math.max(128, Math.round(canvasW * (screenH / screenW)));

  const facePos = fit.center.clone().addScaledVector(fit.normal, fit.maxD + FRONT_OFFSET_M);
  const staticCanvas = canvasFactory(canvasW, canvasH);
  paintCenterScreenStatic(staticCanvas);
  const dynamicCanvas = canvasFactory(canvasW, canvasH);
  const texture = makeCanvasTexture(dynamicCanvas);
  const geometry = new THREE.PlaneGeometry(screenW, screenH);
  const material = makeInstrumentMaterial(texture);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'porsche-instrument-center-screen';
  mesh.position.copy(facePos);
  mesh.quaternion.copy(fit.quaternion);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = true;

  return {
    ok: true,
    reason: 'mounted',
    components: report,
    display: {
      mountHost,
      mesh,
      geometry,
      material,
      texture,
      staticCanvas,
      dynamicCanvas,
      info: {
        coverMesh: coverMesh.name,
        componentId: best.comp.id,
        componentTris: best.comp.triangles,
        center: facePos.toArray().map(n => Number(n.toFixed(4))),
        normal: fit.normal.toArray().map(n => Number(n.toFixed(4))),
        width: Number(screenW.toFixed(4)),
        height: Number(screenH.toFixed(4)),
        coverThickness: Number(fit.thickness.toFixed(4)),
        frontOffset: FRONT_OFFSET_M,
      },
    },
  };
}

/**
 * Inspect the normalized Porsche model and mount live CanvasTexture physical
 * instruments onto `body_gauge_cover` (and safely gated `body_screen_cover`).
 * Returns null cleanly when Canvas 2D is unavailable (e.g. headless Node without factory).
 */
export function buildPorscheInstruments(model, {
  bodyGroup = null,
  eyeLocalInModel = new THREE.Vector3(-0.3399, 1.0505, 0.2775),
  vehicleCenterInModel = new THREE.Vector3(0, 0, 0),
  canvasFactory,
} = {}) {
  const hasCanvas = canCreateInstrumentCanvas(canvasFactory);
  const factory = canvasFactory || defaultCanvasFactory;
  model.updateMatrixWorld(true);
  bodyGroup?.updateMatrixWorld(true);

  if (!hasCanvas) {
    return {
      mounted: false,
      gaugeMounted: false,
      centerScreenMounted: false,
      reason: 'canvas-unavailable',
      gauge: null,
      screen: null,
      centerScreenReason: 'canvas-unavailable',
      components: [],
      ownedGeometries: [],
      ownedMaterials: [],
      ownedTextures: [],
      lightValue: 0,
      elapsed: 1e4,
      stamp: '',
      screenStamp: '',
      paintCount: 0,
      screenPaintCount: 0,
      readout: null,
      paintedReadout: null,
      disposed: false,
    };
  }

  const gaugeRes = buildRoundGaugeDisplay(model, bodyGroup, eyeLocalInModel, factory);
  const screenRes = buildCenterScreenDisplay(model, bodyGroup, eyeLocalInModel, vehicleCenterInModel, factory);

  const ownedGeometries = [];
  const ownedMaterials = [];
  const ownedTextures = [];
  const meshes = [];

  if (gaugeRes.ok) {
    gaugeRes.mountHost.add(gaugeRes.mesh);
    gaugeRes.mesh.visible = false;
    ownedGeometries.push(gaugeRes.geometry);
    ownedMaterials.push(gaugeRes.material);
    ownedTextures.push(gaugeRes.texture);
    meshes.push(gaugeRes.mesh);
  }
  if (screenRes.ok && screenRes.display) {
    const d = screenRes.display;
    d.mountHost.add(d.mesh);
    d.mesh.visible = false;
    ownedGeometries.push(d.geometry);
    ownedMaterials.push(d.material);
    ownedTextures.push(d.texture);
    meshes.push(d.mesh);
  }

  const state = {
    mounted: !!(gaugeRes.ok || screenRes.ok),
    gaugeMounted: !!gaugeRes.ok,
    centerScreenMounted: !!(screenRes.ok && screenRes.display),
    reason: gaugeRes.ok ? 'mounted' : gaugeRes.reason,
    centerScreenReason: screenRes.reason,
    gauge: gaugeRes.ok ? gaugeRes : null,
    screen: screenRes.ok ? screenRes.display : null,
    components: screenRes.components || [],
    meshes,
    ownedGeometries,
    ownedMaterials,
    ownedTextures,
    active: false,
    lightValue: 0,
    elapsed: 1e4,
    stamp: '',
    screenStamp: '',
    paintCount: 0,
    screenPaintCount: 0,
    readout: null,
    paintedReadout: null,
    disposed: false,
  };

  if (state.mounted) {
    updatePorscheInstruments(state, { speed: 0, gear: 'N', rpm: APEX_DISPLAY.defaultIdle, dt: 1, force: true, active: false });
  }
  return state;
}

/**
 * Update the Porsche cockpit CanvasTexture instruments with live powertrain
 * telemetry. Redraws/uploads only when readings change and capped at 14 Hz.
 * Zero per-frame geometry, material, or texture allocations.
 */
export function updatePorscheInstruments(state, {
  speed = 0,
  gear,
  rpm,
  redline = APEX_DISPLAY.defaultRedline,
  shifting = false,
  throttle = 0,
  weatherLabel = '',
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

  const readout = cockpitReadout('apex', { speed, gear, rpm, throttle });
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

  const safeRedline = clamp(finite(redline, APEX_DISPLAY.defaultRedline), 3000, 10000);
  const isShifting = shifting === true;
  const rpmBucket = Math.round(readout.rpm / 25);
  const stamp = `${readout.kmh}/${readout.gear}/${rpmBucket}/${isShifting ? 1 : 0}`;
  const statusTag = weatherLabel ? String(weatherLabel).slice(0, 14) : '';
  const screenStamp = `${stamp}/${statusTag}`;

  state.elapsed += clamp(finite(dt, 1 / 60), 0, 1);
  const minInterval = 1 / UPLOAD_HZ_HIGH;
  const enteringCockpit = !wasActive && isVisible;
  const immediate = force || forceDisplay || enteringCockpit;
  const due = force || (stamp !== state.stamp && (immediate || state.elapsed >= minInterval));
  const screenDue = state.centerScreenMounted && (force || (screenStamp !== state.screenStamp && (immediate || state.elapsed >= minInterval)));

  if (due && state.gaugeMounted && state.gauge) {
    paintRoundGaugeDynamic(state.gauge.dynamicCanvas, state.gauge.staticCanvas, readout, {
      redlineRpm: safeRedline,
      shifting: isShifting,
    });
    state.gauge.texture.needsUpdate = true;
    state.paintCount++;
    state.stamp = stamp;
  }

  if (screenDue && state.centerScreenMounted && state.screen) {
    paintCenterScreenDynamic(state.screen.dynamicCanvas, state.screen.staticCanvas, readout, {
      redlineRpm: safeRedline,
      shifting: isShifting,
      statusTag,
    });
    state.screen.texture.needsUpdate = true;
    state.screenPaintCount++;
    state.screenStamp = screenStamp;
  }

  if (due || screenDue) {
    state.elapsed = 0;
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
    active: !!state.active,
    reason: state.reason,
    centerScreenReason: state.centerScreenReason,
    gauge: state.gauge?.info || null,
    centerScreen: state.screen?.info || null,
    centerScreenComponents: state.components || [],
    paintCount: state.paintCount || 0,
    screenPaintCount: state.screenPaintCount || 0,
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
}
