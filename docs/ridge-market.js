/* Unique nonrepeating 384m hillside market district beyond Coastal Town on C1.
   Exact chunks: -23, -24 (2 x 192m, z in [-4608, -4224]).
   Preserves -23 sea arch (seaward o < 0) and -23 district sign (z = -4325, o = 10.2).
   Reserves one future hillside loop corridor on chunk -24 (NOT activated for
   geometry, rendering, physics, collision, AI, or navigation in this build).
   Uses existing prop/masonry/plaster/roof/lamp atlas tags and tile.plants pool;
   zero new materials, textures, draw calls, or network dependencies. */
import { roadX, roadSlope } from './road.js';

const L = 192;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const RIDGE_MARKET_CHUNKS = Object.freeze([-23, -24]);
export const RIDGE_MARKET_Z_MIN = -4608;
export const RIDGE_MARKET_Z_MAX = -4224;
export const RIDGE_MARKET_INFO = Object.freeze({
  name: 'Ridge Market',
  descriptor: 'Terraced Hillside Market (Stage 1 nonrepeating scenic district)',
  chunks: RIDGE_MARKET_CHUNKS,
  zMin: RIDGE_MARKET_Z_MIN,
  zMax: RIDGE_MARKET_Z_MAX,
  length: RIDGE_MARKET_Z_MAX - RIDGE_MARKET_Z_MIN,
  maxHighTriangles: 290000,
  maxLowTriangles: 9500,
  navigableSideStreets: false,
  futureCorridorActivated: false
});

// Exact chunk -23 district sign footprint (regionEntry(-23) === true, z = z0 + 91 = -4325, o = 10.20).
// Generous pad keeps both sign posts, full 4.52m plate width and driver sightline clear.
export const RIDGE_MARKET_LANDMARK_RESERVES = Object.freeze([
  Object.freeze({ id: -23, name: 'districtSign', oMin: 7.5, oMax: 15.2, zMin: -4331.0, zMax: -4319.0 })
]);

// Reserved future road corridor on chunk -24 (geometry/physics NOT yet activated).
// Smooth raised-cosine spur geometry relative to C1 right lane (o = 5.25m), peaking inland at 29.5m.
export const RIDGE_MARKET_FUTURE_CORRIDOR = Object.freeze({
  id: 'ridge-market-24-future-spur',
  chunkId: -24,
  zStart: -4452,
  zEnd: -4572,
  spanZ: 120,
  midZ: -4512,
  startOffset: 5.25,
  peakOffset: 29.5,
  corridorHalfWidth: 4.0,
  reserveSidePad: 1.5,
  reservedHalfWidth: 5.5,
  reserveLongPad: 5.0,
  reserveZMin: -4577,
  reserveZMax: -4447,
  enabled: false,
  drivableInCurrentBuild: false,
  geometryActivated: false,
  physicsActivated: false
});

export function isRidgeMarketChunk(id) {
  return id === -23 || id === -24;
}

// Smooth envelope strictly ZERO at and beyond [-4608, -4224] so seams with
// Coastal Town chunk -22 and wild coastal chunk -25 match to the exact bit.
export function ridgeMarketWeight(z) {
  if (!Number.isFinite(z) || z <= RIDGE_MARKET_Z_MIN || z >= RIDGE_MARKET_Z_MAX) return 0;
  return sm(0, 36, RIDGE_MARKET_Z_MAX - z) * sm(0, 36, z - RIDGE_MARKET_Z_MIN);
}

// Gentle three-tier hillside terrace on the inland side (o > 8.4) only.
// Road asphalt, shoulder (|o| <= 8.4), seaward coast (including -23 sea arch),
// and all chunks outside [-23, -24] remain exact and untouched.
export function ridgeMarketShelfHeight(o, z, base, roadYVal) {
  if (!Number.isFinite(o) || o <= 8.4 || o >= 64) return base;
  const w = ridgeMarketWeight(z);
  if (w <= 0) return base;
  const tier1 = roadYVal + 1.15;
  const tier2 = 2.65 * sm(22.8, 26.8, o);
  const tier3 = 3.40 * sm(34.5, 39.2, o) + 0.04 * Math.max(0, o - 35.5);
  const target = tier1 + tier2 + tier3;
  const lat = sm(8.4, 11.4, o) * (1 - sm(48, 64, o));
  return mix(base, target, w * lat);
}

export function ridgeMarketReserveUpper(z) {
  const w = ridgeMarketWeight(z);
  if (w <= 0) return 0;
  return 11.2 + 37.8 * sm(0.02, 0.35, w);
}

export function sampleFutureCorridorOffset(z) {
  const c = RIDGE_MARKET_FUTURE_CORRIDOR;
  if (!Number.isFinite(z) || z < c.zEnd || z > c.zStart) return null;
  const u = (c.zStart - z) / c.spanZ;
  return c.startOffset + (c.peakOffset - c.startOffset) * 0.5 * (1 - Math.cos(Math.PI * 2 * u));
}

export function isInRidgeMarketFutureCorridor(o, z, pad = 0) {
  if (!Number.isFinite(o) || !Number.isFinite(z) || !Number.isFinite(pad)) return false;
  const c = RIDGE_MARKET_FUTURE_CORRIDOR;
  const p = Math.max(0, pad);
  if (z < c.reserveZMin - p || z > c.reserveZMax + p) return false;
  const zEval = clamp(z, c.zEnd, c.zStart);
  const center = sampleFutureCorridorOffset(zEval);
  if (center === null) return false;
  return Math.abs(o - center) <= c.reservedHalfWidth + p;
}

