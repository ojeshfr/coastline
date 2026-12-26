// Private visual-only geometry for the reserved Ridge Market chunk -24 second spur.
// Pure consumer of ./ridge-spur-route.js (which delegates to RIDGE_MARKET_FUTURE_CORRIDOR).
//
// IMPORTANT — PRIVATE VISUAL STAGE ONLY:
// - Builds appended tile.road asphalt and High-only stone curbs strictly clear of C1.
// - Zero new materials, textures, or draw calls.
// - Does NOT enable gameplay, drivability, physics, collision, AI, or navigation.
import { roadX, roadY } from './road.js';
import {
  SPUR_ID,
  SPUR_CHUNK_ID,
  SPUR_STAGE,
  SPUR_Z_START,
  SPUR_Z_END,
  SPUR_SPAN_Z,
  SPUR_PEAK_OFFSET,
  SPUR_CORRIDOR_HALF_WIDTH,
  SPUR_RESERVED_HALF_WIDTH,
  SPUR_RESERVE_Z_MIN,
  SPUR_RESERVE_Z_MAX,
  C1_HALF_WIDTH,
  SPUR_SOUTH_JUNCTION,
  SPUR_NORTH_JUNCTION,
  isSpurChunk,
  spurOffset,
  sampleSpurAtZ
} from './ridge-spur-route.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Shared shelf parameters used identically by High and Low terrain meshes.
// Drop 0.06 m under exact roadY so paved spur sits flush with zero z-fighting.
// Outer blend half (8.0 m) fits cleanly inside the 8.3 m / 8.8 m clearances to
// neighboring Ridge Market buildings on chunk -24 without disturbing lot grades.
export const SPUR_SHELF_DROP = 0.06;
export const SPUR_SHELF_FLAT_HALF = SPUR_CORRIDOR_HALF_WIDTH + 1.0;  // 5.0 m
export const SPUR_SHELF_OUTER_HALF = SPUR_RESERVED_HALF_WIDTH + 2.5; // 8.0 m
export const SPUR_SHELF_O_MIN = 8.4;
export const SPUR_SHELF_O_MAX = 40.0;

// Clean stripe-free asphalt slice inside the existing C1 road atlas.
export const SPUR_UV_U0 = 0.08;
export const SPUR_UV_U1 = 0.22;

// Length-proportional sampling counts over the 120 m span (4 m High / 12 m Low),
// Same 2 m tessellation in both tiers: identical pavement for swept-body physics.
export const SPUR_HIGH_SEGMENTS = 60; // 2 m per segment
export const SPUR_LOW_SEGMENTS = 60;  // same exact drivable surface; Low omits curb geometry

const CURB_CLEARANCE_OFFSET = C1_HALF_WIDTH + 0.65; // 8.15 m
const CURB_WIDTH = 0.28;
const CURB_HEIGHT = 0.14;
const CURB_SKIRT = 0.16;
const WHITE = [1, 1, 1];

// Smooth blend weight in [0, 1] strictly constrained to chunk -24's reserved
// corridor. Strictly 0 outside z in (-4577, -4447), outside o in (8.4, 40),
// and on C1 asphalt/shoulder — leaving seams at -4608 and -4416 exact.
export function ridgeSpurShelfWeight(o, z) {
  if (!Number.isFinite(o) || !Number.isFinite(z)) return 0;
  if (o <= SPUR_SHELF_O_MIN || o >= SPUR_SHELF_O_MAX) return 0;
  if (z <= SPUR_RESERVE_Z_MIN || z >= SPUR_RESERVE_Z_MAX) return 0;
  const wLong = sm(SPUR_RESERVE_Z_MIN, SPUR_Z_END, z) * sm(SPUR_RESERVE_Z_MAX, SPUR_Z_START, z);
  if (wLong <= 0) return 0;
  const zEval = clamp(z, SPUR_Z_END, SPUR_Z_START);
  const centerO = spurOffset(zEval);
  if (centerO === null) return 0;
  const d = Math.abs(o - centerO);
  if (d >= SPUR_SHELF_OUTER_HALF) return 0;
  const wLat = 1 - sm(SPUR_SHELF_FLAT_HALF, SPUR_SHELF_OUTER_HALF, d);
  const c1Fade = sm(SPUR_SHELF_O_MIN, SPUR_SHELF_O_MIN + 0.8, o);
  return wLong * wLat * c1Fade;
}

