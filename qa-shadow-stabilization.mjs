import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from './docs/vendor/three.module.js';
import {StableShadowTarget} from './docs/shadow-stabilization.js';
const d=new T.DirectionalLight(),shadow=d.shadow;shadow.mapSize.set(1024,1024);Object.assign(shadow.camera,{left:-22,right:22,top:30,bottom:-23,near:.5,far:135});shadow.camera.updateProjectionMatrix();
const fix=new StableShadowTarget(),out=new T.Vector3(),desired=new T.Vector3(),ref=new T.Vector3(2.29,.42,-8.8),delta=new T.Vector3();
function uvInTexels(target,dir){
 d.target.position.copy(target);d.position.copy(target).addScaledVector(dir,78);d.target.updateMatrixWorld(true);d.updateMatrixWorld(true);shadow.updateMatrices(d);
 const p=ref.clone().applyMatrix4(shadow.matrix);
 return [p.x*shadow.mapSize.x,p.y*shadow.mapSize.y];
}
function oldSnap(p){return new T.Vector3(Math.round(p.x*5)/5,p.y,Math.round(p.z*5)/5);}
function fractionalShift(a,b){return Math.max(...a.map((v,i)=>Math.abs(v-b[i]-Math.round(v-b[i]))));}
test('fixed sunlight: actual Three shadow matrices maintain integer texel shifts and near-target bounds',()=>{
 const results=[];
 for(const dir of [new T.Vector3(-.43,.71,.55).normalize(),new T.Vector3(.88,.12,-.46).normalize(),new T.Vector3(.20,.96,.19).normalize(),new T.Vector3(-.71,.63,-.14).normalize()]){
  let oldMax=0,newMax=0,oldChanging=0,newChanging=0,maxDistance=0,before=null,prevOld=null;
  const tx=(shadow.camera.right-shadow.camera.left)/shadow.mapSize.x,ty=(shadow.camera.top-shadow.camera.bottom)/shadow.mapSize.y;
  for(let i=0;i<240;i++){
   desired.set(1.8*Math.sin(i*.02),.08*i/20+.18*Math.sin(i*.037),-8+i*.087);
   assert(fix.snap(out,desired,dir,shadow));
   delta.subVectors(out,desired);maxDistance=Math.max(maxDistance,delta.length());assert(Math.abs(delta.dot(fix.right))<=tx*.5+1.e-10);assert(Math.abs(delta.dot(fix.up))<=ty*.5+1.e-10);assert(Math.abs(delta.dot(dir))<1.e-9);
   const old=uvInTexels(oldSnap(desired),dir),p=uvInTexels(out,dir);
   if(before){const a=fractionalShift(p,before),b=fractionalShift(old,prevOld);newMax=Math.max(newMax,a);oldMax=Math.max(oldMax,b);if(a>1.e-6)newChanging++;if(b>1.e-6)oldChanging++;}
   before=p;prevOld=old;
  }
  assert(newMax<1.e-8);assert.equal(newChanging,0);assert(oldChanging>100);assert(maxDistance<=Math.hypot(tx,ty)*.5+1.e-8);
  results.push({direction:dir.toArray(),steps:240,oldMaxFractionalTexelShift:oldMax,newMaxFractionalTexelShift:newMax,oldFractionallyShiftingFrames:oldChanging,newFractionallyShiftingFrames:newChanging,maxShiftMetres:maxDistance});
 }
 console.log(JSON.stringify(results));
});
test('singular or invalid camera quietly leaves desired identical',()=>{
 for(const dir of [new T.Vector3(0,1,0),new T.Vector3(0,0,0)]){
  assert.equal(fix.snap(out,desired,dir,shadow),false);assert.deepEqual(out.toArray(),desired.toArray());
 }
 assert.equal(fix.snap(out,desired,new T.Vector3(1,1,1),null),false);assert.deepEqual(out.toArray(),desired.toArray());
});
