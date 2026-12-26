// Terrain bench and scenery reserve for the Stonegate bypass (chunks -36/-35).
// Stage A2, PRIVATE: world.js consults this only when its host sets
// stonegatePreview === true. No driving, traffic or navigation use.
// Pure math: no Three.js, DOM or world state.
import { roadX } from './road.js';
import {
  STONEGATE_CHUNK_IDS,
  STONEGATE_Z_START,
  STONEGATE_Z_END,
  STONEGATE_RESERVED_HALF_WIDTH,
  stonegateOffset,
  sampleStonegateAtZ
} from './stonegate-route.js';
import { stonegateChunkMesh } from './stonegate-render.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const STONEGATE_BED_DROP = 0.06;
export const STONEGATE_BED_MARGIN = 1.0;    // flat ground beyond the shoulder edge
const C1_GUARD = 8.3;                       // nothing at or inland-below this moves
const MIN_FLAT_O = 8.6;
// Longitudinal fade, metres past a mouth. Chunk seams are 24 m past each mouth,
// so the bench is exactly zero there.
const FADE_START = 4, FADE_END = 22;

// Every edge of the cached asphalt and shoulder triangles. Using triangles
// rather than the row layout keeps this independent of how the mesh is ordered.
const EDGES = [];
for (const id of STONEGATE_CHUNK_IDS) {
  const mesh = stonegateChunkMesh(id);
  for (const part of [mesh, mesh.shoulders]) {
    for (let i = 0; i < part.indices.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const p = part.positions[part.indices[i + k]], q = part.positions[part.indices[i + (k + 1) % 3]];
        EDGES.push(p[2] <= q[2] ? [p[0], p[2], q[0], q[2]] : [q[0], q[2], p[0], p[2]]);
      }
    }
  }
}

const bands = [new Map(), new Map()];
// Flat lateral interval [a, b] (road-relative) for one terrain row, or null
// when no pavement lies within one row spacing. The window reaches both
// neighbouring rows (High 2 m, Low 12 m), so whole cells stay flat.
export function stonegateMeshBand(z, mobile) {
  const reach = (mobile ? 12 : 2) + 0.5;
  if (!(z >= STONEGATE_Z_END - reach - 4 && z <= STONEGATE_Z_START + reach + 4)) return null;
  const cache = bands[mobile ? 1 : 0];
  let band = cache.get(z);
  if (band !== undefined) return band;
  const zLo = z - reach, zHi = z + reach;
  let lo = Infinity, hi = -Infinity;
  for (const [ax, az, bx, bz] of EDGES) {
    if (bz < zLo || az > zHi) continue;
    const span = bz - az;
    for (const zz of [Math.max(az, zLo), Math.min(bz, zHi)]) {
      const x = span > 1e-9 ? mix(ax, bx, (zz - az) / span) : ax;
      const o = x - roadX(zz);
      lo = Math.min(lo, o);
      hi = Math.max(hi, o);
    }
    if (span <= 1e-9) {
      const o = bx - roadX(bz);
      lo = Math.min(lo, o);
      hi = Math.max(hi, o);
    }
  }
  if (lo === Infinity) band = null;
  else {
    const a = Math.max(MIN_FLAT_O, lo - STONEGATE_BED_MARGIN);
    band = Object.freeze({ a, b: Math.max(a + 2, hi + STONEGATE_BED_MARGIN) });
  }
  if (cache.size > 2048) cache.clear();
  cache.set(z, band);
  return band;
}

// Cut-back heights past the flat bed: a drainage strip, three 4 m terraces,
// then an open hillside.
const BENCH_STATIONS = [1.5, 4.75, 8, 10, 13.5, 17, 19, 22.5, 26];
const rise = d => 4 * sm(1.5, 8, d) + 4 * sm(10, 17, d) + 4 * sm(19, 26, d) + Math.max(0, d - 26) * 0.6;

