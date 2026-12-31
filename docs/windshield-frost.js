/**
 * Original Coastline procedural snow windshield frost & defrost layer.
 * Attaches a single lightweight camera-local transparent mesh situated on the
 * calibrated visible windshield region for generic and Porsche cockpits.
 * No external textures, extra render passes, per-frame allocations, or cabin
 * cache mutations.
 */
import * as THREE from './vendor/three.module.js';

const SEG_X = 12;
const SEG_Y = 8;
const GRID_COLS = 19;
const GRID_ROWS = 15;
const DEFROST_WARM_SECONDS = 32;
const DEFROST_COOL_SECONDS = 24;
const REDUCED_MOTION_DEFROST = 0.5;
const SNOW_THRESHOLD = 0.025;

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const mix = (a, b, t) => a + (b - a) * t;

const FROST_VERTEX = `
varying vec2 vUv;
void main(){
 vUv=uv;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}
`;

const FROST_FRAGMENT = `
uniform float uSnow,uDefrost,uDaylight,uHeadlightCue;
uniform vec3 uFrostColor,uEdgeColor;
uniform vec2 uSightCenter;
uniform vec4 uMirrorClear;
varying vec2 vUv;

float hash21(vec2 p){
 p=fract(p*vec2(123.34,456.21));
 p+=dot(p,p+45.32);
 return fract(p.x*p.y);
}

float vnoise(vec2 p){
 vec2 i=floor(p),f=fract(p);
 vec2 u=f*f*(3.-2.*f);
 float a=hash21(i),b=hash21(i+vec2(1.,0.)),c=hash21(i+vec2(0.,1.)),d=hash21(i+vec2(1.,1.));
 return mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
}

float fbm(vec2 p){
 float s=0.,a=.55;
 for(int i=0;i<3;i++){
  s+=a*vnoise(p);
  p=p*2.07+vec2(13.1,7.7);
  a*=.5;
 }
 return s;
}

// Cellular ridge signal producing subtle dendritic frost crystal facets.
float crystalRidge(vec2 p){
 vec2 n=floor(p),f=fract(p);
 float d1=8.,d2=8.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 g=vec2(float(i),float(j));
  vec2 o=vec2(hash21(n+g),hash21(n+g+vec2(17.3,9.1)));
  vec2 r=g+o-f;
  float d=dot(r,r);
  if(d<d1){d2=d1;d1=d;}else if(d<d2){d2=d;}
 }
 return 1.-smoothstep(.02,.26,sqrt(d2)-sqrt(d1));
}

void main(){
 if(uSnow<=.001)discard;
 float dxL=max(0.,uSightCenter.x-vUv.x)/max(.15,uSightCenter.x);
 float dxR=max(0.,vUv.x-uSightCenter.x)/max(.15,1.-uSightCenter.x);
 float dyB=max(0.,uSightCenter.y-vUv.y)/max(.15,uSightCenter.y);
 float dyT=max(0.,vUv.y-uSightCenter.y)/max(.15,1.-uSightCenter.y);
 float dx=max(dxL,dxR),dy=max(dyB,dyT);

 // Rounded perimeter distance keeps the forward road sightline unobstructed.
 float corner=pow(pow(dx,2.4)+pow(dy,2.4),1./2.4);
 float edgeBand=max(corner,max(dx,dy)*.92);

 // Warm defroster plumes rise from lower cowl vents, clearing inward toward corners.
 vec2 ventA=(vUv-vec2(uSightCenter.x,.04))*vec2(1.05,.82);
 vec2 ventB=(vUv-vec2(mix(uSightCenter.x,.72,.55),.04))*vec2(1.25,.95);
 float plume=max(exp(-dot(ventA,ventA)*3.4),exp(-dot(ventB,ventB)*4.2)*.78);
 float reach=mix(.64,.86,uDefrost)+plume*.15*uDefrost;

 vec2 p=vec2((vUv.x-uSightCenter.x)*10.5,vUv.y*6.8);
 float organic=fbm(p)+(fbm(p*2.6)-.5)*.35;
 float front=edgeBand+(organic-.5)*.16;
 float rimMask=smoothstep(reach-.11,reach+.18,front);

 // Keep upper mirror housing neighborhood clear of heavy buildup.
 vec2 mDelta=(vUv-uMirrorClear.xy)/max(uMirrorClear.zw,vec2(.04));
 float mirrorKeep=smoothstep(.45,1.25,length(mDelta));
 rimMask*=mix(.32,1.,mirrorKeep);

 if(rimMask<=.003)discard;

 float crystals=smoothstep(.55,.96,vnoise(p*24.0+organic*6.0));
 float fineCrystals=smoothstep(.58,.9,vnoise(p*vec2(18.0,48.0)-organic*4.0));
 float sparkle=clamp(crystals*.68+fineCrystals*.42,0.,1.);
 float outerSeal=smoothstep(.76,1.02,edgeBand);

 // Restrained translucent frost: delicate edge haze + crisp boundary crystals.
 float edgeFade=smoothstep(0.,.085,min(vUv.x,1.-vUv.x))*smoothstep(.025,.18,vUv.y)*smoothstep(0.,.10,1.-vUv.y);
 float alpha=uSnow*rimMask*edgeFade*(.06+.10*outerSeal+.18*sparkle*(.45+.55*rimMask))*(.55+.65*organic);
 alpha=clamp(alpha,0.,.28);
 if(alpha<=.003)discard;

 vec3 baseTint=mix(uEdgeColor,uFrostColor,clamp(sparkle*.72+.28*rimMask,0.,1.));
 float lowerGlow=uHeadlightCue*(1.-smoothstep(.0,.52,vUv.y))*(.35+.65*sparkle);
 vec3 col=baseTint*(1.+lowerGlow*.45);
 gl_FragColor=vec4(col,alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}
`;

