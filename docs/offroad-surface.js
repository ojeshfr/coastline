// Shared Coastline terrain & free-roam off-road drivability module.
// Pure SI-unit math (metres, radians, m/s) with zero Three.js/DOM dependencies.
// Single source of truth used by both world.js (mesh generation) and
// driving.js / camera-rig.js (free-roam surface height, grip, drag, collision).
import {roadX, roadY, roadGrade} from './road.js';

export const L = 192;
export const WATER = -11.6;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function h2(i, j = 0, k = 0) {
  let n = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801) ^ Math.imul(k + 131, 2798796415);
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  n = Math.imul(n ^ (n >>> 13), 3266489909);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, z, k = 1) {
  const i = Math.floor(x), j = Math.floor(z);
  let a = x - i, b = z - j;
  a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  return mix(mix(h2(i, j, k), h2(i + 1, j, k), a), mix(h2(i, j + 1, k), h2(i + 1, j + 1, k), a), b);
}
export function fb(x, z, k) {
  return .57 * noise(x, z, k) + .27 * noise(x * 2.16 + 4, z * 2.16 - 7, k + 1)
    + .115 * noise(x * 4.37, z * 4.37, k + 2) + .045 * noise(x * 9.1, z * 9.1, k + 3);
}

// Hand-paced coastal tour layout (exact match with world.js).
export const SCENIC = Object.freeze(['', 'overlook', '', 'village', '', 'arch', '', 'viaduct', '', 'beacon', '', 'grove', '', 'harbour', '', 'overlook', '', '']);
export const scenicKind = id => SCENIC[((-id % SCENIC.length) + SCENIC.length) % SCENIC.length];
export const scenicWeight = (z, kind, inner = 29, outer = 66) => {
  const id = Math.floor(z / L);
  return scenicKind(id) === kind ? 1 - sm(inner, outer, Math.abs(z - (id + .5) * L)) : 0;
};
export const lookoutWeight = z => scenicWeight(z, 'overlook', 22, 56);
export const bridgeWeight = z => scenicWeight(z, 'viaduct', 23, 58);
export const cliffEdge = z => 10.2 + 13 * noise(z * .009, 9, 45) + 17 * Math.pow(noise(z * .0035 + 7, 7, 47), 3) + 14 * lookoutWeight(z) + 3.0 * scenicWeight(z, 'harbour', 15, 45);
export const beachWidth = z => 3 + 13 * Math.pow(noise(z * .007, 3, 92), 2);

export function ground(o, z, high = false, row = null) {
  const k = Math.abs(o), rx = row ? row.rx : roadX(z), g = row ? row.roadY : roadY(z);
  if (k < 7.6) return g - .07;
  const n = fb((rx + o) * .105, z * .105, 22), big = fb(o * .016, z * .014, 14), bridge = row ? row.bridge : bridgeWeight(z);
  const ravine = y => mix(y, WATER - 2.1 + 6.8 * sm(8, 92, Math.max(0, o)) + 1.8 * (big - .5), bridge * (1 - sm(19, 96, k)));
  if (o < 0) {
    const e = row ? row.edge : cliffEdge(z), b = row ? row.beach : beachWidth(z), look = row ? row.look : lookoutWeight(z);
    let top = g - .21 + .72 * (n - .45) * sm(8, 12, k) + 1.1 * (big - .48) * sm(8, 18, k);
    top = mix(top, g - .22, look * (1 - sm(20, 24, k)));
    let down = sm(e, e + 4.8 + 3 * big, k);
    let y = mix(top, WATER + 1.25 + .37 * (n - .5), down);
    y -= sm(e + 6, e + 7 + b, k) * (1.9 + .6 * n);
    if (k > e + 8 + b) y -= .22 * (k - (e + 8 + b));
    return ravine(y);
  }
  let toe = row ? row.baseToe : 10.5 + 8 * noise(z * .006, 1, 73), s = Math.max(0, k - toe);
  let ridge = Math.min(s * .53, 44) * (.52 + 1.15 * big), escarp = sm(0, 17, s) * (row ? row.escarp : 3 + 15 * Math.pow(noise(z * .011, 3, 79), 2));
  const shelves = sm(14, 30, k) * (1 - sm(70, 150, k)) * (1.15 * Math.sin(s * .185 + z * .013) + .66 * Math.sin(s * .39 + z * .009));
  let y = g * (1 - .74 * sm(85, 1100, k)) - .15 + sm(7.75, 11, k) * (.20 + n * .39) + ridge + escarp + shelves + sm(18, 70, k) * (11 * big - 4)
    + (high && k <= 95 ? 0 : sm(95, 300, k) * (14 + 66 * fb(k * .008, z * .003, 31)))
    + (high && k <= 360 ? 0 : sm(360, 1220, k) * (38 + 100 * fb(k * .003, z * .002, 71)));
  const village = (row ? row.village : scenicWeight(z, 'village', 43, 75)) * sm(8, 12, k) * (1 - sm(34, 45, k));
  y = mix(y, g + .92, village);
  return ravine(y);
}

