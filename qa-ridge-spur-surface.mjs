// Rendered-ground proof for the private Ridge Market spur: compares the RETAINED
// terrain vertex buffer against the RETAINED road mesh (not analytic terrain).
// Run with: node qa-ridge-spur-surface.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import { roadX, roadY } from './docs/road.js';
import {renderedSpurPavementContains} from './docs/ridge-spur-render.js';
import { sampleSpurAtZ, SPUR_Z_START, SPUR_Z_END, SPUR_SPAN_Z } from './docs/ridge-spur-route.js';

const url = new URL('./docs/world.js', import.meta.url);
const src = readFileSync(url, 'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g, (_, a, p, b) => a + new URL(p, url).href + b)
  .replaceAll('import.meta.url', JSON.stringify(url.href));
const m = await import('data:text/javascript;base64,' + Buffer.from(
  src + '\nexport {makeTile,tileSurface,terrainHeight,terrainOffsets};'
).toString('base64'));

const mats = ['foamMat', 'landMat', 'landMatLow', 'roadMat', 'propMat', 'propMatHigh', 'signMat', 'signMatHigh'];
const results = {};
for (const quality of ['high', 'low']) {
  const host = { quality, _cottage: { variant: 'sculta' },
    ...Object.fromEntries(mats.map(k => [k, new T.MeshLambertMaterial()])) };
  const load = id => {
    const tile = m.makeTile(host, id);
    const ground = tile.group.children.find(o => o.material === host.landMat || o.material === host.landMatLow);
    const road = tile.group.children.find(o => o.material === host.roadMat);
    assert.ok(ground && road, 'ground and road meshes exist');
    const probe = { ...tile, ground: { p: ground.geometry.attributes.position.array } };
    return { tile, ground, road, probe };
  };
  const { tile, road, ground, probe } = load(-24);
  const z0 = -4608;
  let maxOver = -Infinity, maxGap = -Infinity, samples = 0;
  const check = (x, y, z) => {
    const g = m.tileSurface(probe, z0, x, z), o = x - roadX(z);
    maxOver = Math.max(maxOver, g - y);
    // Below o = 8.5 the original C1 verge may naturally sit lower.
    if (o >= 8.5) maxGap = Math.max(maxGap, y - g);
    samples++;
  };

  // A. Analytic cross sections over the full paved width against actual ground.
  for (let zz = SPUR_Z_END; zz <= SPUR_Z_START; zz += 0.25) {
    const s = sampleSpurAtZ(zz);
    for (let i = 0; i <= 26; i++) {
      const d = -s.asphaltHalfWidth + i * s.asphaltHalfWidth / 13;
      const x = s.x + s.normalX * d, z = s.z + s.normalZ * d;
      if (x - roadX(z) >= 7.5) check(x, roadY(z), z);
    }
  }

  // B. Dense barycentric samples of every actual appended road triangle.
  const pos = road.geometry.attributes.position, idx = road.geometry.index;
  const first = pos.count - tile.ridgeSpur.asphaltVertices, N = 24;
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  for (let t = 0; t < idx.count; t += 3) {
    if (idx.getX(t) < first) continue;
    a.fromBufferAttribute(pos, idx.getX(t));
    b.fromBufferAttribute(pos, idx.getX(t + 1));
    c.fromBufferAttribute(pos, idx.getX(t + 2));
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N - i; j++) {
      const u = i / N, v = j / N, w = 1 - u - v;
      check(a.x * w + b.x * u + c.x * v, a.y * w + b.y * u + c.y * v, a.z * w + b.z * u + c.z * v);
    }
  }
  assert.ok(maxOver <= 0.03, `${quality}: rendered ground ${maxOver.toFixed(3)} m over road`);
  assert.ok(maxGap <= 0.15, `${quality}: gap under road ${maxGap.toFixed(3)} m`);

  // The collision predicate is checked against retained Float32 triangles,
  // not the analytic centre line. A 4 cm tolerance covers the tiny C1 seam
  // and normal Float32 snap; outside that the point must be in real asphalt.
  const allTriangles=[];
  for(let i=0;i<idx.count;i+=3){
    const j=idx.getX(i),k=idx.getX(i+1),l=idx.getX(i+2);
    allTriangles.push([pos.getX(j),pos.getZ(j),pos.getX(k),pos.getZ(k),pos.getX(l),pos.getZ(l)]);
  }
  function meshDistance(x,z){
    let closest=Infinity;
    for(const [ax,az,bx,bz,cx,cz] of allTriangles){
      if(z<Math.min(az,bz,cz)-1||z>Math.max(az,bz,cz)+1)continue;
      const d=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
      if(Math.abs(d)>1e-10){
        const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/d,v=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/d;
        if(u>=-1e-4&&v>=-1e-4&&u+v<=1.0001)return 0;
      }
      for(const [u,v,w,t] of [[ax,az,bx,bz],[bx,bz,cx,cz],[cx,cz,ax,az]]){
        const n=(w-u)**2+(t-v)**2;
        const k=n>0?Math.max(0,Math.min(1,((x-u)*(w-u)+(z-v)*(t-v))/n)):0;
        closest=Math.min(closest,Math.hypot(x-u-k*(w-u),z-v-k*(t-v)));
      }
    }
    return closest;
  }
  let pavementChecks=0, maxEdgeError=0;
  for(let z=SPUR_Z_END;z<=SPUR_Z_START;z+=.25){
    const sec=sampleSpurAtZ(z);
    for(let k=-16;k<=16;k++){
      const d=k/16*(sec.asphaltHalfWidth-.12),x=sec.x+sec.normalX*d,zz=sec.z+sec.normalZ*d;
      if(k===0)assert.ok(renderedSpurPavementContains(x,zz),'centreline connects continuously');
      if(x-roadX(zz)<=7.46||!renderedSpurPavementContains(x,zz))continue;
      maxEdgeError=Math.max(maxEdgeError,meshDistance(x,zz));pavementChecks++;
    }
  }
  assert.ok(pavementChecks>12500,'dense outside-C1 coverage');
  assert.ok(maxEdgeError<.04,`${quality}: physics permits ${maxEdgeError.toFixed(4)} m beyond actual asphalt`);

  // C. Rows stay strictly ordered; seam rows are the original stations/heights.
  const p = probe.ground.p, stride = tile.terrainStride, rows = tile.terrainCount + 1;
  for (let j = 0; j < rows; j++) for (let n = 1; n < stride; n++) {
    assert.ok(p[(j * stride + n) * 3] > p[(j * stride + n - 1) * 3], `${quality}: unordered row ${j}`);
  }
  for (const [id, mine, theirs] of [[-25, 0, 'last'], [-23, rows - 1, 0]]) {
    const other = load(id);
    const theirRow = theirs === 'last' ? other.tile.terrainCount : 0;
    for (const name of ['position', 'normal']) {
      const u = ground.geometry.attributes[name].array, v = other.ground.geometry.attributes[name].array;
      for (let k = 0; k < stride * 3; k++) {
        assert.ok(Math.abs(u[mine * stride * 3 + k] - v[theirRow * stride * 3 + k]) <= 1e-4,
          `${quality}: ${name} seam mismatch with chunk ${id}`);
      }
    }
    other.tile.group.traverse(o => o.geometry?.dispose());
  }

  // D. Neighbouring districts (first town included) keep their analytic mesh.
  for (const id of [-25, -23, -22, -21, -20]) {
    const other = load(id), q = other.probe.ground.p, step = other.tile.terrainStep;
    for (let j = 0; j <= other.tile.terrainCount; j++) {
      const z = id * 192 + step * j;
      for (let n = 0; n < other.tile.terrainStride; n++) {
        const k = (j * other.tile.terrainStride + n) * 3;
        const y = m.terrainHeight(q[k] - roadX(z), z, quality === 'low');
        // Tolerance allows for Float32 x rounding on steep faces.
        assert.ok(Math.abs(q[k + 1] - y) < 0.01, `${quality}: chunk ${id} ground drifted at z=${z}`);
      }
    }
    other.tile.group.traverse(o => o.geometry?.dispose());
  }

  assert.equal(tile.ridgeMarket.buildingCount, results.high?.buildings ?? tile.ridgeMarket.buildingCount, 'building parity');
  results[quality] = { maxOver, maxGap, samples, pavementChecks, maxEdgeError, buildings: tile.ridgeMarket.buildingCount };
  tile.group.traverse(o => o.geometry?.dispose());
  for (const k of mats) host[k].dispose();
}
console.log(JSON.stringify({ ok: true, ...results }));