function buildWindshieldGridGeometry() {
 const cols = SEG_X + 1;
 const rows = SEG_Y + 1;
 const count = cols * rows;
 const positions = new Float32Array(count * 3);
 const uvs = new Float32Array(count * 2);
 const indices = [];

 for (let j = 0; j < rows; j++) {
  const v = j / SEG_Y;
  for (let i = 0; i < cols; i++) {
   const u = i / SEG_X;
   const idx = j * cols + i;
   uvs[idx * 2] = u;
   uvs[idx * 2 + 1] = v;
  }
 }
 for (let j = 0; j < SEG_Y; j++) {
  for (let i = 0; i < SEG_X; i++) {
   const a = j * cols + i;
   const b = a + 1;
   const c = b + cols;
   const d = a + cols;
   indices.push(a, b, c, a, c, d);
  }
 }
 const geometry = new THREE.BufferGeometry();
 geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
 geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
 geometry.setIndex(indices);
 return geometry;
}

function writeWindshieldPatch(out, {
 xLeftBottom, xRightBottom, xLeftTop, xRightTop,
 yBottom, yTop, zBottom, zTop, bow = 0.022, zSamples = null, zBias = 0,
}) {
 const cols = SEG_X + 1;
 const rows = SEG_Y + 1;
 for (let j = 0; j < rows; j++) {
  const v = j / SEG_Y;
  const y = mix(yBottom, yTop, v);
  const xL = mix(xLeftBottom, xLeftTop, v);
  const xR = mix(xRightBottom, xRightTop, v);
  const zLine = mix(zBottom, zTop, v);
  for (let i = 0; i < cols; i++) {
   const u = i / SEG_X;
   const x = mix(xL, xR, u);
   let z = zLine - bow * (1 - (2 * u - 1) ** 2);
   if (zSamples && zSamples.length) {
    let wSum = 0;
    let zSum = 0;
    for (let k = 0; k < zSamples.length; k += 3) {
     const dx = x - zSamples[k];
     const dy = y - zSamples[k + 1];
     const w = 1 / (dx * dx + dy * dy + 0.006);
     wSum += w;
     zSum += w * zSamples[k + 2];
    }
    if (wSum > 0) z = zSum / wSum + zBias;
   }
   const p = (j * cols + i) * 3;
   out[p] = x;
   out[p + 1] = y;
   out[p + 2] = z;
  }
 }
}

