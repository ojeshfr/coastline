// Pavement geometry for the Stonegate bypass. Stage A1: not imported by the
// world, physics or traffic. High and Low emit the identical asphalt mesh.
//
// One cached mesh per chunk is the single source for both the rendered triangles
// and the containment predicate. Rows retain the 2 m grid plus exact trim breaks,
// ascending in z, [left, right].
// Where the ribbon would overlap C1, the left vertex is trimmed to the C1 edge
// AS RENDERED by world.js (straight chords between 6 m stations), not to the
// analytic curve, so the two meshes abut.
//
// Over the last STONEGATE_TAPER_LENGTH metres of z before each mouth, the exposed
// asphalt (C1 edge to right edge) and the right shoulder narrow to zero width, so
// neither mouth ends in a blunt cap. The analytic route is unaffected.
// Zero-area triangles are omitted from the cached indices.
import { roadX, roadY } from './road.js';
import {
  STONEGATE_ID,
  STONEGATE_STAGE,
  STONEGATE_CHUNK_IDS,
  STONEGATE_Z_START,
  STONEGATE_Z_END,
  STONEGATE_ASPHALT_HALF_WIDTH,
  STONEGATE_SHOULDER_WIDTH,
  isStonegateChunk,
  sampleStonegateAtZ
} from './stonegate-route.js';

export const STONEGATE_STATION_SPACING = 2; // sagitta at R ~174 m is ~3 mm
export const STONEGATE_SEGMENTS_PER_CHUNK = 84;
export const STONEGATE_C1_HALF_WIDTH = 7.5;
export const STONEGATE_C1_STATION_SPACING = 6; // 192 m chunk / 32 C1 segments
export const STONEGATE_UV_U0 = 0.08;
export const STONEGATE_UV_U1 = 0.22;
export const STONEGATE_TAPER_LENGTH = 16; // metres of z at each mouth

const C1_TRIM = STONEGATE_C1_HALF_WIDTH + 0.00035; // Float32 rounding guard
const C1_JOIN_TOLERANCE = 0.025;
const WHITE = [1, 1, 1];
const mix = (a, b, t) => a + (b - a) * t;
const f32 = Math.fround;

function c1Chord(fn, z) {
  const step = STONEGATE_C1_STATION_SPACING;
  const z0 = Math.floor(z / step) * step;
  return mix(fn(z0), fn(z0 + step), (z - z0) / step);
}
const c1Offset = (x, z) => x - c1Chord(roadX, z);

// Point where the segment inner-side [L -> R] leaves C1. L is returned unchanged
// when already clear; R must be clear or be the best available point.
function trimToC1(l, r) {
  if (c1Offset(l[0], l[1]) >= C1_TRIM) return { x: l[0], z: l[1], t: 0, clipped: false };
  if (c1Offset(r[0], r[1]) <= C1_TRIM) return { x: r[0], z: r[1], t: 1, clipped: true };
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) * 0.5;
    if (c1Offset(mix(l[0], r[0], mid), mix(l[1], r[1], mid)) < C1_TRIM) lo = mid;
    else hi = mid;
  }
  return { x: mix(l[0], r[0], hi), z: mix(l[1], r[1], hi), t: hi, clipped: true };
}

const chunkStartZ = id => STONEGATE_Z_END + (id === STONEGATE_CHUNK_IDS[0] ? 0 : 1)
  * STONEGATE_SEGMENTS_PER_CHUNK * STONEGATE_STATION_SPACING;

// 0 at a mouth, 1 from STONEGATE_TAPER_LENGTH inward (smoothstep).
function taperAt(z) {
  const u = Math.min(1, Math.max(0, Math.min(STONEGATE_Z_START - z, z - STONEGATE_Z_END) / STONEGATE_TAPER_LENGTH));
  return u * u * (3 - 2 * u);
}