export function overlookSurface(o, z) {
  return Math.max(roadY(z) - .018, ground(o, z) + .061);
}

// ---- Foundation free-roam off-road zone: first scenic pull-off (tile -1) ----
// Exact coordinates match world.js overlook(), rail(), addViewPavilion(),
// woodBench() and addVistaFurniture() at zc = -96 m (96 m ahead of spawn).
export const FIRST_OVERLOOK_ZONE = Object.freeze({
  id: 'overlook-1',
  tileId: -1,
  centerZ: -96,
  minZ: -152,
  maxZ: -40,
  fullWidthMinZ: -118,
  fullWidthMaxZ: -74,
  paveMinZ: -150,
  paveMaxZ: -42,
  roadEdge: 7.50,
  apronInnerOffset: -8.05,
  side: 'seaward',
});

// Second fixed pull-off (tile -15), rendered by the same world.js overlook().
// Only these two tiles are open; other periodic repeats of the scenic layout
// stay closed.
export const SECOND_OVERLOOK_ZONE = Object.freeze({
  id: 'overlook-2',
  tileId: -15,
  centerZ: -2784,
  minZ: -2840,
  maxZ: -2728,
  fullWidthMinZ: -2806,
  fullWidthMaxZ: -2762,
  paveMinZ: -2838,
  paveMaxZ: -2730,
  roadEdge: 7.50,
  apronInnerOffset: -8.05,
  side: 'seaward',
});

// Third fixed pull-off (tile -19, ahead of coastal town -20), rendered by the
// same world.js overlook(). Only these three tiles are open; other periodic
// repeats of the scenic layout stay closed.
export const THIRD_OVERLOOK_ZONE = Object.freeze({
  id: 'overlook-3',
  tileId: -19,
  centerZ: -3552,
  minZ: -3608,
  maxZ: -3496,
  fullWidthMinZ: -3574,
  fullWidthMaxZ: -3530,
  paveMinZ: -3606,
  paveMaxZ: -3498,
  roadEdge: 7.50,
  apronInnerOffset: -8.05,
  side: 'seaward',
});

export const OVERLOOK_ZONES = Object.freeze([FIRST_OVERLOOK_ZONE, SECOND_OVERLOOK_ZONE, THIRD_OVERLOOK_ZONE]);

/** The open pull-off whose longitudinal span contains z, or null. No allocation. */
export function overlookZoneAt(z) {
  if (z >= FIRST_OVERLOOK_ZONE.minZ && z <= FIRST_OVERLOOK_ZONE.maxZ) return FIRST_OVERLOOK_ZONE;
  if (z >= SECOND_OVERLOOK_ZONE.minZ && z <= SECOND_OVERLOOK_ZONE.maxZ) return SECOND_OVERLOOK_ZONE;
  if (z >= THIRD_OVERLOOK_ZONE.minZ && z <= THIRD_OVERLOOK_ZONE.maxZ) return THIRD_OVERLOOK_ZONE;
  return null;
}

