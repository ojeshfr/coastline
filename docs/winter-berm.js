// Original winter roadside snow plow berm geometry and shared material helper.
// Sculpted, irregular snow windrows placed strictly seaward behind the existing
// guardrail on safe open initial-route tiles (0, -2, -6) in High quality mode.
// Pure procedural BufferGeometry and vertex colors; zero textures, network, or assets.

export const BERM_SAFE_TILE_IDS = Object.freeze(new Set([0, -2, -6]));
export const BERM_SNOW_THRESHOLD = 0.025;
export const BERM_MAX_INNER_OFFSET = -8.72; // rail center -8.38, inner lip -8.292, post outer -8.5425
export const BERM_MAX_OUTER_DIST = 9.65;
export const BERM_CLIFF_MARGIN = 1.2;
export const BERM_MIN_WIDTH = 0.44;
export const BERM_MIN_CREST = 0.12;
export const BERM_MAX_CREST = 0.32;
export const BERM_CROSS_POINTS = 5;
export const BERM_LONG_STEP_MIN = 1.5;
export const BERM_LONG_STEP_MAX = 2.0;
export const BERM_MAX_VERTICES_PER_TILE = 900;
export const BERM_MAX_TRIANGLES_PER_TILE = 1400; // strict safety cap < 1500

const SEAM_MARGIN = 4.5;
const MIN_STRETCH_LEN = 8.0;
const MAX_STRETCH_LEN = 24.0;
const TARGET_STEP = 1.75;
const SKIRT_EMBED = 0.015;
const MIN_WATER_CLEARANCE = 0.8;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Original independent integer mix hash (never touches world/offroad PRNG state).
function bermHash(a, b = 0, c = 0) {
  let x = (Math.imul(a | 0, 0x45d9f3b) ^ Math.imul(b | 0, 0x119de1f3) ^ Math.imul((c | 0) + 97, 0x27d4eb2d)) | 0;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function bermNoise1D(t, seed, channel) {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  return mix(bermHash(i, seed, channel), bermHash(i + 1, seed, channel), u);
}

export function isSafeBermTile(id) {
  return BERM_SAFE_TILE_IDS.has(id);
}

export function bermWeatherEase(snow) {
  if (!Number.isFinite(snow) || snow <= BERM_SNOW_THRESHOLD) return 0;
  return 0.12 + 0.88 * sm(BERM_SNOW_THRESHOLD, 0.80, clamp(snow, 0, 1));
}

export function createWinterBermMaterial(THREE, snowUniform, easeUniform) {
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.FrontSide
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uBermSnow = snowUniform;
    shader.uniforms.uBermEase = easeUniform;
    shader.vertexShader = 'attribute float coastBermLift;\nuniform float uBermEase;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\n objectNormal = normalize(mix(vec3(0.0, 1.0, 0.0), objectNormal, mix(0.22, 1.0, uBermEase)));'
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n transformed.y -= coastBermLift * (1.0 - uBermEase);'
    );
  };
  mat.customProgramCacheKey = () => 'coast-winter-berm-1';
  return mat;
}

export function planTileBermStretches(tileId, z0, z1) {
  if (!isSafeBermTile(tileId)) return [];
  const minZ = z0 + SEAM_MARGIN;
  const maxZ = z1 - SEAM_MARGIN;
  if (maxZ - minZ < MIN_STRETCH_LEN) return [];

  const stretches = [];
  let cursor = minZ + 4.0 + 9.0 * bermHash(tileId, 0, 1);
  let idx = 0;
  while (cursor + MIN_STRETCH_LEN <= maxZ) {
    let len = MIN_STRETCH_LEN + (MAX_STRETCH_LEN - MIN_STRETCH_LEN) * bermHash(tileId, idx, 2);
    if (cursor + len > maxZ) len = maxZ - cursor;
    if (len < MIN_STRETCH_LEN) break;
    stretches.push({ start: cursor, end: cursor + len });
    const gap = 7.5 + 11.5 * bermHash(tileId, idx, 3);
    cursor += len + gap;
    idx++;
  }
  return stretches;
}

