import {reverseV181StreetDetail,townModuleURL} from './qa-support/v181-street-detail-pin.mjs';
import {reverseV180Road} from './qa-support/v180-world-pin.mjs';
import {reverseV178World} from './qa-support/v178-world-pin.mjs';
import {reverseV174Balcony} from './qa-support/v174-balcony-pin.mjs';
import {reverseV172Shoulder} from './qa-support/v172-shoulder-pin.mjs';
import {reverseV171World} from './qa-support/v171-world-pin.mjs';
import {reverseV164Massif} from './qa-support/v164-massif-pin.mjs';
// Actual CC0 asset and isolated V156 world geometry: no browser/render required.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {GLTFLoader} from './docs/vendor/loaders/GLTFLoader.js';
import {TownScanLamps,LAMP_SPEC,LAMP_MAX_INSTANCES,LAMP_BASE_RADIUS,LAMP_PLINTH_RADIUS,LAMP_PLINTH_TOP_RADIUS,LAMP_PLINTH_MAX_HEIGHT,LAMP_BOUND_X,LAMP_BOUND_Z,chooseScanLamps,setLampFallbackHidden,validateLampGLB,lampNight} from './docs/town-scan-lamps.js';
import {isInTownBranchReservedEnvelope} from './docs/town-route-graph.js';
const sha=b=>createHash('sha256').update(b).digest('hex');
const buf=readFileSync(LAMP_SPEC.url),ab=buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength);
const receipt=JSON.parse(readFileSync(new URL('./docs/assets/environment/Coastline_CC0_streetlamp_receipt.json',import.meta.url),'utf8'));
assert.equal(sha(buf),LAMP_SPEC.sha256);assert.equal(buf.length,LAMP_SPEC.bytes);assert.equal(receipt.license,'CC0');assert.equal(receipt.metrics.glb_sha256,LAMP_SPEC.sha256);assert.ok(validateLampGLB(ab));assert.equal(validateLampGLB(ab.slice(0,-4)),false);
const noExternal=JSON.parse(buf.subarray(20,20+buf.readUInt32LE(12)));assert.equal(noExternal.images.length,4);assert.ok(noExternal.images.every(x=>!x.uri));
// Reconstruct the independently verified pre-lamp V160 composition from only the lamp additions;
// independently pinned byte hashes prevent comparing candidate with itself.
const worldURL=new URL('./docs/world.js',import.meta.url),townURL=new URL('./docs/coastal-town.js',import.meta.url);
const lf=s=>s.replaceAll('\r\n','\n');
const remove=(s,a,b='')=>{assert.equal(s.split(a).length,2,'missing or repeated exact owned source hunk');return s.replace(a,b);};
const world=lf(readFileSync(worldURL,'utf8')),priorTown=reverseV181StreetDetail(readFileSync(townURL,'utf8')),town=reverseV174Balcony(priorTown);
let oldTown=remove(town,"\nimport {planScanLamp} from './town-scan-lamps.js';");
oldTown=remove(oldTown,'      const lampStartVertex=b.p.length/3;\n      const lampSite=planScanLamp(b,peopleWalkRange,lp,id,{roadX,roadSlope,streetTrees:plan.streetTrees,streetLife,branchFurniture});\n');
oldTown=remove(oldTown,'\n      if(lampSite){(tile.townScanLampSites??=[]).push({...lampSite,vertexStart:lampStartVertex,vertexCount:b.p.length/3-lampStartVertex});}');
let oldWorld=world,pinWorld=reverseV171World(reverseV172Shoulder(reverseV178World(reverseV180Road(world))));for(const a of ["\nimport {TownScanLamps,registerScanLampFallback} from './town-scan-lamps.js';",'if(b===tile.prop&&tile.townScanLampSites)registerScanLampFallback(tile,geo);','this._townScanLamps=new TownScanLamps(this);','this._townScanLamps?.suspend();','this._townScanLamps?.beforeEvict(t);','this._townScanLamps?.sync(z,phase);','this._townScanLamps?.dispose();']){oldWorld=remove(oldWorld,a);pinWorld=remove(pinWorld,a);}
assert.equal(sha(oldTown.replaceAll('\n','\r\n')),'35b3890c9f7e8c21882112ca591aabf2ef9be0d573a525a32633fc409539c60d');
assert.equal(sha(reverseV164Massif(pinWorld).replaceAll('\n','\r\n')),'7f702aba79d4f14e5f77837428b43c3f670fb5f08c9dea34d04b35b4b94e8621','independent road+greening world excluding lamps');
let exactV156=reverseV164Massif(pinWorld);for(const a of ["\nimport {buildStonegateDetails} from './stonegate-road-detail.js';","if(bypass)tile.stonegateDetails=buildStonegateDetails(tile,id,mobile,{surface:props.surface,box,tint,mult});\n","import { buildStonegateGreening, appendStonegateGreening } from './stonegate-greening.js';\n","if(bypass&&!mobile)tile.stonegateGreening=buildStonegateGreening(tile,{z0,surface:props.surface,water:WATER,allowed:(o,z,pad)=>!blocked(o,z,pad)});\n"," if(!mobile)appendStonegateGreening(this);\n"])exactV156=remove(exactV156,a);
assert.equal(sha(exactV156.replaceAll('\n','\r\n')),'12c350353722ab2c448fb440622bb501560fa48f8f7412c4087e39c5a2d481c1','exact V156 still pinned');
const data=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const rewrite=(s,u,townOverride=null)=>s.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+(townOverride&&p==='./coastal-town.js'?townOverride:new URL(p,u).href)+b).replaceAll('import.meta.url',JSON.stringify(u.href));
const current=await import(data(rewrite(world,worldURL)+'\nexport {makeTile,roadX};'));
const priorV180=await import(data(rewrite(world,worldURL,townModuleURL(priorTown,townURL))+'\nexport {makeTile,roadX};'));
// Historical town hash above excludes V174. Restore just its three known
// hooks to the lamp-off geometry comparator, preserving actual live rays.
let oldWithBalcony=remove(oldTown,"import { planTownPeople } from './town-people-layout.js';","import { planTownPeople } from './town-people-layout.js';\nimport {appendTownBalconyLife} from './town-balcony-life.js';");
oldWithBalcony=remove(oldWithBalcony,"  const streetLifeCounts = {};","  // High only, after all historical town ranges and placement planning.\n  const balconyLife=mobile?[]:appendTownBalconyLife(b,plan.buildings,{tint,mult});\n  const streetLifeCounts = {};");
oldWithBalcony=remove(oldWithBalcony,"    facadeDepth,\n    shopSignage,","    facadeDepth,\n    balconyLife,\n    shopSignage,");
const before=await import(data(rewrite(oldWorld,worldURL,data(rewrite(oldWithBalcony,townURL)))+'\nexport {makeTile,roadX};'));
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const host=quality=>({quality,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))});
const a=host('high'),b=host('low'),tiles=new Map(),sites=[];const snapshots=new Map();let rayTests=0,drawRangeTests=0,anchorTests=0,pedestrianChecks=0,maxPlinthHeight=0,minBottomBurial=Infinity,minTopAboveWalk=Infinity;
const geomHash=g=>{const h=createHash('sha256');for(const name of Object.keys(g.attributes).sort())h.update(Buffer.from(g.attributes[name].array.buffer));if(g.index)h.update(Buffer.from(g.index.array.buffer));return h.digest('hex');};
const meshHashes=t=>t.group.children.map(o=>[geomHash(o.geometry),o.geometry.drawRange.start,o.geometry.drawRange.count]);
const indexHash=g=>sha(Buffer.from(g.index.array.buffer));
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,2);
for(const id of [-20,-21,-22]){
 const t=current.makeTile(a,id),prior=priorV180.makeTile(a,id),old=before.makeTile(a,id),low=current.makeTile(b,id),oldLow=before.makeTile(b,id);
 assert.deepEqual(meshHashes(prior),meshHashes(old),'High unchanged before lamp attachment');assert.deepEqual(meshHashes(low),meshHashes(oldLow),'Low exact parity');assert.equal(low.townScanLampSites,undefined);
 tiles.set(id,t);const prop=t.group.children.find(o=>o.material===a.propMatHigh),g=prop.geometry;const ordinary=indexHash(g);snapshots.set(g,ordinary);prop.updateMatrixWorld(true);
 for(const s of t.townScanLampSites||[]){
  assert.ok(s.fallback&&s.vertexCount===60&&s.fallback.starts.length===30);assert.ok(s.foundationMax-s.foundationMin<=.080001);sites.push(s);
  assert.ok(s.plinthTop-s.plinthBottom<=LAMP_PLINTH_MAX_HEIGHT+.000001);
  assert.ok(Math.abs(s.plinthTop-s.y-.012)<1e-8);
  maxPlinthHeight=Math.max(maxPlinthHeight,s.plinthTop-s.plinthBottom);
  // The first 20 unique vertices are the original procedural pole shaft.
  const pp=g.attributes.position,verts=[];for(let k=s.vertexStart;k<s.vertexStart+20;k++)verts.push([pp.getX(k),pp.getZ(k)]);
  for(const [k,x] of [[0,s.x],[1,s.z]])assert.ok(Math.abs((Math.min(...verts.map(v=>v[k]))+Math.max(...verts.map(v=>v[k])))/2-x)<.001,'original pole center moved');
  anchorTests++;
  for(const person of t.coastalTown?.people||[]){assert.ok(Math.hypot(person.x-s.x,person.z-s.z)>=person.radius+.8-.00001,'lamp encroaches static pedestrian reserve');pedestrianChecks++;}
  const ix=g.index.array.slice(),range={...g.drawRange};assert.ok(setLampFallbackHidden(s,true));assert.deepEqual(g.drawRange,range);
  const altered=new Set(s.fallback.starts.flatMap(k=>[k+1,k+2]));for(let k=0;k<ix.length;k++)if(!altered.has(k))assert.equal(g.index.array[k],ix[k]);
  for(const k of s.fallback.starts)assert.equal(g.index.array[k],g.index.array[k+1]),assert.equal(g.index.array[k],g.index.array[k+2]);
  const co=Math.cos(s.angle),si=Math.sin(s.angle),point=(u,v)=>[s.x+u*co+v*si,s.z-u*si+v*co];
  // Denser independent raycast of the actual rendered sidewalk beneath the
  // entire new stone footing, including the base radius and the perimeter.
  const samples=[[0,0],...Array.from({length:64},(_,i)=>{const a=i*Math.PI/32;return [LAMP_PLINTH_RADIUS*Math.cos(a),LAMP_PLINTH_RADIUS*Math.sin(a)];}),...Array.from({length:16},(_,i)=>{const a=i*Math.PI/8;return [LAMP_BASE_RADIUS*Math.cos(a),LAMP_BASE_RADIUS*Math.sin(a)];})];
  for(const [u,v] of samples){const [x,z]=point(u,v);ray.ray.origin.set(x,s.plinthTop+.35,z);const hit=ray.intersectObject(prop,false)[0];
   assert.ok(hit&&hit.point.y-s.plinthBottom>=.015&&s.plinthTop-hit.point.y>=.005,'floating footing or exposed top intrusion '+JSON.stringify([s.z,hit?.point.y,s.plinthBottom,s.plinthTop]));
   minBottomBurial=Math.min(minBottomBurial,hit.point.y-s.plinthBottom);minTopAboveWalk=Math.min(minTopAboveWalk,s.plinthTop-hit.point.y);rayTests++;
  }
  for(const u of [-LAMP_BOUND_X,0,LAMP_BOUND_X])for(const v of [-LAMP_BOUND_Z,0,LAMP_BOUND_Z]){const [x,z]=point(u,v),off=x-current.roadX(z);assert.ok(off>=8.78);assert.equal(isInTownBranchReservedEnvelope(off,z,.08),false);}
  assert.ok(setLampFallbackHidden(s,false));assert.equal(indexHash(g),ordinary);assert.deepEqual(g.drawRange,range);
  for(const dr of [t.townProps&&[0,t.townProps.commonCount],t.cottage&&[t.cottage.fallbackCount,t.cottage.commonCount+t.cottage.padCount]].filter(Boolean)){
   g.setDrawRange(...dr);assert.ok(setLampFallbackHidden(s,true),'lamp fallback must remain in common geometry after existing LOD swap');assert.deepEqual(g.drawRange,{start:dr[0],count:dr[1]});assert.ok(setLampFallbackHidden(s,false));assert.equal(indexHash(g),ordinary);drawRangeTests++;
  }
  g.setDrawRange(range.start,range.count);
 }
 for(const other of [prior,old,low,oldLow])other.group.traverse(o=>o.geometry?.dispose());
}
assert.ok(sites.length>=4,'too few verified original sidewalk poles');
let center=null;for(let z=-4224;z<=-3648;z+=2){const c=chooseScanLamps(tiles,z);assert.ok(c.length<=LAMP_MAX_INSTANCES);if(c.length===4&&center===null)center=z;}
assert.ok(center!==null,'no actual four-lamp near group');assert.deepEqual(chooseScanLamps(tiles,0),[]);
// Real loader parses GLB and material layout. Browser bitmap decode is stubbed
// only in this CPU-only QA; actual native GL decode is a separate release gate.
globalThis.self=globalThis;globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
const sceneRoot=new T.Group(),w={quality:'high',tiles,root:sceneRoot};let calls=0;
const fetcher=async url=>{calls++;assert.ok(url.endsWith('/assets/environment/street_lamp_01.glb'));return{ok:true,arrayBuffer:async()=>ab.slice(0)};};
// Use the real cryptographic result, while keeping every request local.
const options={browser:true,desktop:true,fetcher,loader:()=>new GLTFLoader(),digest:async a=>Buffer.from(await webcrypto.subtle.digest('SHA-256',a)).toString('hex')===LAMP_SPEC.sha256};
const lamps=new TownScanLamps(w,options);lamps.latestZ=center;
w.quality='low';await lamps.request();assert.equal(calls,0);w.quality='high';lamps.latestZ=0;await lamps.request();assert.equal(calls,0);lamps.latestZ=center;await lamps.request();
assert.ok(lamps.model&&lamps.active.size===4,'real GLB failed preparation or actual lamps did not activate');assert.equal(calls,1);assert.equal(sceneRoot.children.length,4);assert.equal(lamps.model.parts.reduce((n,p)=>n+p.geometry.index.count/3,0),3960);
for(const p of lamps.model.renderParts){assert.equal(p.count,4);assert.ok(p.visible&&!p.castShadow&&p.isInstancedMesh);for(let i=0;i<p.count;i++){const m=new T.Matrix4();p.getMatrixAt(i,m);assert.ok(m.elements.every(Number.isFinite));}}
const footing=lamps.model.plinth;let footingDisposals=0;footing.geometry.addEventListener("dispose",()=>footingDisposals++);assert.ok(footing.isInstancedMesh&&footing.geometry.index.count/3===64&&footing.material.roughness>.9);
sceneRoot.updateMatrixWorld(true);
let levelRayTests=0,maxFootingGrade=0,actualBaseVertices=0,maxFootingOverlapError=0;
const metal=lamps.model.parts.find(p=>p.material.name==='street_lamp_01'),base=metal.geometry.attributes.position;
const active=[...lamps.active];for(let i=0;i<active.length;i++){
 const s=active[i],m=new T.Matrix4();metal.getMatrixAt(i,m);const levels=[];
 // True GLB low source-base vertices, transformed by its mounted instance.
 for(let j=0;j<base.count;j++){const v=new T.Vector3().fromBufferAttribute(base,j);if(v.y>=.018)continue;
  actualBaseVertices++;assert.ok(Math.hypot(v.x,v.z)<=LAMP_BASE_RADIUS);
  v.applyMatrix4(m);ray.ray.origin.set(v.x,s.plinthTop+.35,v.z);const hit=ray.intersectObject(footing,false).find(h=>h.instanceId===i);
  assert.ok(hit&&Math.abs(hit.point.y-s.plinthTop)<.001,'actual lamp footprint lacks a level stone top');
  const overlap=hit.point.y-v.y;assert.ok(overlap>=-.007&&overlap<=.013,'metal base gap or excess burial');maxFootingOverlapError=Math.max(maxFootingOverlapError,Math.abs(overlap));levels.push(hit.point.y);levelRayTests++;
 }
 for(let j=0;j<16;j++){const a=j*Math.PI/8+s.angle,x=s.x+LAMP_BASE_RADIUS*Math.cos(a),z=s.z+LAMP_BASE_RADIUS*Math.sin(a);ray.ray.origin.set(x,s.plinthTop+.35,z);const hit=ray.intersectObject(footing,false).find(h=>h.instanceId===i);assert.ok(hit&&Math.abs(hit.point.y-s.plinthTop)<.001);levels.push(hit.point.y);levelRayTests++;}
 const grade=Math.max(...levels)-Math.min(...levels);assert.ok(grade<=.08);maxFootingGrade=Math.max(maxFootingGrade,grade);
}
assert.ok(actualBaseVertices>=48&&levelRayTests>=112);
const originalGlass=lamps.model.parts.find(p=>p.material.name.endsWith('_glass'));assert.ok(originalGlass.material.transparent&&!originalGlass.material.depthWrite&&originalGlass.material.forceSinglePass);assert.equal(originalGlass.material.side,T.FrontSide);
assert.ok([...lamps.active].every(s=>s.fallback.hidden));assert.equal([...sites].filter(s=>s.fallback.hidden).length,4);
lamps.sync(center,0);assert.equal(lamps.model.bulb.material.emissiveIntensity,1.45*lampNight(0));assert.ok(lamps.model.bulb.material.emissiveIntensity>1);lamps.sync(center,.57);assert.ok(lamps.model.bulb.material.emissiveIntensity<.01);
const touched=[...lamps.active][0].id;lamps.beforeEvict(tiles.get(touched));assert.equal(lamps.active.size,0);assert.ok(lamps.model.renderParts.every(p=>p.count===0&&!p.visible));for(const [g,h] of snapshots)assert.equal(indexHash(g),h,'beforeEvict restores exact geometry');
lamps.sync(center);assert.equal(lamps.active.size,4);assert.equal(calls,1);
let streamedChecks=0;
for(const z of [...Array.from({length:25},(_,i)=>-4224+i*24),...Array.from({length:25},(_,i)=>-3648-i*24)]){
 lamps.sync(z);assert.ok(lamps.active.size<=LAMP_MAX_INSTANCES);assert.deepEqual(new Set(sites.filter(s=>s.fallback.hidden)),lamps.active);
 for(const p of lamps.model.renderParts){assert.equal(p.count,lamps.active.size);assert.equal(p.visible,lamps.active.size>0);}
 streamedChecks++;
}
lamps.sync(center);assert.equal(lamps.active.size,4);assert.equal(calls,1);
w.quality='low';lamps.sync(center);assert.equal(sceneRoot.children.length,0);assert.equal(footingDisposals,1,'quality change must dispose the one shared footing geometry');for(const [g,h] of snapshots)assert.equal(indexHash(g),h,'Low switch restores original High indices');
w.quality='high';lamps.latestZ=center;await lamps.request();assert.equal(calls,2);assert.ok(lamps.active.size===4);lamps.sync(0);assert.equal(lamps.active.size,0);assert.equal(sceneRoot.children.length,0);for(const [g,h] of snapshots)assert.equal(indexHash(g),h,'distance release restores indices');
const phone=new TownScanLamps(w,{...options,desktop:false});phone.latestZ=center;await phone.request();assert.equal(calls,2);assert.equal(phone.model,null);
const failed=new TownScanLamps(w,{...options,fetcher:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(10)})});failed.latestZ=center;await failed.request();assert.ok(failed.failed&&!failed.model);assert.equal(sceneRoot.children.length,0);
// Async decode race: start actual real loader, hold parse delivery until after
// quality changes. The late scene must be disposed and never hide fallback.
let pending=null;const race=new TownScanLamps(w,{...options,loader:()=>({parse(a,path,ok,err){pending=()=>new GLTFLoader().parse(a,path,ok,err);}})});race.latestZ=center;
const job=race.request();for(let i=0;i<100&&!pending;i++)await new Promise(r=>setTimeout(r,1));assert.ok(pending);
w.quality='low';race.sync(center);pending();await job;assert.equal(sceneRoot.children.length,0);assert.equal(race.model,null);for(const [g,h] of snapshots)assert.equal(indexHash(g),h,'late decode kept all original lamps');
for(const x of [lamps,phone,failed,race])x.dispose();for(const t of tiles.values())t.group.traverse(o=>o.geometry?.dispose());for(const h of [a,b])for(const n of mats)h[n].dispose();
console.log(JSON.stringify({sites:sites.length,center,rayTests,drawRangeTests,maxInstances:4,maxTriangles:16096,drawGroups:4,glbBytes:buf.length,anchorTests,pedestrianChecks,streamedChecks,footingDisposals,maxPlinthHeight,minBottomBurial,minTopAboveWalk,actualBaseVertices,levelRayTests,maxFootingGrade,maxFootingOverlapError,exactGeometryRestored:true}));