export const OFFROAD_LIMITS = Object.freeze({
  maxSlope: 0.35,             // ~19.3 deg max traversable grade magnitude
  minWaterClearance: 0.8,     // metres above WATER (-11.6 m)
  cliffMargin: 1.2,           // safety margin inside analytic cliffEdge(z)
  railCenterBase: 8.38,       // rail() base offset in world.js
  railInnerBase: 8.292,       // traffic-facing W-beam lip (rail-profile.js +0.088)
  railExtraOverlook: 10.9,    // outward rail displacement * lookoutWeight(z)
  roadEdge: 7.50,             // asphalt half-width
  apronInnerOffset: -8.05,    // overlook paved apron start offset
  apronOuterBase: -8.06,      // overlook paved apron outer offset base
  apronOuterExtra: -10.1,     // overlook paved apron outer offset * lookoutWeight(z)
  vergeBlendWidth: 1.5,       // height transition past paved apron edge (leaves margin for the moving taper edge)
  vergeLipOuter: 8.9,         // outer end of the asphalt-edge lip where unpaved
});

export const SURFACE_PHYSICS = Object.freeze({
  asphalt: Object.freeze({type: 'asphalt', grip: 1.00, rollingDrag: 1.00}),
  pulloff: Object.freeze({type: 'pulloff', grip: 0.84, rollingDrag: 1.35}),
  gravel:  Object.freeze({type: 'gravel',  grip: 0.72, rollingDrag: 1.85}),
  grass:   Object.freeze({type: 'grass',   grip: 0.62, rollingDrag: 2.40}),
  blocked: Object.freeze({type: 'blocked', grip: 0.00, rollingDrag: 1.00}),
});

// Solid structures inside FIRST_OVERLOOK_ZONE (road-relative (o, z) AABBs).
// Derived directly from vista-pavilion.js and world.js woodBench().
// Enforced identically in High, Low and Compatibility modes for fair, deterministic physics.
const ZC = FIRST_OVERLOOK_ZONE.centerZ;
export const OVERLOOK_OBSTACLES = Object.freeze([
  Object.freeze({id: 'pavilion',      minO: -18.58, maxO: -15.70, minZ: ZC - 2.55, maxZ: ZC + 2.55}),
  Object.freeze({id: 'pavilion-step', minO: -15.70, maxO: -15.46, minZ: ZC - 1.05, maxZ: ZC + 1.05}),
  Object.freeze({id: 'bench-north',   minO: -18.60, maxO: -18.10, minZ: ZC - 18.03, maxZ: ZC - 15.97}),
  Object.freeze({id: 'bench-south',   minO: -18.60, maxO: -18.10, minZ: ZC + 15.97, maxZ: ZC + 18.03}),
  Object.freeze({id: 'vista-plaque',  minO: -17.24, maxO: -15.56, minZ: ZC + 23.51, maxZ: ZC + 24.49}),
  Object.freeze({id: 'vista-bin',     minO: -15.80, maxO: -15.30, minZ: ZC + 24.87, maxZ: ZC + 25.37}),
  Object.freeze({id: 'vista-scope',   minO: -17.39, maxO: -16.87, minZ: ZC + 21.54, maxZ: ZC + 22.06}),
]);