function chooseSegmentCount(len) {
  const minSegs = Math.ceil(len / BERM_LONG_STEP_MAX);
  const maxSegs = Math.max(minSegs, Math.floor(len / BERM_LONG_STEP_MIN));
  return clamp(Math.round(len / TARGET_STEP), minSegs, maxSegs);
}

function sampleStation(z, ctx) {
  const {
    tileId, z0, roadX, roadY, cliffEdge, water,
    lookoutWeight, bridgeWeight, scenicWeight, isReserved, surface
  } = ctx;
  if (lookoutWeight(z) > 0.01 || bridgeWeight(z) > 0.01) return null;
  if (scenicWeight(z, 'village', 46, 67) > 0.05) return null;

  const edge = cliffEdge(z);
  const minOuter = -Math.min(BERM_MAX_OUTER_DIST, edge - BERM_CLIFF_MARGIN);
  const avail = BERM_MAX_INNER_OFFSET - minOuter;
  if (!Number.isFinite(avail) || avail < BERM_MIN_WIDTH) return null;

  const slack = avail - BERM_MIN_WIDTH;
  const innerPad = Math.min(slack, 0.02 + 0.08 * bermNoise1D(z * 0.19, tileId, 11));
  const oInner = Math.min(BERM_MAX_INNER_OFFSET, BERM_MAX_INNER_OFFSET - innerPad);
  const maxSpan = oInner - minOuter;
  if (maxSpan < BERM_MIN_WIDTH) return null;

  const widthFrac = 0.68 + 0.28 * bermNoise1D(z * 0.14, tileId, 23);
  const width = clamp(maxSpan * widthFrac, BERM_MIN_WIDTH, maxSpan);
  const oOuter = Math.max(minOuter, oInner - width);

  // Guard against recurring coastal lighthouse/keeper cottage on tile -2 (z0 + 104).
  if (((tileId % 16) + 16) % 16 === 14) {
    if (Math.abs(z - (z0 + 104)) < 6.5 && -edge + 4.8 >= oOuter) return null;
  }

  const uCrest = 0.46 + 0.12 * (bermNoise1D(z * 0.23, tileId, 37) - 0.5);
  const uList = [0, 0.25, uCrest, 0.76, 1.0];
  const offsets = new Array(BERM_CROSS_POINTS);
  const xs = new Array(BERM_CROSS_POINTS);
  const ys = new Array(BERM_CROSS_POINTS);
  const rx = roadX(z);
  const ry = roadY(z);
  if (!Number.isFinite(rx) || !Number.isFinite(ry)) return null;

  for (let k = 0; k < BERM_CROSS_POINTS; k++) {
    const o = mix(oOuter, oInner, uList[k]);
    if (o > BERM_MAX_INNER_OFFSET + 1e-6 || o < minOuter - 1e-6) return null;
    if (isReserved(o, z, 0.22)) return null;
    const x = rx + o;
    const y = surface(x, z);
    if (!Number.isFinite(y) || y <= water + MIN_WATER_CLEARANCE) return null;
    if (y < ry - 1.35 || y > ry + 0.65) return null;
    offsets[k] = o;
    xs[k] = x;
    ys[k] = y;
  }

  const lateralSlope = Math.abs(ys[4] - ys[0]) / Math.max(0.25, offsets[4] - offsets[0]);
  if (lateralSlope > 0.55) return null;
  const midDeviation = Math.abs(ys[2] - 0.5 * (ys[0] + ys[4]));
  if (midDeviation > 0.35) return null;

  return { z, rx, ry, offsets, xs, ys };
}

