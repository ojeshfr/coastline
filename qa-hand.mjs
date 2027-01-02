import {stepSteering,resetDriftState} from './docs/driving.js';
import {roadX,roadSlope,roadY} from './docs/road.js';
import {GARAGE_CAR_TYPES as cars} from './docs/cars.js';
import assert from 'node:assert/strict';
const deg=r=>r*180/Math.PI;
const state=(speed=21,z=-15)=>({speed,x:roadX(z),z,y:roadY(z),heading:Math.atan(roadSlope(z)),offset:0,distance:0});
const dry={snow:0,wetness:0},snow={snow:.92,wetness:0},rain={wetness:.98,rain:.88,snow:0};
function test(car,env,hz,mode,sign,tap=true){
 const s=state();let peak=0,signed=0,atRelease=0,maxUse=0;
 for(let i=0;i<hz*2;i++){
  const t=i/hz,steer=t<.4?sign:t<.7?-sign:0;
  const handbrake=Number(i===0||(!tap&&t<.2));
  const before=s.speed;
  stepSteering(s,car,{gas:t<.6?1:0,handbrake,steer},1/hz,mode,env);
  assert.ok(Number.isFinite(s.x+s.z+s.heading+s.speed+s.slipAngle+s.handbrake));
  if(Math.abs(s.slipAngle)>peak){peak=Math.abs(s.slipAngle);signed=s.slipAngle}
  if(i===Math.round(hz*.2)-1)atRelease=s.speed;
  maxUse=Math.max(maxUse,s.tyreUtilization);
  assert.ok(!s.reversing&&s.speed>=0&&s.speed<=before+15/hz);
 }
 return {peak,signed,atRelease,end:s.slipAngle,dist:s.distance,maxUse};
}
let cases=0;
for(const car of cars)for(const env of [dry,snow,rain])for(const mode of ['freeroam','manual','assisted'])for(const sign of [-1,0,1]){
 for(const tap of [true,false]){
 const a=test(car,env,60,mode,sign,tap);
 // A centred free-roam car has no yaw moment from symmetric rear lock.
 if(mode==='freeroam'&&!sign){
  assert.equal(a.peak,0);assert.ok(a.atRelease<21);
 }else assert.ok(a.peak>.105&&a.peak<.54,JSON.stringify({car:car.id,env,mode,sign,tap,a}));
 if(sign)assert.ok(sign*a.signed<0);
 assert.ok(Math.abs(a.end)<.04);
 if(!tap&&mode==='freeroam'){
  const b=test(car,env,30,mode,sign,false),c=test(car,env,120,mode,sign,false);
  assert.ok(Math.abs(b.dist-c.dist)<.003&&Math.abs(b.peak-c.peak)<.002);
  assert.ok(a.atRelease<21&&a.maxUse<1.00001);
 }
 if(car.id==='apex'&&mode==='freeroam'&&sign===1)console.log(env,tap?'tap':'hold',deg(a.peak).toFixed(2),a.atRelease.toFixed(2));
 cases++;
 }
}
for(const car of cars)for(const env of [dry,rain,snow]){
 const s=state(3);
 for(let i=0;i<150;i++)stepSteering(s,car,{handbrake:1,gas:1},.1,'freeroam',env);
 assert.equal(s.speed,0);assert.ok(!s.drifting&&!s.reversing);
 resetDriftState(s);assert.equal(s.handbrake,0);assert.equal(s._pullPower,0);
}
console.log(cases,'drift checks plus low-speed stops and resets passed')