function hasOpaqueMaterial(obj) {
 const mat = obj?.material;
 if (!mat) return false;
 if (Array.isArray(mat)) return mat.some(m => m && !m.transparent);
 return !mat.transparent;
}

function hasRole(obj, role) {
 const mat = obj?.material;
 if (!mat) return false;
 if (Array.isArray(mat)) return mat.some(m => m?.userData?.exteriorRole === role);
 return mat.userData?.exteriorRole === role;
}

function calibrateGenericWindshield(camera, activeCabin, cabinKind, scratch) {
 if (!camera || !activeCabin) return { valid: false };
 camera.updateMatrixWorld(true);
 const { raycaster, rayOrigin, rayDir, camInv, localPt, hitGrid } = scratch;
 camInv.copy(camera.matrixWorld).invert();
 rayOrigin.set(0, 0, 0).applyMatrix4(camera.matrixWorld);

 const txMin = -1.65, txMax = 1.65;
 const tyMin = -0.50, tyMax = 0.65;
 let openCenter = 0;
 let totalCenter = 0;
 let centerClear = false;
 let openTotal = 0;

 for (let r = 0; r < GRID_ROWS; r++) {
  const ty = mix(tyMin, tyMax, r / (GRID_ROWS - 1));
  for (let c = 0; c < GRID_COLS; c++) {
   const tx = mix(txMin, txMax, c / (GRID_COLS - 1));
   const idx = r * GRID_COLS + c;
   rayDir.set(tx, ty, -1).normalize().transformDirection(camera.matrixWorld);
   raycaster.ray.origin.copy(rayOrigin);
   raycaster.ray.direction.copy(rayDir);
   raycaster.near = 0.12;
   raycaster.far = 1.65;
   const hits = raycaster.intersectObject(activeCabin, true);
   let opaqueHit = null;
   for (let h = 0; h < hits.length; h++) {
    const hit = hits[h];
    if (!hasOpaqueMaterial(hit.object)) continue;
    localPt.copy(hit.point).applyMatrix4(camInv);
    if (-localPt.z <= 1.30 && Number.isFinite(localPt.x) && Number.isFinite(localPt.y) && Number.isFinite(localPt.z)) {
     opaqueHit = hit;
     break;
    }
   }
   const cell = hitGrid[idx];
   if (opaqueHit) {
    cell.open = false;
    cell.x = localPt.x;
    cell.y = localPt.y;
    cell.z = localPt.z;
   } else {
    cell.open = true;
    cell.x = 0;
    cell.y = 0;
    cell.z = 0;
    openTotal++;
   }
   if (Math.abs(tx) <= 0.36 && ty >= -0.04 && ty <= 0.26) {
    totalCenter++;
    if (cell.open) openCenter++;
   }
   if (Math.abs(tx) < 0.10 && Math.abs(ty - 0.05) < 0.06 && cell.open) centerClear = true;
  }
 }

 if (!centerClear || totalCenter === 0 || openCenter / totalCenter < 0.75 || openTotal < 16) {
  return { valid: false };
 }

 // Extract cowl (bottom) and header (top) transitions along open forward window.
 let cowlY = Infinity;
 let cowlZ = Infinity;
 let headerY = -Infinity;
 let headerZ = Infinity;
 let foundCowl = false;
 let foundHeader = false;

 for (let c = 0; c < GRID_COLS; c++) {
  const tx = mix(txMin, txMax, c / (GRID_COLS - 1));
  if (Math.abs(tx) > 0.85) continue;
  for (let r = 0; r < GRID_ROWS - 1; r++) {
   const cur = hitGrid[r * GRID_COLS + c];
   const nxt = hitGrid[(r + 1) * GRID_COLS + c];
   const ty = mix(tyMin, tyMax, r / (GRID_ROWS - 1));
   if (!cur.open && nxt.open && ty < 0.08) {
    cowlZ = Math.min(cowlZ, cur.z);
    if (Math.abs(tx) >= 0.22) {
     cowlY = Math.min(cowlY, cur.y);
     foundCowl = true;
    }
   }
   if (cur.open && !nxt.open && ty > 0.14) {
    headerZ = Math.min(headerZ, nxt.z);
    if (tx < -0.05 || tx > 0.35) {
     headerY = Math.max(headerY, nxt.y);
     foundHeader = true;
    }
   }
  }
 }

 // Fallback to exact calibrated generic cockpit cowl/header if mirror/binnacle spans columns.
 const yBottom = clamp((foundCowl ? cowlY : -0.24) - 0.025, -0.34, -0.14);
 const yTop = clamp((foundHeader ? headerY : 0.37) + 0.025, 0.28, 0.48);
 const zBottom = clamp((Number.isFinite(cowlZ) ? cowlZ : -0.93) - 0.03, -1.25, -0.82);
 const zTop = clamp((Number.isFinite(headerZ) ? headerZ : -0.74) - 0.03, -1.15, -0.68);

 // Extract left and right A-pillar slopes at lower and upper windshield rows.
 const midCol = Math.floor(GRID_COLS / 2);
 let txLB = null, txLT = null, txRB = null, txRT = null;
 let pillarZ = Infinity;

 for (let r = 0; r < GRID_ROWS; r++) {
  const ty = mix(tyMin, tyMax, r / (GRID_ROWS - 1));
  if (ty < -0.20 || ty > 0.42) continue;
  let leftTx = null, rightTx = null;
  for (let c = midCol; c >= 1; c--) {
   const cur = hitGrid[r * GRID_COLS + c];
   const prv = hitGrid[r * GRID_COLS + (c - 1)];
   if (cur.open && !prv.open) {
    leftTx = mix(txMin, txMax, (c - 0.5) / (GRID_COLS - 1));
    pillarZ = Math.min(pillarZ, prv.z);
    break;
   }
  }
  for (let c = midCol; c < GRID_COLS - 1; c++) {
   const cur = hitGrid[r * GRID_COLS + c];
   const nxt = hitGrid[r * GRID_COLS + (c + 1)];
   if (cur.open && !nxt.open) {
    rightTx = mix(txMin, txMax, (c + 0.5) / (GRID_COLS - 1));
    pillarZ = Math.min(pillarZ, nxt.z);
    break;
   }
  }
  if (ty <= 0.12) {
   if (leftTx !== null) txLB = txLB === null ? leftTx : Math.min(txLB, leftTx);
   if (rightTx !== null) txRB = txRB === null ? rightTx : Math.max(txRB, rightTx);
  } else {
   if (leftTx !== null) txLT = txLT === null ? leftTx : Math.min(txLT, leftTx);
   if (rightTx !== null) txRT = txRT === null ? rightTx : Math.max(txRT, rightTx);
  }
 }

 const safeLB = clamp(txLB ?? -1.08, -1.65, -0.58) - 0.04;
 const safeRB = clamp(txRB ?? 1.08, 0.58, 1.65) + 0.04;
 const safeLT = clamp(txLT ?? safeLB - 0.35, -1.75, -0.62) - 0.04;
 const safeRT = clamp(txRT ?? safeRB + 0.35, 0.62, 1.75) + 0.04;

 const zB = Number.isFinite(pillarZ) ? Math.min(zBottom, pillarZ - 0.025) : zBottom;
 const zT = Number.isFinite(pillarZ) ? Math.min(zTop, pillarZ - 0.025) : zTop;

 const positions = new Float32Array((SEG_X + 1) * (SEG_Y + 1) * 3);
 writeWindshieldPatch(positions, {
  xLeftBottom: safeLB * (-zB),
  xRightBottom: safeRB * (-zB),
  xLeftTop: safeLT * (-zT),
  xRightTop: safeRT * (-zT),
  yBottom,
  yTop,
  zBottom: zB,
  zTop: zT,
  bow: cabinKind === 'generic-fallback' ? 0.022 : 0.026,
 });

 return {
  valid: true,
  positions,
  sightCenter: new THREE.Vector2(0.5, clamp(-yBottom / Math.max(0.15, yTop - yBottom), 0.25, 0.75)),
  mirrorClear: new THREE.Vector4(0.56, 0.86, 0.15, 0.11),
 };
}