// world.js places each structure at a fixed world x, taken from roadX at its own
// anchor z, so its road-relative o drifts along its length on a bend.
// SECOND_OVERLOOK_OBSTACLES / THIRD_OVERLOOK_OBSTACLES are the envelopes of that
// drift; collision itself uses the exact world-x footprints in *_OVERLOOK_PARTS.
// Anchors are relative to the zone centre: pavilion 0, benches -17/+17, vista +24.
function fixedWorldZoneObstacle(zone, base, anchor, baseMinO = base.minO, baseMaxO = base.maxO) {
  const centre = zone.centerZ, anchorX = roadX(centre + anchor);
  const minZ = centre + (base.minZ - ZC), maxZ = centre + (base.maxZ - ZC);
  let low = Infinity, high = -Infinity;
  for (let i = 0; i <= 16; i++) {
    const drift = roadX(mix(minZ, maxZ, i / 16)) - anchorX;
    low = Math.min(low, drift); high = Math.max(high, drift);
  }
  return Object.freeze({id: base.id, minO: baseMinO - high, maxO: baseMaxO - low, minZ, maxZ});
}
function fixedWorldZonePart(zone, id, anchor, minA, maxA, c0, c1) {
  const centre = zone.centerZ, x = roadX(centre + anchor);
  return Object.freeze({id, x0: x + minA, x1: x + maxA, minZ: centre + c0, maxZ: centre + c1});
}
const FIXED_ANCHORS = [0, 0, -17, 17, 24, 24, 24];
// The pavilion step starts at -15.78. The actual telescope barrel extends
// from -17.60005 to -16.84745; include a conservative centimetre-scale skin.
const FIXED_MIN_O = OVERLOOK_OBSTACLES.map((b, i) => i === 1 ? -15.78 : i === 6 ? -17.61 : b.minO);
const FIXED_MAX_O = OVERLOOK_OBSTACLES.map((b, i) => i === 6 ? -16.84 : b.maxO);
function buildFixedZoneParts(zone) {
  return Object.freeze([
    ...OVERLOOK_OBSTACLES.map((b, i) => fixedWorldZonePart(
      zone, b.id, FIXED_ANCHORS[i], FIXED_MIN_O[i], FIXED_MAX_O[i], b.minZ - ZC, b.maxZ - ZC)),
    // The middle woodBench (zc + 1) has its own anchor under the pavilion.
    fixedWorldZonePart(zone, 'pavilion', 1, -18.58, -18.10, -.03, 2.03),
  ]);
}
export const SECOND_OVERLOOK_OBSTACLES = Object.freeze(OVERLOOK_OBSTACLES.map(
  (b, i) => fixedWorldZoneObstacle(SECOND_OVERLOOK_ZONE, b, FIXED_ANCHORS[i], FIXED_MIN_O[i], FIXED_MAX_O[i])));
const SECOND_OVERLOOK_PARTS = buildFixedZoneParts(SECOND_OVERLOOK_ZONE);
export const THIRD_OVERLOOK_OBSTACLES = Object.freeze(OVERLOOK_OBSTACLES.map(
  (b, i) => fixedWorldZoneObstacle(THIRD_OVERLOOK_ZONE, b, FIXED_ANCHORS[i], FIXED_MIN_O[i], FIXED_MAX_O[i])));
const THIRD_OVERLOOK_PARTS = buildFixedZoneParts(THIRD_OVERLOOK_ZONE);

// roadX range over [z0, z1], returned through two scalars to avoid allocation.
let spanLow = 0, spanHigh = 0;
function roadSpan(z0, z1) {
  spanLow = Infinity; spanHigh = -Infinity;
  for (let i = 0; i <= 8; i++) {
    const x = roadX(mix(z0, z1, i / 8));
    spanLow = Math.min(spanLow, x); spanHigh = Math.max(spanHigh, x);
  }
}

/** Road-relative {minO, maxO} of a hit solid alongside [minZ, maxZ], or null when
 * a second-zone solid is not alongside that span. First-zone boxes are static. */
export function overlookObstacleSides(obs, minZ, maxZ) {
  if (obs.x0 === undefined) return obs;
  if (!(maxZ > obs.minZ && minZ < obs.maxZ)) return null;
  roadSpan(Math.max(minZ, obs.minZ), Math.min(maxZ, obs.maxZ));
  // 0.1 mm skin so a pose pushed exactly to the face stays clear after rounding.
  return {minO: obs.x0 - spanHigh - 1e-4, maxO: obs.x1 - spanLow + 1e-4};
}

export function overlookRailInnerOffset(z) {
  return -(OFFROAD_LIMITS.railInnerBase + OFFROAD_LIMITS.railExtraOverlook * lookoutWeight(z));
}

export function overlookApronOuterOffset(z) {
  return OFFROAD_LIMITS.apronOuterBase + OFFROAD_LIMITS.apronOuterExtra * lookoutWeight(z);
}

/** True when z lies longitudinally inside an open scenic pull-off. */
export function isInOverlookSpan(z) {
  return Number.isFinite(z) && overlookZoneAt(z) !== null;
}

/** True when road-relative (o, z) is on the seaward side inside an open scenic pull-off. */
export function isInOverlookZone(o, z) {
  return Number.isFinite(o) && o < 0 && isInOverlookSpan(z);
}

