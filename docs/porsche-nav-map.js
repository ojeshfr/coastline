/**
 * Coastline — Pure bounded navigation map projection helper for the authentic
 * Porsche preview center display (`docs/porsche-instruments.js`).
 *
 * Uses the exact same world-to-road-tangent math and coordinate conventions as
 * `docs/hud-v8.js` `buildRoutePreview` and `docs/road.js`:
 * - `z` decreases traveling north (`heading = 0` -> world forward `(0, -1)`).
 * - Rightward steering decreases `heading` (East is `90°` at `heading = -π/2`).
 * - Supports free-roam U-turns (`freeRoam && cos(heading - tangent) < 0`),
 *   reversing without flipping orientation, lateral offsets, and curved roads.
 * - Fails closed (`null`) on invalid/non-finite inputs or route callbacks.
 *
 * Zero DOM, Canvas, Three.js, network, or mutable global dependencies.
 */

export const NAV_DEFAULTS = Object.freeze({
  ahead: 180,
  behind: 48,
  step: 6,
  maxSamples: 64,
  roadWidthM: 14.86,
  scalePxPerM: 0.62,
  scaleBarM: 100,
});

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TAU = Math.PI * 2;
const HEADING_BINS = 256;
const COMPASS_DIRS = Object.freeze(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);

/** Wrap any angle in radians into `[-π, π]`. */
export function wrapAngle(rad) {
  return Math.atan2(Math.sin(rad), Math.cos(rad));
}

/**
 * Quantized cache key for rounded driver pose so cockpit CanvasTextures only
 * repaint when position, heading, sense or reverse state meaningfully changes.
 */
export function navQuantizedKey({
  x,
  z,
  heading,
  freeRoam = false,
  reversing = false,
} = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(heading)) {
    return 'invalid';
  }
  const qx = Math.round(x * 2);
  const qz = Math.round(z);
  const wrapped = wrapAngle(heading);
  const qh = ((Math.round((wrapped / TAU) * HEADING_BINS) % HEADING_BINS) + HEADING_BINS) % HEADING_BINS;
  const qfr = freeRoam === true ? 1 : 0;
  const qrev = reversing === true ? 1 : 0;
  return `1/${qx}/${qz}/${qh}/${qfr}/${qrev}`;
}

/**
 * Derive real compass bearing from Coastline body heading (`z` decreases north,
 * turning right decreases `heading`).
 */
export function headingCompass(heading) {
  if (!Number.isFinite(heading)) return null;
  const degrees = ((Math.round((-heading * 180) / Math.PI) % 360) + 360) % 360;
  const cardinal = COMPASS_DIRS[Math.round(degrees / 45) % 8];
  return { degrees, cardinal };
}

/**
 * Liang-Barsky parametric line clipping against an axis-aligned rectangle.
 * Avoids requiring `ctx.save`/`ctx.clip`/`ctx.restore` while preventing route
 * segments from bleeding outside the map frame.
 */
