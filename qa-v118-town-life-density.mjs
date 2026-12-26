import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {PERSON_SPECS,choosePeople,PEOPLE_MAX_VISIBLE,PEOPLE_MAX_TRIANGLES} from './docs/town-people.js';
import {PEOPLE_ANCHORS,PEOPLE_MAX_PER_TILE,PEOPLE_SUPPORT_TOLERANCE} from './docs/town-people-layout.js';
import {isInTownBranchReservedEnvelope} from './docs/town-route-graph.js';

assert.equal(PEOPLE_MAX_PER_TILE,6,'expected 6 candidate anchors per tile');
assert.equal(PEOPLE_ANCHORS.length,PEOPLE_MAX_PER_TILE,'anchor count matches PEOPLE_MAX_PER_TILE');
assert.equal(PEOPLE_MAX_VISIBLE,4,'live chooser cap must remain 4');
assert.equal(PEOPLE_MAX_TRIANGLES,9800,'live triangle budget must remain 9800');

const url=new URL('./docs/world.js',import.meta.url);
const src=readFileSync(url,'utf8')
  .replace(/(from\s*['"])(\.\/[\w./-]+)(['"])/g,(_,a,p,b)=>a+new URL(p,url).href+b)
  .replaceAll('import.meta.url',JSON.stringify(url.href));
const w=await import('data:text/javascript;base64,'+Buffer.from(src+'\nexport {makeTile,roadX};').toString('base64'));

const mats=['foamMat','landMat','landMatLow','roadMat','propMat','propMatHigh','signMat','signMatHigh'];
const host=q=>({quality:q,_cottage:{variant:'sculta'},...Object.fromEntries(mats.map(k=>[k,new T.MeshBasicMaterial({side:T.DoubleSide})]))});
const high=host('high'),low=host('low');
const tiles=new Map();
const allSites=[];
const perTile={};
const lowCounts={};
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0),0,3);

function segmentDistance(x,z,a,b){
  const dx=b[0]-a[0],dz=b[1]-a[1],den=dx*dx+dz*dz||1;
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/den));
  return Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz);
}

for(const id of [-20,-21,-22]){
  const t=w.makeTile(high,id);
  const lt=w.makeTile(low,id);
  const t2=w.makeTile(high,id);
  const p=t.coastalTown.people;
  assert.ok(Array.isArray(p),'people must be an array on tile '+id);
  assert.ok(p.length>=2&&p.length<=PEOPLE_MAX_PER_TILE,JSON.stringify({id,count:p.length,people:p}));
  assert.deepEqual(lt.coastalTown.people,[],'low quality must remain untouched on tile '+id);
  assert.deepEqual(t2.coastalTown.people,p,'placement must be deterministic on tile '+id);
  lowCounts[id]=lt.coastalTown.people.length;

  const props=t.group.children.find(o=>o.material===high.propMatHigh);
  assert.ok(props,'missing high prop mesh on tile '+id);
  props.updateMatrixWorld(true);

  const zs=p.map(v=>v.z);
  const kinds=p.reduce((acc,v)=>{acc[v.kind]=(acc[v.kind]||0)+1;return acc;},{});
  perTile[id]={
    count:p.length,
    kinds,
    minZ:Math.min(...zs),
    maxZ:Math.max(...zs),
    zSpan:Math.max(...zs)-Math.min(...zs)
  };

  for(const x of p){
    assert.ok(PERSON_SPECS[x.kind],'invalid person kind '+x.kind);
    assert.ok([x.x,x.y,x.z,x.o,x.angle,x.radius,x.supportMin,x.supportMax].every(Number.isFinite),'non-finite placement '+JSON.stringify(x));
    assert.ok(x.o-x.radius>=9.1,'too close to road '+JSON.stringify(x));
    assert.ok(x.supportMax-x.supportMin<=PEOPLE_SUPPORT_TOLERANCE+1e-8,'support slope too steep '+JSON.stringify(x));
    assert.equal(isInTownBranchReservedEnvelope(x.o,x.z,x.radius+0.4),false,'inside branch reserve '+JSON.stringify(x));

    for(let i=0;i<9;i++){
      const a=i*Math.PI/4;
      const px=x.x+(i===8?0:0.35*Math.cos(a));
      const pz=x.z+(i===8?0:0.35*Math.sin(a));
      assert.ok(px-w.roadX(pz)>9.1,'support probe intrudes road '+JSON.stringify({id,px,pz}));
      ray.ray.origin.set(px,x.y+2,pz);
      const hits=ray.intersectObject(props,false);
      assert.ok(hits.length>0,'missing rendered sidewalk support at '+x.z);
      assert.ok(Number.isFinite(hits[0].point.y),'non-finite sidewalk hit at '+x.z);
      assert.ok(Math.abs(hits[0].point.y-x.y)<=0.07,'support height mismatch '+JSON.stringify([x,hits[0].point.y]));
    }

    for(const obj of [...t.coastalTown.streetLife,...t.coastalTown.branchFurniture]){
      assert.ok(Math.hypot(x.x-obj.x,x.z-obj.z)>=x.radius+obj.radius+0.6-1e-8,'street furniture overlap '+JSON.stringify({id,x,obj}));
    }
    for(const b of t.coastalTown.buildings){
      assert.ok(!(x.o+x.radius+0.55>b.minOff&&x.o-x.radius-0.55<b.maxOff&&x.z+x.radius+0.55>b.minZ&&x.z-x.radius-0.55<b.maxZ),'building overlap '+JSON.stringify({id,x,b}));
    }
    for(const d of t.coastalTown.doorstepAccess||[]){
      assert.ok(Math.min(segmentDistance(x.x,x.z,d.doorPoint,d.targetPoint),segmentDistance(x.x,x.z,d.stepPoint,d.targetPoint))>=x.radius+d.width*0.5+0.75-1e-8,'doorstep overlap '+JSON.stringify({id,x}));
      if(d.planterPos)assert.ok(Math.hypot(x.x-d.planterPos[0],x.z-d.planterPos[2])>=x.radius+1-1e-8,'doorstep planter overlap '+JSON.stringify({id,x}));
    }
    allSites.push({tile:id,...x});
  }

  tiles.set(id,t);
  for(const other of [lt,t2])other.group.traverse(o=>o.geometry?.dispose());
}