export function doesBoxOverlapFutureCorridor(minO, maxO, minZ, maxZ, pad = 0) {
  if (![minO, maxO, minZ, maxZ, pad].every(Number.isFinite)) return false;
  const c = RIDGE_MARKET_FUTURE_CORRIDOR;
  const p = Math.max(0, pad);
  const loZ = Math.max(minZ, c.reserveZMin - p);
  const hiZ = Math.min(maxZ, c.reserveZMax + p);
  if (hiZ < loZ) return false;
  const steps = Math.min(28, Math.max(4, Math.ceil((hiZ - loZ) / 2)));
  const half = c.reservedHalfWidth + p;
  for (let i = 0; i <= steps; i++) {
    const z = i === steps ? hiZ : loZ + (hiZ - loZ) * (i / steps);
    const center = sampleFutureCorridorOffset(clamp(z, c.zEnd, c.zStart));
    if (center === null) continue;
    if (maxO >= center - half && minO <= center + half) return true;
  }
  return false;
}

export function isRidgeMarketReserved(o, z, pad = 0) {
  if (o <= 7.5) return false;
  if (isInRidgeMarketFutureCorridor(o, z, pad)) return true;
  const w = ridgeMarketWeight(z);
  if (w <= 0.01) return false;
  return o - pad < ridgeMarketReserveUpper(z);
}

function overlapsLandmarkReserve(id, minO, maxO, minZ, maxZ) {
  for (const r of RIDGE_MARKET_LANDMARK_RESERVES) {
    if (r.id !== id) continue;
    if (maxO > r.oMin && minO < r.oMax && maxZ > r.zMin && minZ < r.zMax) return true;
  }
  return false;
}

// Distinct warm limestone / sun-baked ochre / hillside terracotta palette.
const WALL_PALETTE = Object.freeze([
  0xe2d8c5, 0xd8c3a5, 0xcfad8a, 0xc9beab,
  0xd5b599, 0xc7c6b6, 0xd4c7ad, 0xc5a88d
]);
const ROOF_PALETTE = Object.freeze([0x965f45, 0x825742, 0x73695d, 0xa26b4b]);
const SHUTTER_PALETTE = Object.freeze([0x3f5b52, 0x5c614c, 0x6f5542, 0x455863]);
const CANOPY_PALETTE = Object.freeze([0x945540, 0x4c685d, 0x9b7946, 0x645b4f]);

function pick(arr, r) {
  return arr[Math.floor(clamp(r, 0, 0.999999) * arr.length)];
}

function sampleLot(o, z, w, d, tier, surface, roadXFn, roadSlopeFn) {
  const x = roadXFn(z) + o;
  const angle = Math.atan(roadSlopeFn(z));
  const co = Math.cos(angle), si = Math.sin(angle);
  const toWorld = (lx, lz) => [x + lx * co + lz * si, z - lx * si + lz * co];
  const pad = 0.25;
  let minY = Infinity, maxY = -Infinity;
  let minOff = Infinity, maxOff = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let edgeSum = 0, edgeCount = 0;

  for (let i = 0; i <= 3; i++) {
    const lx = mix(-w * 0.5 - pad, w * 0.5 + pad, i / 3);
    for (let j = 0; j <= 3; j++) {
      const lz = mix(-d * 0.5 - pad, d * 0.5 + pad, j / 3);
      const [wx, wz] = toWorld(lx, lz);
      const y = surface(wx, wz);
      if (!Number.isFinite(y)) return null;
      const off = wx - roadXFn(wz);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      minOff = Math.min(minOff, off);
      maxOff = Math.max(maxOff, off);
      minZ = Math.min(minZ, wz);
      maxZ = Math.max(maxZ, wz);
      if (i === 0) { edgeSum += y; edgeCount++; }
    }
  }
  const grade = maxY - minY;
  const maxGrade = tier === 0 ? 2.5 : tier === 1 ? 3.5 : 4.2;
  if (minOff < 13.0 || grade > maxGrade) return null;

  const avgEdgeY = edgeCount ? edgeSum / edgeCount : minY;
  const yFloor = Math.max(avgEdgeY + 0.14, maxY - (tier === 0 ? 0.55 : 0.85));
  const yBase = minY - 0.42;
  return {
    x, z, o, w, d, tier, angle, co, si,
    yBase, yFloor, minY, maxY, grade,
    minOff, maxOff, minZ, maxZ,
    minBurial: minY - yBase,
    toWorld
  };
}