// Shared spur shelf height blending exact roadY and existing terrain.
// Identical for High and Low meshes so both tiers share the exact same grade.
export function ridgeSpurShelfHeight(o, z, base, roadYVal) {
  const w = ridgeSpurShelfWeight(o, z);
  if (w <= 0) return base;
  const target = roadYVal - SPUR_SHELF_DROP;
  return mix(base, target, w);
}

// ---- Rendered-mesh alignment (chunk -24 only) --------------------------------
// The analytic shelf alone cannot keep the ground under the road: terrain
// stations are 6-20 m apart, so triangles spanning the shelf edge ride over the
// asphalt. Here two fixed station indices per tier are moved to either side of
// the paved ribbon and every vertex between them is put on the road grade.
export const SPUR_MESH_MARGIN = 1.25;          // covers curb + apron (1.03 m)
const SPUR_MESH_INLAND_GUARD = 8.3;            // C1 verge station never moves
const EDGE_SAMPLES = 480;
const PAVED_EDGES = (() => {
  const out = [];
  for (let i = 0; i <= EDGE_SAMPLES; i++) {
    const s = sampleSpurAtZ(SPUR_Z_END + SPUR_SPAN_Z * (i / EDGE_SAMPLES));
    for (const side of [-1, 1]) {
      const x = s.x + side * s.normalX * s.asphaltHalfWidth;
      const z = s.z + side * s.normalZ * s.asphaltHalfWidth;
      out.push({ z, side, o: x - roadX(z) });
    }
  }
  return out;
})();
let bandZ = NaN, bandMobile = false, bandValue = null;

// Flat interval [a, b] for one terrain row. The window spans both adjacent rows
// (High 2 m, Low 12 m), so the chords joining a and b between neighbouring rows
// stay outside the paved ribbon over the whole cell.
export function ridgeSpurMeshBand(z, mobile) {
  if (z === bandZ && mobile === bandMobile) return bandValue;
  const reach = (mobile ? 12 : 2) + 0.5;
  let lo = Infinity, hi = -Infinity;
  if (z > SPUR_Z_END - reach - 4 && z < SPUR_Z_START + reach + 4) {
    for (const e of PAVED_EDGES) {
      if (Math.abs(e.z - z) > reach) continue;
      // Both edges feed both bounds: a skewed end section may place only one
      // of its two edge points inside the window.
      lo = Math.min(lo, e.o);
      hi = Math.max(hi, e.o);
    }
  }
  let band = null;
  if (lo !== Infinity) {
    const toC1 = lo - SPUR_MESH_MARGIN < SPUR_MESH_INLAND_GUARD + 1;
    const a = toC1 ? SPUR_MESH_INLAND_GUARD + 0.3 : lo - SPUR_MESH_MARGIN;
    band = { a, b: Math.max(a + 2, hi + SPUR_MESH_MARGIN), toC1 };
  }
  bandZ = z; bandMobile = mobile; bandValue = band;
  return band;
}

// Re-station one terrain row in place. Vertex count, the seaward half and the
// C1 stations are untouched; indices are identical for every warped row.
export function ridgeSpurStations(offsets, z, mobile) {
  const band = ridgeSpurMeshBand(z, mobile);
  if (!band) return offsets;
  const { a, b } = band;
  const p = offsets.findIndex(o => o > 0);
  const guard = p + 1;                          // o = 8.3
  const ia = p + (mobile ? 3 : 5);
  const ib = p + (mobile ? 5 : 12);
  const last = p + (mobile ? 6 : 18);           // next station out is 52 / 41
  if (mobile) offsets[guard + 1] = Math.max(mix(SPUR_MESH_INLAND_GUARD, a, 0.5), a - 5);
  else for (let k = guard + 1; k < ia; k++) offsets[k] = mix(SPUR_MESH_INLAND_GUARD, a, (k - guard) / (ia - guard));
  for (let k = ia; k <= ib; k++) offsets[k] = mix(a, b, (k - ia) / (ib - ia));
  for (let k = ib + 1; k <= last; k++) {
    offsets[k] = Math.max(offsets[k], b + 2 + (mobile ? 2.5 : 0.25) * (k - ib - 1));
  }
  return offsets;
}