function calibratePorscheWindshield(vehicle, detailRoot, seatLocal, scratch) {
 if (!vehicle || !detailRoot || !seatLocal) return { valid: false };
 vehicle.updateMatrixWorld(true);
 const { matA, matB, matC, vecA, vecB, vecC, vecD, vecE, raycaster } = scratch;

 // Build nominal camera-to-vehicle transform matching computePorscheCockpitCamera.
 vecA.set(0, -1.2, -34).normalize(); // forward (-Z)
 vecB.set(0, 1, 0);
 vecC.crossVectors(vecA, vecB).normalize(); // right (+X)
 vecB.crossVectors(vecC, vecA).normalize(); // up (+Y)
 vecD.copy(vecA).negate(); // +Z
 matA.makeBasis(vecC, vecB, vecD);
 matA.setPosition(seatLocal);
 matB.copy(matA).invert(); // vehicle local -> camera local

 matC.copy(vehicle.matrixWorld).invert(); // world -> vehicle local
 const camToWorld = scratch.matD.copy(vehicle.matrixWorld).multiply(matA);
 const meshToCam = scratch.matE;

 const zSamples = [];
 let xMin = Infinity, xMax = -Infinity;
 let yMin = Infinity, yMax = -Infinity;
 let zMin = Infinity, zMax = -Infinity;
 const bands = [
  { minX: Infinity, maxX: -Infinity, count: 0 },
  { minX: Infinity, maxX: -Infinity, count: 0 },
  { minX: Infinity, maxX: -Infinity, count: 0 },
 ];

 detailRoot.traverse(node => {
  if (!node.isMesh || !node.visible || !hasRole(node, 'glass')) return;
  const pos = node.geometry?.attributes?.position;
  if (!pos || pos.count < 3) return;
  meshToCam.copy(matB).multiply(matC).multiply(node.matrixWorld);
  const index = node.geometry.index;
  const triCount = Math.floor((index ? index.count : pos.count) / 3);

  for (let t = 0; t < triCount; t++) {
   const i0 = index ? index.getX(t * 3) : t * 3;
   const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
   const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
   vecA.fromBufferAttribute(pos, i0).applyMatrix4(meshToCam);
   vecB.fromBufferAttribute(pos, i1).applyMatrix4(meshToCam);
   vecC.fromBufferAttribute(pos, i2).applyMatrix4(meshToCam);

   // Keep strictly front windshield triangles in camera-local frame.
   if (vecA.z > -0.25 || vecB.z > -0.25 || vecC.z > -0.25) continue;
   if (vecA.z < -1.35 || vecB.z < -1.35 || vecC.z < -1.35) continue;
   const cx = (vecA.x + vecB.x + vecC.x) / 3;
   const cy = (vecA.y + vecB.y + vecC.y) / 3;
   const cz = (vecA.z + vecB.z + vecC.z) / 3;
   if (cx < -0.68 || cx > 1.38 || cy < -0.46 || cy > 0.50) continue;

   vecD.subVectors(vecB, vecA);
   vecE.subVectors(vecC, vecA);
   vecD.cross(vecE);
   const len = vecD.length();
   if (len < 1e-8) continue;
   vecD.divideScalar(len);
   // Exclude side windows (|nx| high) and flat sunroof (|nz| tiny).
   if (Math.abs(vecD.x) > 0.72 || Math.abs(vecD.z) < 0.28) continue;

   zSamples.push(cx, cy, cz);
   for (const p of [vecA, vecB, vecC]) {
    xMin = Math.min(xMin, p.x);
    xMax = Math.max(xMax, p.x);
    yMin = Math.min(yMin, p.y);
    yMax = Math.max(yMax, p.y);
    zMin = Math.min(zMin, p.z);
    zMax = Math.max(zMax, p.z);
   }
  }
 });

 if (zSamples.length < 24 || xMax - xMin < 0.65 || yMax - yMin < 0.25) {
  return { valid: false };
 }

 // Fit trapezoidal A-pillar edges across bottom and top vertical bands.
 for (let k = 0; k < zSamples.length; k += 3) {
  const sx = zSamples[k], sy = zSamples[k + 1];
  const b = sy < mix(yMin, yMax, 0.35) ? bands[0] : sy > mix(yMin, yMax, 0.65) ? bands[2] : bands[1];
  b.minX = Math.min(b.minX, sx);
  b.maxX = Math.max(b.maxX, sx);
  b.count++;
 }

 // Verify driver sightline isn't occluded by opaque cabin before the measured glass.
 vecE.set(0, 0, 0).applyMatrix4(camToWorld);
 const sightDir = vecD.set(0, 0.04, -1).normalize().transformDirection(camToWorld);
 raycaster.ray.origin.copy(vecE);
 raycaster.ray.direction.copy(sightDir);
 raycaster.near = 0.12;
 raycaster.far = 1.25;
 const centerHits = raycaster.intersectObject(detailRoot, true);
 for (let h = 0; h < centerHits.length; h++) {
  const hit = centerHits[h];
  if (!hasOpaqueMaterial(hit.object) || hasRole(hit.object, 'glass') || hasRole(hit.object, 'lampCover')) continue;
  if (hit.distance < Math.abs(zMax) - 0.04) return { valid: false };
  break;
 }

 const pad = 0.015;
 const xLB = (bands[0].count >= 2 ? bands[0].minX : xMin) - pad;
 const xRB = (bands[0].count >= 2 ? bands[0].maxX : xMax) + pad;
 const xLT = (bands[2].count >= 2 ? bands[2].minX : xMin) - pad;
 const xRT = (bands[2].count >= 2 ? bands[2].maxX : xMax) + pad;
 const yBottom = yMin - pad;
 const yTop = yMax + pad;

 const positions = new Float32Array((SEG_X + 1) * (SEG_Y + 1) * 3);
 writeWindshieldPatch(positions, {
  xLeftBottom: xLB,
  xRightBottom: xRB,
  xLeftTop: xLT,
  xRightTop: xRT,
  yBottom,
  yTop,
  zBottom: zMin,
  zTop: zMax,
  bow: 0,
  zSamples,
  zBias: -0.003,
 });

 const xMidL = mix(xLB, xLT, 0.5);
 const xMidR = mix(xRB, xRT, 0.5);
 const uCenter = clamp((0 - xMidL) / Math.max(0.2, xMidR - xMidL), 0.18, 0.82);
 const vCenter = clamp((0 - yBottom) / Math.max(0.15, yTop - yBottom), 0.25, 0.75);
 const uMirror = clamp((0.34 - xMidL) / Math.max(0.2, xMidR - xMidL), 0.25, 0.85);

 return {
  valid: true,
  positions,
  sightCenter: new THREE.Vector2(uCenter, vCenter),
  mirrorClear: new THREE.Vector4(uMirror, 0.84, 0.13, 0.11),
 };
}