// Hand-authored nonrepeating layouts for chunk -23 (Market Square & Arcades)
// and chunk -24 (Upper Ridge Residences & Reserved Future Spur Break).
const LOT_SPECS = Object.freeze({
  [-23]: Object.freeze([
    // Tier 0: lower market arcade row (dz=91 z=-4325 intentionally open for districtSign)
    { dz: 18,  o: 18.8, w: 8.2, d: 11.2, floors: 2, roof: 'pitched', arcade: true,  tier: 0 },
    { dz: 36,  o: 19.6, w: 8.8, d: 12.6, floors: 3, roof: 'hipped',  arcade: true,  tier: 0 },
    { dz: 56,  o: 18.4, w: 7.4, d: 10.4, floors: 1, roof: 'pitched', arcade: true,  tier: 0 },
    { dz: 73,  o: 19.2, w: 7.8, d: 9.8,  floors: 2, roof: 'flat',    arcade: true,  tier: 0 },
    // Open plaza around dz=91 (z=-4325) preserves districtSign sightline and entry courtyard
    { dz: 112, o: 19.4, w: 8.6, d: 12.0, floors: 2, roof: 'hipped',  arcade: true,  tier: 0 },
    { dz: 132, o: 18.6, w: 7.6, d: 10.8, floors: 1, roof: 'pitched', arcade: true,  tier: 0 },
    { dz: 150, o: 19.5, w: 8.8, d: 12.2, floors: 3, roof: 'pitched', arcade: true,  tier: 0 },
    { dz: 170, o: 18.9, w: 8.0, d: 11.0, floors: 2, roof: 'flat',    arcade: false, tier: 0 },
    // Tier 1: middle terraced market houses
    { dz: 28,  o: 30.8, w: 7.2, d: 11.8, floors: 2, roof: 'pitched', arcade: false, tier: 1 },
    { dz: 58,  o: 30.2, w: 7.8, d: 12.8, floors: 3, roof: 'hipped',  arcade: false, tier: 1 },
    { dz: 91,  o: 31.4, w: 8.2, d: 13.4, floors: 3, roof: 'hipped',  arcade: true,  tier: 1 },
    { dz: 124, o: 30.4, w: 7.4, d: 11.6, floors: 2, roof: 'flat',    arcade: false, tier: 1 },
    { dz: 156, o: 30.9, w: 7.8, d: 12.2, floors: 3, roof: 'pitched', arcade: false, tier: 1 },
    // Tier 2: upper ridge skyline masses
    { dz: 44,  o: 42.4, w: 6.8, d: 12.6, floors: 3, roof: 'flat',    arcade: false, tier: 2 },
    { dz: 108, o: 42.8, w: 7.0, d: 13.2, floors: 3, roof: 'pitched', arcade: false, tier: 2 },
    { dz: 146, o: 42.2, w: 6.6, d: 11.8, floors: 2, roof: 'hipped',  arcade: false, tier: 2 }
  ]),
  [-24]: Object.freeze([
    // South flank clear of future spur corridor (z > -4447 -> dz > 161)
    { dz: 174, o: 19.6, w: 7.8, d: 10.2, floors: 2, roof: 'hipped',  arcade: true,  tier: 0 },
    { dz: 174, o: 31.6, w: 7.2, d: 10.6, floors: 2, roof: 'pitched', arcade: false, tier: 1 },
    // North flank (z < -4577 -> dz < 31) and upper hillside outside future spur envelope
    { dz: 18,  o: 20.0, w: 7.6, d: 10.4, floors: 1, roof: 'pitched', arcade: false, tier: 0 },
    { dz: 22,  o: 32.0, w: 7.2, d: 11.2, floors: 2, roof: 'flat',    arcade: false, tier: 1 },
    // Elevated upper ridge overlooking the reserved future spur corridor
    { dz: 64,  o: 39.8, w: 5.8, d: 10.4, floors: 3, roof: 'hipped',  arcade: false, tier: 2 },
    { dz: 88,  o: 42.4, w: 7.8, d: 13.6, floors: 3, roof: 'pitched', arcade: false, tier: 2 },
    { dz: 112, o: 42.0, w: 7.0, d: 11.8, floors: 2, roof: 'flat',    arcade: false, tier: 2 },
    { dz: 136, o: 42.6, w: 7.6, d: 12.8, floors: 2, roof: 'pitched', arcade: false, tier: 2 },
    // Mid-terrace pocket safely seaward/inland of corridor curve at dz=50..145
    { dz: 96,  o: 18.0, w: 6.4, d: 10.8, floors: 1, roof: 'pitched', arcade: true,  tier: 0 }
  ])
});

