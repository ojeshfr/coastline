// Deterministic free-roam combined brake/cornering grip checks. No browser/network.
import assert from 'node:assert/strict';
import {stepSteering,stepSpeed} from './docs/driving.js';
import {roadX,roadY,roadSlope,roadGrade} from './docs/road.js';
import {CAR_TYPES} from './docs/cars.js';

let failed=0;
const test=(name,fn)=>{try{fn();console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+'\n',e.stack||e);}};
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const CARS=CAR_TYPES.filter(c=>['gt','apex','sedan','suv','porsche'].includes(c.id));
// Mirrors the in-game longitudinal calibration (PROFILES in driving.js).
const BRAKE_G={gt:.94,apex:.98,sedan:.88,suv:.83,porsche:.98};
const flat={wetness:0},H=1/120,Z=-600;
const step=(s,c,input={},dt=H)=>{stepSteering(s,c,{gas:0,brake:0,steer:0,...input},dt,'freeroam',flat);return s;};
function make(c,{speed=20,steer=0,...extra}={}){
 const s={x:roadX(Z),y:roadY(Z),z:Z,offset:0,heading:Math.atan(roadSlope(Z)),speed:0,distance:0,steer:0,lateralSpeed:0,shake:0};
 step(s,c,{});Object.assign(s,{speed,steer},extra);delete s._freeYaw;return s;
}
const turned=(a,b)=>wrap(b.heading-a.heading);
const one=(c,options,input)=>{const s=make(c,options),before={...s};step(s,c,input);return {s,before};};

test('combined tyre usage never exceeds one',()=>{
 for(const c of CARS)for(const wetness of [0,1])for(const speed of [1,5,8,14,20,35,c.maxSpeed/3.6])
  for(const steer of [-1,-.5,0,.5,1])for(const brake of [0,.25,.5,1])for(const gas of [0,1]){
   const s=make(c,{speed,steer});
   stepSteering(s,c,{gas,brake,steer},H,'freeroam',{wetness});
   assert.equal(s.railContact,false);
   assert.ok(s.tyreUtilization<=1+1e-9,[c.id,wetness,speed,steer,brake,gas,s.tyreUtilization].join(' '));
  }
});
test('midcorner skidpad: braking trades cornering for deceleration',()=>{
 for(const c of CARS){
  const input={steer:1},coast=one(c,{steer:1},input).s,braked=one(c,{steer:1},{...input,brake:1}).s;
  const share=Math.sqrt(1-.62**2),ratio=braked.tyreLateralG/coast.tyreLateralG;
  assert.ok(Math.abs(ratio-share)<1e-9,c.id+' lateral ratio '+ratio);
  const normal=1/Math.hypot(1,roadGrade(Z)),expected=-BRAKE_G[c.id]*normal*Math.sqrt(1-(.94*share)**2);
  assert.ok(Math.abs(braked.tyreLongG-expected)<1e-9,c.id+' braking g '+braked.tyreLongG+' want '+expected);
 }
});
test('low speed turning is identical with and without brake',()=>{
 for(const c of CARS)for(const speed of [1,2.5,4])for(const steer of [-1,1]){
  const a=one(c,{speed,steer},{steer}),b=one(c,{speed,steer},{steer,brake:1});
  assert.equal(b.s.heading,a.s.heading,c.id+' '+speed);
 }
});
test('reverse steering ignores the brake pedal share',()=>{
 for(const c of CARS){
  const options={speed:6,steer:1,reversing:true},a=one(c,options,{steer:1}),b=one(c,options,{steer:1,brake:1});
  assert.equal(b.s.heading,a.s.heading,c.id);assert.ok(Math.abs(turned(b.before,b.s))>0);
 }
});
test('straight acceleration, braking and top speed match the longitudinal model',()=>{
 for(const c of CARS)for(const speed of [0,3,12,30,c.maxSpeed/3.6])for(const [gas,brake] of [[1,0],[0,1],[0,0],[.5,.5]]){
  const s=make(c,{speed}),want=stepSpeed(c,speed,gas,brake,H,{wetness:0,grade:roadGrade(s.z)}),h=s.heading;
  step(s,c,{gas,brake});
  assert.equal(s.speed,want,[c.id,speed,gas,brake].join(' '));assert.ok(Math.abs(wrap(s.heading-h))<1e-12);
 }
});
test('braked skidpad agrees at 30, 60 and 120 Hz within 1%',()=>{
 for(const c of CARS){
  const runs=[30,60,120].map(hz=>{const s=make(c,{steer:.5}),h=s.heading;
   for(let i=0;i<hz/2;i++)step(s,c,{steer:.5,brake:1},1/hz);
   return {speed:s.speed,distance:s.distance,turn:wrap(s.heading-h)};});
  for(const run of runs)for(const k of ['speed','distance','turn'])
   assert.ok(Math.abs(run[k]-runs[2][k])<=.01*Math.abs(runs[2][k])+1e-9,c.id+' '+k);
 }
});
if(failed){console.error(failed+' failed');process.exitCode=1;}else console.log('All V133 combined tyre grip checks passed.');