function segmentMidValid(a, b, ctx) {
  const { roadX, roadY, water, isReserved, surface } = ctx;
  const zm = 0.5 * (a.z + b.z);
  const rx = roadX(zm);
  const ry = roadY(zm);
  const om = 0.5 * (a.offsets[2] + b.offsets[2]);
  if (!Number.isFinite(rx) || !Number.isFinite(ry) || isReserved(om, zm, 0.2)) return null;
  const ym = surface(rx + om, zm);
  if (!Number.isFinite(ym) || ym <= water + MIN_WATER_CLEARANCE) return null;
  if (ym < ry - 1.35 || ym > ry + 0.65) return null;

  // Check outer/inner edge midpoints to detect convex terrain ridges across a step.
  const o0m = 0.5 * (a.offsets[0] + b.offsets[0]);
  const o4m = 0.5 * (a.offsets[4] + b.offsets[4]);
  const y0m = surface(rx + o0m, zm);
  const y4m = surface(rx + o4m, zm);
  if (!Number.isFinite(y0m) || !Number.isFinite(y4m) || y0m <= water + MIN_WATER_CLEARANCE || y4m <= water + MIN_WATER_CLEARANCE) {
    return null;
  }
  const embed0 = Math.max(0, y0m - 0.5 * (a.ys[0] + b.ys[0]) - 0.004);
  const embed4 = Math.max(0, y4m - 0.5 * (a.ys[4] + b.ys[4]) - 0.004);
  return {
    embed0: Math.min(0.03, embed0),
    embed4: Math.min(0.03, embed4)
  };
}

function collectValidRuns(start, end, ctx) {
  const segs = chooseSegmentCount(end - start);
  const dz = (end - start) / segs;
  const stations = new Array(segs + 1);
  for (let j = 0; j <= segs; j++) {
    stations[j] = sampleStation(start + dz * j, ctx);
  }

  const runs = [];
  let current = [];
  for (let j = 0; j <= segs; j++) {
    const st = stations[j];
    if (!st) {
      if (current.length >= 2 && current[current.length - 1].z - current[0].z >= MIN_STRETCH_LEN) {
        runs.push(current);
      }
      current = [];
      continue;
    }
    st.embed0 = 0;
    st.embed4 = 0;
    if (current.length > 0) {
      const prev = current[current.length - 1];
      const mid = segmentMidValid(prev, st, ctx);
      if (!mid) {
        if (current.length >= 2 && prev.z - current[0].z >= MIN_STRETCH_LEN) {
          runs.push(current);
        }
        current = [st];
        continue;
      }
      prev.embed0 = Math.max(prev.embed0, mid.embed0);
      prev.embed4 = Math.max(prev.embed4, mid.embed4);
      st.embed0 = Math.max(st.embed0, mid.embed0);
      st.embed4 = Math.max(st.embed4, mid.embed4);
    }
    current.push(st);
  }
  if (current.length >= 2 && current[current.length - 1].z - current[0].z >= MIN_STRETCH_LEN) {
    runs.push(current);
  }
  return runs;
}