export function planRidgeMarketChunk(id, { surface, roadX: rxFn = roadX, roadSlope: rsFn = roadSlope, h2 }) {
  if (!isRidgeMarketChunk(id)) {
    return { buildings: [], courtyards: [], walls: [], stairs: [], lamps: [], trees: [] };
  }
  const z0 = id * L;
  const buildings = [];
  const specs = LOT_SPECS[id] || [];

  specs.forEach((spec, idx) => {
    const z = z0 + spec.dz;
    const lot = sampleLot(spec.o, z, spec.w, spec.d, spec.tier, surface, rxFn, rsFn);
    if (!lot) return;
    if (overlapsLandmarkReserve(id, lot.minOff, lot.maxOff, lot.minZ, lot.maxZ)) return;
    if (id === -24 && doesBoxOverlapFutureCorridor(lot.minOff, lot.maxOff, lot.minZ, lot.maxZ, 0.25)) return;
    // Reject overlap with any already accepted lot AABB.
    if (buildings.some(b => lot.maxOff > b.minOff - 0.3 && lot.minOff < b.maxOff + 0.3 &&
        lot.maxZ > b.minZ - 0.3 && lot.minZ < b.maxZ + 0.3)) return;

    const seed = Math.abs(id) * 1000 + spec.tier * 100 + idx;
    const floorH = spec.arcade ? 3.25 : 2.85;
    const upperH = 2.72;
    const h = floorH + Math.max(0, spec.floors - 1) * upperH;
    buildings.push({
      ...lot,
      id,
      seed,
      floors: spec.floors,
      floorH,
      upperH,
      h,
      roofType: spec.roof,
      arcade: !!spec.arcade,
      wallColor: pick(WALL_PALETTE, h2(id, seed, 6101)),
      roofColor: pick(ROOF_PALETTE, h2(id, seed, 6102)),
      shutterColor: pick(SHUTTER_PALETTE, h2(id, seed, 6103)),
      canopyColor: pick(CANOPY_PALETTE, h2(id, seed, 6104))
    });
  });

  // Paved terraced market courtyard strips (outside highway shoulder & sign/corridor reserves).
  const courtyards = [];
  const zStart = id === -24 ? z0 + 12 : z0 + 6;
  const zEnd = id === -23 ? z0 + L - 6 : z0 + L - 12;
  for (let z = zStart; z < zEnd - 0.01; z += 4) {
    const z1 = Math.min(z + 4, zEnd);
    const zm = (z + z1) * 0.5;
    const wgt = ridgeMarketWeight(zm);
    if (wgt <= 0.12) continue;
    const lo = 9.25;
    const hi = id === -23 && Math.abs(zm + 4325) < 12 ? 15.2 : 14.0;
    if (overlapsLandmarkReserve(id, lo, hi, z, z1)) continue;
    if (id === -24 && doesBoxOverlapFutureCorridor(lo, hi, z, z1, 0)) continue;
    // A market walk is not a ramp up an exposed cliff. Require a bounded
    // local grade across the actual rendered terrain before accepting it.
    let walkable = true;
    for(let iz=0;iz<=4&&walkable;iz++)for(let ix=0;ix<=4;ix++){
      const zz=mix(z,z1,iz/4),o=mix(lo,hi,ix/4),x=rxFn(zz)+o;
      const a=surface(x-.40,zz),b=surface(x+.40,zz);
      const c=surface(rxFn(zz-.40)+o,zz-.40),d=surface(rxFn(zz+.40)+o,zz+.40);
      if(![a,b,c,d].every(Number.isFinite)||Math.abs(b-a)>.44||Math.abs(d-c)>.44){walkable=false;break;}
    }
    if(walkable)courtyards.push({ z0: z, z1, lo, hi, w: wgt });
  }

  // Grounded terrace retaining walls & stone access steps between tiers (outside drivable envelope).
  const walls = [];
  const stairs = [];
  if (id === -23) {
    walls.push(
      { z0: z0 + 14, z1: z0 + 82, o: 24.4 },
      { z0: z0 + 100, z1: z0 + 172, o: 24.4 },
      { z0: z0 + 36, z1: z0 + 162, o: 36.4 }
    );
    stairs.push(
      { z: z0 + 87, o0: 15.2, o1: 23.8, width: 2.2 },
      { z: z0 + 96, o0: 25.0, o1: 35.4, width: 2.0 }
    );
  } else {
    walls.push({ z0: z0 + 42, z1: z0 + 150, o: 36.0 });
    stairs.push({ z: z0 + 156, o0: 24.0, o1: 35.2, width: 2.0 });
  }

  // Filter walls/stairs against landmark and future corridor reserves.
  const safeWalls = walls.filter(w =>
    !overlapsLandmarkReserve(id, w.o - 0.6, w.o + 0.6, w.z0, w.z1) &&
    !(id === -24 && doesBoxOverlapFutureCorridor(w.o - 0.6, w.o + 0.6, w.z0, w.z1, 0.25))
  );
  const safeStairs = stairs.filter(s =>
    s.o0 >= 12.6 &&
    !overlapsLandmarkReserve(id, s.o0, s.o1, s.z - s.width * 0.6, s.z + s.width * 0.6) &&
    !(id === -24 && doesBoxOverlapFutureCorridor(s.o0, s.o1, s.z - s.width * 0.6, s.z + s.width * 0.6, 0.25))
  );

  // Market lanterns along paved terrace edge (outside sign & corridor reserves).
  const lamps = [];
  for (let dz = 20; dz <= 172; dz += 26) {
    const z = z0 + dz;
    if (ridgeMarketWeight(z) < 0.22) continue;
    const o = 10.6;
    if (overlapsLandmarkReserve(id, o - 0.8, o + 0.8, z - 0.8, z + 0.8)) continue;
    if (id === -24 && isInRidgeMarketFutureCorridor(o, z, 0.8)) continue;
    const x = rxFn(z) + o;
    const y = surface(x, z);
    if (!Number.isFinite(y)) continue;
    lamps.push({ x, y, z, o, angle: -Math.atan(rsFn(z)) });
  }

  // Restrained foliage (cypress/olive/shrubs) placed cleanly on courtyard pockets & terrace corners.
  const trees = [];
  const treeCandidates = id === -23
    ? [[22, 12.1], [46, 12.1], [66, 12.2], [104, 12.1], [122, 12.1], [160, 12.2], [81, 27.2], [140, 38.2]]
    : [[34, 12.2], [68, 12.0], [120, 12.1], [162, 12.2], [52, 38.4], [148, 38.2]];
  for (const [dz, o] of treeCandidates) {
    const z = z0 + dz;
    if (overlapsLandmarkReserve(id, o - 1.5, o + 1.5, z - 1.5, z + 1.5)) continue;
    if (id === -24 && isInRidgeMarketFutureCorridor(o, z, 1.5)) continue;
    if (buildings.some(b => o + 1.4 > b.minOff && o - 1.4 < b.maxOff && z + 1.4 > b.minZ && z - 1.4 < b.maxZ)) continue;
    const x = rxFn(z) + o;
    const y = surface(x, z);
    if (!Number.isFinite(y)) continue;
    const h = 3.8 + 1.9 * h2(id, dz, 6201);
    const w = Math.min(h * 0.78, (o - 8.5) * 1.7);
    if (w < 2.2) continue;
    const slot = dz % 3 === 0 ? 5 : Math.floor(h2(id, dz, 6202) * 3);
    trees.push({ x, y, z, o, slot, w, h, rot: h2(id, dz, 6203) * Math.PI * 2 });
  }

  return { buildings, courtyards, walls: safeWalls, stairs: safeStairs, lamps, trees };
}