/** Continuous surface elevation (metres) for road, pull-off apron, verge and terrain.
 * Matches roadY(z) on pavement and overlookSurface(o, z) on the paved bay with
 * smooth transitions across the shoulder lip and unpaved outer grass strip. */
export function sampleSurfaceHeightAtOffset(o, z) {
  if (!Number.isFinite(o) || !Number.isFinite(z)) return 0;
  const ry = roadY(z);
  if (Math.abs(o) <= OFFROAD_LIMITS.roadEdge) return ry;
  if (o > 0) return ground(o, z);
  // Seaward side. ground() steps down at |o| = 7.6 (hidden under the road mesh),
  // so sample it from there outward and ramp from the asphalt edge instead.
  const raw = ground(Math.min(o, -7.6), z);
  // Longitudinal taper where the paved overlook strip ends (zc +/- 54 -> zc +/- 56).
  // Zero at and beyond the zone ends, so the profile is continuous along z.
  const zone = overlookZoneAt(z);
  const paveLen = zone === null ? 0 : sm(zone.minZ, zone.paveMinZ, z)
    * sm(0, zone.maxZ - zone.paveMaxZ, zone.maxZ - z);
  let y = raw;
  if (paveLen > 0) {
    const outer = overlookApronOuterOffset(z);
    // Smooth blend from paved apron outer edge onto real unpaved grass/dirt ground.
    const cover = o >= outer ? 1 : 1 - sm(0, OFFROAD_LIMITS.vergeBlendWidth, outer - o);
    y = mix(raw, Math.max(ry - .018, raw + .061), cover * paveLen);
  }
  // Transition lip from asphalt (-7.50): ends at -8.05 beside the paved bay and
  // widens where there is no paving, because the drop to the terrain is larger.
  const lipEnd = mix(OFFROAD_LIMITS.vergeLipOuter, -OFFROAD_LIMITS.apronInnerOffset, paveLen);
  return mix(ry, y, sm(OFFROAD_LIMITS.roadEdge, lipEnd, -o));
}

export function sampleGroundHeight(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  return sampleSurfaceHeightAtOffset(x - roadX(z), z);
}

/** Central-difference surface slope (dh/dx, dh/dz) and unit upward normal. */
export function sampleGroundNormalAndSlope(x, z, eps = 0.25) {
  const o = x - roadX(z);
  if (Math.abs(o) <= OFFROAD_LIMITS.roadEdge - eps) {
    const gz = roadGrade(z), len = Math.hypot(1, gz);
    return {gx: 0, gz, slope: Math.abs(gz), nx: 0, ny: 1 / len, nz: -gz / len};
  }
  const h = Math.max(0.05, eps);
  const gx = (sampleGroundHeight(x + h, z) - sampleGroundHeight(x - h, z)) / (2 * h);
  const gz = (sampleGroundHeight(x, z + h) - sampleGroundHeight(x, z - h)) / (2 * h);
  const len = Math.hypot(gx, 1, gz) || 1;
  return {gx, gz, slope: Math.hypot(gx, gz), nx: -gx / len, ny: 1 / len, nz: -gz / len};
}

/** Returns the first solid overlook obstacle overlapping [minO, maxO] x [minZ, maxZ], or null. */
export function checkOverlookObstacles(minO, maxO, minZ, maxZ) {
  if (minO > -10) return null;
  if (maxZ >= FIRST_OVERLOOK_ZONE.minZ && minZ <= FIRST_OVERLOOK_ZONE.maxZ) {
    for (let i = 0; i < OVERLOOK_OBSTACLES.length; i++) {
      const obs = OVERLOOK_OBSTACLES[i];
      if (maxO > obs.minO && minO < obs.maxO && maxZ > obs.minZ && minZ < obs.maxZ) return obs;
    }
  } else if (maxZ >= SECOND_OVERLOOK_ZONE.minZ && minZ <= SECOND_OVERLOOK_ZONE.maxZ) {
    for (let i = 0; i < SECOND_OVERLOOK_PARTS.length; i++) {
      const obs = SECOND_OVERLOOK_PARTS[i];
      if (!(maxZ > obs.minZ && minZ < obs.maxZ)) continue;
      roadSpan(Math.max(minZ, obs.minZ), Math.min(maxZ, obs.maxZ));
      if (maxO > obs.x0 - spanHigh && minO < obs.x1 - spanLow) return obs;
    }
  } else if (maxZ >= THIRD_OVERLOOK_ZONE.minZ && minZ <= THIRD_OVERLOOK_ZONE.maxZ) {
    for (let i = 0; i < THIRD_OVERLOOK_PARTS.length; i++) {
      const obs = THIRD_OVERLOOK_PARTS[i];
      if (!(maxZ > obs.minZ && minZ < obs.maxZ)) continue;
      roadSpan(Math.max(minZ, obs.minZ), Math.min(maxZ, obs.maxZ));
      if (maxO > obs.x0 - spanHigh && minO < obs.x1 - spanLow) return obs;
    }
  }
  return null;
}