// Appends triangle tri to indices unless it has no upward area.
function pushUpTriangle(indices, positions, tri) {
  const [a, b, c] = tri.map(i => positions[i]);
  if ((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 1e-10) indices.push(...tri);
}

function sectionAt(z) {
  const s = sampleStonegateAtZ(z);
  const at = d => [s.x + s.normalX * d, s.z + s.normalZ * d];
  const h = STONEGATE_ASPHALT_HALF_WIDTH, right = at(h), nominalLeft = at(-h);
  return {at, right, nominalLeft, left: trimToC1(nominalLeft, right)};
}
const innerGap = z => {
  const p = sectionAt(z).nominalLeft;
  return c1Offset(p[0], p[1]) - C1_TRIM;
};
const leftWorldZ = z => sectionAt(z).left.z;
function zeroBetween(fn, a, b) {
  const fa = fn(a), fb = fn(b);
  if (fa === 0) return a;
  if (fb === 0) return b;
  if ((fa > 0) === (fb > 0)) return null;
  for (let i = 0; i < 40; i++) {
    const m = (a + b) * .5;
    if ((fn(m) > 0) === (fa > 0)) a = m; else b = m;
  }
  return (a + b) * .5;
}

// Keep the 2 m grid, inserting only changes to the clipping geometry. Without
// the exact nominal-left/C1 intersection, one cell spans both clipping regimes
// and its straight inner edge misses a triangular piece of nominal pavement.
// Likewise, clipped cells must break at every vertex of the rendered C1 chord.
function chunkStations(z0) {
  const base = Array.from({length: STONEGATE_SEGMENTS_PER_CHUNK + 1}, (_, j) => z0 + j * STONEGATE_STATION_SPACING);
  const switches = [...base];
  const appendInterior = (out, z, a, b) => {
    if (z !== null && z > a + 1e-7 && z < b - 1e-7) out.push(z);
  };
  for (let j = 1; j < base.length; j++) appendInterior(switches, zeroBetween(innerGap, base[j-1], base[j]), base[j-1], base[j]);
  switches.sort((a, b) => a - b);
  const rows = [...switches];
  for (let j = 1; j < switches.length; j++) {
    const a = switches[j-1], b = switches[j];
    if (innerGap((a + b) * .5) >= 0) continue;
    const za = leftWorldZ(a), zb = leftWorldZ(b), lo = Math.min(za, zb), hi = Math.max(za, zb);
    const spacing = STONEGATE_C1_STATION_SPACING;
    for (let chordZ = Math.ceil(lo / spacing) * spacing; chordZ < hi; chordZ += spacing) {
      appendInterior(rows, zeroBetween(z => leftWorldZ(z) - chordZ, a, b), a, b);
    }
  }
  return rows.sort((a, b) => a - b);
}

function stationRow(z) {
  const { at, right, left } = sectionAt(z);
  const h = STONEGATE_ASPHALT_HALF_WIDTH, e = h + STONEGATE_SHOULDER_WIDTH;
  const vertex = (x, pz, clipped) => Object.freeze([f32(x), f32(clipped ? c1Chord(roadY, pz) : roadY(pz)), f32(pz)]);
  const L = vertex(left.x, left.z, left.clipped);
  // Tapered rows move the right edge along the normal toward the left edge.
  const taper = taperAt(z);
  const full = taper >= 1; // full rows use the nominal lateral values exactly
  const latR = full ? h : mix(mix(-h, h, left.t), h, taper);
  const R = taper === 0 ? L : vertex(...(full ? right : at(latR)), false);
  // A left shoulder swallowed by C1 collapses onto the trimmed asphalt edge.
  let outer = L;
  if (!left.clipped) {
    const p = trimToC1(at(-e), at(-h));
    outer = vertex(p.x, p.z, p.clipped);
  }
  const rightOuter = taper === 0 ? R
    : vertex(...at(full ? e : latR + STONEGATE_SHOULDER_WIDTH * taper), false);
  return {
    z, L, R, t: left.t, clipped: left.clipped,
    uR: full ? STONEGATE_UV_U1 : mix(STONEGATE_UV_U0, STONEGATE_UV_U1, mix(left.t, 1, taper)),
    leftShoulder: [outer, L],
    rightShoulder: [R, rightOuter]
  };
}

// Same diagonal as world.js Batch.q(prevL, L, R, prevR).
const quadIndices = (j, base = 0) => {
  const pl = base + 2 * (j - 1), pr = pl + 1, l = base + 2 * j, r = l + 1;
  return [pl, l, pr, l, r, pr];
};

function buildChunk(id) {
  const z0 = chunkStartZ(id);
  const stations = chunkStations(z0);
  const rows = stations.map(stationRow);

  const positions = [], uvs = [], indices = [];
  rows.forEach((row, j) => {
    positions.push(row.L, row.R);
    uvs.push(Object.freeze([mix(STONEGATE_UV_U0, STONEGATE_UV_U1, row.t), row.L[2] / 48]),
      Object.freeze([row.uR, row.R[2] / 48]));
    if (j === 0) return;
    const q = quadIndices(j);
    for (let k = 0; k < 6; k += 3) pushUpTriangle(indices, positions, q.slice(k, k + 3));
  });

  // Shoulders: separate indexed mesh, degenerate (zero-width) triangles dropped.
  const shoulderPositions = [], shoulderIndices = [];
  for (const key of ['leftShoulder', 'rightShoulder']) {
    const base = shoulderPositions.length;
    rows.forEach((row, j) => {
      shoulderPositions.push(...row[key]);
      if (j === 0) return;
      const q = quadIndices(j, base);
      for (let k = 0; k < 6; k += 3) pushUpTriangle(shoulderIndices, shoulderPositions, q.slice(k, k + 3));
    });
  }

  return Object.freeze({
    chunkId: id,
    zMinStation: z0,
    zMaxStation: z0 + STONEGATE_SEGMENTS_PER_CHUNK * STONEGATE_STATION_SPACING,
    stations: Object.freeze(stations),
    clippedRows: rows.filter(r => r.clipped).length,
    positions: Object.freeze(positions),
    uvs: Object.freeze(uvs),
    indices: Object.freeze(indices),
    shoulders: Object.freeze({
      positions: Object.freeze(shoulderPositions),
      indices: Object.freeze(shoulderIndices)
    })
  });
}

const MESHES = new Map(STONEGATE_CHUNK_IDS.map(id => [id, buildChunk(id)]));

// Frozen mesh data ({positions, uvs, indices, shoulders}) or null.
export const stonegateChunkMesh = id => MESHES.get(id) || null;

// Triangles binned by z. Each is listed in every bin touched by its padded z
// range, so a lookup tests every triangle that the range check would accept.
const BIN_Z = 8;
const Z_PAD = 0.001;
const BINS = new Map();
for (const mesh of MESHES.values()) {
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => mesh.positions[mesh.indices[i + k]]);
    const tri = { a, b, c, minZ: Math.min(a[2], b[2], c[2]), maxZ: Math.max(a[2], b[2], c[2]) };
    const last = Math.floor((tri.maxZ + Z_PAD) / BIN_Z);
    for (let n = Math.floor((tri.minZ - Z_PAD) / BIN_Z); n <= last; n++) {
      if (!BINS.has(n)) BINS.set(n, []);
      BINS.get(n).push(tri);
    }
  }
}
const NONE = Object.freeze([]);