function addLowBuilding(b, s, { box, tint, mult }) {
  const wall = tint(s.wallColor);
  const roof = tint(s.roofColor);
  const p = (lx, ly, lz) => [s.x + lx * s.co + lz * s.si, ly, s.z - lx * s.si + lz * s.co];
  const bx = (lx, cy, lz, w, h, d, col) => {
    const q = p(lx, cy, lz);
    box(b, q[0], q[1], q[2], w, h, d, col, s.angle, false);
  };
  const bodyTop = s.yFloor + s.h;
  bx(0, (s.yBase + bodyTop) * 0.5, 0, s.w, bodyTop - s.yBase, s.d, wall);
  if (s.roofType === 'flat') {
    bx(0, bodyTop + 0.22, 0, s.w + 0.16, 0.44, s.d + 0.16, mult(wall, 0.88));
  } else {
    const peak = bodyTop + Math.min(1.45, s.w * 0.18);
    const a = s.w * 0.5 + 0.28, l = s.d * 0.5 + 0.24;
    b.face(p(-a, bodyTop, -l), p(0, peak, -l), p(0, peak, l), p(-a, bodyTop, l), roof);
    b.face(p(0, peak, -l), p(a, bodyTop, -l), p(a, bodyTop, l), p(0, peak, l), mult(roof, 0.80));
    b.tri(p(-s.w * 0.5, bodyTop, -s.d * 0.5), p(0, peak - 0.05, -s.d * 0.5), p(s.w * 0.5, bodyTop, -s.d * 0.5), wall);
    b.tri(p(s.w * 0.5, bodyTop, s.d * 0.5), p(0, peak - 0.05, s.d * 0.5), p(-s.w * 0.5, bodyTop, s.d * 0.5), wall);
  }
}