export function buildTileWinterBermGeometry(THREE, ctx) {
  const {
    tileId, z0, z1, feature, bypass, hasRockfallGallery, hasHarbourReserve,
    isTownChunk, isRidgeMarketChunk
  } = ctx;

  if (!isSafeBermTile(tileId)) return null;
  if (feature || bypass || hasRockfallGallery || hasHarbourReserve) return null;
  if (isTownChunk(tileId) || isRidgeMarketChunk(tileId)) return null;

  const planned = planTileBermStretches(tileId, z0, z1);
  if (!planned.length) return null;

  const positions = [];
  const colors = [];
  const lifts = [];
  const indices = [];

  let vertCount = 0;
  let triCount = 0;
  let stretchCount = 0;

  // Linear RGB snow palette matching Coastline's ACES/linear terrain & snow shaders.
  const colDirtyInner = [0.29, 0.292, 0.302];
  const colDirtyOuter = [0.38, 0.395, 0.42];
  const colPackInner = [0.46, 0.48, 0.51];
  const colPackOuter = [0.51, 0.54, 0.58];
  const colPowderLo = [0.63, 0.66, 0.71];
  const colPowderHi = [0.70, 0.73, 0.78];

  for (const span of planned) {
    const runs = collectValidRuns(span.start, span.end, ctx);
    for (const run of runs) {
      const rows = run.length;
      const neededVerts = rows * BERM_CROSS_POINTS;
      const neededTris = (rows - 1) * (BERM_CROSS_POINTS - 1) * 2;
      if (vertCount + neededVerts > BERM_MAX_VERTICES_PER_TILE ||
          triCount + neededTris > BERM_MAX_TRIANGLES_PER_TILE) {
        continue;
      }

      const zStart = run[0].z;
      const zEnd = run[rows - 1].z;
      const runLen = zEnd - zStart;
      const taperLen = Math.min(2.8, runLen * 0.28);
      const baseIndex = vertCount;

      for (let j = 0; j < rows; j++) {
        const st = run[j];
        const z = st.z;
        const isCap = j === 0 || j === rows - 1;
        const taper = isCap ? 0 : sm(0, taperLen, z - zStart) * sm(0, taperLen, zEnd - z);

        const macro = bermNoise1D(z * 0.095, tileId, 51);
        const meso = bermNoise1D(z * 0.31, tileId, 67);
        const clump = bermNoise1D(z * 0.68, tileId, 83);
        const hRaw = clamp(
          BERM_MIN_CREST + (BERM_MAX_CREST - BERM_MIN_CREST) * clamp(0.48 * macro + 0.34 * meso + 0.18 * clump, 0, 1),
          BERM_MIN_CREST,
          BERM_MAX_CREST
        );
        const hPeak = hRaw * taper;
        const w1 = 0.44 + 0.10 * (meso - 0.5);
        const w3 = 0.58 + 0.10 * (clump - 0.5);
        const heights = [0, hPeak * w1, hPeak, hPeak * w3, 0];

        const powderGrade = sm(BERM_MIN_CREST, 0.28, hRaw);
        const crestColor = [
          mix(colPowderLo[0], colPowderHi[0], powderGrade),
          mix(colPowderLo[1], colPowderHi[1], powderGrade),
          mix(colPowderLo[2], colPowderHi[2], powderGrade)
        ];

        for (let k = 0; k < BERM_CROSS_POINTS; k++) {
          const x = st.xs[k];
          const groundY = st.ys[k];
          const extraEmbed = k === 0 ? st.embed0 : k === 4 ? st.embed4 : 0;
          const baseY = groundY - SKIRT_EMBED - extraEmbed;
          const h = isCap ? 0 : heights[k];
          const fullY = h > 0 ? groundY + h : baseY;
          const lift = Math.max(0, fullY - baseY);

          positions.push(x, fullY, z);
          lifts.push(lift);

          const grit = 0.92 + 0.14 * bermNoise1D(z * 0.43 + k * 1.7, tileId, 101);
          let r, g, b;
          if (k === 0) {
            r = colDirtyOuter[0] * grit;
            g = colDirtyOuter[1] * grit;
            b = colDirtyOuter[2] * grit;
          } else if (k === 4) {
            r = colDirtyInner[0] * grit;
            g = colDirtyInner[1] * grit;
            b = colDirtyInner[2] * grit;
          } else if (k === 1) {
            const p = 0.56 * taper;
            r = mix(colDirtyOuter[0] * grit, colPackOuter[0], p);
            g = mix(colDirtyOuter[1] * grit, colPackOuter[1], p);
            b = mix(colDirtyOuter[2] * grit, colPackOuter[2], p);
          } else if (k === 3) {
            const p = 0.44 * taper;
            r = mix(colDirtyInner[0] * grit, colPackInner[0], p);
            g = mix(colDirtyInner[1] * grit, colPackInner[1], p);
            b = mix(colDirtyInner[2] * grit, colPackInner[2], p);
          } else {
            const p = taper * (0.72 + 0.28 * powderGrade);
            r = mix(colPackInner[0] * grit, crestColor[0], p);
            g = mix(colPackInner[1] * grit, crestColor[1], p);
            b = mix(colPackInner[2] * grit, crestColor[2], p);
          }
          colors.push(r, g, b);
        }

        if (j > 0) {
          const rowA = baseIndex + (j - 1) * BERM_CROSS_POINTS;
          const rowB = baseIndex + j * BERM_CROSS_POINTS;
          for (let k = 1; k < BERM_CROSS_POINTS; k++) {
            const a = rowA + (k - 1);
            const b = rowB + (k - 1);
            const c = rowB + k;
            const d = rowA + k;
            indices.push(a, b, d, b, c, d);
          }
        }
      }

      vertCount += neededVerts;
      triCount += neededTris;
      stretchCount++;
    }
  }

  if (!indices.length) return null;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('coastBermLift', new THREE.Float32BufferAttribute(lifts, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  geo.userData.bermStats = Object.freeze({
    tileId,
    stretchCount,
    vertexCount: vertCount,
    triangleCount: triCount
  });
  return geo;
}
