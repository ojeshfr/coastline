import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {TOWN_STREET_DETAIL_LIMITS,TOWN_CHUNKS,TOWN_SIDEWALK_IN} from './docs/coastal-town.js';
import {projectOntoBranch,isInTownBranchReservedEnvelope} from './docs/town-route-graph.js';
import {reverseV181StreetDetail,townModuleURL} from './qa-support/v181-street-detail-pin.mjs';
const worldURL=new URL('./docs/world.js',import.meta.url),townURL=new URL('./docs/coastal-town.js',import.meta.url);
const world=readFileSync(worldURL,'utf8'),restored=reverseV181StreetDetail(readFileSync(townURL,'utf8'));
const rewrite=(s,override)=>s.replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+(override&&p==='./coastal-town.js'?override:new URL(p,worldURL).href)+b).replaceAll('import.meta.url',JSON.stringify(worldURL.href));
const data=s=>'data:text/javascript;base64,'+Buffer.from(s+'\nexport {makeTile,roadX};').toString('base64');
const now=await import(data(rewrite(world))),prior=await import(data(rewrite(world,townModuleURL(restored,townURL))));
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const host=quality=>({quality,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))});
const all={crates:0,cafe:0,bollard:0},metrics=[];
const E=.0015;
const within=(v,lo,hi)=>v>=lo-E&&v<=hi+E;
const envelopes={
 crates:([x,y,z])=>within(x,-.45,.56)&&within(y,0,.87)&&within(z,-.41,.46),
 cafe:([x,y,z])=>within(x,-.39,.39)&&within(y,0,.88)&&within(z,-.81,.81),
 bollard:([x,y,z])=>within(x,-.13,.13)&&within(y,0,.75)&&within(z,-.13,.13)
};
const exactCosts={crates:368,cafe:204,bollard:184},coreVertices={crates:80,cafe:180,bollard:40};
const point=(g,i)=>new T.Vector3().fromBufferAttribute(g.attributes.position,i);
const local=(p,a)=>{const co=Math.cos(a.angle),si=Math.sin(a.angle),dx=p.x-a.x,dz=p.z-a.z;return [dx*co-dz*si,p.y-a.y,dx*si+dz*co];};
const attrs=(g)=>Object.keys(g.attributes).sort();
const strip=(o,...keys)=>Object.fromEntries(Object.entries(o??{}).filter(([k])=>!keys.includes(k)));
function compareExact(g,b){
 assert.deepEqual(attrs(g),attrs(b));assert.deepEqual(g.index.array,b.index.array);
 for(const k of attrs(g))assert.deepEqual(g.attributes[k].array,b.attributes[k].array,k);
 assert.deepEqual(g.drawRange,b.drawRange);
}
function bytes(t){return t.group.children.reduce((a,m)=>[a[0]+m.geometry.index.array.byteLength,a[1]+Object.values(m.geometry.attributes).reduce((n,v)=>n+v.array.byteLength,0)],[0,0]);}
function lampInfo(t){return (t.townScanLampSites??[]).map(({fallback,...r})=>({...r,fallback:fallback&&{starts:Array.from(fallback.starts),original:Array.from(fallback.original),hidden:fallback.hidden}}));}
let total=0,changedVertices=0,checkedVertices=0,protectedCafes=0,eligibleCafes=0,expectedCafeDetails=0;
for(const quality of ['high','low'])for(const id of [...TOWN_CHUNKS,-23,-19]){
 const h=host(quality),a=now.makeTile(h,id),b=prior.makeTile(h,id),d=a.coastalTown?.streetDetail;
 assert.equal(a.group.children.length,b.group.children.length,'draw count identical');
 assert.deepEqual(a.plants,b.plants);assert.deepEqual(a.rocks,b.rocks);assert.deepEqual(lampInfo(a),lampInfo(b));
 if(quality==='low'||!TOWN_CHUNKS.includes(id)){
  assert.equal(d,undefined);assert.deepEqual(a.coastalTown,b.coastalTown);
  for(let i=0;i<a.group.children.length;i++)compareExact(a.group.children[i].geometry,b.group.children[i].geometry);
 }else{
  assert.ok(d&&d.triangles>=0&&d.triangles<=TOWN_STREET_DETAIL_LIMITS.maxIncrementalTrianglesPerChunk);
  assert.equal(d.indexCount,d.triangles*3);assert.equal(d.triangles,d.reservedTriangles);
  assert.equal(b.coastalTown.triangles,{'-20':22862,'-21':23585,'-22':19849}[id],'exact prior V180 triangle total');
  assert.ok(d.triangles<=TOWN_STREET_DETAIL_LIMITS.chunkHeadroom[id]&&a.coastalTown.triangles<=24999,'existing total town budget unchanged');
  assert.equal(a.coastalTown.triangles-b.coastalTown.triangles,d.triangles);
  assert.equal(a.coastalTown.vertexCount-b.coastalTown.vertexCount,d.vertexCount);
  assert.deepEqual(strip(a.coastalTown,'vertexCount','triangles','streetDetail'),strip(b.coastalTown,'vertexCount','triangles'));
  assert.deepEqual(Object.keys(d.counts).sort(),Object.keys(all).sort());
  const end=d.vertexStart+d.vertexCount,oldCo=new Map(),tail=new Map();
  let nextV=d.vertexStart,nextI=d.indexStart,triSum=0;
  const props=a.coastalTown.streetLife.concat(a.coastalTown.branchFurniture);
  const cafes=a.coastalTown.streetLife.filter(p=>p.kind==='cafe-set');
  const protectedSites=a.coastalTown.photorealPlacements.filter(p=>p.kind==='cafe');
  const sameSite=(p,q)=>p.x===q.x&&p.y===q.y&&p.z===q.z&&p.angle===q.angle;
  assert.equal(protectedSites.length,2,'two existing scan café ranges must remain protected per town tile');
  assert.ok(a.townProps&&b.townProps,'real protected fallback index ranges required');
  assert.equal(cafes.filter(c=>protectedSites.some(p=>sameSite(c,p))).length,protectedSites.length);
  const eligible=cafes.filter(c=>!protectedSites.some(p=>sameSite(c,p)));
  const priorCost=d.assemblies.filter(r=>r.kind==='crates'&&a.coastalTown.branchFurniture.some(p=>sameSite(r,p))).reduce((n,r)=>n+r.triangles,0);
  // Cafés precede all street-life crate/bollard detail; only pre-existing branch
  // crate detail can spend the earlier quota. Every feasible eligible cafe must
  // be refined, while the protected first two must remain byte-identical.
  const expected=Math.min(eligible.length,Math.floor((TOWN_STREET_DETAIL_LIMITS.chunkHeadroom[id]-priorCost)/exactCosts.cafe));
  assert.equal(d.counts.cafe,expected,'all feasible non-swap cafe details; no protected cafe detail');
  protectedCafes+=protectedSites.length;eligibleCafes+=eligible.length;expectedCafeDetails+=expected;
  for(const r of d.assemblies){
   assert.ok(exactCosts[r.kind]);assert.equal(r.triangles,exactCosts[r.kind]);assert.equal(r.indexCount,r.triangles*3);
   assert.equal(r.coreVertexCount,coreVertices[r.kind]);assert.equal(r.coreIndexCount,r.coreVertexCount*1.5);
   assert.ok(r.coreVertexStart+r.coreVertexCount<=d.vertexStart&&r.coreIndexStart+r.coreIndexCount<=d.indexStart);
   assert.equal(r.vertexStart,nextV);assert.equal(r.indexStart,nextI);
   nextV+=r.vertexCount;nextI+=r.indexCount;triSum+=r.triangles;all[r.kind]++;
   const kind=r.kind==='cafe'?'cafe-set':r.kind;
   assert.ok(props.some(p=>p.kind===kind&&p.x===r.x&&p.y===r.y&&p.z===r.z&&p.angle===r.angle),'exact original planned prop anchor');
   assert.ok(!a.coastalTown.photorealPlacements.some(p=>p.x===r.x&&p.z===r.z),'no changed/swapped photoreal fallback');
   for(let i=r.coreVertexStart;i<r.coreVertexStart+r.coreVertexCount;i++){assert.ok(!oldCo.has(i));oldCo.set(i,r);}
   for(let i=r.vertexStart;i<r.vertexStart+r.vertexCount;i++){assert.ok(!tail.has(i));tail.set(i,r);}
  }
  assert.equal(triSum,d.triangles);assert.equal(nextV,end);assert.equal(nextI,d.indexStart+d.indexCount);
  for(const kind of Object.keys(all))assert.equal(d.counts[kind],d.assemblies.filter(r=>r.kind===kind).length);
  for(let j=0;j<a.group.children.length;j++){
   const m=a.group.children[j],o=b.group.children[j];assert.equal(m.material,o.material);
   const g=m.geometry,old=o.geometry;
   if(m.material!==h.propMatHigh){compareExact(g,old);continue;}
   assert.equal(g.attributes.position.count,old.attributes.position.count+d.vertexCount);
   assert.equal(g.drawRange.start,old.drawRange.start);
   if(Number.isFinite(old.drawRange.count))assert.equal(g.drawRange.count-old.drawRange.count,d.indexCount);else assert.equal(g.drawRange.count,old.drawRange.count);
   if(g.index.array.constructor!==old.index.array.constructor){assert.equal(old.index.array.constructor,Uint16Array);assert.equal(g.index.array.constructor,Uint32Array);assert.ok(g.attributes.position.count>65535);}
   assert.deepEqual(attrs(g),attrs(old));const remap=i=>i<d.vertexStart?i:i+d.vertexCount;
   for(let i=0;i<old.attributes.position.count;i++){
    const k=remap(i),owned=oldCo.get(i);let changed=false;
    for(const name of attrs(old)){
     const x=g.attributes[name],y=old.attributes[name];assert.equal(x.itemSize,y.itemSize);
     for(let c=0;c<x.itemSize;c++)if(x.array[k*x.itemSize+c]!==y.array[i*y.itemSize+c])changed=true;
    }
    if(changed){assert.ok(owned,'unexpected changed legacy attribute vertex '+i);changedVertices++;}
    if(owned){assert.ok(envelopes[owned.kind](local(point(g,k),owned))&&envelopes[owned.kind](local(point(old,i),owned)),'core within prior prop envelope');}
   }
   for(const [i,r] of tail){
    const p=point(g,i),q=local(p,r);assert.ok(p.toArray().every(Number.isFinite)&&envelopes[r.kind](q),'tail within prop envelope');
    assert.ok(p.x-now.roadX(p.z)>=TOWN_SIDEWALK_IN-E,'C1 sidewalk clearance');
    if(id===-20){const hit=projectOntoBranch(p.x,p.z,{searchRadius:16,maxDistance:14});if(hit.ok)assert.ok(hit.distance>4.25-E,'branch corridor clearance');}
    const n=point({attributes:{position:g.attributes.normal}},i);assert.ok(n.lengthSq()>.9&&n.lengthSq()<1.1&&n.toArray().every(Number.isFinite),'real finite unit normal');
    checkedVertices++;
   }
   for(const r of d.assemblies){
    const verts=[...Array.from({length:r.coreVertexCount},(_,i)=>local(point(g,r.coreVertexStart+i),r)),...Array.from({length:r.vertexCount},(_,i)=>local(point(g,r.vertexStart+i),r))];
    const next=Array.from({length:r.vertexCount},(_,i)=>local(point(g,r.vertexStart+i),r));
    const extrema=(arr,axis,fn)=>fn(...arr.map(q=>q[axis]));
    const close=(x,y)=>assert.ok(Math.abs(x-y)<E,'actual furniture dimension '+r.kind+': '+x+' != '+y);
    if(r.kind==='crates'){close(extrema(verts,0,Math.min),-.45);close(extrema(verts,0,Math.max),.56);close(extrema(verts,2,Math.min),-.41);close(extrema(verts,2,Math.max),.46);close(extrema(verts,1,Math.max),.87);}
    if(r.kind==='bollard'){close(extrema(verts,0,Math.min),-.13);close(extrema(verts,0,Math.max),.13);close(extrema(verts,1,Math.max),.75);}
    if(r.kind==='cafe'){const table=next.filter(q=>Math.hypot(q[0],q[2])<=.39+E&&q[1]>.70);close(extrema(table,1,Math.max),.77);close(extrema(table,0,Math.max),.39);assert.ok(verts.some(q=>Math.abs(q[1]-.48)<E&&Math.abs(q[2])>.5));assert.ok(verts.some(q=>Math.abs(q[1]-.88)<E&&Math.abs(Math.abs(q[2])-.81)<E));}
   }
   const retained=[],coreIndices=new Map(),tailIndices=new Map();let newTriangles=0;
   for(let k=0;k<g.index.count;k+=3){
    const ids=Array.from(g.index.array.slice(k,k+3));
    const r=tail.get(ids[0]),core=oldCo.get(ids[0]);
    if(r){
     assert.ok(ids.every(v=>tail.get(v)===r),'tail triangle crosses owned assembly');newTriangles++;
     tailIndices.set(r,(tailIndices.get(r)||0)+3);
     const [u,v,w]=ids.map(i=>point(g,i));const n=v.clone().sub(u).cross(w.clone().sub(u));assert.ok(n.lengthSq()>1e-13,'real nondegenerate triangle');
     if(r.kind==='crates'){
      const q=[u,v,w].map(p=>local(p,r)),radius=q.map(p=>Math.hypot(p[0]-.32,p[2]-.22));
      if(radius.every(a=>a>.185&&a<.241)&&Math.abs(n.y)/n.length()<.7){const c=u.clone().add(v).add(w).multiplyScalar(1/3),co=Math.cos(r.angle),si=Math.sin(r.angle),cx=r.x+.32*co+.22*si,cz=r.z-.32*si+.22*co;assert.ok(n.x*(c.x-cx)+n.z*(c.z-cz)>0,'actual barrel winding outward');}
     }
     if(a.townProps)assert.ok(k+3<=a.townProps.commonCount,'P2 remains visible when fallback switched out');
     if(a.cottage)assert.ok(k>=a.cottage.fallbackCount&&k+3<=a.cottage.fallbackCount+a.cottage.commonCount,'P2 remains in always-drawn cottage common range');
    }else{
     assert.ok(ids.every(v=>!tail.has(v)),'legacy triangle crosses added vertices');
     if(core){assert.ok(ids.every(v=>oldCo.get(v)===core),'core triangle crosses unrelated prop');coreIndices.set(core,(coreIndices.get(core)||0)+3);}
     retained.push(...ids.map(v=>v>=end?v-d.vertexCount:v));
    }
   }
   assert.equal(newTriangles,d.triangles);
   for(const r of d.assemblies){assert.equal(tailIndices.get(r),r.indexCount);assert.equal(coreIndices.get(r),r.coreIndexCount);}
   assert.deepEqual(retained,Array.from(old.index.array),'exact actual reordered index parity after removing only the appended assemblies');
   if(a.townProps){
    const aa=a.townProps,bb=b.townProps;assert.equal(aa.commonCount-bb.commonCount,d.indexCount);assert.equal(aa.fullCount-bb.fullCount,d.indexCount);assert.equal(aa.totalCount-bb.totalCount,d.indexCount);assert.equal(aa.fallbackCount,bb.fallbackCount);
    assert.deepEqual(strip(aa,'geometry','cottageRef','commonCount','fullCount','totalCount'),strip(bb,'geometry','cottageRef','commonCount','fullCount','totalCount'));
    for(let k=0;k<aa.fallbackCount;k++){const x=g.index.array[aa.commonCount+k],y=old.index.array[bb.commonCount+k];assert.equal(x,remap(y));assert.ok(!oldCo.has(y)&&!tail.has(x),'swapped photoreal fallback untouched');}
   }
   if(a.cottage){assert.equal(a.cottage.commonCount-b.cottage.commonCount,d.indexCount);assert.equal(a.cottage.fallbackCount,b.cottage.fallbackCount);assert.equal(a.cottage.padCount,b.cottage.padCount);assert.deepEqual(strip(a.cottage,'geometry','commonCount'),strip(b.cottage,'geometry','commonCount'));}
  }
  total+=d.triangles;
  const delta=bytes(a).map((x,i)=>x-bytes(b)[i]);
  metrics.push({id,counts:d.counts,triangles:d.triangles,bytes:delta,protectedCafes:protectedSites.map(p=>({x:p.x,y:p.y,z:p.z,angle:p.angle})),eligibleCafes:eligible.map(p=>({x:p.x,y:p.y,z:p.z,angle:p.angle})),expectedCafeDetails:expected});
 }
 for(const t of [a,b])t.group.traverse(o=>o.geometry?.dispose());
}
assert.ok(total>0&&total<=TOWN_STREET_DETAIL_LIMITS.maxIncrementalTrianglesTotal);
for(const kind of ['crates','bollard'])assert.ok(all[kind]>0,'no actual '+kind+' detail');
assert.equal(protectedCafes,6,'all six real protected cafe sets have unchanged fallback buffers');
assert.equal(all.cafe,expectedCafeDetails);if(!eligibleCafes)assert.equal(all.cafe,0,'no new cafe geometry without an eligible existing set');
assert.ok(changedVertices>0&&checkedVertices>0);
console.log(JSON.stringify({status:'PASS',total,all,changedVertices,checkedVertices,protectedCafes,eligibleCafes,expectedCafeDetails,cafeStatus:eligibleCafes?'eligible existing cafes covered when quota allows':'deferred: all existing cafes protected photoreal ranges',metrics,baseline:'exact reversed V180; live actual world tiles, Low exact, no added draws'}));