function addHighBuilding(b, s, { box, tint, mult, h2 }) {
  const wall = tint(s.wallColor);
  const stone = tint(0xa89f8f);
  const trim = tint(0xdcd3c2);
  const roof = tint(s.roofColor);
  const roofDark = mult(roof, 0.76);
  const shutter = tint(s.shutterColor);
  const canopy = tint(s.canopyColor);
  const recess = tint(0x2f3838);
  const glass = tint(0x5e767c);
  const wood = tint(0x6c5540);
  const p = (lx, ly, lz) => [s.x + lx * s.co + lz * s.si, ly, s.z - lx * s.si + lz * s.co];
  const bx = (lx, cy, lz, w, h, d, col, tag = false) => {
    const q = p(lx, cy, lz);
    box(b, q[0], q[1], q[2], w, h, d, col, s.angle, tag);
  };

  // Founded stone plinth buried down to minY - 0.42 so no corners or doors float.
  const plinthH = Math.max(0.48, s.yFloor - s.yBase + 0.16);
  bx(0, s.yBase + plinthH * 0.5, 0, s.w + 0.38, plinthH, s.d + 0.38, stone, true);
  // Water-table belt course.
  bx(0, s.yFloor + 0.10, 0, s.w + 0.20, 0.20, s.d + 0.20, trim, true);
  // Main plaster wall mass (existing tag 3).
  bx(0, s.yFloor + s.h * 0.5, 0, s.w, s.h, s.d, wall, 3);

  const faceX = -s.w * 0.5;
  if (s.arcade) {
    // Deep recessed market arcade bays with stone piers, heavy lintels and canopies.
    const bays = s.d > 11.4 ? 3 : 2;
    const span = s.d - 1.4;
    const bayW = Math.min(2.9, span / bays - 0.72);
    const bayH = 2.42;
    for (let i = 0; i < bays; i++) {
      const bz = -span * 0.5 + span * (i + 0.5) / bays;
      const lit = h2(s.seed, i, 6301) > 0.38;
      bx(faceX - 0.16, s.yFloor + bayH * 0.5, bz - bayW * 0.5 - 0.18, 0.32, bayH + 0.12, 0.30, stone, true);
      bx(faceX - 0.16, s.yFloor + bayH * 0.5, bz + bayW * 0.5 + 0.18, 0.32, bayH + 0.12, 0.30, stone, true);
      bx(faceX - 0.18, s.yFloor + bayH + 0.14, bz, 0.36, 0.26, bayW + 0.68, trim, true);
      bx(faceX - 0.02, s.yFloor + bayH * 0.5, bz, 0.04, bayH - 0.06, bayW, recess);
      bx(faceX - 0.045, s.yFloor + bayH * 0.58, bz, 0.03, bayH * 0.55, bayW * 0.80, glass, lit ? 5 : false);
      if ((i + s.seed) % 2 === 0) {
        const y0 = s.yFloor + bayH + 0.05, y1 = y0 - 0.38;
        const x0 = faceX - 0.24, x1 = faceX - 1.05;
        b.face(p(x0, y0, bz - bayW * 0.55), p(x1, y1, bz - bayW * 0.55), p(x1, y1, bz + bayW * 0.55), p(x0, y0, bz + bayW * 0.55), canopy);
      }
    }
    bx(0, s.yFloor + s.floorH, 0, s.w + 0.22, 0.18, s.d + 0.22, trim);
  } else {
    // Ground-floor door with stone lintel and grounded stoop.
    const doorZ = -s.d * 0.18;
    bx(faceX - 0.05, s.yFloor + 1.08, doorZ, 0.09, 2.16, 1.02, wood);
    bx(faceX - 0.10, s.yFloor + 2.24, doorZ, 0.18, 0.20, 1.32, stone, true);
    bx(faceX - 0.26, s.yFloor + 0.09, doorZ, 0.52, 0.20, 1.40, stone, true);
    const wz = s.d * 0.20, wy = s.yFloor + 1.56;
    bx(faceX - 0.05, wy, wz, 0.09, 1.18, 0.96, trim);
    bx(faceX - 0.08, wy, wz, 0.04, 0.98, 0.78, glass, h2(s.seed, 2, 6305) > 0.5 ? 5 : false);
    bx(faceX - 0.09, wy, wz - 0.55, 0.05, 1.02, 0.26, shutter);
    bx(faceX - 0.09, wy, wz + 0.55, 0.05, 1.02, 0.26, shutter);
  }

  // Upper-floor shuttered windows with sills & side-return depth.
  const cols = s.d > 11.8 ? 3 : 2;
  const span = s.d - 2.6;
  for (let f = 1; f < s.floors; f++) {
    const wy = s.yFloor + s.floorH + (f - 1) * s.upperH + 1.36;
    for (let i = 0; i < cols; i++) {
      const wz = cols === 1 ? 0 : -span * 0.5 + span * i / (cols - 1);
      const lit = h2(s.seed, f * 13 + i, 6311) > 0.58;
      bx(faceX - 0.05, wy, wz, 0.09, 1.24, 1.00, trim);
      bx(faceX - 0.08, wy, wz, 0.04, 1.02, 0.80, glass, lit ? 5 : false);
      bx(faceX - 0.13, wy - 0.62, wz, 0.20, 0.09, 1.14, stone, true);
      bx(faceX - 0.09, wy, wz - 0.58, 0.05, 1.08, 0.28, shutter);
      bx(faceX - 0.09, wy, wz + 0.58, 0.05, 1.08, 0.28, shutter);
    }
    for (const sideZ of [-1, 1]) {
      const sz = sideZ * (s.d * 0.5 + 0.05);
      bx(-s.w * 0.16, wy, sz, 0.90, 1.14, 0.08, trim);
      bx(-s.w * 0.16, wy, sz + sideZ * 0.03, 0.72, 0.96, 0.03, glass, false);
    }
  }

  // Street-facing end elevations are seen first along C1. Recessed-looking
  // framed windows, inset panes and projecting stone sills break up the blank
  // ground-floor plaster. All detail remains in the existing building batch.
  for (const side of [-1, 1]) {
    const sz = side * (s.d * 0.5);
    const endCols = s.w > 7.3 ? [-s.w * 0.25, s.w * 0.25] : [0];
    for (const lx of endCols) {
      const wy = s.yFloor + 1.48, lit = h2(s.seed, (side + 2) * 13 + Math.round(lx * 10), 6317) > 0.69;
      bx(lx, wy, sz + side * 0.044, 1.03, 1.26, 0.10, trim);
      bx(lx, wy, sz + side * 0.102, 0.82, 1.04, 0.027, recess);
      bx(lx, wy, sz + side * 0.119, 0.72, 0.94, 0.018, glass, lit ? 5 : false);
      bx(lx, wy, sz + side * 0.132, 0.034, 0.94, 0.022, wood);
      bx(lx, wy - 0.10, sz + side * 0.132, 0.72, 0.035, 0.022, wood);
      bx(lx, wy - 0.66, sz + side * 0.080, 1.15, 0.10, 0.24, stone, true);
      bx(lx, wy + 0.67, sz + side * 0.055, 1.12, 0.13, 0.17, stone, true);
    }
  }

  // Varied roofs: hipped terracotta, pitched gable, or flat parapet terrace.
  const topY = s.yFloor + s.h;
  if (s.roofType === 'hipped') {
    const a = s.w * 0.5 + 0.38, l = s.d * 0.5 + 0.38;
    const eave = topY + 0.12, peak = topY + 1.55 + Math.min(s.w * 0.10, 0.45);
    const rl = Math.max(0.6, l - a * 0.68);
    bx(0, topY + 0.05, 0, s.w + 0.28, 0.18, s.d + 0.28, trim);
    b.mappedFace([p(-a, eave, -l), p(0, peak, -rl), p(0, peak, rl), p(-a, eave, l)], roof, [[0, 0], [0, 1.4], [rl * 2, 1.4], [l * 2, 0]], 4);
    b.mappedFace([p(0, peak, -rl), p(a, eave, -l), p(a, eave, l), p(0, peak, rl)], roofDark, [[0, 1.4], [0, 0], [l * 2, 0], [rl * 2, 1.4]], 4);
    b.tri(p(-a, eave, -l), p(a, eave, -l), p(0, peak, -rl), mult(roof, 0.90), { plane: 'xy', scale: 2, tag: 4 });
    b.tri(p(a, eave, l), p(-a, eave, l), p(0, peak, rl), mult(roof, 0.86), { plane: 'xy', scale: 2, tag: 4 });
  } else if (s.roofType === 'pitched') {
    const a = s.w * 0.5 + 0.38, l = s.d * 0.5 + 0.34;
    const eave = topY + 0.12, peak = topY + 1.42 + Math.min(s.w * 0.12, 0.55);
    bx(0, topY + 0.05, 0, s.w + 0.28, 0.18, s.d + 0.24, trim);
    const rise = Math.hypot(a, peak - eave) * 0.5;
    b.mappedFace([p(-a, eave, -l), p(0, peak, -l), p(0, peak, l), p(-a, eave, l)], roof, [[0, 0], [0, rise], [l, rise], [l, 0]], 4);
    b.mappedFace([p(0, peak, -l), p(a, eave, -l), p(a, eave, l), p(0, peak, l)], roofDark, [[0, rise], [0, 0], [l, 0], [l, rise]], 4);
    b.tri(p(-s.w * 0.5, topY, -s.d * 0.5), p(0, peak - 0.06, -s.d * 0.5), p(s.w * 0.5, topY, -s.d * 0.5), wall, { plane: 'xy', scale: 1, tag: 3 });
    b.tri(p(s.w * 0.5, topY, s.d * 0.5), p(0, peak - 0.06, s.d * 0.5), p(-s.w * 0.5, topY, s.d * 0.5), wall, { plane: 'xy', scale: 1, tag: 3 });
    const chz = (h2(s.seed, 9, 6321) - 0.5) * s.d * 0.45;
    bx(s.w * 0.18, peak + 0.18, chz, 0.56, 1.15, 0.62, wall, 3);
    bx(s.w * 0.18, peak + 0.80, chz, 0.72, 0.14, 0.78, stone, true);
  } else {
    const parH = 0.66, parT = 0.30;
    bx(0, topY + 0.07, 0, s.w + 0.30, 0.20, s.d + 0.30, trim);
    bx(-s.w * 0.5 + parT * 0.5, topY + parH * 0.5, 0, parT, parH, s.d, wall, 3);
    bx(s.w * 0.5 - parT * 0.5, topY + parH * 0.5, 0, parT, parH, s.d, wall, 3);
    bx(0, topY + parH * 0.5, -s.d * 0.5 + parT * 0.5, s.w, parH, parT, wall, 3);
    bx(0, topY + parH * 0.5, s.d * 0.5 - parT * 0.5, s.w, parH, parT, wall, 3);
    bx(0, topY + 0.14, 0, s.w - parT * 2, 0.10, s.d - parT * 2, mult(stone, 0.74));
  }
}