// Height of a rendered terrain vertex; `base` is the analytic terrain height.
export function ridgeSpurMeshHeight(o, z, mobile, base, roadYVal) {
  if (!(o > 0)) return base;
  const band = ridgeSpurMeshBand(z, mobile);
  if (!band) return base;
  const target = roadYVal - SPUR_SHELF_DROP;
  if (o >= band.a - 1e-9 && o <= band.b + 1e-9) return target;
  return band.toC1 && o < band.a ? Math.min(base, target) : base;
}

// Monotonic bisection finding t in [0, 1] along cross-section [left -> right]
// where x - roadX(z) equals C1_HALF_WIDTH (7.50 m), ensuring zero C1 overlap.
function clipEdgeToC1(lx, lz, rx, rz, roadXFn) {
  const edge = C1_HALF_WIDTH + 0.00035; // inward Float32 rounding guard at large world Z
  const offL = lx - roadXFn(lz);
  if (offL >= edge) return { x: lx, z: lz, t: 0, clipped: false };
  const offR = rx - roadXFn(rz);
  if (offR <= edge) return { x: rx, z: rz, t: 1, clipped: true };
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) * 0.5;
    const mx = mix(lx, rx, mid);
    const mz = mix(lz, rz, mid);
    if (mx - roadXFn(mz) < edge) lo = mid;
    else hi = mid;
  }
  const t = hi;
  return { x: mix(lx, rx, t), z: mix(lz, rz, t), t, clipped: true };
}

// The exact same projected triangle stations used by the rendered asphalt.
// Cache only the 120 small triangles; the analytic solver can reject a small
// clipping wedge near a merge instead of allowing a tyre onto bare terrain.
const SPUR_PAVED_TRIANGLES = (() => {
  const rows=[];
  for(let j=0;j<=SPUR_HIGH_SEGMENTS;j++){
    const s=sampleSpurAtZ(SPUR_Z_END+SPUR_SPAN_Z*j/SPUR_HIGH_SEGMENTS);
    const h=s.asphaltHalfWidth,lx=s.x-s.normalX*h,lz=s.z-s.normalZ*h,rx=s.x+s.normalX*h,rz=s.z+s.normalZ*h;
    const l=clipEdgeToC1(lx,lz,rx,rz,roadX);
    rows.push([[l.x,l.z],[rx,rz]]);
  }
  const result=[];
  for(let j=1;j<rows.length;j++){
    const [a,d]=rows[j-1], [b,c]=rows[j];
    for(const [u,v,w] of [[a,b,c],[a,c,d]])result.push({u,v,w,minZ:Math.min(u[1],v[1],w[1]),maxZ:Math.max(u[1],v[1],w[1])});
  }
  return result;
})();
export function renderedSpurPavementContains(x,z){
  // The tiny C1 trim seam is not a collision barrier at the connected merge.
  if(Math.abs(x-roadX(z))<=C1_HALF_WIDTH+0.025)return true;
  for(const {u:a,v:b,w:c,minZ,maxZ} of SPUR_PAVED_TRIANGLES){
    if(z<minZ-0.001||z>maxZ+0.001)continue;
    const d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
    if(Math.abs(d)<1e-10)continue;
    const s=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(z-c[1]))/d;
    const t=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(z-c[1]))/d;
    if(s>=-0.0001&&t>=-0.0001&&s+t<=1.0001)return true;
  }
  return false;
}

