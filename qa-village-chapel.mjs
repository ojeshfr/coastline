import assert from 'node:assert/strict';import {World} from './docs/world.js';import * as T from './docs/vendor/three.module.js';
import {roadX,roadSlope} from './docs/road.js';import {planVillageChapel} from './docs/village-chapel.js';
const world=new World(new T.Scene(),'high'),t=world.tiles.get(-3);
assert.equal(t.feature,'village');assert.ok(t.cottage,'existing detailed house retained');
const mat=t.group.children.find(m=>m.material===world.propMatHigh),g=mat.geometry,p=g.attributes.position,u=g.attributes.coastStoneUv;
const terrainAt=(b,o,z)=>world.planarSurfaceHeight(roadX(z)+o,z),s=planVillageChapel({},21.8,-449,{roadX,roadSlope,terrainAt});
assert.ok(s,'chapel fits exact triangulated forecourt');assert.ok(s.minOff>16&&s.maxOff<28&&s.max-s.min<.70);
let n=0,minOff=Infinity,maxH=-Infinity,stoneV=0,roofV=0;
for(let i=0;i<p.count;i++){
 const x=p.getX(i),y=p.getY(i),z=p.getZ(i),off=x-roadX(z),dx=x-s.x,dz=z-s.z,a=dx*s.co-dz*s.si,k=dx*s.si+dz*s.co,tag=u.getZ(i);
 if(tag===1){const xx=u.getX(i)*2,yy=u.getY(i)*2;assert.ok((Math.abs(xx-x)<.002&&Math.abs(yy-y)<.002)||(Math.abs(xx-z)<.002&&Math.abs(yy-y)<.002)||(Math.abs(xx-x)<.002&&Math.abs(yy-z)<.002),'masonry world scale');}
 if(a< -4.72||a>3.62||k< -4.41||k>4.70||y<s.min-.6)continue;
 n++;maxH=Math.max(maxH,y-s.y);minOff=Math.min(minOff,off);if(tag===1)stoneV++;if(tag===4)roofV++;
 assert.ok([x,y,z].every(Number.isFinite));
}
assert.ok(n>1000&&maxH>11&&maxH<11.6&&minOff>15.5&&stoneV>300&&roofV>16,'actual authored silhouette/stone/roof geometry');
assert.ok(t.plants.every(p=>p[1]-roadX(p[3])<15.5||p[1]-roadX(p[3])>28||Math.abs(p[3]-s.z)>6.3));
assert.ok(t.rocks.every(p=>Math.abs(p[0]-s.x)>7||Math.abs(p[2]-s.z)>7));
// Actual mesh ray through both opposing bell apertures, away from the bell.
// An adjacent ray must hit the real masonry. No painted fake black holes.
function probe(axis,tangent){
 const a=axis===0?1.38-1.85:1.38+tangent,k=axis===0?2.91+tangent:2.91-1.85;
 const origin=new T.Vector3(s.x+a*s.co+k*s.si,s.y+7.48,s.z-a*s.si+k*s.co);
 const dir=axis===0?new T.Vector3(s.co,0,-s.si):new T.Vector3(s.si,0,s.co);
 const ray=new T.Raycaster(origin,dir,0,3.70);mat.updateMatrixWorld(true);return ray.intersectObject(mat,false);
}
for(const axis of [0,1]){assert.equal(probe(axis,.48).length,0,'belfry aperture blocked by solid wall');assert.ok(probe(axis,.93).length>=2,'belfry side lacks actual wall');}
const h=planVillageChapel({},21.8,-449,{roadX,roadSlope,terrainAt:(_b,o,z)=>(o-21.8)*2});assert.equal(h,null,'steep and unsafe placement rejected');
world.setQuality('low');world.update(-449);const low=world.tiles.get(-3);assert.equal(low.mobile,true);assert.ok(low.group.children.every(m=>!m.geometry.attributes.coastStoneUv));
world.dispose();
console.log(JSON.stringify({chapelVertices:n,stoneVertices:stoneV,roofVertices:roofV,height:maxH,minRoadOffset:minOff,groundRange:s.max-s.min,existingCottage:true,lowTags:false}));