function addCourtyards(b, courtyards, mobile, { roadX: rxFn, surface, tint, mult }) {
  if (!courtyards.length) return;
  const pave = tint(0xbab09d);
  const curb = tint(0x9b9282);
  const lift = 0.10;
  for (const c of courtyards) {
    const xa0 = rxFn(c.z0) + c.lo, xa1 = rxFn(c.z0) + c.hi;
    const xb0 = rxFn(c.z1) + c.lo, xb1 = rxFn(c.z1) + c.hi;
    const y00 = surface(xa0, c.z0) + lift, y01 = surface(xa1, c.z0) + lift;
    const y10 = surface(xb0, c.z1) + lift, y11 = surface(xb1, c.z1) + lift;
    if (![y00, y01, y10, y11].every(Number.isFinite)) continue;
    const shade = 0.94 + 0.04 * Math.sin(c.z0 * 0.17);
    const tag = mobile ? null : 'xz';
    if(mobile)b.face([xa0,y00,c.z0],[xb0,y10,c.z1],[xb1,y11,c.z1],[xa1,y01,c.z0],mult(pave,shade),tag);
    else{
      const q=(z,o)=>{const x=rxFn(z)+o;return [x,surface(x,z)+lift,z];};
      for(let iz=0;iz<4;iz++)for(let ix=0;ix<5;ix++){
        const za=mix(c.z0,c.z1,iz/4),zb=mix(c.z0,c.z1,(iz+1)/4);
        const oa=mix(c.lo,c.hi,ix/5),ob=mix(c.lo,c.hi,(ix+1)/5);
        b.face(q(za,oa),q(zb,oa),q(zb,ob),q(za,ob),mult(pave,shade),'xz');
      }
    }
    b.face([xa0, y00 - 0.18, c.z0], [xb0, y10 - 0.18, c.z1], [xb0, y10, c.z1], [xa0, y00, c.z0], mult(curb, 0.88), mobile ? null : 'zy');
  }
}

