import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {createCar,updateCarVisual,setTrafficVisualDistance} from './docs/cars.js';
import {Traffic} from './docs/traffic.js';
import {roadX,roadSlope} from './docs/road.js';
const types=['gt','apex','sedan','suv','van'],boxes=c=>new T.Box3().setFromObject(c,true);
const tri=c=>c.children.reduce((a,m)=>a+(m.isMesh?m.geometry.index.count/3:0),0);
const sizes={};
for(const id of types){
 const a=createCar(id,'#863e34',{traffic:true}),b=createCar(id,'#34584c',{traffic:true}),p=createCar(id);
 const near=a.getObjectByName('paint').geometry,close=tri(a),base=boxes(a),meshIds=a.children.map(n=>n.uuid);
 const origDims=[a.userData.width,a.userData.height,a.userData.length],tail=a.userData.tailLights,reference=tail.geometry;
 updateCarVisual(a,{brake:true});const brake=tail.material;
 assert.equal(setTrafficVisualDistance(p,500),false);for(const d of [0,65,124.999,NaN,Infinity])assert.equal(setTrafficVisualDistance(a,d),false);
 assert.equal(setTrafficVisualDistance(a,125),true);const far=a.getObjectByName('paint').geometry;
 assert.equal(setTrafficVisualDistance(a,125),false);assert.notEqual(near,far);assert.equal(a.children.length,3);assert.equal(tail.material,brake);assert.equal(tail.geometry,reference);
 assert.deepEqual(meshIds,a.children.map(n=>n.uuid));assert.deepEqual([a.userData.width,a.userData.height,a.userData.length],origDims);
 const b2=boxes(a),size=b2.getSize(new T.Vector3()),oldSize=base.getSize(new T.Vector3());
 assert.ok(size.distanceTo(oldSize)<.16,id+': silhouette bounds changed '+size.toArray()+' vs '+oldSize.toArray());
 assert.ok(Math.abs(b2.min.y-base.min.y)<.002);assert.ok(tri(a)<close*.20);sizes[id]=[close,tri(a)];assert.equal(a.userData.wheels.length,0);
 for(const m of a.children){const g=m.geometry;assert.ok(g.boundingSphere.radius>0);for(const att of Object.values(g.attributes))for(const val of att.array)assert.ok(Number.isFinite(val));}
 for(const d of [220,124,120,100,95.001])assert.equal(setTrafficVisualDistance(a,d),false);
 assert.equal(setTrafficVisualDistance(b,130),true);assert.equal(b.getObjectByName('paint').geometry,far);assert.notEqual(b.userData.tailLights.material,brake);
 updateCarVisual(a,{brake:false});assert.equal(a.userData.tailLights.material,b.userData.tailLights.material);
 assert.equal(setTrafficVisualDistance(a,95),true);assert.equal(tri(a),close);assert.equal(a.getObjectByName('paint').geometry,near);
 assert.equal(setTrafficVisualDistance(a,124),false);assert.equal(setTrafficVisualDistance(a,126),true);assert.equal(a.getObjectByName('paint').geometry,far);
}
console.log('PASS five class LOD envelopes, 125/95m hysteresis, fixed shared cache, tails, draw budgets, wheel ground and physical dimensions:',sizes);
const t=new Traffic(new T.Scene(),'high'),baseline=new Map(types.map(id=>[id,sizes[id][0]]));let samples=0,optimized=0,unoptimized=0,totalFar=0,peak=0;
const p={x:0,z:0,speed:24,heading:0};for(let i=0;i<=60*60;i++){p.z=-24*i/60;p.x=roadX(p.z)+3.5;p.heading=Math.atan(roadSlope(p.z));t.update(p,1/60);
 if(i%60===0){let actual=0,original=0,far=0;
  for(const a of t.actors){if(!a.active)continue;const id=a.model.userData.typeId,v=tri(a.model);actual+=v;original+=baseline.get(id);far+=v<1000?1:0;
   assert.ok(Math.abs(a.z-p.z)<125||v<1000);assert.ok(Math.abs(a.z-p.z)>95||v===baseline.get(id));assert.ok(a.model===a.mesh&&a.model.children.length===3);
  }optimized+=actual;unoptimized+=original;totalFar+=far;samples++;peak=Math.max(peak,actual);
 }
}
console.log('PASS deterministic 60s @60Hz, sampled',samples,'times: mean traffic triangles',Math.round(optimized/samples),'vs',Math.round(unoptimized/samples),'(-'+((1-optimized/unoptimized)*100).toFixed(1)+'%); mean far vehicles',(totalFar/samples).toFixed(1),'peak',peak);
assert.ok(optimized<unoptimized*.70);