export function clipSegmentToRect(x0, y0, x1, y1, left, top, right, bottom) {
  if (
    !Number.isFinite(x0) || !Number.isFinite(y0) ||
    !Number.isFinite(x1) || !Number.isFinite(y1) ||
    !Number.isFinite(left) || !Number.isFinite(top) ||
    !Number.isFinite(right) || !Number.isFinite(bottom) ||
    right <= left || bottom <= top
  ) {
    return null;
  }
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  const checks = [
    [-dx, x0 - left],
    [dx, right - x0],
    [-dy, y0 - top],
    [dy, bottom - y0],
  ];
  for (let i = 0; i < 4; i++) {
    const p = checks[i][0];
    const q = checks[i][1];
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
}

/** Project a local road-tangent point `(rightM, forwardM)` into canvas pixels. */
export function projectNavPoint(point, { originX = 0, originY = 0, scale = NAV_DEFAULTS.scalePxPerM } = {}) {
  return [
    originX + point.rightM * scale,
    originY - point.forwardM * scale,
  ];
}

/**
 * Sample and project the actual game road centerline ahead and behind the car
 * into the local road-tangent frame centered on `(x, z)`.
 *
 * Returns `null` when coordinates, heading, or `roadX` are invalid/non-finite.
 */
export function buildPorscheNavMap({
  x,
  z,
  heading,
  freeRoam = false,
  reversing = false,
  roadX,
  roadMetric,
  ahead = NAV_DEFAULTS.ahead,
  behind = NAV_DEFAULTS.behind,
  step = NAV_DEFAULTS.step,
  maxSamples = NAV_DEFAULTS.maxSamples,
} = {}) {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(z) ||
    !Number.isFinite(heading) ||
    typeof roadX !== 'function'
  ) {
    return null;
  }

  const slopeAt = zv => (roadX(zv + 0.25) - roadX(zv - 0.25)) / 0.5;
  const xCenter0 = roadX(z);
  const slope0 = slopeAt(z);
  if (!Number.isFinite(xCenter0) || !Number.isFinite(slope0)) return null;

  const tangent = Math.atan(slope0);
  if (!Number.isFinite(tangent)) return null;

  const isFreeRoam = freeRoam === true;
  const isReversing = reversing === true;
  const sense = isFreeRoam && Math.cos(heading - tangent) < 0 ? -1 : 1;
  const refHeading = sense < 0 ? tangent + Math.PI : tangent;

  const metricAt = zv => {
    if (typeof roadMetric === 'function') {
      const v = roadMetric(zv);
      if (Number.isFinite(v) && v > 0) return Math.max(1, v);
    }
    const s = slopeAt(zv);
    return Number.isFinite(s) ? Math.max(1, Math.hypot(1, s)) : 1;
  };
  const zStep = (zv, d) => {
    const mid = zv + (d / metricAt(zv)) * 0.5;
    return zv + d / metricAt(mid);
  };

  const safeAhead = clamp(Number.isFinite(ahead) ? ahead : NAV_DEFAULTS.ahead, 20, 300);
  const safeBehind = clamp(Number.isFinite(behind) ? behind : NAV_DEFAULTS.behind, 0, 120);
  const safeStep = clamp(Number.isFinite(step) ? step : NAV_DEFAULTS.step, 2, 20);
  const safeMaxSamples = Math.round(clamp(Number.isFinite(maxSamples) ? maxSamples : NAV_DEFAULTS.maxSamples, 8, 96));

  const totalRange = safeAhead + safeBehind;
  const spacing = Math.max(safeStep, totalRange / Math.max(2, safeMaxSamples - 3));

  const cos = Math.cos(refHeading);
  const sin = Math.sin(refHeading);

  const toSample = (zv, distM) => {
    if (!Number.isFinite(zv)) return null;
    const wx = roadX(zv);
    if (!Number.isFinite(wx)) return null;
    const dx = wx - x;
    const dz = zv - z;
    const rightM = dx * cos - dz * sin;
    const forwardM = -dx * sin - dz * cos;
    if (!Number.isFinite(rightM) || !Number.isFinite(forwardM)) return null;
    return { rightM, forwardM, distM, x: wx, z: zv };
  };

  // Sample strictly behind `z` (increasing dist away from driver), then reverse
  // so `behind` runs from `-safeBehind` cleanly up to the exact driver station.
  const behindPts = [];
  let zb = z;
  for (let d = 0; d < safeBehind - 1e-6; ) {
    const ds = Math.min(spacing, safeBehind - d);
    zb = zStep(zb, sense * ds);
    d += ds;
    const pt = toSample(zb, -d);
    if (!pt) return null;
    behindPts.push(pt);
  }
  behindPts.reverse();

  const centerPt = toSample(z, 0);
  if (!centerPt) return null;

  const aheadPts = [];
  let zf = z;
  for (let d = 0; d < safeAhead - 1e-6; ) {
    const ds = Math.min(spacing, safeAhead - d);
    zf = zStep(zf, -sense * ds);
    d += ds;
    const pt = toSample(zf, d);
    if (!pt) return null;
    aheadPts.push(pt);
  }

  const samples = [...behindPts, centerPt, ...aheadPts];
  if (samples.length < 2) return null;

  const splitIndex = behindPts.length;
  const delta = wrapAngle(heading - refHeading);

  return {
    x,
    z,
    heading,
    refHeading,
    tangent,
    sense,
    freeRoam: isFreeRoam,
    reversing: isReversing,
    arrowRotationRad: -delta,
    arrowRotationDeg: (-delta * 180) / Math.PI,
    lateralOffsetM: x - xCenter0,
    aheadMetres: safeAhead,
    behindMetres: safeBehind,
    sampleCount: samples.length,
    splitIndex,
    samples,
    behind: samples.slice(0, splitIndex + 1),
    ahead: samples.slice(splitIndex),
    compass: headingCompass(heading),
    roadWidthM: NAV_DEFAULTS.roadWidthM,
  };
}