// True only on the bypass asphalt triangles (no C1, no shoulders).
export function stonegateRibbonContains(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  for (const { a, b, c, minZ, maxZ } of BINS.get(Math.floor(z / BIN_Z)) || NONE) {
    if (z < minZ - Z_PAD || z > maxZ + Z_PAD) continue;
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-10) continue;
    const s = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d;
    const t = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    if (s >= -0.0001 && t >= -0.0001 && s + t <= 1.0001) return true;
  }
  return false;
}

// Same contract as renderedSpurPavementContains: C1 pavement OR bypass asphalt,
// so the trimmed merge line is never a barrier. The C1 part applies at every z.
export function renderedStonegatePavementContains(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  return Math.abs(c1Offset(x, z)) <= STONEGATE_C1_HALF_WIDTH + C1_JOIN_TOLERANCE
    || stonegateRibbonContains(x, z);
}

// Appends the asphalt to tile.road. `mobile` is reported but never changes the
// mesh. Returns null for other chunks. Canonical road.js profile only: there are
// no roadX/roadY overrides, which would desynchronise mesh and predicate.
export function buildStonegateGeometry(tile, id, mobile) {
  if (!isStonegateChunk(id)) return null;
  const mesh = MESHES.get(id), road = tile.road;
  const at = mesh.positions.map((p, i) => road.v([...p], WHITE, [...mesh.uvs[i]]));
  for (const i of mesh.indices) road.i.push(at[i]); // cached list has no degenerates
  return {
    id,
    mobile,
    routeId: STONEGATE_ID,
    chunkId: id,
    stage: STONEGATE_STAGE,
    enabled: false,
    drivableInCurrentBuild: false,
    physicsActivated: false,
    collisionResolved: false,
    terrainFlattened: false,
    aiEnabled: false,
    segments: mesh.stations.length - 1,
    clippedSamples: mesh.clippedRows,
    asphaltVertices: at.length,
    asphaltTriangles: mesh.indices.length / 3
  };
}