/** Fast surface classification, grip and rolling drag for fixed-step free-roam simulation. */
export function sampleFreeRoamSurface(o, z) {
  const ry = roadY(z);
  if (!Number.isFinite(o) || !Number.isFinite(z)) {
    return {inZone: false, surfaceType: 'blocked', y: 0, grip: 0, rollingDrag: 1, drivable: false, reason: 'nonfinite'};
  }
  if (Math.abs(o) <= OFFROAD_LIMITS.roadEdge) {
    const shoulder = 1 - .28 * sm(5.9, 6.62, Math.abs(o));
    return {inZone: false, surfaceType: 'asphalt', y: ry, grip: shoulder, rollingDrag: 1.0, drivable: true, reason: null};
  }
  if (!isInOverlookZone(o, z)) {
    return {inZone: false, surfaceType: 'blocked', y: ground(o, z), grip: 0, rollingDrag: 1, drivable: false, reason: 'outside-zone'};
  }
  const railInner = overlookRailInnerOffset(z);
  const cliffLim = -(cliffEdge(z) - OFFROAD_LIMITS.cliffMargin);
  const apronOuter = overlookApronOuterOffset(z);
  const y = sampleSurfaceHeightAtOffset(o, z);
  const waterClearance = y - WATER;
  // Reason names what is at the point itself: terrain hazards first, then the
  // barrier that closes off otherwise solid ground.
  if (waterClearance < OFFROAD_LIMITS.minWaterClearance) {
    return {inZone: true, surfaceType: 'blocked', y, grip: 0, rollingDrag: 1, drivable: false, reason: 'water'};
  }
  if (o < cliffLim) {
    return {inZone: true, surfaceType: 'blocked', y, grip: 0, rollingDrag: 1, drivable: false, reason: 'cliff'};
  }
  if (o < railInner) {
    return {inZone: true, surfaceType: 'blocked', y, grip: 0, rollingDrag: 1, drivable: false, reason: 'guardrail'};
  }
  // Surface classification & continuous grip / rolling drag.
  const inner = OFFROAD_LIMITS.apronInnerOffset; // -8.05
  const zone = overlookZoneAt(z);
  const inPaveZ = z >= zone.paveMinZ && z <= zone.paveMaxZ;
  if (o >= inner) {
    // 0.55 m gravel shoulder lip transitioning seamlessly from highway shoulder (grip 0.72, drag 1.0->1.85).
    const t = sm(OFFROAD_LIMITS.roadEdge, -inner, -o);
    return {
      inZone: true,
      surfaceType: 'gravel',
      y,
      grip: SURFACE_PHYSICS.gravel.grip,
      rollingDrag: mix(1.0, SURFACE_PHYSICS.gravel.rollingDrag, t),
      drivable: true,
      reason: null,
    };
  }
  // Blend the lip into the grass even where the narrow tapered pavement ends.
  const lipT = sm(0, .65, inner - o);
  const longitudinalPave = sm(zone.paveMinZ, zone.paveMinZ + 3, z)
    * (1 - sm(zone.paveMaxZ - 3, zone.paveMaxZ, z));
  const paved = longitudinalPave * sm(0, 1.1, o - apronOuter);
  const grip = mix(SURFACE_PHYSICS.gravel.grip, mix(SURFACE_PHYSICS.grass.grip, SURFACE_PHYSICS.pulloff.grip, paved), lipT);
  const drag = mix(SURFACE_PHYSICS.gravel.rollingDrag, mix(SURFACE_PHYSICS.grass.rollingDrag, SURFACE_PHYSICS.pulloff.rollingDrag, paved), lipT);
  return {inZone: true, surfaceType: inPaveZ && o >= apronOuter ? 'pulloff' : 'grass', y, grip, rollingDrag: drag, drivable: true, reason: null};
}