/**
 * Create the single camera-local procedural frost mesh. Call once at startup
 * for WebGL sessions and attach to `camera`.
 */
export function createWindshieldFrost() {
 const geometry = buildWindshieldGridGeometry();
 const material = new THREE.ShaderMaterial({
  transparent: true,
  depthTest: true,
  depthWrite: false,
  side: THREE.FrontSide,
  blending: THREE.NormalBlending,
  uniforms: {
   uSnow: { value: 0 },
   uDefrost: { value: 0 },
   uDaylight: { value: 1 },
   uHeadlightCue: { value: 0 },
   uFrostColor: { value: new THREE.Color(0.84, 0.90, 0.97) },
   uEdgeColor: { value: new THREE.Color(0.68, 0.79, 0.90) },
   uSightCenter: { value: new THREE.Vector2(0.5, 0.5) },
   uMirrorClear: { value: new THREE.Vector4(0.56, 0.86, 0.15, 0.11) },
  },
  vertexShader: FROST_VERTEX,
  fragmentShader: FROST_FRAGMENT,
 });

 const mesh = new THREE.Mesh(geometry, material);
 mesh.name = 'Coastline windshield frost';
 mesh.frustumCulled = false;
 mesh.renderOrder = 6;
 mesh.visible = false;

 const hitGrid = new Array(GRID_COLS * GRID_ROWS);
 for (let i = 0; i < hitGrid.length; i++) hitGrid[i] = { open: true, x: 0, y: 0, z: 0 };

 mesh.userData.windshieldFrost = {
  calibratedKey: null,
  calibrationCache: new WeakMap(),
  lastSimSeconds: null,
  defrost: 0,
  wasSnowActive: false,
  status: {
   active: false,
   calibrated: false,
   cabinKind: 'none',
   snow: 0,
   defrost: 0,
   engineOn: true,
   reducedMotion: false,
  },
  scratch: {
   raycaster: new THREE.Raycaster(),
   rayOrigin: new THREE.Vector3(),
   rayDir: new THREE.Vector3(),
   localPt: new THREE.Vector3(),
   camInv: new THREE.Matrix4(),
   matA: new THREE.Matrix4(),
   matB: new THREE.Matrix4(),
   matC: new THREE.Matrix4(),
   matD: new THREE.Matrix4(),
   matE: new THREE.Matrix4(),
   vecA: new THREE.Vector3(),
   vecB: new THREE.Vector3(),
   vecC: new THREE.Vector3(),
   vecD: new THREE.Vector3(),
   vecE: new THREE.Vector3(),
   hitGrid,
  },
 };
 return mesh;
}

