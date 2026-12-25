import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {World} from './docs/world.js';import {roadX,roadY} from './docs/road.js';
import {seawardRelief,seawardTag,harbourReserve,overlapsReserve,stackEnvelope,planHarbourStack} from './docs/seaward-geology.js';
const ctx={edge:24,bridge:0,roadY:6,water:-11.6};
for(const t of [-4,0,.24,5.54,5.6,7,10,18])assert.equal(seawardRelief(-2,-24-t,18,ctx),-2);
for(const guard of [0])assert.equal(seawardRelief(-2,-27,18,{...ctx,guard}),-2);
for(const bridge of [.16,.3,1])assert.equal(seawardRelief(-2,-27,18,{...ctx,bridge}),-2);
let positive=0,negative=0;
for(let z=-300;z<300;z+=1)for(const t of [1.55,3,4.4]){
 const d=seawardRelief(-2,-24-t,z,ctx)+2;
 assert.ok(Math.abs(d)<=3.1+1e-9);if(d>.1)positive++;if(d<-.1)negative++;
 assert.ok(seawardTag(-24-t,z,ctx)[0]>0);
}
assert.ok(positive>200&&negative>200);
assert.deepEqual(seawardTag(-24,20,ctx),[0,0]);assert.deepEqual(seawardTag(-31.3,20,ctx),[0,0]);
const r=harbourReserve(0,96,14),f=()=>0,e=()=>24;
for(const [x,z,sx,sz] of [[-16,96,11,16],[-29,110,4.6,6.8],[-200,104,19,19]]){
 const p=planHarbourStack(r,x,z,sx,sz,0,f,e);assert.ok(p);const b=stackEnvelope(p.x,p.z,sx,sz);assert.ok(!overlapsReserve(r,b.minX,b.maxX,b.minZ,b.maxZ));
}
let stacks=0,relocated=0,tagged=0;
const w=new World(new T.Scene(),'high');
for(const id of [-13,-31,-49,23]){
 w.update((id+.5)*192);const t=w.tiles.get(id);assert.equal(t.feature,'harbour');
 const r=t.harbourRockReserve;assert.ok(r);assert.ok(r.maxX>r.minX&&r.maxZ-r.minZ>=34);
 for(const s of t.harbourStackBounds){stacks++;if(s.relocated)relocated++;assert.ok(!overlapsReserve(r,s.minX,s.maxX,s.minZ,s.maxZ));}
 for(const [x,y,z,rx,ry,rz] of t.rocks){const s=1.35*Math.max(rx,rz);assert.ok(!overlapsReserve(r,x-s,x+s,z-s,z+s));}
 const land=t.group.children.find(m=>m.material===w.landMat).geometry,p=land.attributes.position,a=land.attributes.coastCliffTag;
 for(let i=0;i<a.count;i++){if(p.getX(i)<roadX(p.getZ(i))&&a.getX(i)>0)tagged++;assert.ok(a.getX(i)>=0&&a.getX(i)<=1);}
 if(id===-13)assert.ok(t.yachtCandidate||t.yacht,'actual visible first harbour yacht plan retained');
}
assert.ok(relocated>=6&&tagged>500);
w.setQuality('low');w.update(-2400);assert.ok([...w.tiles.values()].every(t=>!t.harbourRockReserve&&t.mobile&&t.group.children.every(m=>!m.geometry.attributes.coastCliffTag)));
w.dispose();console.log(JSON.stringify({positiveErosionSamples:positive,negativeErosionSamples:negative,stacks,relocated,leftFaceVertices:tagged,passed:'no shoreline/plateau geometry outside protected band; actual harbour stack & boulder reserve, yacht plan, High-only surfaces'}));
