import {GARAGE_CAR_TYPES,createCar,updateCarVisual} from './docs/cars.js';
import {Vector4} from './docs/vendor/three.module.js';
import {createStreakUniforms} from './docs/road-light-streaks.js';
import {World} from './docs/world.js';
import assert from 'node:assert/strict';
const before=process.argv[2]?(await import(process.argv[2])).createCar:null;
function profile(o){
 let calls=0,triangles=0;
 o.traverse(node=>{
  if(!node.isMesh)return;
  calls++;
  const g=node.geometry;
  assert.ok(g.getAttribute('position').array.every(Number.isFinite));
  assert.ok(g.getAttribute('normal').array.every(Number.isFinite));
  triangles+=g.index.count/3;
 });
 return {calls,triangles};
}
for(const car of GARAGE_CAR_TYPES)for(const traffic of [false,true]){
 const v=createCar(car.id,undefined,{traffic});
 const data=profile(v);
 if(before){
  const base=profile(before(car.id,undefined,{traffic}));
  assert.equal(data.calls,base.calls);
  if(traffic||car.id!=='apex')assert.equal(data.triangles,base.triangles);
  else console.log('Compact Vela',base,data);
 }
 if(traffic)continue;
 const compact={value:new Vector4()},world={quality:'low',_roadWetUniforms:createStreakUniforms(Vector4),_roadRetroUniforms:{uCompactTail:compact,uRoadRetroStrength:{value:1}}};
 const drive=(brake,heading)=>{
  v.rotation.y=heading;updateCarVisual(v,{brake});
  World.prototype.setVehicleLights.call(world,v,[]);
  const q=compact.value;
  assert.ok(Math.abs(Math.hypot(q.x,q.y)-v.userData.length*.5)<1e-5);
  assert.ok(Math.abs(q.z-heading)<1e-5);
  return q.w;
 };
 assert.ok(drive(false,0)<drive(true,Math.PI/2));
 World.prototype.setVehicleLights.call(world,null,[]);assert.equal(compact.value.w,0);
}
console.log('All cars passed compact geometry and lamp checks');
