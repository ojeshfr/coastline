import {reverseV180Road} from './qa-support/v180-world-pin.mjs';
import {reverseV178World} from './qa-support/v178-world-pin.mjs';
import {reverseV172Shoulder} from './qa-support/v172-shoulder-pin.mjs';
import {reverseV171World} from './qa-support/v171-world-pin.mjs';
import {reverseV164Massif} from './qa-support/v164-massif-pin.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {GLTFLoader} from './docs/vendor/loaders/GLTFLoader.js';
import {World} from './docs/world.js';
import {roadX} from './docs/road.js';
import {WATER} from './docs/offroad-surface.js';
import {ShoreBoulders,BOULDER_SPEC,BOULDER_GAIN,SHORE_BOULDER_LIMIT,validateBoulderGLB,readBoulderBounded,isShoreRock} from './docs/shore-boulder-model.js';
import {stripV170BoulderHooks} from './qa/v170-shore-boulder-baseline.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const buf=readFileSync(BOULDER_SPEC.url),ab=buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),receipt=JSON.parse(readFileSync('./docs/assets/environment/Coastline_CC0_boulder_receipt.json','utf8'));
assert.equal(sha(buf),BOULDER_SPEC.sha256);assert.equal(buf.length,BOULDER_SPEC.bytes);assert.equal(receipt.license,'CC0');assert.equal(receipt.metrics.glb_sha256,BOULDER_SPEC.sha256);assert.ok(validateBoulderGLB(ab));assert.equal(validateBoulderGLB(ab.slice(0,-1)),false);
assert.equal(receipt.metrics.reimport_welded_topology.boundary_edges,0);assert.equal(receipt.metrics.reimport_welded_topology.other_nonmanifold_edges,0);
const src=readFileSync('./docs/world.js','utf8'),old=stripV170BoulderHooks(src);
assert.equal(sha(reverseV164Massif(reverseV171World(reverseV172Shoulder(reverseV178World(reverseV180Road(src)))))),'21a08eb2c626f2df8e36bc5c3dd5e05947b27f501382e9274dfa5997787f38d8','exact independently pinned V160 source after reversing only known V171 and V164 overlays');
const url=new URL('./docs/world.js',import.meta.url),baseline=await import('data:text/javascript;base64,'+Buffer.from(old.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b).replaceAll('import.meta.url',JSON.stringify(url.href))).toString('base64'));
// Actual GLTFLoader decode with only bitmap pixels stubbed for CPU-only QA.
// The local JPEG bitstreams themselves, exact source hash and Blender reimport
// have independent verification; native browser visual/perf remains separate.
globalThis.self=globalThis;let imageCloses=0;globalThis.createImageBitmap=async()=>({width:512,height:512,close(){imageCloses++;}});
let calls=0;
const resp=(data=ab.slice(0))=>({ok:true,headers:{get:n=>n==='content-length'?String(data.byteLength):null},arrayBuffer:async()=>data});
const fetcher=async(url,opts)=>{calls++;assert.equal(url,BOULDER_SPEC.url.href);assert.equal(opts.mode,'same-origin');assert.equal(opts.redirect,'error');return resp();};
const digest=async b=>Buffer.from(await webcrypto.subtle.digest('SHA-256',b)).toString('hex')===BOULDER_SPEC.sha256;
const options={browser:true,desktop:true,fetcher,digest,loader:()=>new GLTFLoader()};
assert.equal((await readBoulderBounded(resp())).byteLength,BOULDER_SPEC.bytes);
await assert.rejects(()=>readBoulderBounded(resp(new ArrayBuffer(8))));
await assert.rejects(()=>readBoulderBounded({headers:{get:()=>null},body:new ReadableStream({start(c){c.enqueue(new Uint8Array(BOULDER_SPEC.bytes+1));c.close();}})}),/oversized/);
await assert.rejects(()=>readBoulderBounded({headers:{get:()=>null},body:new ReadableStream({start(c){c.enqueue(new Uint8Array(20));c.close();}})}),/truncated/);
await assert.rejects(()=>readBoulderBounded({arrayBuffer:async()=>ab}),/unbounded/);
const encoded=await readBoulderBounded({headers:{get:n=>n==='content-encoding'?'br':n==='content-length'?'420000':null},body:new ReadableStream({start(c){c.enqueue(new Uint8Array(ab));c.close();}})});assert.equal(sha(Buffer.from(encoded)),BOULDER_SPEC.sha256);
const baselinePool=m=>({count:m.count,matrices:m.instanceMatrix.array.slice(0,m.count*16),colors:m.instanceColor?m.instanceColor.array.slice(0,m.count*3):null});
const snap=w=>JSON.stringify([...w.tiles].map(([id,t])=>[id,t.rocks,t.woodlandRocks||[]]));
const matrixAt=(m,i)=>Array.from(m.instanceMatrix.array.subarray(i*16,i*16+16));
const sourceRow=(r)=>{const o=new T.Object3D();const [x,y,z,w,h,l,a,q]=r;o.position.set(x,y,z);o.rotation.set(q*.36,a,q*.27);o.scale.set(w,h,l);o.updateMatrix();return Array.from(Float32Array.from(o.matrix.elements));};
let memberships=0,selectedVerts=0,maxAdded=0,maxNear=0;
function sceneBudget(root){let draws=0,triangles=0;root.traverseVisible(o=>{if(!o.isMesh||!o.geometry?.attributes.position)return;const n=o.isInstancedMesh?o.count:1;if(!n)return;const g=o.geometry,count=Math.min(g.index?.count??g.attributes.position.count,g.drawRange.count);draws+=Array.isArray(o.material)?Math.max(1,g.groups.length):1;triangles+=Math.floor(count/3)*n;});return{draws,triangles};}
function assertPartition(w,agent,original,rows){
 const m=w.rocks,p=agent.model.mesh,selected=new Set(agent.active);assert.ok(selected.size<=SHORE_BOULDER_LIMIT);assert.equal(m.count+p.count,original.count);assert.equal(p.count,selected.size);assert.equal(p.visible,p.count>0);assert.equal(snap(w),rows);
 let kept=0;for(let i=0;i<original.count;i++){
  if(selected.has(i))continue;
  assert.deepEqual(matrixAt(m,kept),Array.from(original.matrices.subarray(i*16,i*16+16)));
  if(original.colors)assert.deepEqual(Array.from(m.instanceColor.array.subarray(kept*3,kept*3+3)),Array.from(original.colors.subarray(i*3,i*3+3)));kept++;
 }
 let n=0;for(const i of agent.active){
  const site=agent.sites.find(s=>s.index===i);assert.ok(site&&isShoreRock(site.row,roadX(site.row[2]),WATER));assert.deepEqual(matrixAt(p,n),Array.from(original.matrices.subarray(i*16,i*16+16)));assert.deepEqual(matrixAt(p,n),sourceRow(site.row));
  const mat=new T.Matrix4().fromArray(original.matrices,i*16),v=new T.Vector3(),pos=p.geometry.attributes.position;let hi=-Infinity,lo=Infinity;const [x,y,z,rx,ry,rz]=site.row;
  for(let j=0;j<pos.count;j++){v.fromBufferAttribute(pos,j).applyMatrix4(mat);assert.ok(v.x-roadX(v.z)<-8.2);assert.ok(Math.hypot(v.x-x,v.z-z)<=1.60*Math.max(rx,rz)+.0001);hi=Math.max(hi,v.y);lo=Math.min(lo,v.y);selectedVerts++;}
  assert.ok(hi>=WATER+.30&&hi>=y+.72*ry&&lo<=y-.10*ry);n++;
 }
 assert.equal(kept,m.count);assert.equal(p.geometry.index.count/3,2420);assert.equal(p.material.color.r,BOULDER_GAIN[0]);assert.ok(!p.castShadow&&!p.receiveShadow);
 const tri=m.geometry.index?m.geometry.index.count/3:m.geometry.attributes.position.count/3,added=p.count*2420-p.count*tri;assert.ok(added<=SHORE_BOULDER_LIMIT*(2420-tri));maxAdded=Math.max(maxAdded,added);maxNear=Math.max(maxNear,p.count);memberships++;
}
const w=new World(new T.Scene(),'high');w._shoreBoulders.dispose();const a=w._shoreBoulders=new ShoreBoulders(w,options);w.refill(0);const original=baselinePool(w.rocks),rows=snap(w);
assert.ok(a.sites.length>10&&a.snapshot);assert.equal(a.active.length,0);assert.equal(a.model,null);assert.equal(calls,0);assert.equal(w.rocks.count,original.count);
const worldBudgetBefore=sceneBudget(w.root);a.latestZ=0;await a.request();assert.ok(a.model&&a.active.length===6,'real source failed runtime geometry preparation');assert.equal(calls,1);const worldBudgetAfter=sceneBudget(w.root);assert.equal(worldBudgetAfter.draws-worldBudgetBefore.draws,1);assert.equal(worldBudgetAfter.triangles-worldBudgetBefore.triangles,14040);
const shape=a.model.mesh.geometry;assert.deepEqual(shape.boundingBox.min.toArray().map(x=>Math.round(x*1e5)/1e5),[-1,-1,-1]);assert.deepEqual(shape.boundingBox.max.toArray().map(x=>Math.round(x*1e5)/1e5),[1,1,1]);
assertPartition(w,a,original,rows);a.sync(90);assertPartition(w,a,original,rows);a.sync(1000000);assert.equal(a.model.mesh.count,0);assert.deepEqual(baselinePool(w.rocks),original);assert.equal(calls,1);
a.sync(0);assertPartition(w,a,original,rows);assert.equal(calls,1,'High reentry cached asset');
w.refill(-768);const second=baselinePool(w.rocks),secondRows=snap(w);a.sync(-768);assertPartition(w,a,second,secondRows);assert.equal(calls,1);
let geoDis=0,matDis=0,texDis=0,imDis=0;const p=a.model.mesh;p.geometry.addEventListener('dispose',()=>geoDis++);p.material.addEventListener('dispose',()=>matDis++);p.addEventListener('dispose',()=>imDis++);for(const t of new Set([p.material.map,p.material.normalMap,p.material.roughnessMap,p.material.aoMap]))t.addEventListener('dispose',()=>texDis++);
w.setQuality('low');assert.deepEqual(baselinePool(w.rocks),second);assert.equal(a.model,null);assert.equal(a.snapshot,null);assert.equal(geoDis,1);assert.equal(matDis,1);assert.equal(imDis,1);assert.equal(texDis,3);assert.ok(!w.root.children.includes(p));
w.update(-768,0,.57);const low=baselinePool(w.rocks),lowRows=snap(w);await a.request();assert.equal(calls,1,'Low zero fetch');assert.equal(a.model,null);
w.setQuality('high');w.refill(-768);const reenterOriginal=baselinePool(w.rocks),reenterRows=snap(w);a.latestZ=-768;await a.request();assert.equal(calls,2,'Low→High reentry refetches once');assertPartition(w,a,reenterOriginal,reenterRows);w.dispose();
const prior=new baseline.World(new T.Scene(),'high');prior.refill(-768);assert.equal(snap(prior),secondRows);assert.deepEqual(baselinePool(prior.rocks),second,'High whole original pool exact matrices/colors, count');prior.setQuality('low');prior.update(-768,0,.57);assert.equal(snap(prior),lowRows);assert.deepEqual(baselinePool(prior.rocks),low,'Low exact placement/palette parity');prior.dispose();
function stubWorld(quality='high',desktop=true){
 const mesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshBasicMaterial(),12),root=new T.Group();root.add(mesh);
 const row=[roadX(0)-35,WATER-.40,0,3,2,3,.2,.09];const obj=new T.Object3D();obj.position.set(...row.slice(0,3));obj.rotation.set(row[7]*.36,row[6],row[7]*.27);obj.scale.set(...row.slice(3,6));obj.updateMatrix();mesh.setMatrixAt(0,obj.matrix);mesh.count=1;
 const w={quality,root,rocks:mesh,_disposed:false};const init=o=>{const a=new ShoreBoulders(w,{...options,desktop,...o});a.register(row,0,roadX(0),WATER);a.endRefill();a.latestZ=0;return a;};return {w,init,mesh};
}
const prevMatch=globalThis.matchMedia;globalThis.matchMedia=()=>({matches:true});const {w:coarse}=stubWorld();const coarseDefault=new ShoreBoulders(coarse,{browser:true,fetcher:async()=>{throw Error('coarse fetch');}});assert.equal(coarseDefault.eligible(),false);coarseDefault.dispose();globalThis.matchMedia=prevMatch;
for(const quality of ['low','high']){const {init,w}=stubWorld(quality,false);const x=init({fetcher:async()=>{throw Error('should not fetch');}});await x.request();assert.equal(x.requested,false);assert.equal(x.model,null);assert.equal(w.rocks.count,1);x.dispose();}
for(const [label,o] of [['bad digest',{digest:async()=>false}],['bad GLB',{fetcher:async()=>{const d=ab.slice(0);new Uint8Array(d)[0]=0;return resp(d);}}],['invalid parsed asset',{loader:()=>({parse:(b,path,ok)=>ok({scene:new T.Group()})})}],['network error',{fetcher:async()=>{throw Error('offline');}}]]){
 const {w,init}=stubWorld();const x=init(o),before=baselinePool(w.rocks);await x.request();assert.ok(x.failed,label);assert.equal(x.model,null);assert.deepEqual(baselinePool(w.rocks),before,label);assert.equal(w.root.children.length,1);x.dispose();
}
let resolvePending,aborted=false;const {w:lateWorld,init:lateInit}=stubWorld();const late=lateInit({fetcher:async(url,opts)=>{opts.signal.addEventListener('abort',()=>aborted=true);return new Promise(r=>resolvePending=r);}});const pending=late.request();lateWorld.quality='low';late.suspend();assert.ok(aborted);resolvePending(resp());await pending;assert.equal(late.model,null);assert.equal(lateWorld.rocks.count,1);assert.equal(lateWorld.root.children.length,1);late.dispose();
const {w:parseWorld,init:parseInit}=stubWorld();let parseCb;const stale= parseInit({loader:()=>({parse:(b,path,cb)=>{parseCb=cb;}})});const parsing=stale.request();while(!parseCb)await new Promise(r=>setImmediate(r));stale.dispose();const lateScene=new T.Group(),lateMesh=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial());lateScene.add(lateMesh);let lateDis=0;lateMesh.geometry.addEventListener('dispose',()=>lateDis++);lateMesh.material.addEventListener('dispose',()=>lateDis++);parseCb({scene:lateScene});await parsing;assert.equal(lateDis,2);assert.equal(parseWorld.root.children.length,1);
console.log(JSON.stringify({status:'PASS',exactV160:sha(reverseV164Massif(reverseV171World(reverseV172Shoulder(reverseV178World(reverseV180Road(src)))))),preBoulderV180:sha(old),actualGLBSHA:sha(buf),memberships,selectedVertices: selectedVerts,maxNear,maxExtraTriangles:maxAdded,extraDraws:1,worldBudgetBefore,worldBudgetAfter,cachedHigh:1,lowToHighRefetch:1,assetBytes:buf.length,low:'exact matrices/colors + zero fetch',faults:'bad hash/schema/parse/network, bounded stream, late abort and parse disposal',imageCloses}));
