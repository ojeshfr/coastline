
import assert from 'node:assert/strict';import * as T from './docs/vendor/three.module.js';import {World} from './docs/world.js';import {roadX} from './docs/road.js';import {successionPockets,MAX_VISIBLE_SUCCESSION} from './docs/succession-pockets.js';import {groveSightlines} from './docs/landmark-groves.js';
const w=new World(new T.Scene(),'high');w.update(-2016,.016,.57);
const grove=w.tiles.get(-11),taper=w.tiles.get(-12),s=grove.successionCover,assertIds=[-11,-12];assert.equal(s.members.length,80);assert.equal(taper.successionCover.members.length,28);
let n=0,minEdge=Infinity,minSight=Infinity,maxRoot=0,maxSlope=0,counts=Array(6).fill(0);
for(const [id,t] of w.tiles){
 if(!assertIds.includes(id)){assert(!t.successionCover);continue;}
 const {members,patches}=t.successionCover;
 assert(members.length<=80);assert.equal(patches.reduce((k,p)=>k+p.count,0),members.length);
 for(const patch of patches){assert(patch.count>0&&patch.wetCount+patch.dryCount===patch.count);assert(patch.minEdge>=2&&patch.minSight>=2.5);
  const group=t.landmarkGroves.groups.find(g=>g.name===patch.group);assert(group);assert(Math.abs(Math.hypot(...patch.contour)-1)<1e-10);
  if(patch.kind==='dry')assert.equal(patch.wetCount,0);
  for(const p of members.slice(patch.start,patch.start+patch.count)){
   const [slot,x,y,z,w0,h,a]=p,o=x-roadX(z);assert(slot!==2&&slot>=0&&slot<6&&h<1.0&&o>10.6+w0*.62&&p[8]===5);
   if(group.name==='Grove window')assert(!(Math.abs(z-group.centerZ)<6.2&&o<group.centerO-1.1));
   const {edge,sight}=groveSightlines(x,z,w0,a,roadX);assert(edge>=2&&sight>=2.5);
   minEdge=Math.min(minEdge,edge);minSight=Math.min(minSight,sight);
   const ground=w.planarSurfaceHeight(x,z);maxRoot=Math.max(maxRoot,Math.abs(ground-y-.034));assert(Math.abs(ground-y-.034)<.00003);
   const d=Math.min(.65,w0*.40),mx=Math.max(Math.abs(w.planarSurfaceHeight(x+d,z)-ground),Math.abs(w.planarSurfaceHeight(x-d,z)-ground))/d,mz=Math.max(Math.abs(w.planarSurfaceHeight(x,z+d)-ground),Math.abs(w.planarSurfaceHeight(x,z-d)-ground))/d,slope=Math.hypot(mx,mz);
   maxSlope=Math.max(maxSlope,slope);assert(slope<=(slot===0?.83:.95)+.00001);
   const rr=Math.max(.12,Math.min(.75,w0*.18)),C=(xx,zz,other)=>assert(Math.hypot(x-xx,z-zz)+1e-7>=rr+other);
   for(const [ss,xx,,zz,ww,hh] of [...t.plants,...t.landmarkGroves.members])if(ss<5||ss===5&&hh>.85)C(xx,zz,Math.max(.16,Math.min(1.25,ww*(ss<5?.07:.27))));
   for(const [xx,,zz,ww,,dd] of t.rocks)C(xx,zz,Math.min(5.3,Math.max(ww,dd)*.77));
   for(const [,xx,,zz,ww] of t.groundcover)C(xx,zz,Math.max(.115,Math.min(.75,ww*.17)));
   for(const other of members){if(other===p)continue;C(other[1],other[3],Math.max(.12,Math.min(.75,other[4]*.18)));}
   counts[slot]++;n++;
  }
 }
}
function seed(i,j,k){let a=Math.imul(i,73856093)^Math.imul(j,19349663)^Math.imul(k,83492791);return((a^(a>>>13))>>>0)/4294967296;}
const params={id:-11,z0:-2112,h2:seed,grove:grove.landmarkGroves,plants:grove.plants,cover:grove.groundcover,rocks:grove.rocks,retainingSite:grove.retainingSite,surface:(x,z)=>22+x*.12+(z+2020)*.025,roadX,zoneAt:z=>({wood:.9,r:{moisture:.87},village:0,bridge:0,cut:0}),allowed:()=>true,water:-11.6};
const q=successionPockets(params);assert(q.members.length>0);assert.deepEqual(q,successionPockets(params));
for(const input of [{id:-10},{grove:null},{allowed:()=>false},{surface:()=>-12},{surface:x=>x*2+22},{zoneAt:()=>({wood:.9,village:1,bridge:0,cut:0})},{zoneAt:()=>({wood:.9,village:0,bridge:1,cut:0})},{zoneAt:()=>({wood:.9,village:0,bridge:0,cut:1})}])assert.deepEqual(successionPockets({...params,...input}).members,[]);
const original=[],extra=[];
for(let d=0;d<=3;d++)for(const id of d===0?[w.zone]:[w.zone-d,w.zone+d])for(const p of w.tiles.get(id)?.groundcover||[]){if(p[0]!==2&&(d===3||d===2&&p[5]<.62))continue;if(original.length<1024)original.push(p);}
for(const id of [w.zone,w.zone-1,w.zone+1])for(const p of w.tiles.get(id)?.successionCover?.members||[])if(extra.length<MAX_VISIBLE_SUCCESSION&&original.length+extra.length<1024)extra.push(p);
const tex=new T.Texture();w.foliageMap=tex;w.foliageMat.map=tex;w._groundCover.request(w,{load(u,cb){cb({width:768,height:1536});}});
const m=w._groundCover.mesh;assert(m&&m.visible&&!m.castShadow&&!m.receiveShadow);assert.equal(m.count,original.length+extra.length);assert.equal(extra.length,96);
const obj=new T.Object3D(),mat=new T.Matrix4(),col=new T.Color(),row=m.geometry.attributes.coverRow;
for(const [i,p] of [...original,...extra].entries()){const [slot,x,y,z,a,b,r,k]=p;obj.position.set(x,y,z);obj.rotation.set(0,r,0);obj.scale.set(a,b,a);obj.updateMatrix();m.getMatrixAt(i,mat);assert.deepEqual(mat.elements,Array.from(new Float32Array(obj.matrix.elements)));m.getColorAt(i,col);assert.deepEqual(col.toArray(),Array.from(new Float32Array([k,k*.994,k*.98])));assert.equal(row.getX(i),Math.fround(slot/6));}
w.setQuality('low');w.update(-2016,.016,.57);assert.equal(m.visible,false);assert.equal(m.count,0);for(const t of w.tiles.values())assert(!t.successionCover);w.dispose();
console.log(JSON.stringify({records:n,species:counts,patches:s.patches.length+taper.successionCover.patches.length,oldVisible:original.length,addedVisible:extra.length,addedTriangles:extra.length*6,newDraws:0,newShadowCasters:0,minEdge,minSight,maxRootErrorMm:1000*maxRoot,maxSlope,deterministic:true,originalExactPoolPrefix:true,lowUnchanged:true},null,2));