// Re-station the inland half of one terrain row in place. Vertex count, the
// seaward half and the C1 stations are untouched.
export function stonegateStations(offsets, z, mobile) {
  const band = stonegateMeshBand(z, mobile);
  if (!band) return offsets;
  const { a, b } = band;
  const p = offsets.findIndex(o => o > 0);
  const guard = p + 1;                       // o = 8.3
  const ia = p + (mobile ? 3 : 4);
  const ib = p + (mobile ? 4 : 10);
  for (let k = guard + 1; k < ia; k++) offsets[k] = mix(C1_GUARD, a, (k - guard) / (ia - guard));
  for (let k = ia; k <= ib; k++) offsets[k] = mix(a, b, (k - ia) / (ib - ia));
  const beyond = mobile ? [8, 17, 26] : BENCH_STATIONS;
  beyond.forEach((d, i) => { offsets[ib + 1 + i] = b + d; });
  for (let k = ib + 1 + beyond.length; k < offsets.length; k++) {
    offsets[k] = Math.max(offsets[k], offsets[k - 1] + 0.5);
  }
  return offsets;
}

const pastMouth = z => Math.max(0, z - STONEGATE_Z_START, STONEGATE_Z_END - z);

// Height of a rendered terrain vertex; `base` is the height without the bypass.
export function stonegateMeshHeight(o, z, mobile, base, roadYVal) {
  if (!(o > C1_GUARD + 1e-6)) return base;
  const e = pastMouth(z);
  if (!(e < FADE_END)) return base;
  const band = stonegateMeshBand(z, mobile);
  const target = roadYVal - STONEGATE_BED_DROP;
  let a, b;
  if (band) {
    ({ a, b } = band);
    if (o >= a - 1e-9 && o <= b + 1e-9) return target;
  } else {
    const centre = stonegateOffset(clamp(z, STONEGATE_Z_END, STONEGATE_Z_START));
    a = Math.max(MIN_FLAT_O, centre - 5);
    b = Math.max(a + 2, centre + 5);
  }
  const d = Math.max(0, a - o, o - b), run = d + e;
  const benched = clamp(base, target - 0.6 * run, target + rise(run));
  // Far hills keep their natural shape.
  return mix(base, mix(benched, base, sm(36, 70, d)), 1 - sm(FADE_START, FADE_END, e));
}

// 0..1 strength of the earthworks at a point, used to fade natural-cliff tags.
export function stonegateBenchWeight(o, z) {
  if (!(o > C1_GUARD)) return 0;
  const e = pastMouth(z);
  if (!(e < FADE_END)) return 0;
  const centre = stonegateOffset(clamp(z, STONEGATE_Z_END, STONEGATE_Z_START));
  return (1 - sm(FADE_START, FADE_END, e)) * (1 - sm(20, 36, Math.abs(o - centre)));
}

// Centreline points every 2 m, indexed directly by z.
const LINE = [];
for (let z = STONEGATE_Z_END; z <= STONEGATE_Z_START; z += 2) {
  const s = sampleStonegateAtZ(z);
  LINE.push([s.x, s.z]);
}

// True when a disc of the given radius at road-relative (o, z) enters the
// reserved corridor. Only the few samples near z are visited.
export function stonegateReserved(o, z, radius = 0) {
  const limit = STONEGATE_RESERVED_HALF_WIDTH + radius;
  if (!(z >= STONEGATE_Z_END - limit && z <= STONEGATE_Z_START + limit) || !(o > 0)) return false;
  const x = roadX(z) + o;
  const first = Math.max(0, Math.floor((z - limit - STONEGATE_Z_END) / 2));
  const last = Math.min(LINE.length - 1, Math.ceil((z + limit - STONEGATE_Z_END) / 2));
  for (let i = first; i <= last; i++) {
    const dx = LINE[i][0] - x, dz = LINE[i][1] - z;
    if (dx * dx + dz * dz <= limit * limit) return true;
  }
  return false;
}