/** Full read-only route & terrain drivability query in world coordinates (x, z).
 * Evaluates actual surface height, slope threshold, guardrail, cliff edge,
 * water clearance and solid pull-off structures. Designed to be extended cleanly
 * for future off-road areas and connected city routes. */
export function queryDrivability(x, z, options = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return Object.freeze({
      drivable: false, reason: 'nonfinite', zone: null, surfaceType: 'blocked',
      y: 0, gx: 0, gz: 0, slope: Infinity, grip: 0, rollingDrag: 1,
      offset: NaN, railInnerOffset: NaN, apronOuterOffset: NaN, cliffEdgeOffset: NaN,
      waterClearance: NaN, obstacle: null,
    });
  }
  const o = x - roadX(z);
  const halfW = Number.isFinite(options.halfWidth) ? Math.max(0, options.halfWidth) : 0;
  const halfL = Number.isFinite(options.halfLength) ? Math.max(0, options.halfLength) : 0;
  const maxSlope = Number.isFinite(options.maxSlope) ? Math.max(0.01, options.maxSlope) : OFFROAD_LIMITS.maxSlope;
  const surf = sampleFreeRoamSurface(o, z);
  const ns = sampleGroundNormalAndSlope(x, z);
  const railInnerOffset = isInOverlookSpan(z) ? overlookRailInnerOffset(z) : -OFFROAD_LIMITS.railInnerBase;
  const apronOuterOffset = isInOverlookSpan(z) ? overlookApronOuterOffset(z) : -OFFROAD_LIMITS.roadEdge;
  const cliffEdgeOffset = -cliffEdge(z);
  const waterClearance = surf.y - WATER;
  const zone = surf.inZone ? overlookZoneAt(z).id : (Math.abs(o) <= OFFROAD_LIMITS.roadEdge ? 'highway' : null);

  let drivable = surf.drivable;
  let reason = surf.reason;
  let obstacle = null;

  if (drivable && surf.inZone) {
    if (waterClearance < OFFROAD_LIMITS.minWaterClearance) {
      drivable = false; reason = 'water';
    } else if (o - halfW < cliffEdgeOffset + OFFROAD_LIMITS.cliffMargin) {
      drivable = false; reason = 'cliff';
    } else if (o - halfW < railInnerOffset) {
      drivable = false; reason = 'guardrail';
    } else if (ns.slope > maxSlope) {
      drivable = false; reason = 'slope';
    } else {
      const hit = checkOverlookObstacles(o - halfW, o + halfW, z - halfL, z + halfL);
      if (hit) { drivable = false; reason = 'obstacle'; obstacle = hit.id; }
    }
  } else if (!drivable && reason === 'outside-zone') {
    if (waterClearance < OFFROAD_LIMITS.minWaterClearance) reason = 'water';
    else if (o < 0 && o < cliffEdgeOffset + OFFROAD_LIMITS.cliffMargin) reason = 'cliff';
    else if (o < 0 && o < railInnerOffset) reason = 'guardrail';
    else if (ns.slope > maxSlope) reason = 'slope';
  }

  return Object.freeze({
    drivable,
    reason,
    zone,
    surfaceType: drivable ? surf.surfaceType : 'blocked',
    y: surf.y,
    gx: ns.gx,
    gz: ns.gz,
    slope: ns.slope,
    grip: drivable ? surf.grip : 0,
    rollingDrag: drivable ? surf.rollingDrag : 1,
    offset: o,
    railInnerOffset,
    apronOuterOffset,
    cliffEdgeOffset,
    waterClearance,
    obstacle,
  });
}