// Append spur asphalt to existing tile.road (zero new draw calls/textures) and
// High-only grounded stone curb detail to tile.prop strictly clear of C1.
export function buildRidgeSpurGeometry(tile, id, mobile, helpers = {}) {
  if (!isSpurChunk(id)) return null;
  const roadXFn = helpers.roadX || roadX;
  const roadYFn = helpers.roadY || roadY;
  const tintFn = helpers.tint || (hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]);
  const multFn = helpers.mult || ((c, k) => [c[0] * k, c[1] * k, c[2] * k]);

  const road = tile.road;
  const prop = tile.prop;
  const segments = mobile ? SPUR_LOW_SEGMENTS : SPUR_HIGH_SEGMENTS;
  const firstAsphaltV = road.p.length / 3;
  const firstAsphaltI = road.i.length;
  const firstCurbI = prop ? prop.i.length : 0;

  const samples = [];
  let clippedCount = 0;
  let maxOffset = -Infinity;

  // Monotonically increasing z from SPUR_Z_END (-4572) to SPUR_Z_START (-4452)
  // matches C1 road quad winding so every triangle faces strictly +Y upward.
  for (let j = 0; j <= segments; j++) {
    const z = SPUR_Z_END + SPUR_SPAN_Z * (j / segments);
    const s = sampleSpurAtZ(z);
    if (!s) continue;
    maxOffset = Math.max(maxOffset, s.offset);
    const hw = s.asphaltHalfWidth;
    const lx = s.x - s.normalX * hw;
    const lz = s.z - s.normalZ * hw;
    const rx = s.x + s.normalX * hw;
    const rz = s.z + s.normalZ * hw;
    const leftClip = clipEdgeToC1(lx, lz, rx, rz, roadXFn);
    if (leftClip.clipped) clippedCount++;

    const leftOffRaw = lx - roadXFn(lz);
    const rightOff = rx - roadXFn(rz);
    const ly = roadYFn(leftClip.z);
    const ry = roadYFn(rz);
    const uL = mix(SPUR_UV_U0, SPUR_UV_U1, leftClip.t);
    const vL = leftClip.z / 48;
    const vR = rz / 48;

    const viL = road.v([leftClip.x, ly, leftClip.z], WHITE, [uL, vL]);
    const viR = road.v([rx, ry, rz], WHITE, [SPUR_UV_U1, vR]);
    if (j > 0) road.q(viL - 2, viL, viR, viR - 2);

    samples.push({
      s,
      lx, lz, rx, rz, ly, ry,
      leftClip,
      leftOffRaw,
      rightOff
    });
  }

  // High-only grounded stone curbs strictly on separated portions away from C1.
  let leftCurbSegments = 0;
  let rightCurbSegments = 0;
  if (!mobile && prop && samples.length >= 2) {
    const curbTop = tintFn(0xa59e90);
    const curbFace = multFn(curbTop, 0.86);
    const surf = prop.surface || ((x, z) => roadYFn(z) - SPUR_SHELF_DROP);
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];

      // Right (inland) curb: always separated from C1.
      if (a.rightOff >= CURB_CLEARANCE_OFFSET && b.rightOff >= CURB_CLEARANCE_OFFSET) {
        const ax0 = a.rx, az0 = a.rz, ay0 = a.ry;
        const bx0 = b.rx, bz0 = b.rz, by0 = b.ry;
        const ax1 = ax0 + a.s.normalX * CURB_WIDTH, az1 = az0 + a.s.normalZ * CURB_WIDTH;
        const bx1 = bx0 + b.s.normalX * CURB_WIDTH, bz1 = bz0 + b.s.normalZ * CURB_WIDTH;
        // Top cap (+Y)
        prop.face([ax0, ay0 + CURB_HEIGHT, az0], [bx0, by0 + CURB_HEIGHT, bz0],
          [bx1, by0 + CURB_HEIGHT, bz1], [ax1, ay0 + CURB_HEIGHT, az1], curbTop, 'xz');
        // Inner vertical face facing spur asphalt
        prop.face([ax0, ay0 - CURB_SKIRT, az0], [ax0, ay0 + CURB_HEIGHT, az0],
          [bx0, by0 + CURB_HEIGHT, bz0], [bx0, by0 - CURB_SKIRT, bz0], curbFace, 'zy');
        // Outer grounded skirt
        prop.face([ax1, ay0 - CURB_SKIRT, az1], [bx1, by0 - CURB_SKIRT, bz1],
          [bx1, by0 + CURB_HEIGHT, bz1], [ax1, ay0 + CURB_HEIGHT, az1], multFn(curbFace, 0.90), 'zy');
        // Narrow curb verge apron seated above actual terrain
        const ax2 = ax1 + a.s.normalX * 0.75, az2 = az1 + a.s.normalZ * 0.75;
        const bx2 = bx1 + b.s.normalX * 0.75, bz2 = bz1 + b.s.normalZ * 0.75;
        prop.face([ax1, ay0 + CURB_HEIGHT - 0.035, az1], [bx1, by0 + CURB_HEIGHT - 0.035, bz1],
          [bx2, Math.max(by0 + 0.04, surf(bx2, bz2) + 0.075), bz2],
          [ax2, Math.max(ay0 + 0.04, surf(ax2, az2) + 0.075), az2],
          multFn(curbTop, 1.12), 'xz');
        rightCurbSegments++;
      }

      // Left (seaward) curb: ONLY where completely clear of C1.
      if (!a.leftClip.clipped && !b.leftClip.clipped &&
          a.leftOffRaw >= CURB_CLEARANCE_OFFSET && b.leftOffRaw >= CURB_CLEARANCE_OFFSET) {
        const ax0 = a.lx, az0 = a.lz, ay0 = a.ly;
        const bx0 = b.lx, bz0 = b.lz, by0 = b.ly;
        const ax1 = ax0 - a.s.normalX * CURB_WIDTH, az1 = az0 - a.s.normalZ * CURB_WIDTH;
        const bx1 = bx0 - b.s.normalX * CURB_WIDTH, bz1 = bz0 - b.s.normalZ * CURB_WIDTH;
        // Top cap (+Y)
        prop.face([ax1, ay0 + CURB_HEIGHT, az1], [bx1, by0 + CURB_HEIGHT, bz1],
          [bx0, by0 + CURB_HEIGHT, bz0], [ax0, ay0 + CURB_HEIGHT, az0], curbTop, 'xz');
        // Inner vertical face facing spur asphalt
        prop.face([ax0, ay0 - CURB_SKIRT, az0], [bx0, by0 - CURB_SKIRT, bz0],
          [bx0, by0 + CURB_HEIGHT, bz0], [ax0, ay0 + CURB_HEIGHT, az0], curbFace, 'zy');
        // Outer grounded skirt
        prop.face([ax1, ay0 - CURB_SKIRT, az1], [ax1, ay0 + CURB_HEIGHT, az1],
          [bx1, by0 + CURB_HEIGHT, bz1], [bx1, by0 - CURB_SKIRT, bz1], multFn(curbFace, 0.90), 'zy');
        const ax2 = ax1 - a.s.normalX * 0.75, az2 = az1 - a.s.normalZ * 0.75;
        const bx2 = bx1 - b.s.normalX * 0.75, bz2 = bz1 - b.s.normalZ * 0.75;
        if (ax2 - roadXFn(az2) > C1_HALF_WIDTH + 0.12 && bx2 - roadXFn(bz2) > C1_HALF_WIDTH + 0.12) {
          prop.face([ax2, Math.max(ay0 + 0.04, surf(ax2, az2) + 0.075), az2],
            [bx2, Math.max(by0 + 0.04, surf(bx2, bz2) + 0.075), bz2],
            [bx1, by0 + CURB_HEIGHT - 0.035, bz1], [ax1, ay0 + CURB_HEIGHT - 0.035, az1],
            multFn(curbTop, 1.12), 'xz');
        }
        leftCurbSegments++;
      }
    }
  }

  return {
    id,
    mobile,
    routeId: SPUR_ID,
    chunkId: SPUR_CHUNK_ID,
    stage: SPUR_STAGE,
    privateVisualOnly: true,
    gameplayEnabled: false,
    enabled: false,
    drivableInCurrentBuild: false,
    physicsActivated: false,
    collisionResolved: false,
    aiEnabled: false,
    terrainFlattened: true,
    zStart: SPUR_Z_START,
    zEnd: SPUR_Z_END,
    spanZ: SPUR_SPAN_Z,
    peakOffset: SPUR_PEAK_OFFSET,
    maxOffset,
    segments,
    clippedSamples: clippedCount,
    asphaltVertices: road.p.length / 3 - firstAsphaltV,
    asphaltTriangles: (road.i.length - firstAsphaltI) / 3,
    curbTriangles: prop ? (prop.i.length - firstCurbI) / 3 : 0,
    leftCurbSegments,
    rightCurbSegments,
    junctions: Object.freeze([SPUR_SOUTH_JUNCTION.id, SPUR_NORTH_JUNCTION.id])
  };
}