function addTerraceWallsAndStairs(b, walls, stairs, { roadX: rxFn, roadSlope: rsFn, surface, box, tint, mult }) {
  const stone = tint(0xa39886);
  const cap = tint(0xd4cbb8);
  for (const w of walls) {
    for (let z = w.z0; z < w.z1 - 0.01; z += 6) {
      const z1 = Math.min(z + 6, w.z1);
      const zm = (z + z1) * 0.5;
      const x = rxFn(zm) + w.o;
      const yLow = Math.min(surface(x - 0.8, zm), surface(x + 0.8, zm)) - 0.25;
      const yHigh = Math.max(surface(x - 0.6, zm), surface(x + 0.8, zm)) + 0.55;
      const h = Math.max(0.85, yHigh - yLow);
      const ang = -Math.atan(rsFn(zm));
      box(b, x, yLow + h * 0.5, zm, 0.62, h, z1 - z + 0.05, stone, ang, true);
      box(b, x, yLow + h + 0.08, zm, 0.78, 0.16, z1 - z + 0.08, cap, ang, true);
    }
  }
  for (const s of stairs) {
    const steps = 6;
    const x0 = rxFn(s.z) + s.o0, x1 = rxFn(s.z) + s.o1;
    const y0 = surface(x0, s.z), y1 = surface(x1, s.z);
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) continue;
    const stepW = (s.o1 - s.o0) / steps;
    for (let i = 0; i < steps; i++) {
      const o = s.o0 + (i + 0.5) * stepW;
      const x = rxFn(s.z) + o;
      const top = mix(y0, y1, (i + 1) / steps) + 0.08;
      const base = Math.min(surface(x, s.z), y0) - 0.20;
      box(b, x, (base + top) * 0.5, s.z, stepW + 0.06, Math.max(0.25, top - base), s.width, mult(cap, 0.94), -Math.atan(rsFn(s.z)), true);
    }
  }
}

export function buildRidgeMarket(tile, id, mobile, { roadX: rxFn, roadSlope: rsFn, surface, h2, box, tint, mult }) {
  if (!isRidgeMarketChunk(id)) return null;
  const b = tile.prop;
  const firstV = b.p.length / 3;
  const firstI = b.i.length;
  const plan = planRidgeMarketChunk(id, { surface, roadX: rxFn, roadSlope: rsFn, h2 });

  addCourtyards(b, plan.courtyards, mobile, { roadX: rxFn, surface, tint, mult });
  for (const s of plan.buildings) {
    if (mobile) addLowBuilding(b, s, { box, tint, mult });
    else addHighBuilding(b, s, { box, tint, mult, h2 });
  }

  if (!mobile) {
    addTerraceWallsAndStairs(b, plan.walls, plan.stairs, { roadX: rxFn, roadSlope: rsFn, surface, box, tint, mult });
    const poleCol = tint(0x3f4744);
    const lanternGlass = tint(0xe8d9b2);
    const curbStone = tint(0xa39a8c);
    for (const lp of plan.lamps) {
      const foot = lp.y - 0.12, top = lp.y + 3.65;
      box(b, lp.x, (foot + top) * 0.5, lp.z, 0.11, top - foot, 0.11, poleCol, lp.angle);
      box(b, lp.x - 0.22, top - 0.06, lp.z, 0.48, 0.09, 0.11, poleCol, lp.angle);
      box(b, lp.x - 0.40, top - 0.18, lp.z, 0.22, 0.16, 0.20, lanternGlass, lp.angle, 5);
    }
    for (const tr of plan.trees) {
      box(b, tr.x, tr.y + 0.05, tr.z, 1.42, 0.22, 1.42, curbStone, 0, true);
      tile.plants.push([tr.slot, tr.x, tr.y - 0.02, tr.z, tr.w, tr.h, tr.rot, 0.90]);
    }
  }

  const vertexCount = b.p.length / 3 - firstV;
  const triangles = (b.i.length - firstI) / 3;
  return {
    id,
    mobile,
    name: RIDGE_MARKET_INFO.name,
    navigableSideStreets: false,
    futureCorridorActivated: false,
    buildingCount: plan.buildings.length,
    courtyardSegments: plan.courtyards.length,
    courtyardFootprints: plan.courtyards.map(({z0,z1,lo,hi})=>({z0,z1,lo,hi})),
    wallCount: mobile ? 0 : plan.walls.length,
    stairCount: mobile ? 0 : plan.stairs.length,
    lampCount: mobile ? 0 : plan.lamps.length,
    treeCount: mobile ? 0 : plan.trees.length,
    buildings: plan.buildings.map(s => ({
      z: s.z, o: s.o, w: s.w, d: s.d, h: s.h, tier: s.tier,
      floors: s.floors, roofType: s.roofType, arcade: s.arcade,
      yBase: s.yBase, yFloor: s.yFloor, minY: s.minY, maxY: s.maxY,
      minOff: s.minOff, maxOff: s.maxOff, minZ: s.minZ, maxZ: s.maxZ,
      minBurial: s.minBurial
    })),
    vertexCount,
    triangles
  };
}