function hideFrost(mesh, state, snowVal, engineOn, reducedMotion) {
 mesh.visible = false;
 const s = state.status;
 s.active = false;
 s.snow = snowVal;
 s.defrost = state.defrost;
 s.engineOn = !!engineOn;
 s.reducedMotion = !!reducedMotion;
 return false;
}

/**
 * Update visibility, cabin calibration, deterministic defrost progress, and
 * weather/night tinting with zero per-frame allocations.
 */
export function updateWindshieldFrost(frost, {
 enabled = false,
 quality = 'high',
 cameraMode = 'chase',
 overlay = null,
 fallback = false,
 weatherMode = 'snow',
 weatherState = null,
 simSeconds = 0,
 engineOn = true,
 headlightActive = false,
 reducedMotion = false,
 camera = null,
 cockpit = null,
 vehicle = null,
 porscheActive = false,
 porscheSeat = null,
} = {}) {
 const state = frost?.userData?.windshieldFrost;
 if (!state) return false;

 const snowRaw = Number.isFinite(weatherState?.snow) ? weatherState.snow : 0;
 const snowActive = weatherMode === 'snow' && snowRaw > SNOW_THRESHOLD;
 const viewEligible = !!enabled && !fallback && quality === 'high' && cameraMode === 'cockpit' && overlay !== 'garage' && porscheActive;

 if (!snowActive) {
  state.defrost = 0;
  state.wasSnowActive = false;
  if (Number.isFinite(simSeconds)) state.lastSimSeconds = Math.max(0, simSeconds);
  return hideFrost(frost, state, 0, engineOn, reducedMotion);
 }

 if (!viewEligible) {
  state.status.cabinKind = 'none';
  state.status.calibrated = false;
  return hideFrost(frost, state, snowRaw, engineOn, reducedMotion);
 }

 let cabinTarget = null;
 let cabinKind = 'none';
 if (porscheActive) {
  const detailRoot = vehicle?.children?.find(c => c.visible && c.userData?.detailVariant === 'porsche-preview') || null;
  if (detailRoot && porscheSeat) {
   cabinTarget = detailRoot;
   cabinKind = 'porsche';
  }
 } else if (cockpit?.visible) {
  const activeChild = cockpit.children.find(c => c.visible) || null;
  if (activeChild && activeChild.name !== 'coastlineLowDetailCabin') {
   cabinTarget = activeChild;
   cabinKind = activeChild.name === 'coastlineHighDetailCabin' ? 'generic-high' : 'generic-fallback';
  }
 }

 if (!cabinTarget) {
  state.status.cabinKind = 'none';
  state.status.calibrated = false;
  return hideFrost(frost, state, snowRaw, engineOn, reducedMotion);
 }

 let cal = state.calibrationCache.get(cabinTarget);
 if (!cal) {
  cal = cabinKind === 'porsche'
   ? calibratePorscheWindshield(vehicle, cabinTarget, porscheSeat, state.scratch)
   : calibrateGenericWindshield(camera, cabinTarget, cabinKind, state.scratch);
  state.calibrationCache.set(cabinTarget, cal);
 }

 if (!cal?.valid) {
  state.status.cabinKind = cabinKind;
  state.status.calibrated = false;
  return hideFrost(frost, state, snowRaw, engineOn, reducedMotion);
 }

 const u = frost.material.uniforms;
 if (state.calibratedKey !== cabinTarget) {
  const posAttr = frost.geometry.attributes.position;
  posAttr.array.set(cal.positions);
  posAttr.needsUpdate = true;
  frost.geometry.computeBoundingSphere();
  u.uSightCenter.value.copy(cal.sightCenter);
  u.uMirrorClear.value.copy(cal.mirrorClear);
  state.calibratedKey = cabinTarget;
 }

 if (!state.wasSnowActive) {
  state.defrost = 0;
  state.lastSimSeconds = Number.isFinite(simSeconds) ? Math.max(0, simSeconds) : 0;
  state.wasSnowActive = true;
 }

 const curSim = Number.isFinite(simSeconds) ? Math.max(0, simSeconds) : (state.lastSimSeconds ?? 0);
 const rawDt = state.lastSimSeconds === null ? 0 : curSim - state.lastSimSeconds;
 state.lastSimSeconds = curSim;
 const dtSim = rawDt > 0 && rawDt <= 1.0 ? rawDt : 0;

 if (!reducedMotion && dtSim > 0) {
  if (engineOn) state.defrost = Math.min(1, state.defrost + dtSim / DEFROST_WARM_SECONDS);
  else state.defrost = Math.max(0, state.defrost - dtSim / DEFROST_COOL_SECONDS);
 }

 const effectiveDefrost = reducedMotion ? REDUCED_MOTION_DEFROST : state.defrost;
 const day = clamp(weatherState?.day, 0, 1);
 const night = 1 - day;
 const snowIntensity = clamp((snowRaw - SNOW_THRESHOLD) / (1 - SNOW_THRESHOLD), 0, 1);

 u.uSnow.value = snowIntensity;
 u.uDefrost.value = effectiveDefrost;
 u.uDaylight.value = day;
 u.uHeadlightCue.value = headlightActive ? night * 0.45 : 0;

 const horizon = weatherState?.colors?.horizon;
 const hr = Number.isFinite(horizon?.[0]) ? horizon[0] : 0.65;
 const hg = Number.isFinite(horizon?.[1]) ? horizon[1] : 0.72;
 const hb = Number.isFinite(horizon?.[2]) ? horizon[2] : 0.78;
 const dayScale = mix(0.22, 1.0, day);
 u.uFrostColor.value.setRGB(
  clamp((hr * 0.34 + 0.56) * dayScale, 0.08, 0.94),
  clamp((hg * 0.36 + 0.59) * dayScale, 0.10, 0.96),
  clamp((hb * 0.38 + 0.62) * dayScale, 0.14, 0.99),
 );
 u.uEdgeColor.value.setRGB(
  clamp((hr * 0.44 + 0.38) * dayScale, 0.06, 0.86),
  clamp((hg * 0.46 + 0.44) * dayScale, 0.08, 0.90),
  clamp((hb * 0.48 + 0.50) * dayScale, 0.12, 0.95),
 );

 frost.visible = true;
 const s = state.status;
 s.active = true;
 s.calibrated = true;
 s.cabinKind = cabinKind;
 s.snow = snowIntensity;
 s.defrost = effectiveDefrost;
 s.engineOn = !!engineOn;
 s.reducedMotion = !!reducedMotion;
 return true;
}

export function getWindshieldFrostStatus(frost) {
 return frost?.userData?.windshieldFrost?.status || null;
}

export function disposeWindshieldFrost(frost) {
 if (!frost) return;
 frost.removeFromParent();
 frost.geometry?.dispose?.();
 frost.material?.dispose?.();
}
