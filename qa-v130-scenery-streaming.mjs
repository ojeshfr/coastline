// V130: direction-aware crag/hero windows and nested distant-tree thinning,
// exercised on the actual World. Node only; no GPU or performance claim.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';
import {decodeCrags} from './docs/coastal-crags.js';

const L=192,at=id=>id*L+L/2;
const span=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
const keys=map=>[...map.keys()].sort((a,b)=>a-b);
const obj=new T.Object3D();
const matrix=(x,y,z,yaw,sx,sy,sz)=>{obj.position.set(x,y,z);obj.rotation.set(0,yaw,0);obj.scale.set(sx,sy,sz);obj.updateMatrix();return Float32Array.from(obj.matrix.elements);};
const assertInstances=(mesh,expected,label)=>{
 assert.equal(mesh.count,expected.length,label+' count');
 expected.forEach((e,i)=>assert.deepEqual(mesh.instanceMatrix.array.slice(i*16,i*16+16),e,label+' instance '+i));
};

// Uncapped demand for tree slots 0..4, in the same order World writes them.
function treeDemand(w){
 const out=[[],[],[],[],[]],zone=w.zone,mobile=w.quality==='low';
 const push=([s,x,y,z,width,h,a])=>out[s].push(matrix(x,y,z,a,width,h,width));
 for(const [id,t] of w.tiles){
  const d=Math.abs(id-zone);
  t.plants.forEach((p,j)=>{
   if(p[0]>=5)return;
   const keep=mobile?d<=1&&j%3===0:d<=3||(d===4?j%4!==3:j%2===0);
   if(keep)push(p);
  });
 }
 if(!mobile)for(let d=0;d<=3;d++)for(const id of d===0?[zone]:[zone-d,zone+d]){
  const t=w.tiles.get(id);if(!t||t.mobile)continue;
  for(const p of t.woodlandCanopy||[])if(p[0]<5)push(p);
  if(d<=2)for(const p of t.woodlandUnderstory||[])if(p[0]<5)push(p);
 }
 return out;
}
function heroDemand(w,facing){
 const lo=w.zone-(facing<0?1:2),out=[];
 for(const [id,t] of w.tiles)if(id>=lo&&id<=lo+3)for(const p of t.heroes)out.push(matrix(p.x,p.y,p.z,p.yaw,p.sx,p.sy,p.sz));
 return out;
}
// Stand-in relief mesh: the window logic does not depend on the hero GLB.
function addHeroes(w){
 w.heroes=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),8);
 w.heroes.count=0;w.root.add(w.heroes);
}

// 1. Nesting of the thinning rule: d3 keeps all, d4 3/4, d>=5 the even half.
{
 const kept=d=>new Set(span(0,399).filter(j=>d<=3||(d===4?j%4!==3:j%2===0)));
 for(let d=3;d<6;d++)for(const j of kept(d+1))assert(kept(d).has(j),'thinning is not nested');
}

// 2. Actual instances and cap 400 over a route sweep, both facings and tiers.
// This covers tiles in the swept range only, not the whole endless route.
for(const quality of ['high','low']){
 const w=new World(new T.Scene(),quality);addHeroes(w);
 const peak=[0,0,0,0,0];let heroPeak=0;
 for(const facing of [1,-1]){
  const ids=facing>0?span(-90,8).reverse():span(-90,8);
  for(const id of ids){
   w.refill(at(id),facing);
   const label=quality+' tile '+id+' facing '+facing;
   treeDemand(w).forEach((expected,s)=>{
    const cap=w.foliage[s].instanceMatrix.count;
    assert.equal(cap,400);
    assert(expected.length<=cap,label+' slot '+s+' needs '+expected.length+' of '+cap);
    peak[s]=Math.max(peak[s],expected.length);
    assertInstances(w.foliage[s],expected,label+' slot '+s);
   });
   if(quality==='high'){
    const heroes=heroDemand(w,facing);
    assert(heroes.length<=8,label+' heroes over cap');
    heroPeak=Math.max(heroPeak,heroes.length);
    assertInstances(w.heroes,heroes,label+' heroes');
   }else assert.equal(w.heroes.count,0);
  }
 }
 console.log(JSON.stringify({quality,peakTreeSlots:peak,heroPeak}));
 w.dispose();
}

// 3. Crag window and heroes through real update() U-turns, with disposal.
{
 const bytes=readFileSync(new URL('./docs/assets/environment/coastal-crags.bin',import.meta.url));
 const data=decodeCrags(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 const w=new World(new T.Scene(),'high'),c=w._crags;addHeroes(w);
 assert(c.attach(data,new T.Texture(),new T.Texture(),new T.Texture()));
 const made=new Set(),disposed=new Set();
 const track=()=>{for(const m of c.tiles.values())if(m&&!made.has(m)){made.add(m);m.geometry.addEventListener('dispose',()=>disposed.add(m));}};
 const check=(zone,facing)=>{
  assert.deepEqual(keys(c.tiles),facing>0?span(zone-2,zone):span(zone,zone+2),'crag window at '+zone+' facing '+facing);
  const live=new Set([...c.tiles.values()].filter(Boolean));
  for(const m of made){
   assert.equal(disposed.has(m),!live.has(m),'evicted crag geometry must be disposed');
   assert.equal(m.parent===w.root,live.has(m),'evicted crag mesh must leave the scene');
  }
  assertInstances(w.heroes,heroDemand(w,facing),'heroes at '+zone+' facing '+facing);
 };
 const drive=(id,facing)=>{
  let frames=0;
  do{w.update(at(id),1/60,.57,facing);track();assert(c.tiles.size<=3);assert(w.heroes.count<=8);assert(++frames<16);}while(w._tilesPending>0);
  check(id,facing);
 };
 for(const id of [-1,-8,-15,-30]){drive(id,1);drive(id,-1);drive(id+1,-1);drive(id+2,-1);drive(id+2,1);}
 assert(made.size>0,'no crag meshes were built');
 w.setQuality('low');assert.equal(c.tiles.size,0);assert.equal(disposed.size,made.size);
 w.dispose();
}
console.log('V130 scenery streaming checks passed.');
