import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,webcrypto} from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import {GLTFLoader} from './docs/vendor/loaders/GLTFLoader.js';
import {TownPeople,PERSON_SPECS,choosePeople,PEOPLE_MAX_VISIBLE,PEOPLE_MAX_TRIANGLES} from './docs/town-people.js';
import {validTownPropGLB} from './docs/town-photoreal-props.js';
import {isInTownBranchReservedEnvelope} from './docs/town-route-graph.js';
import {PEOPLE_MAX_PER_TILE} from './docs/town-people-layout.js';
const ab=buf=>buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength);
const receipt=JSON.parse(readFileSync(new URL('./docs/licenses/hsrd100-town-person-receipts.json',import.meta.url),'utf8'));
const source=readFileSync(new URL('./docs/licenses/HSRD-100-CC-BY-4.0.txt',import.meta.url),'utf8');
assert.ok(source.includes('HSRD-100 by Digital Reality Lab (www.digitalrealitylab.com), licensed under CC BY 4.0; modified for Coastline'));
const buffers={};
for(const [kind,s] of Object.entries(PERSON_SPECS)){
  const buf=readFileSync(s.url);buffers[kind]=ab(buf);
  assert.equal(createHash('sha256').update(buf).digest('hex'),s.sha256);
  assert.ok(receipt.some(r=>r.final_sha256===s.sha256&&r.sha256===r.published_lfs_sha256&&r.optimized_triangles===s.triangles&&r.final_bytes===s.bytes&&r.texture_size[0]===768&&r.texture_size[1]===768));
  assert.ok(validTownPropGLB(buffers[kind],s));
  assert.equal(validTownPropGLB(buffers[kind].slice(0,-4),s),false);
}
const url=new URL('./docs/world.js',import.meta.url);
const src=readFileSync(url,'utf8')
 .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b)
 .replaceAll('import.meta.url',JSON.stringify(url.href));
const w=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {makeTile,roadX};').toString('base64'));
const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const host=q=>({quality:q,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))});
const high=host('high'),low=host('low'),tiles=new Map();
let total=0; const sites=[];
for(const id of [-20,-21,-22]){
  const t=w.makeTile(high,id),lt=w.makeTile(low,id),p=t.coastalTown.people;
  assert.ok(p.length>=2&&p.length<=PEOPLE_MAX_PER_TILE,JSON.stringify({id,people:p}));
  total+=p.length;sites.push(...p.map(v=>({tile:id,...v})));assert.deepEqual(lt.coastalTown.people,[]);
  const t2=w.makeTile(high,id);assert.deepEqual(t2.coastalTown.people,p);
  const props=t.group.children.find(o=>o.material===high.propMatHigh);assert.ok(props);
  props.updateMatrixWorld(true);
  // Probe actual, rendered triangle geometry independently of placement planner.
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,3);
  for(const x of p){
    assert.ok(x.o-x.radius>=9.1&&x.supportMax-x.supportMin<=.065+1e-8);
    assert.equal(isInTownBranchReservedEnvelope(x.o,x.z,x.radius+.4),false);
    const roadX=w.roadX;
    for(let i=0;i<9;i++){
      const a=i*Math.PI/4,px=x.x+(i===8?0:.35*Math.cos(a)),pz=x.z+(i===8?0:.35*Math.sin(a));
      assert.ok(px-roadX(pz)>9.1);
      ray.ray.origin.set(px,x.y+2,pz);
      const hits=ray.intersectObject(props,false);
      assert.ok(hits.length>0,'no rendered sidewalk at '+x.z);
      assert.ok(Math.abs(hits[0].point.y-x.y)<=.07,'actual support height mismatch '+JSON.stringify([x,hits[0].point.y]));
    }
    for(const obj of [...t.coastalTown.streetLife,...t.coastalTown.branchFurniture]){
      assert.ok(Math.hypot(x.x-obj.x,x.z-obj.z)>=x.radius+obj.radius+.6-1e-8,'prop overlap');
    }
    for(const b of t.coastalTown.buildings)assert.ok(!(x.o+x.radius+.55>b.minOff&&x.o-x.radius-.55<b.maxOff&&x.z+x.radius+.55>b.minZ&&x.z-x.radius-.55<b.maxZ));
  }
  tiles.set(id,t);
  for(const other of [lt,t2])other.group.traverse(o=>o.geometry?.dispose());
}
assert.ok(total>=8);
for(let z=-4400;z<-3450;z+=2){
  const c=choosePeople(tiles,z);
  assert.ok(c.length<=PEOPLE_MAX_VISIBLE);
  assert.ok(c.reduce((a,p)=>a+PERSON_SPECS[p.kind].triangles,0)<=PEOPLE_MAX_TRIANGLES);
}
assert.deepEqual(choosePeople(tiles,0),[]);
// Actual local GLB parse, real mesh/UV/material layout, Node-only texture stub
// because GLTFLoader normally invokes browser createImageBitmap for JPEG decode.
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:768,height:768,close(){}});
const sceneRoot=new T.Group(),world={quality:'high',tiles,root:sceneRoot};
let calls=0;
const fetcher=async url=>{calls++;const kind=url.includes('blue')?'blue':'green';return{ok:true,arrayBuffer:async()=>buffers[kind].slice(0)}};
const options={browser:true,desktop:true,fetcher,loader:()=>new GLTFLoader(),digest:webcrypto.subtle.digest.bind(webcrypto.subtle)};
const people=new TownPeople(world,options);people.latestZ=-3956;
await people.request();
assert.equal(calls,2);
assert.equal(Object.keys(people.parts).length,2,'actual real GLB preparation');
assert.ok(sceneRoot.children.length===2);
people.sync(-3956);
const count=Object.values(people.parts).reduce((a,p)=>a+p.count,0);
assert.ok(count>=2&&count<=4);
for(const [kind,p] of Object.entries(people.parts)){
 assert.equal(p.geometry.index.count/3,PERSON_SPECS[kind].triangles);
 assert.equal(p.material.vertexColors,false);assert.ok(p.material.map);
 assert.ok(!p.castShadow);
 for(let i=0;i<p.count;i++){const mat=new T.Matrix4();p.getMatrixAt(i,mat);assert.ok(mat.elements.every(Number.isFinite));}
}
people.sync(0);assert.ok(Object.values(people.parts).every(p=>!p.visible&&p.count===0));
people.sync(-3956);assert.equal(calls,2,'cached re-entry');
world.quality='low';people.sync(-3956);assert.equal(sceneRoot.children.length,0,'low suspension releases assets');
world.quality='high';
const mobile=new TownPeople(world,{...options,desktop:false});await mobile.request();assert.equal(calls,2);
const invalid=new TownPeople(world,{...options,fetcher:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(20)})});
await invalid.request();assert.equal(invalid.failed,true);assert.equal(sceneRoot.children.length,0);
people.dispose();mobile.dispose();invalid.dispose();
for(const t of tiles.values())t.group.traverse(o=>o.geometry?.dispose());
console.log(JSON.stringify({ok:true,totalSites:total,visibleLimit:4,triangleLimit:9800,drawGroups:2,actualGLBBytes:Object.values(PERSON_SPECS).reduce((n,s)=>n+s.bytes,0),sites}));