// Verify strict >= 9m separation across ALL pedestrians (within-tile and cross-tile).
let minPairwiseSeparationM=Infinity;
for(let i=0;i<allSites.length;i++){
  for(let j=i+1;j<allSites.length;j++){
    const dist=Math.hypot(allSites[i].x-allSites[j].x,allSites[i].z-allSites[j].z);
    if(dist<minPairwiseSeparationM)minPairwiseSeparationM=dist;
    assert.ok(dist>=9-1e-8,'pedestrians too close: '+JSON.stringify({a:allSites[i],b:allSites[j],dist}));
  }
}

assert.ok(allSites.length>=8,'expected at least 8 total static sites across town tiles');

// Verify live chooser cap, triangle budget, and draw group cap across camera positions
// both stateless and stateful (hysteresis enter/leave).
let maxVisibleObserved=0;
let maxTrianglesObserved=0;
let maxDrawGroupsObserved=0;
let visibleIds=new Set();
for(let z=-4400;z<-3450;z+=2){
  for(const prev of [new Set(),visibleIds]){
    const chosen=choosePeople(tiles,z,prev);
    const tris=chosen.reduce((a,p)=>a+PERSON_SPECS[p.kind].triangles,0);
    const groups=new Set(chosen.map(p=>p.kind)).size;
    assert.ok(chosen.length<=PEOPLE_MAX_VISIBLE,'exceeded PEOPLE_MAX_VISIBLE at z='+z+': '+chosen.length);
    assert.ok(tris<=PEOPLE_MAX_TRIANGLES,'exceeded PEOPLE_MAX_TRIANGLES at z='+z+': '+tris);
    assert.ok(groups<=2,'exceeded 2 draw groups at z='+z);
    if(chosen.length>maxVisibleObserved)maxVisibleObserved=chosen.length;
    if(tris>maxTrianglesObserved)maxTrianglesObserved=tris;
    if(groups>maxDrawGroupsObserved)maxDrawGroupsObserved=groups;
    if(prev===visibleIds)visibleIds=new Set(chosen.map(p=>p.key));
  }
}
assert.deepEqual(choosePeople(tiles,0),[],'outside town must render zero people');

for(const t of tiles.values())t.group.traverse(o=>o.geometry?.dispose());

console.log(JSON.stringify({
  ok:true,
  anchors:[...PEOPLE_ANCHORS],
  maxPerTile:PEOPLE_MAX_PER_TILE,
  totalSites:allSites.length,
  perTile,
  lowCounts,
  minPairwiseSeparationM:Number(minPairwiseSeparationM.toFixed(3)),
  maxVisibleObserved,
  maxTrianglesObserved,
  maxDrawGroupsObserved,
  visibleLimit:PEOPLE_MAX_VISIBLE,
  triangleLimit:PEOPLE_MAX_TRIANGLES
}));
